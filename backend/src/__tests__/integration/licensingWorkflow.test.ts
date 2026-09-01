import request from 'supertest';
import { buildApp } from '../../app';
import { pool, query } from '../../config/db';
import { createTestUser, cleanupTestUser } from '../helpers/testAuth';

const hasDb = !!process.env.DATABASE_URL;
const maybeDescribe = hasDb ? describe : describe.skip;

const app = buildApp();

maybeDescribe('licensing approval workflow — end to end (module 1)', () => {
  let officer: { userId: string; roleId: string; token: string };
  let approver: { userId: string; roleId: string; token: string };
  let companyId: string;
  let licenseId: string;

  beforeAll(async () => {
    officer = await createTestUser(['license.apply', 'license.manage', 'license.review']);
    approver = await createTestUser(['license.approve']);
  });

  afterAll(async () => {
    if (licenseId) await query(`DELETE FROM licenses WHERE id=$1`, [licenseId]);
    if (companyId) {
      await query(`DELETE FROM directors WHERE company_id=$1`, [companyId]);
      await query(`DELETE FROM companies WHERE id=$1`, [companyId]);
    }
    await cleanupTestUser(officer.userId, officer.roleId);
    await cleanupTestUser(approver.userId, approver.roleId);
    await pool.end();
  });

  it('registers a company', async () => {
    const res = await request(app)
      .post('/api/licensing/companies')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({
        registeredName: 'E2E Test Gaming Ltd',
        rgdRegistrationNo: `RGD-E2E-${Date.now()}`,
        tin: `TIN-E2E-${Date.now()}`,
        incorporationDate: '2020-01-01',
        registeredAddress: '1 Test Street, Accra',
      });
    expect(res.status).toBe(201);
    expect(res.body.registered_name).toBe('E2E Test Gaming Ltd');
    companyId = res.body.id;
  });

  it('rejects company registration from a user without license.apply/manage permission', async () => {
    const noPerms = await createTestUser(['some.unrelated.permission']);
    const res = await request(app)
      .post('/api/licensing/companies')
      .set('Authorization', `Bearer ${noPerms.token}`)
      .send({ registeredName: 'Should Fail Ltd', rgdRegistrationNo: 'X', tin: 'Y', incorporationDate: '2020-01-01', registeredAddress: 'Z' });
    expect(res.status).toBe(403);
    await cleanupTestUser(noPerms.userId, noPerms.roleId);
  });

  it('adds and verifies a director', async () => {
    const addRes = await request(app)
      .post(`/api/licensing/companies/${companyId}/directors`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ fullName: 'Test Director', nationalIdHash: 'hash-of-test-director-id', nationality: 'Ghanaian', dateOfBirth: '1980-05-01' });
    expect(addRes.status).toBe(201);
    const directorId = addRes.body.id;

    const verifyRes = await request(app)
      .post(`/api/licensing/directors/${directorId}/verify`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ verificationSource: 'manual', backgroundCheckStatus: 'clear', notes: 'No adverse findings in test' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.is_verified).toBe(true);
  });

  it('creates a license application and submits it', async () => {
    const createRes = await request(app)
      .post('/api/licensing/licenses')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ companyId, category: 'casino', annualFeePesewas: 4_500_000 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('draft');
    licenseId = createRes.body.id;

    const submitRes = await request(app)
      .post(`/api/licensing/licenses/${licenseId}/submit`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send();
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.status).toBe('submitted');
  });

  it('runs the AI pre-screen, which recommends approval for a clean, fully-verified application', async () => {
    // Upload one document so the "incomplete document set" heuristic doesn't fire.
    await request(app)
      .post(`/api/licensing/licenses/${licenseId}/documents`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ docType: 'certificate_of_incorporation', fileUrl: 's3://test/doc1.pdf', fileHash: 'testhash1' });
    await request(app)
      .post(`/api/licensing/licenses/${licenseId}/documents`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ docType: 'tax_clearance', fileUrl: 's3://test/doc2.pdf', fileHash: 'testhash2' });
    await request(app)
      .post(`/api/licensing/licenses/${licenseId}/documents`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ docType: 'aml_policy', fileUrl: 's3://test/doc3.pdf', fileHash: 'testhash3' });

    const res = await request(app)
      .post(`/api/licensing/licenses/${licenseId}/ai-review`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send();
    expect(res.status).toBe(200);
    expect(res.body.ai_risk_score).toBeLessThan(25);
    expect(res.body.status).toBe('under_review');
  });

  it('approves the license and generates a verifiable license number', async () => {
    const res = await request(app)
      .post(`/api/licensing/licenses/${licenseId}/decision`)
      .set('Authorization', `Bearer ${approver.token}`)
      .send({ decision: 'approve', validityYears: 1 });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved');
    expect(res.body.license_number).toMatch(/^GGC-CAS-\d{4}-\d{4}$/);
  });

  it('rejects an approval attempt from a user without license.approve permission', async () => {
    const res = await request(app)
      .post(`/api/licensing/licenses/${licenseId}/decision`)
      .set('Authorization', `Bearer ${officer.token}`) // officer has review/manage, not approve
      .send({ decision: 'approve' });
    expect(res.status).toBe(403);
  });

  it('makes the approved license publicly verifiable', async () => {
    const licenseRes = await query(`SELECT license_number FROM licenses WHERE id=$1`, [licenseId]);
    const licenseNumber = licenseRes.rows[0].license_number;

    const res = await request(app).get(`/public/verify/${licenseNumber}`);
    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(res.body.license.registered_name).toBe('E2E Test Gaming Ltd');
  });
});
