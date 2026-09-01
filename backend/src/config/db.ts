import { Pool, types } from 'pg';

// node-postgres returns NUMERIC/DECIMAL columns as strings by default, to
// avoid silent float-precision loss on values like currency. Our schema
// uses NUMERIC only for scores/percentages (ai_risk_score, confidence,
// overall_score) where float precision is fine and callers expect a
// number — not for money, which is always BIGINT pesewas. Without this,
// `ai_risk_score` comes back as "0.00" (a string) and breaks frontend
// arithmetic silently. Money fields are unaffected since they're BIGINT.
types.setTypeParser(types.builtins.NUMERIC, (val: string) => parseFloat(val));

// Single shared connection pool. In production, point this at a
// managed Postgres (e.g. RDS/Cloud SQL) with SSL enforced and
// read-replicas for the heavy analytics/dashboard queries.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: parseInt(process.env.PG_POOL_MAX || '20', 10),
  idleTimeoutMillis: 30000,
});

pool.on('error', (err: Error) => {
  // eslint-disable-next-line no-console
  console.error('Unexpected error on idle Postgres client', err);
});

export async function query<T = any>(text: string, params?: any[]) {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  if (duration > 500) {
    // eslint-disable-next-line no-console
    console.warn(`Slow query (${duration}ms): ${text.slice(0, 120)}`);
  }
  return res;
}
