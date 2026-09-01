import jwt from 'jsonwebtoken';
import { query } from '../../config/db';

/**
 * Creates a real user + role + permission set in the test database and
 * returns a signed JWT for it — exercises the actual authenticate()
 * middleware path (DB-hydrated permissions) rather than mocking auth away,
 * since a mocked auth layer wouldn't have caught real bugs in that middleware.
 */
export async function createTestUser(permissionCodes: string[]) {
  const userRes = await query(
    `INSERT INTO users (user_type, email, full_name, is_active, mfa_enabled)
     VALUES ('commission_staff', $1, 'Test User', true, true) RETURNING id`,
    [`test-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`]
  );
  const userId = userRes.rows[0].id;

  const roleRes = await query(
    `INSERT INTO roles (code, name) VALUES ($1, 'Test Role') RETURNING id`,
    [`TEST_ROLE_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`]
  );
  const roleId = roleRes.rows[0].id;

  for (const code of permissionCodes) {
    const permRes = await query(
      `INSERT INTO permissions (code) VALUES ($1)
       ON CONFLICT (code) DO UPDATE SET code=EXCLUDED.code RETURNING id`,
      [code]
    );
    await query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2)`, [roleId, permRes.rows[0].id]);
  }

  await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)`, [userId, roleId]);

  const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
  return { userId, roleId, token };
}

export async function cleanupTestUser(userId: string, roleId: string) {
  // Deliberately NOT a hard delete of the user: the audit_log foreign key
  // correctly refuses to let you delete a user who has taken an audited
  // action (approved a license, etc.) — erasing that user would silently
  // orphan or falsify the audit trail. That's correct production behavior,
  // not a bug, so tests deactivate instead of fighting it.
  await query(`UPDATE users SET is_active=false WHERE id=$1`, [userId]);
  await query(`DELETE FROM user_roles WHERE user_id=$1`, [userId]);
  await query(`DELETE FROM role_permissions WHERE role_id=$1`, [roleId]);
  await query(`DELETE FROM roles WHERE id=$1`, [roleId]);
}
