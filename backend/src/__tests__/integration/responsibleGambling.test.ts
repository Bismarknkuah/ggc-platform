import { pool, query } from '../../config/db';
import { evaluatePlayerBehavior } from '../../modules/ai/responsibleGambling';

const hasDb = !!process.env.DATABASE_URL;
const maybeDescribe = hasDb ? describe : describe.skip;

maybeDescribe('responsible gambling AI — auto-intervention (module 11)', () => {
  const nationalIdHash = `test-rg-player-${Date.now()}`;
  let playerId: string;

  beforeAll(async () => {
    const playerRes = await query(
      `INSERT INTO players (national_id_hash) VALUES ($1) RETURNING id`,
      [nationalIdHash]
    );
    playerId = playerRes.rows[0].id;
  });

  afterAll(async () => {
    await query(`DELETE FROM cooling_off_periods WHERE player_id=$1`, [playerId]);
    await query(`DELETE FROM responsible_gambling_flags WHERE player_ref_hash=$1`, [nationalIdHash]);
    await query(`DELETE FROM player_daily_activity WHERE player_ref_hash=$1`, [nationalIdHash]);
    await query(`DELETE FROM players WHERE id=$1`, [playerId]);
    await pool.end();
  });

  it('does not flag ordinary daily activity', async () => {
    const day = '2026-07-28';
    await query(
      `INSERT INTO player_daily_activity
        (player_ref_hash, activity_date, total_stake_pesewas, total_payout_pesewas, net_loss_pesewas,
         deposit_count, deposit_total_pesewas, session_count, longest_session_minutes, distinct_operators)
       VALUES ($1,$2,5000,3000,2000,1,5000,1,25,1)`,
      [nationalIdHash, day]
    );
    const flags = await evaluatePlayerBehavior(nationalIdHash, day);
    expect(flags.length).toBe(0);
  });

  it('flags excessive_loss and automatically creates a 24h cooling-off period when the day crosses the threshold', async () => {
    const day = '2026-07-29';
    await query(
      `INSERT INTO player_daily_activity
        (player_ref_hash, activity_date, total_stake_pesewas, total_payout_pesewas, net_loss_pesewas,
         deposit_count, deposit_total_pesewas, session_count, longest_session_minutes, distinct_operators)
       VALUES ($1,$2, 7000000, 1000000, 6000000, 3, 500000, 2, 45, 1)`, // ₵60,000 net loss — over the ₵50,000 threshold
      [nationalIdHash, day]
    );

    const flags = await evaluatePlayerBehavior(nationalIdHash, day);
    expect(flags.some((f) => f.flagType === 'excessive_loss')).toBe(true);

    const flagRes = await query(
      `SELECT * FROM responsible_gambling_flags WHERE player_ref_hash=$1 AND flag_type='excessive_loss'`,
      [nationalIdHash]
    );
    const excessiveLossFlag = flagRes.rows[0];
    expect(excessiveLossFlag).toBeDefined();
    expect(excessiveLossFlag.status).toBe('actioned');
    expect(excessiveLossFlag.recommended_action).toBe('cooling_off_24h');

    const coolingOffRes = await query(
      `SELECT * FROM cooling_off_periods WHERE player_id=$1 AND initiated_by='system_ai' ORDER BY start_at DESC LIMIT 1`,
      [playerId]
    );
    expect(coolingOffRes.rows.length).toBe(1);
    expect(coolingOffRes.rows[0].source_flag_id).toBe(excessiveLossFlag.id);
  });

  it('does NOT auto-action a medium-severity flag (continuous_play) — it should wait for compliance review', async () => {
    const day = '2026-07-30';
    await query(
      `INSERT INTO player_daily_activity
        (player_ref_hash, activity_date, total_stake_pesewas, total_payout_pesewas, net_loss_pesewas,
         deposit_count, deposit_total_pesewas, session_count, longest_session_minutes, distinct_operators)
       VALUES ($1,$2, 3000, 2000, 1000, 1, 3000, 1, 240, 1)`, // 4-hour session, small stakes/loss
      [nationalIdHash, day]
    );
    const flags = await evaluatePlayerBehavior(nationalIdHash, day);
    expect(flags.some((f) => f.flagType === 'continuous_play')).toBe(true);

    const flagRes = await query(
      `SELECT * FROM responsible_gambling_flags WHERE player_ref_hash=$1 AND flag_type='continuous_play'`,
      [nationalIdHash]
    );
    expect(flagRes.rows[0].status).toBe('open'); // left for a human, not auto-actioned
  });
});
