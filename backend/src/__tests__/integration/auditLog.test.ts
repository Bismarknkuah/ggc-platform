import { pool } from '../../config/db';
import { recordAuditEvent, verifyChain } from '../../utils/auditLog';

// Requires a real Postgres reachable at process.env.DATABASE_URL with the
// schema loaded — exactly what .github/workflows/ci-cd.yml sets up before
// running `npm test`. Skipped automatically if no DB is configured, so this
// file doesn't fail a plain `npm test` run on a laptop with no DB running.
const hasDb = !!process.env.DATABASE_URL;
const maybeDescribe = hasDb ? describe : describe.skip;

maybeDescribe('audit log hash chain (module 15)', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('chains each new entry to the previous entry_hash', async () => {
    const hash1 = await recordAuditEvent({
      actorUserId: null,
      action: 'test.chain_step_1',
      entityType: 'test_entity',
      entityId: null,
      payload: { step: 1 },
    });
    const hash2 = await recordAuditEvent({
      actorUserId: null,
      action: 'test.chain_step_2',
      entityType: 'test_entity',
      entityId: null,
      payload: { step: 2 },
    });
    expect(hash1).not.toEqual(hash2);
    expect(hash1).toHaveLength(64); // sha256 hex
  });

  it('verifies as valid when nothing has been tampered with', async () => {
    await recordAuditEvent({
      actorUserId: null,
      action: 'test.chain_step_3',
      entityType: 'test_entity',
      entityId: null,
      payload: { step: 3 },
    });
    const result = await verifyChain();
    expect(result.valid).toBe(true);
  });

  it('detects tampering if a historical row is altered directly in the DB', async () => {
    await recordAuditEvent({
      actorUserId: null,
      action: 'test.chain_step_4',
      entityType: 'test_entity',
      entityId: null,
      payload: { original: true },
    });

    // Simulate someone editing the database directly, bypassing the app —
    // exactly the scenario this hash chain exists to catch.
    await pool.query(
      `UPDATE audit_log SET payload = '{"tampered": true}'::jsonb
       WHERE action = 'test.chain_step_4'`
    );

    const result = await verifyChain();
    expect(result.valid).toBe(false);
    expect(result.brokenAtId).toBeDefined();
  });
});
