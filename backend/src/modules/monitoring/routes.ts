import { Router, Response } from 'express';
import crypto from 'crypto';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { evaluateTransactionForRisk } from '../ai/riskScoring';

const router = Router();

/**
 * Operator system-to-system ingestion endpoint. Operators integrate their
 * platform (RGS/back-office) to push every bet/payout/jackpot event here
 * in near real time, authenticated with a per-operator API key (rotated
 * periodically) rather than a user JWT. In production this should sit
 * behind a message broker (Kafka/Kinesis) for durability and back-pressure;
 * this HTTP endpoint represents the ingestion edge in front of that stream.
 */
router.post('/ingest', async (req, res) => {
  const apiKey = req.headers['x-operator-api-key'] as string | undefined;
  if (!apiKey) return res.status(401).json({ error: 'Missing operator API key' });

  const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
  const opRes = await query(`SELECT id, status FROM operators WHERE api_key_hash=$1`, [apiKeyHash]);
  const operator = opRes.rows[0];
  if (!operator) return res.status(401).json({ error: 'Invalid API key' });
  if (operator.status !== 'active') return res.status(403).json({ error: 'Operator not active' });

  const events = Array.isArray(req.body) ? req.body : [req.body];
  const inserted: string[] = [];

  for (const e of events) {
    const result = await query(
      `INSERT INTO gaming_transactions
        (operator_id, branch_id, txn_type, game_type, player_ref_hash, stake_pesewas, payout_pesewas, channel, device_id, occurred_at, raw_payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [operator.id, e.branchId || null, e.txnType, e.gameType, e.playerRefHash, e.stakePesewas || 0,
       e.payoutPesewas || 0, e.channel, e.deviceId, e.occurredAt, e]
    );
    inserted.push(result.rows[0].id);

    // Fire-and-forget style risk evaluation per transaction (in production:
    // publish to a stream and let the AI engine consume asynchronously).
    evaluateTransactionForRisk(operator.id, result.rows[0].id, e).catch((err) =>
      console.error('Risk evaluation failed', err)
    );
  }

  res.status(202).json({ accepted: inserted.length });
});

// ---- Live figures for the Intelligence Center (module 7) --------------
router.get('/live/today', authenticate, requirePermission('monitoring.view'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT
      COALESCE(SUM(stake_pesewas) FILTER (WHERE txn_type='bet'), 0)      AS total_bets_pesewas,
      COALESCE(SUM(payout_pesewas) FILTER (WHERE txn_type='payout'), 0) AS total_payouts_pesewas,
      COUNT(*) FILTER (WHERE txn_type='bet')                            AS bet_count,
      COUNT(DISTINCT operator_id)                                       AS active_operators
    FROM gaming_transactions
    WHERE occurred_at >= date_trunc('day', now())
  `);
  res.json(result.rows[0]);
});

router.get('/operators/:operatorId/summary', authenticate, requirePermission('monitoring.view'), async (req: AuthedRequest, res: Response) => {
  const { from, to } = req.query;
  const result = await query(
    `SELECT * FROM daily_operator_summary
     WHERE operator_id=$1 AND summary_date BETWEEN $2 AND $3
     ORDER BY summary_date DESC`,
    [req.params.operatorId, from || '2000-01-01', to || '2999-12-31']
  );
  res.json(result.rows);
});

export default router;
