import { Router, Response } from 'express';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';
import { recordAuditEvent } from '../../utils/auditLog';

const router = Router();

/**
 * Integration seam for banks, Mobile Money providers, Ghana Revenue
 * Authority, and the Financial Intelligence Centre (FIC). Real connections
 * here require formal data-sharing agreements and each institution's own
 * API/SFTP specification — this module defines the Commission-side data
 * model and workflow so those integrations are additive, not architectural.
 */

// ---- Suspicious Transaction Reports (filed with FIC) --------------------
router.post('/str', authenticate, requirePermission('finintel.file_str'), async (req: AuthedRequest, res: Response) => {
  const { operatorId, relatedTxnIds, narrative } = req.body;
  const result = await query(
    `INSERT INTO suspicious_transaction_reports (operator_id, related_txn_ids, narrative, filed_by)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [operatorId, relatedTxnIds, narrative, req.user!.id]
  );
  await recordAuditEvent({ actorUserId: req.user!.id, action: 'str.file', entityType: 'str', entityId: result.rows[0].id, payload: { operatorId } });
  res.status(201).json(result.rows[0]);
});

router.post('/str/:id/mark-filed-with-fic', authenticate, requirePermission('finintel.file_str'), async (req: AuthedRequest, res: Response) => {
  const { ficReference } = req.body;
  const result = await query(
    `UPDATE suspicious_transaction_reports SET filed_with_fic=true, fic_reference=$1 WHERE id=$2 RETURNING *`,
    [ficReference, req.params.id]
  );
  res.json(result.rows[0]);
});

// ---- Tax reconciliation against Ghana Revenue Authority ------------------
router.post('/tax-reconciliations/:operatorId/compute', authenticate, requirePermission('finintel.reconcile'), async (req: AuthedRequest, res: Response) => {
  const { periodStart, periodEnd, ggrReportedPesewas } = req.body;

  const calc = await query(
    `SELECT COALESCE(SUM(stake_pesewas - payout_pesewas),0) AS calculated_ggr
     FROM gaming_transactions WHERE operator_id=$1 AND occurred_at::date BETWEEN $2 AND $3`,
    [req.params.operatorId, periodStart, periodEnd]
  );
  const calculatedGgr = Number(calc.rows[0].calculated_ggr);
  const variance = calculatedGgr - Number(ggrReportedPesewas);

  const result = await query(
    `INSERT INTO tax_reconciliations (operator_id, period_start, period_end, ggr_reported_pesewas, ggr_calculated_pesewas, variance_pesewas, gra_sync_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.params.operatorId, periodStart, periodEnd, ggrReportedPesewas, calculatedGgr, variance,
     Math.abs(variance) > 0 ? 'discrepancy' : 'synced']
  );
  res.status(201).json(result.rows[0]);
});

router.get('/tax-reconciliations/:operatorId', authenticate, requirePermission('finintel.reconcile', 'dashboard.finance'), async (req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM tax_reconciliations WHERE operator_id=$1 ORDER BY period_end DESC`, [req.params.operatorId]);
  res.json(result.rows);
});

export default router;
