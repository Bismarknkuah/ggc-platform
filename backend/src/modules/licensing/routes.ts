import { Router, Response } from 'express';
import { z } from 'zod';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';
import { buildLicenseVerificationPayload, generateLicenseQrDataUrl } from '../../utils/qrcode';
import { scoreLicenseApplication } from '../ai/riskScoring';

const router = Router();

// ---- 1. Company registration ----------------------------------------
const companySchema = z.object({
  registeredName: z.string().min(2),
  tradingName: z.string().optional(),
  rgdRegistrationNo: z.string().min(3),
  tin: z.string().min(3),
  incorporationDate: z.string(),
  registeredAddress: z.string(),
});

router.post('/companies', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const parsed = companySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const d = parsed.data;

  const result = await query(
    `INSERT INTO companies (registered_name, trading_name, rgd_registration_no, tin, incorporation_date, registered_address)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [d.registeredName, d.tradingName || null, d.rgdRegistrationNo, d.tin, d.incorporationDate, d.registeredAddress]
  );
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'company.register', entityType: 'company',
    entityId: result.rows[0].id, payload: d,
  });
  res.status(201).json(result.rows[0]);
});

// ---- Director verification -------------------------------------------
router.post('/companies/:companyId/directors', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const { fullName, nationalIdHash, nationality, dateOfBirth } = req.body;
  const result = await query(
    `INSERT INTO directors (company_id, full_name, national_id_hash, nationality, date_of_birth)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.params.companyId, fullName, nationalIdHash, nationality, dateOfBirth]
  );
  res.status(201).json(result.rows[0]);
});

/**
 * Director verification against external sources (National Identification
 * Authority, Interpol watchlists, court records). This endpoint is the
 * integration seam — plug in the real NIA/Interpol client here.
 */
router.post('/directors/:directorId/verify', authenticate, requirePermission('license.review'), async (req: AuthedRequest, res: Response) => {
  const { verificationSource, backgroundCheckStatus, notes } = req.body;
  const result = await query(
    `UPDATE directors SET is_verified = true, verification_source = $1, background_check_status = $2,
       verification_notes = $3, verified_at = now(), verified_by = $4
     WHERE id = $5 RETURNING *`,
    [verificationSource, backgroundCheckStatus, notes, req.user!.id, req.params.directorId]
  );
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'director.verify', entityType: 'director',
    entityId: req.params.directorId, payload: { backgroundCheckStatus },
  });
  res.json(result.rows[0]);
});

// ---- License application / submission --------------------------------
router.post('/licenses', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const { companyId, category, annualFeePesewas } = req.body;
  const result = await query(
    `INSERT INTO licenses (company_id, category, status, annual_fee_pesewas)
     VALUES ($1,$2,'draft',$3) RETURNING *`,
    [companyId, category, annualFeePesewas]
  );
  res.status(201).json(result.rows[0]);
});

router.post('/licenses/:id/submit', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const result = await query(
    `UPDATE licenses SET status='submitted', submitted_at=now(), updated_at=now() WHERE id=$1 RETURNING *`,
    [req.params.id]
  );
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'license.submit', entityType: 'license',
    entityId: req.params.id, payload: {},
  });
  res.json(result.rows[0]);
});

