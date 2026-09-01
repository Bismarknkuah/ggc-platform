import { Router, Response } from 'express';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import { query } from '../../config/db';
import { recordAuditEvent } from '../../utils/auditLog';
import { rateLimit } from 'express-rate-limit';
import { authenticate, AuthedRequest } from '../../middleware/auth';

const router = Router();

// Brute-force protection on login — tighter than general API limits.
router.use('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }));

router.post('/login', async (req, res) => {
  const { email, password, totpCode } = req.body;
  const userRes = await query(`SELECT * FROM users WHERE email=$1 AND is_active=true`, [email]);
  const user = userRes.rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const validPassword = await argon2.verify(user.password_hash, password);
  if (!validPassword) {
    await recordAuditEvent({ actorUserId: user.id, action: 'auth.login_failed', entityType: 'user', entityId: user.id, payload: {} });
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  // Commission staff, inspectors, and operator admins are required to have
  // MFA enabled, this is a national regulator, password-only auth for
  // roles that can approve licenses or issue fines is not acceptable.
  // Seeded demo accounts (is_demo=true, see database/seed.sql) are the
  // one explicit, visible exception, so the platform can be demonstrated
  // with one click per role without setting up TOTP apps for each.
  const mfaRequiredTypes = ['commission_staff', 'inspector', 'operator_user'];
  if (mfaRequiredTypes.includes(user.user_type) && !user.is_demo) {
    if (!user.mfa_enabled) {
      return res.status(403).json({ error: 'MFA setup required before login', mfaSetupRequired: true, userId: user.id });
    }
    if (!totpCode || !authenticator.verify({ token: totpCode, secret: decryptSecret(user.mfa_secret_enc) })) {
      return res.status(401).json({ error: 'Invalid or missing MFA code' });
    }
  }

  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET as string, { expiresIn: '8h' });
  await query(`UPDATE users SET last_login_at=now() WHERE id=$1`, [user.id]);
  await recordAuditEvent({ actorUserId: user.id, action: 'auth.login_success', entityType: 'user', entityId: user.id, payload: {} });

  res.json({ token, expiresIn: 28800 });
});

router.post('/mfa/setup', async (req, res) => {
  const { userId } = req.body;
  const secret = authenticator.generateSecret();
  // In production: encrypt `secret` at rest (KMS-backed envelope encryption)
  // before storing, rather than storing plaintext as this stub does.
  await query(`UPDATE users SET mfa_secret_enc=$1 WHERE id=$2`, [secret, userId]);
  const otpauthUrl = authenticator.keyuri('user', 'Ghana Gaming Commission Platform', secret);
  res.json({ otpauthUrl, secret });
});

router.post('/mfa/confirm', async (req, res) => {
  const { userId, totpCode } = req.body;
  const userRes = await query(`SELECT mfa_secret_enc FROM users WHERE id=$1`, [userId]);
  const secret = userRes.rows[0]?.mfa_secret_enc;
  if (!secret || !authenticator.verify({ token: totpCode, secret })) {
    return res.status(400).json({ error: 'Invalid code' });
  }
  await query(`UPDATE users SET mfa_enabled=true WHERE id=$1`, [userId]);
  res.json({ message: 'MFA enabled' });
});

/**
 * Returns the logged-in user's identity, roles, and permissions — the
 * frontend needs this right after login to decide which portal to route
 * to and which UI elements to show/hide. Reuses the same DB-hydrated
 * lookup as the authenticate() middleware itself, so it's always
 * consistent with what the middleware would actually enforce.
 */
router.get('/me', authenticate, async (req: AuthedRequest, res: Response) => {
  const userRes = await query(`SELECT email, full_name FROM users WHERE id=$1`, [req.user!.id]);
  res.json({
    id: req.user!.id,
    userType: req.user!.userType,
    email: userRes.rows[0]?.email || null,
    fullName: userRes.rows[0]?.full_name || null,
    operatorId: req.user!.operatorId,
    roles: req.user!.roles,
    permissions: req.user!.permissions,
  });
});

function decryptSecret(enc: string) {
  // Placeholder — wire to real KMS decryption in production.
  return enc;
}

/**
 * Returns the logged-in user's own profile: id, type, roles/permissions
 * (already hydrated by the authenticate middleware), and — critically for
 * the Operator Portal — their operatorId if they're an operator_user.
 * Without this, the frontend has a valid token but no way to know *whose*
 * operator data to fetch.
 */
router.get('/me', authenticate, async (req: AuthedRequest, res: Response) => {
  const userRes = await query(
    `SELECT id, user_type, email, full_name, operator_id FROM users WHERE id=$1`,
    [req.user!.id]
  );
  const user = userRes.rows[0];
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({
    id: user.id,
    userType: user.user_type,
    email: user.email,
    fullName: user.full_name,
    operatorId: user.operator_id,
    roles: req.user!.roles,
    permissions: req.user!.permissions,
  });
});

export default router;
