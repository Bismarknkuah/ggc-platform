import { Router, Response } from 'express';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';
import { bindSignatureToAction } from '../../utils/qrcode';

const router = Router();

// ---- Scheduling ------------------------------------------------------
router.post('/inspections', authenticate, requirePermission('enforcement.schedule'), async (req: AuthedRequest, res: Response) => {
  const { operatorId, branchId, inspectorId, scheduledAt, checklistTemplateId } = req.body;
  const result = await query(
    `INSERT INTO inspections (operator_id, branch_id, inspector_id, scheduled_at, checklist_template_id)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [operatorId, branchId, inspectorId, scheduledAt, checklistTemplateId || null]
  );
  res.status(201).json(result.rows[0]);
});

router.get('/inspections/mine', authenticate, requirePermission('enforcement.inspect'), async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM inspections WHERE inspector_id=$1 ORDER BY scheduled_at`, [req.user!.id]);
  res.json(result.rows);
});

// ---- Mobile inspector workflow (module 8) -----------------------------
// Designed for offline-first mobile clients: the app queues these calls
// locally and POSTs a batch with `syncedAt` once connectivity returns.
router.post('/inspections/:id/checklist', authenticate, requirePermission('enforcement.inspect'), async (req: AuthedRequest, res: Response) => {
  const { items } = req.body as { items: { itemText: string; result: string; notes?: string; photoUrls?: string[] }[] };
  const inserted = [];
  for (const item of items) {
    const r = await query(
      `INSERT INTO inspection_checklist_items (inspection_id, item_text, result, notes, photo_urls)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.id, item.itemText, item.result, item.notes || null, item.photoUrls || []]
    );
    inserted.push(r.rows[0]);
  }
  res.status(201).json(inserted);
});

router.post('/inspections/:id/complete', authenticate, requirePermission('enforcement.inspect'), async (req: AuthedRequest, res: Response) => {
  const { gpsLat, gpsLng, syncedAt } = req.body;
  const result = await query(
    `UPDATE inspections SET status='completed', completed_at=now(), gps_lat=$1, gps_lng=$2, synced_at=$3
     WHERE id=$4 RETURNING *`,
    [gpsLat, gpsLng, syncedAt || new Date().toISOString(), req.params.id]
  );
  await recordAuditEvent({ actorUserId: req.user!.id, action: 'inspection.complete', entityType: 'inspection', entityId: req.params.id, payload: { gpsLat, gpsLng } });
  res.json(result.rows[0]);
});

// ---- Violations & notices with captured digital signature -------------
router.post('/inspections/:id/violations', authenticate, requirePermission('enforcement.inspect'), async (req: AuthedRequest, res: Response) => {
  const { operatorId, violationCode, description, finePesewas, signatureImageBase64 } = req.body;

  const signatureHash = signatureImageBase64
    ? bindSignatureToAction({
        signatureImageBase64, actorUserId: req.user!.id, action: 'violation.notice',
        entityId: req.params.id, timestamp: new Date().toISOString(),
      })
    : null;

  const result = await query(
    `INSERT INTO violations (inspection_id, operator_id, violation_code, description, fine_pesewas, notice_issued, notice_signature)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.params.id, operatorId, violationCode, description, finePesewas || null, !!signatureImageBase64, signatureHash]
  );
  await recordAuditEvent({ actorUserId: req.user!.id, action: 'violation.issue', entityType: 'violation', entityId: result.rows[0].id, payload: { violationCode, finePesewas } });
  res.status(201).json(result.rows[0]);
});

router.get('/violations', authenticate, requirePermission('enforcement.view', 'enforcement.schedule'), async (req: AuthedRequest, res: Response) => {
  const { status } = req.query;
  const result = status
    ? await query(`SELECT * FROM violations WHERE status=$1 ORDER BY created_at DESC`, [status])
    : await query(`SELECT * FROM violations ORDER BY created_at DESC LIMIT 200`);
  res.json(result.rows);
});

export default router;
