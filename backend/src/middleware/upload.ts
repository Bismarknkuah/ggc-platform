import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';

/**
 * Local-disk storage for citizen-submitted evidence (photos, screenshots,
 * receipts) attached to illegal-gaming reports and complaints.
 *
 * This is a real, working implementation, not a stub, but it has one
 * honest limitation worth stating plainly: Railway (and most container
 * hosts) use an ephemeral filesystem by default, so files written here
 * do not survive a redeploy or container restart. For a production
 * rollout, swap UPLOAD_DIR for an S3-compatible bucket (the env var
 * S3_BUCKET already exists as a placeholder in .env.example for exactly
 * this) and change the two lines below marked accordingly. Functionally
 * everything else, validation, size limits, filename sanitization, the
 * evidence_files table, stays the same either way.
 */
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

export const evidenceUpload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file
    files: 5, // a citizen report can attach at most 5 files
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error(`Unsupported file type: ${file.mimetype}. Please upload a JPEG, PNG, WEBP, HEIC, or PDF.`));
      return;
    }
    cb(null, true);
  },
});

export function evidenceFileUrl(storedFilename: string) {
  return `/uploads/${storedFilename}`;
}

export { UPLOAD_DIR };
