import { query } from '../../config/db';
import { recordAuditEvent } from '../../utils/auditLog';

/**
 * RESPONSIBLE GAMBLING AI — module 11.
 *
 * Same design philosophy as the AI Compliance Engine (module 4): a
 * transparent, explainable rule engine over real behavioral data, built
 * behind a stable interface so a trained model can replace the thresholds
 * later without touching callers. The four detections below map directly
 * to the brief: excessive losses, continuous play, rapid deposits, and
 * borrowing-pattern proxies — plus a composite "high-risk" escalation.
 *
 * Threshold values below are starting defaults, not clinical judgments —
 * they should be reviewed and tuned with the Commission's responsible
 * gambling advisors before this runs against real players. That review
 * is a policy decision this code deliberately does not make unilaterally.
 */

const THRESHOLDS = {
  excessiveDailyLossPesewas: 500_00 * 100, // ₵50,000/day — placeholder, tune with RG advisors
  continuousPlayMinutes: 180,               // 3+ hours in one unbroken session
  rapidDepositCountPerHour: 4,
  rapidDepositWindowMinutes: 60,
  borrowingPatternDepositsAfterLoss: 3,     // 3+ small deposits shortly after a loss, same day
};

type RGFlag = {
  flagType: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
  evidence: Record<string, any>;
  recommendedAction: string;
};

/**
 * Run after a day's activity is rolled up (or incrementally as transactions
 * arrive, if the deployment can afford the extra query per event). Evaluates
 * one player's most recent day of activity across all operators.
 */
