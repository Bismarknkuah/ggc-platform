import { buildLicenseVerificationPayload, verifyLicenseSignature } from '../../utils/qrcode';

describe('license QR signature', () => {
  const sampleLicense = {
    licenseNumber: 'GGC-CAS-2026-4417',
    companyName: 'Golden Coast Gaming Ltd',
    category: 'casino',
    issueDate: '2026-03-14',
    expiryDate: '2027-03-14',
  };

  it('produces a deterministic signature for the same license data', () => {
    const a = buildLicenseVerificationPayload(sampleLicense);
    const b = buildLicenseVerificationPayload(sampleLicense);
    expect(a.signature).toEqual(b.signature);
  });

  it('verifies a signature it just generated', () => {
    const { canonical, signature } = buildLicenseVerificationPayload(sampleLicense);
    expect(verifyLicenseSignature(canonical, signature)).toBe(true);
  });

  it('rejects a signature if any field is tampered with (e.g. forged expiry date)', () => {
    const { canonical, signature } = buildLicenseVerificationPayload(sampleLicense);
    const tamperedCanonical = canonical.replace('2027-03-14', '2030-03-14');
    expect(verifyLicenseSignature(tamperedCanonical, signature)).toBe(false);
  });

  it('rejects a signature from a different license entirely', () => {
    const licenseA = buildLicenseVerificationPayload(sampleLicense);
    const licenseB = buildLicenseVerificationPayload({ ...sampleLicense, licenseNumber: 'GGC-SPT-2026-9999' });
    expect(verifyLicenseSignature(licenseA.canonical, licenseB.signature)).toBe(false);
  });

  it('produces different signatures for different license numbers', () => {
    const a = buildLicenseVerificationPayload(sampleLicense);
    const b = buildLicenseVerificationPayload({ ...sampleLicense, licenseNumber: 'GGC-SPT-2026-0001' });
    expect(a.signature).not.toEqual(b.signature);
  });
});

describe('bindSignatureToAction (inspector digital signature capture)', () => {
  it('binds the same signature image to different actions with different hashes', () => {
    // Guards against replaying one captured signature image against an
    // unrelated violation notice — the hash must depend on the action context.
    const { bindSignatureToAction } = require('../../utils/qrcode');
    const base = {
      signatureImageBase64: 'data:image/png;base64,AAAA',
      actorUserId: 'inspector-1',
      timestamp: '2026-07-29T10:00:00Z',
    };
    const hashA = bindSignatureToAction({ ...base, action: 'violation.notice', entityId: 'insp-1' });
    const hashB = bindSignatureToAction({ ...base, action: 'violation.notice', entityId: 'insp-2' });
    expect(hashA).not.toEqual(hashB);
  });
});
