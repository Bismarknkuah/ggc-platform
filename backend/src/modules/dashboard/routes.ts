import { Router, Response } from 'express';
import { query } from '../../config/db';
import { authenticate, requirePermission, AuthedRequest } from '../../middleware/auth';

const router = Router();

/**
 * National Gaming Intelligence Center — module 7.
 * Role-scoped: CEO/Commissioners see everything; Finance sees revenue/tax
 * heavy panels; Compliance sees risk panels; enforced entirely through
 * `requirePermission`, with the SQL identical — permissions gate access,
 * not row content, keeping one source of truth for the numbers everyone sees.
 */
router.get('/intelligence-center', authenticate, requirePermission('dashboard.view_national'), async (_req: AuthedRequest, res: Response) => {
  const [today, revenue, operators, riskiest, complaints] = await Promise.all([
    query(`
      SELECT
        COALESCE(SUM(stake_pesewas) FILTER (WHERE txn_type='bet'), 0) AS total_bets_today_pesewas,
        COUNT(*) FILTER (WHERE txn_type='bet') AS bet_count_today
      FROM gaming_transactions WHERE occurred_at >= date_trunc('day', now())
    `),
    query(`
      SELECT COALESCE(SUM(gross_gaming_revenue_pesewas),0) AS ggr_mtd,
             COALESCE(SUM(tax_due_pesewas),0) AS tax_due_mtd,
             COALESCE(SUM(tax_paid_pesewas),0) AS tax_paid_mtd
      FROM daily_operator_summary WHERE summary_date >= date_trunc('month', current_date)
    `),
    query(`SELECT status, COUNT(*) FROM operators GROUP BY status`),
    query(`
      SELECT o.id, c.registered_name, rs.overall_score
      FROM operator_risk_scores rs
      JOIN operators o ON o.id = rs.operator_id
      JOIN companies c ON c.id = o.company_id
      WHERE rs.score_date = current_date - 1
      ORDER BY rs.overall_score DESC LIMIT 10
    `),
    query(`SELECT category, COUNT(*) FROM public_complaints WHERE created_at >= now() - interval '30 days' GROUP BY category`),
  ]);

  res.json({
    todayVolume: today.rows[0],
    revenueMonthToDate: revenue.rows[0],
    operatorsByStatus: operators.rows,
    topRiskOperators: riskiest.rows,
    complaintCategories30d: complaints.rows,
  });
});

// ---- Role-specific landing dashboards (module 13) ----------------------
router.get('/finance', authenticate, requirePermission('dashboard.finance'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT operator_id, SUM(tax_due_pesewas) AS tax_due, SUM(tax_paid_pesewas) AS tax_paid
    FROM daily_operator_summary WHERE summary_date >= date_trunc('month', current_date)
    GROUP BY operator_id ORDER BY tax_due DESC
  `);
  res.json(result.rows);
});

router.get('/compliance', authenticate, requirePermission('dashboard.compliance'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM risk_flags WHERE status='open' ORDER BY severity DESC, created_at DESC LIMIT 100`);
  res.json(result.rows);
});

router.get('/enforcement', authenticate, requirePermission('dashboard.enforcement'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`
    SELECT status, COUNT(*) FROM inspections WHERE scheduled_at >= now() - interval '30 days' GROUP BY status
  `);
  res.json(result.rows);
});

router.get('/audit', authenticate, requirePermission('dashboard.audit'), async (_req: AuthedRequest, res: Response) => {
  const result = await query(`SELECT * FROM audit_log ORDER BY id DESC LIMIT 200`);
  res.json(result.rows);
});

// ---- Citizen reports with attached evidence (module 6 / 10 crossover) ---
router.get('/public-reports', authenticate, requirePermission('enforcement.view', 'dashboard.compliance'), async (_req: AuthedRequest, res: Response) => {
  const [complaints, illegalReports] = await Promise.all([
    query(`SELECT id, category, description, status, created_at FROM public_complaints ORDER BY created_at DESC LIMIT 100`),
    query(`SELECT id, location_description, description, status, created_at FROM illegal_gaming_reports ORDER BY created_at DESC LIMIT 100`),
  ]);

  const allIds = [...complaints.rows.map((r) => r.id), ...illegalReports.rows.map((r) => r.id)];
  const evidence = allIds.length
    ? await query(`SELECT * FROM report_evidence_files WHERE report_id = ANY($1::uuid[])`, [allIds])
    : { rows: [] };

  const evidenceByReport: Record<string, any[]> = {};
  for (const e of evidence.rows) {
    (evidenceByReport[e.report_id] ||= []).push(e);
  }

  res.json({
    complaints: complaints.rows.map((r) => ({ ...r, evidence: evidenceByReport[r.id] || [] })),
    illegalGamingReports: illegalReports.rows.map((r) => ({ ...r, evidence: evidenceByReport[r.id] || [] })),
  });
});

export default router;
