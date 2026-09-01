import { Router, Response } from 'express';
import argon2 from 'argon2';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';

const router = Router();

/**
 * Everything here requires admin.manage_users, held only by the
 * ICT_ADMIN role and CEO in the seed data. This is the "manage the
 * platform" surface: who can log in, and what they can do once they're
 * in, distinct from the operational dashboards everyone else uses.
 */
router.use(authenticate, requirePermission('admin.manage_users'));

// ---- Users ---------------------------------------------------------------
router.get('/users', async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT u.id, u.user_type, u.email, u.full_name, u.is_active, u.is_demo,
           u.mfa_enabled, u.operator_id, u.last_login_at, u.created_at,
           array_remove(array_agg(DISTINCT r.code), NULL) AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    WHERE u.deleted_at IS NULL
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `);
  res.json(result.rows);
});

router.post('/users', async (req: AuthedRequest, res: Response) => {
  const { userType, email, password, fullName, roleCodes, operatorId } = req.body as {
    userType: string; email: string; password: string; fullName: string; roleCodes: string[]; operatorId?: string;
  };

  if (!['commission_staff', 'operator_user', 'inspector'].includes(userType)) {
    return res.status(400).json({ error: 'Invalid user type' });
  }
  if (userType === 'operator_user' && !operatorId) {
    return res.status(400).json({ error: 'operatorId is required for operator_user accounts' });
  }

  const passwordHash = await argon2.hash(password);
  const userRes = await query(
    `INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, operator_id)
     VALUES ($1,$2,$3,$4,true,false,$5) RETURNING id, email, user_type, full_name`,
    [userType, email, passwordHash, fullName, operatorId || null]
  );
  const user = userRes.rows[0];

  if (roleCodes?.length) {
    const roleRows = await query(`SELECT id, code FROM roles WHERE code = ANY($1)`, [roleCodes]);
    for (const role of roleRows.rows) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [user.id, role.id]);
    }
  }

  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'admin.user_create', entityType: 'user', entityId: user.id,
    payload: { email, userType, roleCodes },
  });

  res.status(201).json(user);
});

router.patch('/users/:id', async (req: AuthedRequest, res: Response) => {
  const { isActive, roleCodes } = req.body as { isActive?: boolean; roleCodes?: string[] };

  if (typeof isActive === 'boolean') {
    if (req.params.id === req.user!.id && !isActive) {
      return res.status(400).json({ error: 'Cannot deactivate your own account' });
    }
    await query(`UPDATE users SET is_active=$1, updated_at=now() WHERE id=$2`, [isActive, req.params.id]);
  }

  if (roleCodes) {
    await query(`DELETE FROM user_roles WHERE user_id=$1`, [req.params.id]);
    const roleRows = await query(`SELECT id FROM roles WHERE code = ANY($1)`, [roleCodes]);
    for (const role of roleRows.rows) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [req.params.id, role.id]);
    }
  }

  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'admin.user_update', entityType: 'user', entityId: req.params.id,
    payload: { isActive, roleCodes },
  });

  const result = await query(`SELECT id, email, is_active FROM users WHERE id=$1`, [req.params.id]);
  res.json(result.rows[0]);
});

// ---- Roles (read-only catalogue, used to populate the role picker) -------
router.get('/roles', async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT r.id, r.code, r.name, array_remove(array_agg(DISTINCT p.code), NULL) AS permissions
    FROM roles r
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    GROUP BY r.id
    ORDER BY r.name
  `);
  res.json(result.rows);
});

// ---- System health snapshot, a quick "is everything actually wired up" check ----
router.get('/system-check', async (_req: AuthedRequest, res: Response) => {
  const [users, operators, licenses, auditEntries, chainCheck] = await Promise.all([
    query(`SELECT count(*)::int AS c FROM users WHERE is_active = true`),
    query(`SELECT count(*)::int AS c FROM operators WHERE status = 'active'`),
    query(`SELECT count(*)::int AS c FROM licenses WHERE status IN ('active','approved')`),
    query(`SELECT count(*)::int AS c FROM audit_log`),
    query(`SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1`),
  ]);
  res.json({
    activeUsers: users.rows[0].c,
    activeOperators: operators.rows[0].c,
    activeLicenses: licenses.rows[0].c,
    auditLogEntries: auditEntries.rows[0].c,
    auditChainHead: chainCheck.rows[0]?.entry_hash || null,
    checkedAt: new Date().toISOString(),
  });
});

export default router;
