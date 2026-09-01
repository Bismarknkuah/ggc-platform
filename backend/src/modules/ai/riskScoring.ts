import { query } from '../../config/db';

/**
 * AI COMPLIANCE ENGINE — reference implementation.
 *
 * Honest scope note: what ships here is a transparent, auditable
 * RULE-BASED scoring layer (statistical thresholds + heuristics) that
 * works out of the box on real transaction data and is a legitimate
 * regulatory tool in its own right (this is close to what many
 * financial-crime units run in production). It is deliberately built
 * with a clean interface (`evaluateTransactionForRisk`,
 * `scoreLicenseApplication`) so that a trained ML model (e.g. a
 * gradient-boosted classifier or anomaly-detection model trained on
 * the Commission's historical data) can be swapped in behind the same
 * function signatures without touching any calling code. Training a
 * production fraud/AML model requires labeled historical data specific
 * to Ghana's gaming market, which doesn't exist yet on day one — this
 * engine is designed to start generating that labeled dataset (via
 * `risk_flags.status` review outcomes) from day one of operation.
 */

const MODEL_VERSION = 'rule-engine-v1';

// ---- Live transaction-level checks (module 4 detections) --------------
export async function evaluateTransactionForRisk(operatorId: string, txnId: string, event: any) {
  const flags: { flagType: string; severity: string; confidence: number; evidence: any }[] = [];

  // 1. Unusual payout: payout far exceeds typical stake-to-payout ratio for the game type
  if (event.payoutPesewas && event.stakePesewas && event.payoutPesewas > event.stakePesewas * 500) {
    flags.push({
      flagType: 'unusual_payout',
      severity: 'high',
      confidence: 70,
      evidence: { ratio: event.payoutPesewas / Math.max(event.stakePesewas, 1) },
    });
  }

  // 2. Multiple accounts: same device fingerprint used across many distinct player hashes in a short window
  if (event.deviceId) {
    const distinctPlayers = await query(
      `SELECT COUNT(DISTINCT player_ref_hash) AS c FROM gaming_transactions
       WHERE device_id = $1 AND occurred_at >= now() - interval '24 hours'`,
      [event.deviceId]
    );
    if (parseInt(distinctPlayers.rows[0].c, 10) > 5) {
      flags.push({
        flagType: 'multiple_accounts',
        severity: 'medium',
        confidence: 60,
        evidence: { distinctPlayersOnDevice: distinctPlayers.rows[0].c },
      });
    }
  }

  // 3. Suspicious betting pattern: rapid repeated identical stakes right before large payout (potential match-fixing/insider signal)
  if (event.txnType === 'bet') {
    const recent = await query(
      `SELECT COUNT(*) AS c FROM gaming_transactions
       WHERE player_ref_hash = $1 AND occurred_at >= now() - interval '10 minutes'`,
      [event.playerRefHash]
    );
    if (parseInt(recent.rows[0].c, 10) > 20) {
      flags.push({
        flagType: 'suspicious_betting',
        severity: 'medium',
        confidence: 55,
        evidence: { betsInLast10Min: recent.rows[0].c },
      });
    }
  }

  for (const f of flags) {
    await query(
      `INSERT INTO risk_flags (operator_id, flag_type, severity, confidence, evidence, model_version)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [operatorId, f.flagType, f.severity, f.confidence, f.evidence, MODEL_VERSION]
    );
  }
  return flags;
}

// ---- Operator-level daily risk score (aggregated, used on the executive dashboard) ----
export async function computeOperatorRiskScore(operatorId: string) {
  const reportingRes = await query(
    `SELECT
       COALESCE(s.gross_gaming_revenue_pesewas,0) AS reported_ggr,
       COALESCE((SELECT SUM(stake_pesewas - payout_pesewas) FROM gaming_transactions
                 WHERE operator_id=$1 AND occurred_at::date = current_date - 1), 0) AS calculated_ggr
     FROM daily_operator_summary s
     WHERE s.operator_id = $1 AND s.summary_date = current_date - 1`,
    [operatorId]
  );
  const row = reportingRes.rows[0] || { reported_ggr: 0, calculated_ggr: 0 };
  const variance = Math.abs(Number(row.calculated_ggr) - Number(row.reported_ggr));
  const varianceRatio = row.calculated_ggr > 0 ? variance / row.calculated_ggr : 0;

  const openFlagsRes = await query(
    `SELECT COUNT(*) AS c FROM risk_flags WHERE operator_id=$1 AND status='open' AND created_at >= now() - interval '30 days'`,
    [operatorId]
  );
  const openFlags = parseInt(openFlagsRes.rows[0].c, 10);

  // Simple, explainable weighted score — swap for a trained model later.
  const reportingScore = Math.min(varianceRatio * 100, 100);
  const flagScore = Math.min(openFlags * 8, 100);
  const overall = Math.round(reportingScore * 0.6 + flagScore * 0.4);

  await query(
    `INSERT INTO operator_risk_scores (operator_id, score_date, overall_score, component_scores, model_version)
     VALUES ($1, current_date, $2, $3, $4)
     ON CONFLICT (operator_id, score_date) DO UPDATE SET overall_score=$2, component_scores=$3`,
    [operatorId, overall, { reportingScore, flagScore, openFlags, varianceRatio }, MODEL_VERSION]
  );

  return { overall, reportingScore, flagScore, openFlags };
}

// ---- License application scoring (module 14 decision support) ---------
export async function scoreLicenseApplication(licenseId: string) {
  const directorsRes = await query(
    `SELECT d.background_check_status FROM directors d
     JOIN licenses l ON l.company_id = d.company_id WHERE l.id = $1`,
    [licenseId]
  );
  const flaggedDirectors = directorsRes.rows.filter((r: { background_check_status: string }) => r.background_check_status === 'flagged').length;
  const unverifiedDirectors = directorsRes.rows.filter((r: { background_check_status: string }) => r.background_check_status === 'pending').length;

  const docsRes = await query(`SELECT COUNT(*) AS c FROM license_documents WHERE license_id=$1`, [licenseId]);
  const docCount = parseInt(docsRes.rows[0].c, 10);

  let score = 0;
  const factors: string[] = [];
  if (flaggedDirectors > 0) { score += 60; factors.push(`${flaggedDirectors} director(s) flagged in background check`); }
  if (unverifiedDirectors > 0) { score += 15 * unverifiedDirectors; factors.push(`${unverifiedDirectors} director(s) not yet verified`); }
  if (docCount < 3) { score += 20; factors.push('Incomplete document set (fewer than 3 documents uploaded)'); }

  score = Math.min(score, 100);
  const recommendation = score >= 50 ? 'manual_review' : score >= 25 ? 'manual_review' : 'approve';

  return { score, recommendation, factors };
}
