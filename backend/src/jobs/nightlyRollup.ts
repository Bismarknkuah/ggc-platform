import 'dotenv/config';
import { query, pool } from '../config/db';
import { computeOperatorRiskScore } from '../modules/ai/riskScoring';

/**
 * Runs once daily (schedule via cron / Kubernetes CronJob / AWS EventBridge).
 * 1. Rolls up yesterday's raw gaming_transactions into daily_operator_summary
 *    (module 3 → module 7 intelligence center feed).
 * 2. Recomputes each operator's AI risk score (module 4/14).
 * 3. Expires self-exclusions / cooling-off periods that have lapsed (module 5).
 *
 * Exported separately from the script's own process/pool lifecycle below
 * so tests can call it directly against a real database without also
 * killing the shared connection pool or the test process itself, the
 * same split used for the Express app in app.ts vs index.ts.
 */
export async function runNightlyRollup() {
  console.log('Starting nightly rollup job...');

  await query(`
    INSERT INTO daily_operator_summary
      (operator_id, summary_date, total_bets_pesewas, total_payouts_pesewas, gross_gaming_revenue_pesewas, txn_count)
    SELECT
      operator_id,
      occurred_at::date,
      SUM(stake_pesewas) FILTER (WHERE txn_type='bet'),
      SUM(payout_pesewas) FILTER (WHERE txn_type='payout'),
      SUM(stake_pesewas) FILTER (WHERE txn_type='bet') - SUM(payout_pesewas) FILTER (WHERE txn_type='payout'),
      COUNT(*)
    FROM gaming_transactions
    WHERE occurred_at::date = current_date - 1
    GROUP BY operator_id, occurred_at::date
    ON CONFLICT (operator_id, summary_date) DO UPDATE SET
      total_bets_pesewas = EXCLUDED.total_bets_pesewas,
      total_payouts_pesewas = EXCLUDED.total_payouts_pesewas,
      gross_gaming_revenue_pesewas = EXCLUDED.gross_gaming_revenue_pesewas,
      txn_count = EXCLUDED.txn_count;
  `);
  console.log('Daily summaries rolled up.');

  const operators = await query(`SELECT id FROM operators WHERE status = 'active'`);
  for (const op of operators.rows) {
    await computeOperatorRiskScore(op.id);
  }
  console.log(`Risk scores recomputed for ${operators.rows.length} operators.`);

  await query(`UPDATE self_exclusions SET status='expired' WHERE status='active' AND end_date IS NOT NULL AND end_date < current_date`);

  console.log('Nightly rollup job complete.');
}

// Only run as a standalone script (npm run job:nightly-rollup / cron), not
// when imported by a test.
if (require.main === module) {
  runNightlyRollup()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Nightly rollup job failed', err);
      process.exit(1);
    });
}
