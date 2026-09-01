import { Router, Response } from 'express';
import { query } from '../../config/db';
import { authenticate, requirePermission, requireOwnOperatorOrStaff, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';

const router = Router();

// ---- Branch management --------------------------------------------
router.post('/:operatorId/branches', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const { branchName, region, district, gpsLat, gpsLng, address } = req.body;
  const result = await query(
    `INSERT INTO operator_branches (operator_id, branch_name, region, district, gps_lat, gps_lng, address)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.params.operatorId, branchName, region, district, gpsLat, gpsLng, address]
  );
  res.status(201).json(result.rows[0]);
});

router.get('/:operatorId/branches', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM operator_branches WHERE operator_id=$1 ORDER BY branch_name`, [req.params.operatorId]);
  res.json(result.rows);
});

// ---- Report submission ------------------------------------------------
router.post('/:operatorId/reports', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const { reportType, periodStart, periodEnd, payload, fileUrl } = req.body;
  const result = await query(
    `INSERT INTO operator_reports (operator_id, report_type, period_start, period_end, payload, file_url, submitted_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.params.operatorId, reportType, periodStart, periodEnd, payload, fileUrl, req.user!.id]
  );
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'operator.report_submit', entityType: 'operator_report',
    entityId: result.rows[0].id, payload: { reportType, periodStart, periodEnd },
  });
  res.status(201).json(result.rows[0]);
});

// ---- Fee payments -------------------------------------------------------
router.get('/:operatorId/fees', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM operator_fees WHERE operator_id=$1 ORDER BY due_date DESC`, [req.params.operatorId]);
  res.json(result.rows);
});

router.post('/:operatorId/fees/:feeId/pay', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const { paymentRef } = req.body; // reference returned by mobile money / payment gateway webhook
  const result = await query(
    `UPDATE operator_fees SET status='paid', paid_at=now(), payment_ref=$1 WHERE id=$2 AND operator_id=$3 RETURNING *`,
    [paymentRef, req.params.feeId, req.params.operatorId]
  );
  await recordAuditEvent({
    actorUserId: req.user!.id, action: 'fee.paid', entityType: 'operator_fee', entityId: req.params.feeId, payload: { paymentRef },
  });
  res.json(result.rows[0]);
});

// ---- Incident reporting --------------------------------------------------
router.post('/:operatorId/incidents', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const { branchId, category, description, severity } = req.body;
  const result = await query(
    `INSERT INTO incidents (operator_id, branch_id, category, description, severity, reported_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.params.operatorId, branchId, category, description, severity, req.user!.id]
  );
  res.status(201).json(result.rows[0]);
});

// ---- View own inspections & respond to compliance findings ---------------
router.get('/:operatorId/inspections', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM inspections WHERE operator_id=$1 ORDER BY scheduled_at DESC`, [req.params.operatorId]);
  res.json(result.rows);
});

router.post('/:operatorId/violations/:violationId/respond', authenticate, requireOwnOperatorOrStaff(), async (req: AuthedRequest, res: Response) => {
  const { responseNotes } = req.body;
  const result = await query(
    `UPDATE violations SET status='appealed', description = description || E'\n\n[Operator response]: ' || $1
     WHERE id=$2 AND operator_id=$3 RETURNING *`,
    [responseNotes, req.params.violationId, req.params.operatorId]
  );
  res.json(result.rows[0]);
});

// ---- Commission-side operator administration ---------------------------
router.post('/:operatorId/suspend', authenticate, requirePermission('operator.suspend'), async (req: AuthedRequest, res: Response) => {
  const { reason } = req.body;
  const result = await query(`UPDATE operators SET status='suspended' WHERE id=$1 RETURNING *`, [req.params.operatorId]);
  await recordAuditEvent({ actorUserId: req.user!.id, action: 'operator.suspend', entityType: 'operator', entityId: req.params.operatorId, payload: { reason } });
  res.json(result.rows[0]);
});

export default router;
