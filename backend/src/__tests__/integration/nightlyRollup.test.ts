import { pool, query } from '../../config/db';
import { runNightlyRollup } from '../../jobs/nightlyRollup';

const hasDb = !!process.env.DATABASE_URL;
const maybeDescribe = hasDb ? describe : describe.skip;

maybeDescribe('nightly rollup job (module 3 -> module 7)', () => {
  let operatorId: string;
  let companyId: string;

  beforeAll(async () => {
    const company = await query(
      `INSERT INTO companies (registered_name, rgd_registration_no, tin)
       VALUES ('Rollup Test Ltd', 'TEST-RGD-ROLLUP', 'TEST-TIN-ROLLUP') RETURNING id`
    );
    companyId = company.rows[0].id;
    const operator = await query(
      `INSERT INTO operators (company_id, operator_code, category, status)
       VALUES ($1, 'ROLLUPTEST001', 'sportsbook', 'active') RETURNING id`,
      [companyId]
    );
    operatorId = operator.rows[0].id;

    // Insert transactions dated exactly "yesterday" relative to the DB server,
    // the same way real operator activity would land.
    await query(
      `INSERT INTO gaming_transactions (operator_id, txn_type, game_type, player_ref_hash, stake_pesewas, payout_pesewas, channel, occurred_at)
       VALUES
        ($1, 'bet', 'sportsbook', 'rollup-test-player', 20000, 0, 'online', (current_date - 1) + time '10:00'),
        ($1, 'payout', 'sportsbook', 'rollup-test-player', 0, 5000, 'online', (current_date - 1) + time '10:05')`,
      [operatorId]
    );
  });

  afterAll(async () => {
    await query(`DELETE FROM daily_operator_summary WHERE operator_id = $1`, [operatorId]);
    await query(`DELETE FROM operator_risk_scores WHERE operator_id = $1`, [operatorId]);
    await query(`DELETE FROM gaming_transactions WHERE operator_id = $1`, [operatorId]);
    await query(`DELETE FROM operators WHERE id = $1`, [operatorId]);
    await query(`DELETE FROM companies WHERE id = $1`, [companyId]);
    await pool.end();
  });

  it('stores the daily summary under yesterday\'s actual date, not two days back', async () => {
    // This is the exact bug found by running the job manually: the query
    // used to subtract a day twice (once in the WHERE filter, again in the
    // SELECT), landing every summary one day earlier than the real activity.
    await runNightlyRollup();

    const result = await query(
      `SELECT summary_date, total_bets_pesewas, total_payouts_pesewas, gross_gaming_revenue_pesewas
       FROM daily_operator_summary WHERE operator_id = $1`,
      [operatorId]
    );
    expect(result.rows.length).toBe(1);

    const expectedDate = await query(`SELECT (current_date - 1) AS d`);
    const expected = expectedDate.rows[0].d.toISOString().slice(0, 10);
    const stored = new Date(result.rows[0].summary_date).toISOString().slice(0, 10);
    expect(stored).toBe(expected);

    expect(Number(result.rows[0].total_bets_pesewas)).toBe(20000);
    expect(Number(result.rows[0].total_payouts_pesewas)).toBe(5000);
    expect(Number(result.rows[0].gross_gaming_revenue_pesewas)).toBe(15000);
  });

  it('recomputes a risk score for the operator as part of the same run', async () => {
    const result = await query(
      `SELECT overall_score FROM operator_risk_scores WHERE operator_id = $1 ORDER BY score_date DESC LIMIT 1`,
      [operatorId]
    );
    expect(result.rows.length).toBe(1);
    expect(typeof result.rows[0].overall_score).toBe('number');
  });
});
