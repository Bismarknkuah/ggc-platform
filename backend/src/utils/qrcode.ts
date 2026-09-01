import QRCode from 'qrcode';
import crypto from 'crypto';

const SIGNING_SECRET = process.env.LICENSE_SIGNING_SECRET || 'CHANGE_ME_IN_PRODUCTION';

/**
 * Builds the payload embedded in a printed license's QR code and its
 * HMAC signature. Anyone (public portal, mobile inspector app) scanning
 * the code can hit /public/verify/:licenseNumber and the server
 * recomputes this signature to confirm the certificate hasn't been
 * forged or altered, without needing the private key on the client.
 */
export function buildLicenseVerificationPayload(license: {
  licenseNumber: string;
  companyName: string;
  category: string;
  issueDate: string;
  expiryDate: string;
}) {
  const canonical = `${license.licenseNumber}|${license.companyName}|${license.category}|${license.issueDate}|${license.expiryDate}`;
  const signature = crypto.createHmac('sha256', SIGNING_SECRET).update(canonical).digest('hex');
  return { canonical, signature };
}

export function verifyLicenseSignature(canonical: string, signature: string): boolean {
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(canonical).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

export async function generateLicenseQrDataUrl(verifyUrl: string): Promise<string> {
  return QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'H', margin: 1, width: 300 });
}

/**
 * Digital signature capture for inspectors / officers (module 1 & 8).
 * Client sends a base64 PNG of a hand-drawn signature captured on a
 * touchscreen; we hash it alongside actor + timestamp so it's bound
 * to that specific approval/notice and can't be replayed elsewhere.
 */
export function bindSignatureToAction(params: {
  signatureImageBase64: string;
  actorUserId: string;
  action: string;
  entityId: string;
  timestamp: string;
}) {
  const hash = crypto
    .createHash('sha256')
    .update(params.signatureImageBase64 + params.actorUserId + params.action + params.entityId + params.timestamp)
    .digest('hex');
  return hash;
}
