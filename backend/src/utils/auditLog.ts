import crypto from 'crypto';
import { query } from '../config/db';

/**
 * Append-only, hash-chained audit log — a lightweight, self-hosted
 * alternative to a full blockchain that still gives tamper-evidence:
 * each entry's hash depends on the previous entry's hash, so altering
 * any historical row breaks the chain and is instantly detectable by
 * verifyChain(). For a fully decentralized/public-verifiable trail,
 * periodically anchor the latest entry_hash to a public chain
 * (e.g. as a timestamped transaction) — hook left in anchorToPublicChain().
 */

/**
 * Postgres's JSONB column type re-orders object keys internally (it's a
 * binary, canonicalized storage format, not the original text) — so
 * naively calling JSON.stringify() on a payload retrieved from the DB
 * can produce a different string than JSON.stringify() on the same
 * object at insert time, for any payload with more than one key. That
 * mismatch silently breaks hash verification for real audit entries
 * (a license approval with several fields), even though single-key test
 * payloads happen not to expose it. This canonical stringifier sorts
 * object keys recursively so the same logical payload always serializes
 * identically, regardless of how Postgres chose to store it.
 */
export function canonicalStringify(value: any): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`);
  return `{${entries.join(',')}}`;
}

export async function recordAuditEvent(params: {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payload: Record<string, any>;
}) {
  const { actorUserId, action, entityType, entityId, payload } = params;

  const prevRes = await query(
    `SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1`
  );
  const prevHash = prevRes.rows[0]?.entry_hash || '0'.repeat(64); // genesis

  const createdAt = new Date().toISOString();
  const entryHash = crypto
    .createHash('sha256')
    .update(prevHash + action + entityType + (entityId || '') + canonicalStringify(payload) + createdAt)
    .digest('hex');

  await query(
    `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, payload, prev_hash, entry_hash, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [actorUserId, action, entityType, entityId, payload, prevHash, entryHash, createdAt]
  );

  return entryHash;
}

/** Walks the full chain and confirms no entry has been tampered with. */
export async function verifyChain(): Promise<{ valid: boolean; brokenAtId?: number }> {
  const res = await query(
    `SELECT id, actor_user_id, action, entity_type, entity_id, payload, prev_hash, entry_hash, created_at
     FROM audit_log ORDER BY id ASC`
  );

  let expectedPrev = '0'.repeat(64);
  for (const row of res.rows) {
    const recomputed = crypto
      .createHash('sha256')
      .update(
        expectedPrev +
          row.action +
          row.entity_type +
          (row.entity_id || '') +
          canonicalStringify(row.payload) +
          new Date(row.created_at).toISOString()
      )
      .digest('hex');
    if (recomputed !== row.entry_hash || row.prev_hash !== expectedPrev) {
      return { valid: false, brokenAtId: row.id };
    }
    expectedPrev = row.entry_hash;
  }
  return { valid: true };
}

/** Placeholder for anchoring periodic checkpoints to a public blockchain for external auditability. */
export async function anchorToPublicChain(_entryHash: string) {
  // Intentionally left as an integration point — wire up to e.g. an
  // Ethereum L2 / Hyperledger client once the Commission selects a provider.
  return;
}
