import { Router } from 'express';
import { query } from '../../config/db';
import { rateLimit } from 'express-rate-limit';
import { evidenceUpload, evidenceFileUrl } from '../../middleware/upload';

const router = Router();

// Public endpoints face the open internet, always rate-limited.
const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
router.use(publicLimiter);

/** Saves multer's parsed files against a report row. Shared by both report types below. */
async function saveEvidenceFiles(reportType: 'illegal_gaming_report' | 'public_complaint', reportId: string, files: Express.Multer.File[]) {
  for (const file of files) {
    await query(
      `INSERT INTO report_evidence_files (report_type, report_id, original_filename, stored_filename, mime_type, size_bytes, file_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [reportType, reportId, file.originalname, file.filename, file.mimetype, file.size, evidenceFileUrl(file.filename)]
    );
  }
}

// ---- License / operator verification (what a QR scan resolves to) -----
router.get('/verify/:licenseNumber', async (req, res) => {
  const result = await query(
    `SELECT l.license_number, l.category, l.status, l.issue_date, l.expiry_date, c.registered_name, c.trading_name
     FROM licenses l JOIN companies c ON c.id = l.company_id
     WHERE l.license_number = $1`,
    [req.params.licenseNumber]
  );
  if (!result.rows[0]) return res.status(404).json({ verified: false, message: 'No license found with this number.' });

  const l = result.rows[0];
  const isCurrentlyValid = ['approved', 'active'].includes(l.status) && new Date(l.expiry_date) >= new Date();
  res.json({ verified: isCurrentlyValid, license: l });
});

router.get('/blacklist', async (_req, res) => {
  const result = await query(
    `SELECT o.id, c.registered_name, l.category, l.status
     FROM operators o JOIN companies c ON c.id = o.company_id JOIN licenses l ON l.id = o.license_id
     WHERE o.status = 'blacklisted'`
  );
  res.json(result.rows);
});

// ---- Complaints & illegal gaming reports, both accept evidence uploads --
router.post('/complaints', evidenceUpload.array('evidence', 5), async (req, res) => {
  const { complainantContactHash, operatorId, category, description } = req.body;
  const result = await query(
    `INSERT INTO public_complaints (complainant_contact_hash, operator_id, category, description)
     VALUES ($1,$2,$3,$4) RETURNING id, status, created_at`,
    [complainantContactHash || null, operatorId || null, category, description]
  );
  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length) await saveEvidenceFiles('public_complaint', result.rows[0].id, files);
  res.status(201).json({ ...result.rows[0], evidenceFilesReceived: files.length });
});

router.post('/illegal-gaming-reports', evidenceUpload.array('evidence', 5), async (req, res) => {
  const { locationDescription, gpsLat, gpsLng, description, reporterContactHash } = req.body;
  const result = await query(
    `INSERT INTO illegal_gaming_reports (location_description, gps_lat, gps_lng, description, reporter_contact_hash)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, status, created_at`,
    [locationDescription, gpsLat || null, gpsLng || null, description, reporterContactHash || null]
  );
  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length) await saveEvidenceFiles('illegal_gaming_report', result.rows[0].id, files);
  res.status(201).json({ ...result.rows[0], evidenceFilesReceived: files.length });
});

// ---- Responsible gambling resources (static reference info) ------------
router.get('/responsible-gambling-resources', async (_req, res) => {
  res.json({
    helpline: 'National Addiction Helpline (configure real number with GGC)',
    selfExclusionInfo: 'Visit any licensed operator or submit via /api/player-protection/self-exclusions to exclude yourself nationally.',
    tips: [
      'Set a budget before you play and stop when you reach it.',
      'Never chase losses.',
      'Gambling should be entertainment, not a way to make money.',
    ],
  });
});

export default router;