// ---- Document uploads (metadata; actual bytes go to object storage) --
router.post('/licenses/:id/documents', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const { docType, fileUrl, fileHash } = req.body;
  const result = await query(
    `INSERT INTO license_documents (license_id, doc_type, file_url, file_hash, uploaded_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.params.id, docType, fileUrl, fileHash, req.user!.id]
  );
  res.status(201).json(result.rows[0]);
});

// ---- AI-assisted review queue (module 4/14 hook) ----------------------
router.post('/licenses/:id/ai-review', authenticate, requirePermission('license.review'), async (req: AuthedRequest, res: Response) => {
  const licenseRes = await query(`SELECT * FROM licenses WHERE id = $1`, [req.params.id]);
  const license = licenseRes.rows[0];
  if (!license) return res.status(404).json({ error: 'License not found' });

  const { score, recommendation, factors } = await scoreLicenseApplication(license.id);

  const updated = await query(
    `UPDATE licenses SET ai_risk_score=$1, ai_recommendation=$2, status='under_review', updated_at=now()
     WHERE id=$3 RETURNING *`,
    [score, recommendation, req.params.id]
  );
  res.json({ ...updated.rows[0], factors });
});

// ---- License approval / rejection (human-in-the-loop decision) -------
router.post('/licenses/:id/decision', authenticate, requirePermission('license.approve'), async (req: AuthedRequest, res: Response) => {
  const { decision, rejectionReason, validityYears } = req.body as { decision: 'approve' | 'reject'; rejectionReason?: string; validityYears?: number };

  if (decision === 'reject') {
    const result = await query(
      `UPDATE licenses SET status='rejected', decision_at=now(), decided_by=$1, rejection_reason=$2, updated_at=now()
       WHERE id=$3 RETURNING *`,
      [req.user!.id, rejectionReason || null, req.params.id]
    );
    await recordAuditEvent({ actorUserId: req.user!.id, action: 'license.reject', entityType: 'license', entityId: req.params.id, payload: { rejectionReason } });
    return res.json(result.rows[0]);
  }

  const years = validityYears || 1;
  const licenseRowRes = await query(
    `SELECT l.category, c.registered_name FROM licenses l JOIN companies c ON c.id = l.company_id WHERE l.id=$1`,
    [req.params.id]
  );
  if (!licenseRowRes.rows[0]) return res.status(404).json({ error: 'License not found' });
  const { category, registered_name: companyName } = licenseRowRes.rows[0];
  const categoryCode = category?.toUpperCase()?.slice(0, 3) || 'GEN';
  const seq = Math.floor(Math.random() * 9000) + 1000; // production: use a dedicated sequence per category/year
  const licenseNumber = `GGC-${categoryCode}-${new Date().getFullYear()}-${seq}`;

  const result = await query(
    `UPDATE licenses SET status='approved', decision_at=now(), decided_by=$1,
       license_number=$2, issue_date=current_date, expiry_date = current_date + ($3 || ' years')::interval,
       updated_at=now()
     WHERE id=$4 RETURNING *`,
    [req.user!.id, licenseNumber, years, req.params.id]
  );

  const license = result.rows[0];
  const { canonical, signature } = buildLicenseVerificationPayload({
    licenseNumber: license.license_number,
    companyName, // the actual registered company name, joined above, not the raw UUID
    category: license.category,
    issueDate: license.issue_date,
    expiryDate: license.expiry_date,
  });
  await query(`UPDATE licenses SET qr_payload_hash=$1 WHERE id=$2`, [signature, license.id]);

  await recordAuditEvent({ actorUserId: req.user!.id, action: 'license.approve', entityType: 'license', entityId: req.params.id, payload: { licenseNumber } });
  res.json({ ...license, qr_payload_hash: signature });
});

// ---- License printing (QR-verifiable certificate) ---------------------
router.get('/licenses/:id/certificate-qr', authenticate, async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM licenses WHERE id=$1`, [req.params.id]);
  const license = result.rows[0];
  if (!license || license.status !== 'approved' && license.status !== 'active') {
    return res.status(400).json({ error: 'License not in an issuable state' });
  }
  const verifyUrl = `${process.env.PUBLIC_BASE_URL}/public/verify/${license.license_number}`;
  const qrDataUrl = await generateLicenseQrDataUrl(verifyUrl);
  res.json({ licenseNumber: license.license_number, qrDataUrl, verifyUrl });
});

// ---- Renewals ----------------------------------------------------------
router.post('/licenses/:id/renewals', authenticate, requirePermission('license.apply', 'license.manage'), async (req: AuthedRequest, res: Response) => {
  const result = await query(
    `INSERT INTO license_renewals (license_id, status) VALUES ($1,'submitted') RETURNING *`,
    [req.params.id]
  );
  await query(`UPDATE licenses SET status='renewal_pending', updated_at=now() WHERE id=$1`, [req.params.id]);
  res.status(201).json(result.rows[0]);
});

router.get('/licenses', authenticate, requirePermission('license.review', 'license.manage', 'license.approve'), async (req: AuthedRequest, res: Response) => {
  const { status } = req.query;
  const result = status
    ? await query(`SELECT * FROM licenses WHERE status=$1 ORDER BY created_at DESC LIMIT 200`, [status])
    : await query(`SELECT * FROM licenses ORDER BY created_at DESC LIMIT 200`);
  res.json(result.rows);
});

export default router;
