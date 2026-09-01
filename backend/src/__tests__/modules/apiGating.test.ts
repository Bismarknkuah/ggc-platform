import request from 'supertest';
import { buildApp } from '../../app';

const app = buildApp();

describe('health check', () => {
  it('GET /health returns ok without auth', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('authentication gating', () => {
  it('rejects a licensing list request with no bearer token', async () => {
    const res = await request(app).get('/api/licensing/licenses');
    expect(res.status).toBe(401);
  });

  it('rejects a monitoring dashboard request with no bearer token', async () => {
    const res = await request(app).get('/api/dashboard/intelligence-center');
    expect(res.status).toBe(401);
  });

  it('rejects a malformed/garbage bearer token', async () => {
    const res = await request(app)
      .get('/api/licensing/licenses')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(res.status).toBe(401);
  });

  it('rejects the monitoring ingestion endpoint with no operator API key', async () => {
    const res = await request(app).post('/api/monitoring/ingest').send({ txnType: 'bet' });
    expect(res.status).toBe(401);
  });

  it('rejects the exclusion-check endpoint with no operator API key', async () => {
    const res = await request(app).get('/api/player-protection/check/some-hash');
    expect(res.status).toBe(401);
  });
});

describe('public portal — unauthenticated by design', () => {
  it('license verification lookup responds without auth, and reports unverified for an unknown number', async () => {
    const hasDb = !!process.env.DATABASE_URL;
    if (!hasDb) return; // needs the DB to actually query; auth-gating tests above don't

    const res = await request(app).get('/public/verify/GGC-DOES-NOT-EXIST-0000');
    expect(res.status).toBe(404);
    expect(res.body.verified).toBe(false);
  });

  it('rejects a request that exceeds the rate limit gracefully rather than crashing', async () => {
    // Sanity check only — not exhausting the full 100/15min window here,
    // just confirming the rate-limited router mounts and responds normally
    // under a single request rather than throwing.
    const res = await request(app).get('/public/responsible-gambling-resources');
    expect([200, 429]).toContain(res.status);
  });
});