export async function evaluatePlayerBehavior(playerRefHash: string, activityDate: string) {
  const flags: RGFlag[] = [];

  const dayRes = await query(
    `SELECT * FROM player_daily_activity WHERE player_ref_hash=$1 AND activity_date=$2`,
    [playerRefHash, activityDate]
  );
  const day = dayRes.rows[0];
  if (!day) return flags;

  // 1. Excessive daily losses
  if (Number(day.net_loss_pesewas) > THRESHOLDS.excessiveDailyLossPesewas) {
    flags.push({
      flagType: 'excessive_loss',
      severity: 'high',
      confidence: 75,
      evidence: { netLossPesewas: day.net_loss_pesewas, threshold: THRESHOLDS.excessiveDailyLossPesewas },
      recommendedAction: 'cooling_off_24h',
    });
  }

  // 2. Continuous play
  if (day.longest_session_minutes > THRESHOLDS.continuousPlayMinutes) {
    flags.push({
      flagType: 'continuous_play',
      severity: 'medium',
      confidence: 65,
      evidence: { longestSessionMinutes: day.longest_session_minutes },
      recommendedAction: 'resource_referral',
    });
  }

  // 3. Rapid deposit patterns
  const rapidDeposits = await query(
    `SELECT COUNT(*) AS c FROM gaming_transactions
     WHERE player_ref_hash=$1 AND txn_type='deposit'
       AND occurred_at >= now() - ($2 || ' minutes')::interval`,
    [playerRefHash, THRESHOLDS.rapidDepositWindowMinutes]
  );
  if (parseInt(rapidDeposits.rows[0].c, 10) >= THRESHOLDS.rapidDepositCountPerHour) {
    flags.push({
      flagType: 'rapid_deposits',
      severity: 'medium',
      confidence: 60,
      evidence: { depositsInWindow: rapidDeposits.rows[0].c, windowMinutes: THRESHOLDS.rapidDepositWindowMinutes },
      recommendedAction: 'cooling_off_24h',
    });
  }

  // 4. Borrowing-pattern proxy: several small deposits following a loss, same day
  //    (a real borrowing signal — bank/mobile-money loan or overdraft data —
  //    belongs in the Financial Intelligence module once that data-sharing
  //    agreement exists; this is the transaction-only proxy available today)
  const smallDepositsAfterLoss = await query(
    `SELECT COUNT(*) AS c FROM gaming_transactions
     WHERE player_ref_hash=$1 AND txn_type='deposit' AND occurred_at::date=$2
       AND stake_pesewas < 5000`, // small relative deposits, placeholder threshold
    [playerRefHash, activityDate]
  );
  if (day.net_loss_pesewas > 0 && parseInt(smallDepositsAfterLoss.rows[0].c, 10) >= THRESHOLDS.borrowingPatternDepositsAfterLoss) {
    flags.push({
      flagType: 'borrowing_pattern',
      severity: 'medium',
      confidence: 45, // lower confidence — genuinely a proxy, not a direct signal
      evidence: { smallDepositsAfterLoss: smallDepositsAfterLoss.rows[0].c },
      recommendedAction: 'resource_referral',
    });
  }

  // 5. Multi-operator chasing: playing at several operators in one day after losses
  //    (a national-level detection only possible because player_ref_hash is
    //    consistent across operators — no single operator could see this alone)
  if (day.distinct_operators >= 3 && day.net_loss_pesewas > 0) {
    flags.push({
      flagType: 'multi_operator_chasing',
      severity: 'high',
      confidence: 55,
      evidence: { distinctOperators: day.distinct_operators, netLossPesewas: day.net_loss_pesewas },
      recommendedAction: 'cooling_off_24h',
    });
  }

  for (const f of flags) {
    const inserted = await query(
      `INSERT INTO responsible_gambling_flags (player_ref_hash, flag_type, severity, confidence, evidence, recommended_action)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [playerRefHash, f.flagType, f.severity, f.confidence, f.evidence, f.recommendedAction]
    );
    await maybeAutoIntervene(playerRefHash, inserted.rows[0].id, f);
  }

  return flags;
}

/**
 * Auto-intervention: only for HIGH severity flags does the system act
 * immediately (a short, reversible cooling-off period) without waiting
 * for human review — this mirrors how self-exclusion already works and
 * is deliberately the least restrictive automatic action available.
 * Medium/low flags queue for a compliance analyst to review and decide,
 * never silently escalate on their own.
 */
async function maybeAutoIntervene(playerRefHash: string, flagId: string, flag: RGFlag) {
  if (flag.severity !== 'high') return;

  const playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [playerRefHash]);
  const playerId = playerRes.rows[0]?.id;
  if (!playerId) return; // player not in national registry under this hash — can't auto-act, leave for manual review

  if (flag.recommendedAction === 'cooling_off_24h') {
    await query(
      `INSERT INTO cooling_off_periods (player_id, end_at, reason, initiated_by, source_flag_id)
       VALUES ($1, now() + interval '24 hours', $2, 'system_ai', $3)`,
      [playerId, `Automated responsible-gambling cooling-off: ${flag.flagType}`, flagId]
    );
    await query(
      `UPDATE responsible_gambling_flags SET status='actioned', action_taken='cooling_off_24h', actioned_at=now() WHERE id=$1`,
      [flagId]
    );
    await recordAuditEvent({
      actorUserId: null,
      action: 'rg.auto_cooling_off',
      entityType: 'responsible_gambling_flag',
      entityId: flagId,
      payload: { playerRefHash, flagType: flag.flagType },
    });
  }
}

/** For compliance staff: queue of flags awaiting human review (medium/low severity, or high-severity where auto-action didn't apply). */
export async function getOpenFlagsForReview() {
  const result = await query(
    `SELECT * FROM responsible_gambling_flags WHERE status='open' ORDER BY severity DESC, created_at DESC LIMIT 200`
  );
  return result.rows;
}

/** Compliance analyst reviews a flag and decides on a manual action. */
export async function actionFlag(flagId: string, actionedBy: string, decision: 'resource_referral' | 'cooling_off_7d' | 'dismiss') {
  if (decision === 'dismiss') {
    await query(`UPDATE responsible_gambling_flags SET status='dismissed', actioned_by=$1, actioned_at=now() WHERE id=$2`, [actionedBy, flagId]);
    return;
  }

  const flagRes = await query(`SELECT player_ref_hash FROM responsible_gambling_flags WHERE id=$1`, [flagId]);
  const playerRefHash = flagRes.rows[0]?.player_ref_hash;

  if (decision === 'cooling_off_7d' && playerRefHash) {
    const playerRes = await query(`SELECT id FROM players WHERE national_id_hash=$1`, [playerRefHash]);
    if (playerRes.rows[0]) {
      await query(
        `INSERT INTO cooling_off_periods (player_id, end_at, reason, initiated_by, source_flag_id)
         VALUES ($1, now() + interval '7 days', 'Compliance-reviewed responsible gambling concern', 'system_ai', $2)`,
        [playerRes.rows[0].id, flagId]
      );
    }
  }

  await query(
    `UPDATE responsible_gambling_flags SET status='actioned', action_taken=$1, actioned_by=$2, actioned_at=now() WHERE id=$3`,
    [decision, actionedBy, flagId]
  );
  await recordAuditEvent({ actorUserId: actionedBy, action: 'rg.flag_actioned', entityType: 'responsible_gambling_flag', entityId: flagId, payload: { decision } });
}
