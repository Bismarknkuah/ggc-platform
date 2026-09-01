import { Router, Response } from 'express';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';
import { getOpenFlagsForReview, actionFlag } from '../ai/responsibleGambling';

const router = Router();

// ---- Self-exclusion (player-initiated, via public portal or operator) --
router.post('/self-exclusions', authenticate, async (req: AuthedRequest, res: Response) => {
  const { nationalIdHash, scope, operatorId, endDate, reason } = req.body;

  let playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [nationalIdHash]);
  if (playerRes.rows.length === 0) {
    playerRes = await query(`INSERT INTO players (national_id_hash) VALUES ($1) RETURNING id`, [nationalIdHash]);
  }
  const playerId = playerRes.rows[0].id;

  const result = await query(
    `INSERT INTO self_exclusions (player_id, scope, operator_id, end_date, reason)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [playerId, scope || 'national', operatorId || null, endDate || null, reason || null]
  );

  await recordAuditEvent({
    actorUserId: req.user?.id || null, action: 'player.self_exclude', entityType: 'self_exclusion',
    entityId: result.rows[0].id, payload: { scope, endDate },
  });
  res.status(201).json({ message: 'Self-exclusion registered. This takes effect immediately across all licensed operators.', exclusion: result.rows[0] });
});

/**
 * THE critical cross-cutting check: every operator must call this before
 * allowing a player to register or place a bet. Sub-100ms target latency —
 * in production this should be backed by a cache (Redis) refreshed on
 * every write to self_exclusions, not a live DB hit per bet.
 */
router.get('/check/:nationalIdHash', async (req, res) => {
  const apiKey = req.headers['x-operator-api-key'];
  if (!apiKey) return res.status(401).json({ error: 'Missing operator API key' });

  const result = await query(
    `SELECT scope, operator_id, start_date, end_date FROM national_exclusion_registry
     WHERE national_id_hash = $1`,
    [req.params.nationalIdHash]
  );
  const excluded = result.rows.length > 0;
  res.json({ excluded, records: excluded ? result.rows : [] });
});

// ---- Betting limits ------------------------------------------------------
router.post('/betting-limits', authenticate, async (req: AuthedRequest, res: Response) => {
  const { nationalIdHash, limitType, amountPesewas } = req.body;
  const playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [nationalIdHash]);
  if (!playerRes.rows[0]) return res.status(404).json({ error: 'Player not registered' });

  const result = await query(
    `INSERT INTO betting_limits (player_id, limit_type, amount_pesewas) VALUES ($1,$2,$3) RETURNING *`,
    [playerRes.rows[0].id, limitType, amountPesewas]
  );
  res.status(201).json(result.rows[0]);
});

// ---- Cooling-off periods --------------------------------------------------
router.post('/cooling-off', authenticate, async (req: AuthedRequest, res: Response) => {
  const { nationalIdHash, durationHours, reason } = req.body;
  const playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [nationalIdHash]);
  if (!playerRes.rows[0]) return res.status(404).json({ error: 'Player not registered' });

  const result = await query(
    `INSERT INTO cooling_off_periods (player_id, end_at, reason)
     VALUES ($1, now() + ($2 || ' hours')::interval, $3) RETURNING *`,
    [playerRes.rows[0].id, durationHours, reason]
  );
  res.status(201).json(result.rows[0]);
});

// ---- Gambling addiction reports (self or third-party) ---------------------
router.post('/addiction-reports', async (req, res) => {
  const { nationalIdHash, reportedBySelf, reporterContactHash, notes } = req.body;
  let playerId = null;
  if (nationalIdHash) {
    const playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [nationalIdHash]);
    playerId = playerRes.rows[0]?.id || null;
  }
  const result = await query(
    `INSERT INTO addiction_reports (player_id, reported_by_self, reporter_contact_hash, notes, referred_to)
     VALUES ($1,$2,$3,$4,'National Addiction Helpline') RETURNING *`,
    [playerId, reportedBySelf ?? true, reporterContactHash || null, notes]
  );
  res.status(201).json({
    message: 'Report received. If you or someone you know needs immediate support, please contact the National Addiction Helpline.',
    record: result.rows[0],
  });
});

// ---- Commission staff: national dashboard of self-exclusions -------------
router.get('/dashboard', authenticate, requirePermission('player_protection.view'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT scope, COUNT(*) AS total FROM self_exclusions WHERE status='active' GROUP BY scope
  `);
  res.json(result.rows);
});

// ---- Responsible Gambling AI (module 11) — compliance review queue -------
router.get('/responsible-gambling/flags', authenticate, requirePermission('player_protection.view'), async (_req: AuthedRequest, res: Response) => {
  const flags = await getOpenFlagsForReview();
  res.json(flags);
});

router.post('/responsible-gambling/flags/:id/action', authenticate, requirePermission('player_protection.manage'), async (req: AuthedRequest, res: Response) => {
  const { decision } = req.body as { decision: 'resource_referral' | 'cooling_off_7d' | 'dismiss' };
  await actionFlag(req.params.id, req.user!.id, decision);
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'rg.flag_reviewed', entityType: 'responsible_gambling_flag',
    entityId: req.params.id, payload: { decision },
  });
  res.json({ message: 'Flag actioned', decision });
});

export default router;
