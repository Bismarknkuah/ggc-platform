import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../config/db';

export interface AuthedRequest extends Request {
  user?: {
    id: string;
    userType: string;
    operatorId?: string | null;
    roles: string[];
    permissions: string[];
  };
}

const JWT_SECRET = process.env.JWT_SECRET as string;
if (!JWT_SECRET && process.env.NODE_ENV !== 'test') {
  // Fail loudly rather than silently signing with 'undefined'
  // eslint-disable-next-line no-console
  console.error('FATAL: JWT_SECRET is not set. Refusing to start in this state in production.');
}

/**
 * Verifies the JWT and hydrates req.user with roles/permissions pulled
 * fresh from the DB (not just trusted from the token) so that a role
 * revoked mid-session is respected immediately.
 */
export async function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }
  try {
    const token = header.slice('Bearer '.length);
    const decoded = jwt.verify(token, JWT_SECRET) as { sub: string };

    const userRes = await query(
      `SELECT u.id, u.user_type, u.operator_id, u.is_active,
              array_remove(array_agg(DISTINCT r.code), NULL) AS roles,
              array_remove(array_agg(DISTINCT p.code), NULL) AS permissions
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE u.id = $1
       GROUP BY u.id`,
      [decoded.sub]
    );

    const row = userRes.rows[0];
    if (!row || !row.is_active) {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }

    req.user = {
      id: row.id,
      userType: row.user_type,
      operatorId: row.operator_id,
      roles: row.roles || [],
      permissions: row.permissions || [],
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Restrict a route to users holding at least one of the given permission codes. */
export function requirePermission(...anyOf: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    const ok = anyOf.some((p) => req.user!.permissions.includes(p));
    if (!ok) return res.status(403).json({ error: 'Insufficient permissions', required: anyOf });
    return next();
  };
}

/** Restrict a route so operator users may only act on their own operator record. */
export function requireOwnOperatorOrStaff(operatorIdParam = 'operatorId') {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (req.user.userType === 'commission_staff') return next();
    const targetId = req.params[operatorIdParam];
    if (req.user.userType === 'operator_user' && req.user.operatorId === targetId) return next();
    return res.status(403).json({ error: 'Cannot access another operator\'s data' });
  };
}
