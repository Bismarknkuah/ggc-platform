import { pool, query } from '../../config/db';
import { evaluateTransactionForRisk } from '../../modules/ai/riskScoring';

const hasDb = !!process.env.DATABASE_URL;
const maybeDescribe = hasDb ? describe : describe.skip;

maybeDescribe('AI compliance engine — transaction risk detection (module 4)', () => {
  let operatorId: string;
  let companyId: string;

  beforeAll(async () => {
    const company = await query(
      `INSERT INTO companies (registered_name, rgd_registration_no, tin)
       VALUES ('Test Operator Ltd', 'TEST-RGD-001', 'TEST-TIN-001') RETURNING id`
    );
    companyId = company.rows[0].id;
    const operator = await query(
      `INSERT INTO operators (company_id, operator_code, category, status)
       VALUES ($1, 'TESTOP001', 'casino', 'active') RETURNING id`,
      [companyId]
    );
    operatorId = operator.rows[0].id;
  });

  afterAll(async () => {
    await query(`DELETE FROM risk_flags WHERE operator_id = $1`, [operatorId]);
    await query(`DELETE FROM gaming_transactions WHERE operator_id = $1`, [operatorId]);
    await query(`DELETE FROM operators WHERE id = $1`, [operatorId]);
    await query(`DELETE FROM companies WHERE id = $1`, [companyId]);
    await pool.end();
  });

  it('flags a payout wildly out of proportion to the stake as unusual_payout', async () => {
    const txn = await query(
      `INSERT INTO gaming_transactions (operator_id, txn_type, game_type, player_ref_hash, stake_pesewas, payout_pesewas, channel, occurred_at)
       VALUES ($1,'payout','slot','player-hash-1', 100, 500000, 'retail', now()) RETURNING id`,
      [operatorId]
    );
    const flags = await evaluateTransactionForRisk(operatorId, txn.rows[0].id, {
      stakePesewas: 100,
      payoutPesewas: 500000, // 5000x the stake
      txnType: 'payout',
      playerRefHash: 'player-hash-1',
    });
    expect(flags.some((f) => f.flagType === 'unusual_payout')).toBe(true);
  });

  it('does not flag a normal, proportionate payout', async () => {
    const flags = await evaluateTransactionForRisk(operatorId, 'irrelevant-id', {
      stakePesewas: 1000,
      payoutPesewas: 3000, // 3x stake — an ordinary win
      txnType: 'payout',
      playerRefHash: 'player-hash-2',
    });
    expect(flags.some((f) => f.flagType === 'unusual_payout')).toBe(false);
  });

  it('flags multiple_accounts when one device is used by many distinct players in 24h', async () => {
    const sharedDevice = 'device-shared-001';
    for (let i = 0; i < 7; i++) {
      await query(
        `INSERT INTO gaming_transactions (operator_id, txn_type, game_type, player_ref_hash, stake_pesewas, device_id, occurred_at)
         VALUES ($1,'bet','slot',$2, 500, $3, now())`,
        [operatorId, `player-hash-device-${i}`, sharedDevice]
      );
    }
    const flags = await evaluateTransactionForRisk(operatorId, 'irrelevant-id', {
      stakePesewas: 500,
      txnType: 'bet',
      playerRefHash: 'player-hash-device-7',
      deviceId: sharedDevice,
    });
    expect(flags.some((f) => f.flagType === 'multiple_accounts')).toBe(true);
  });
});
