-- =====================================================================
-- MIGRATION 003, Seed permissions & role → permission mapping
-- =====================================================================
-- Without this migration, `role_permissions` is empty in a fresh database
-- and every requirePermission() check in the API fails for every user,
-- including the CEO, the system is unusable until this runs. Run this
-- after schema.sql and 002_responsible_gambling.sql.
--
-- Mapping below is a reasonable operational default, not a governance
-- decision, the Commission's actual delegation of authority (who can
-- approve a license vs. who can only review one) should be confirmed
-- with legal/HR and adjusted here before go-live. Treat this as the
-- starting point, not the final word.

INSERT INTO permissions (code, description) VALUES
  ('license.apply',              'Submit new license applications and renewals'),
  ('license.manage',             'Manage license applications: upload documents, edit drafts'),
  ('license.review',             'Review submitted applications, run AI pre-screening, verify directors'),
  ('license.approve',            'Approve or reject a license application (issues the license number)'),
  ('operator.suspend',           'Suspend a licensed operator'),
  ('monitoring.view',            'View real-time gaming transaction monitoring and live figures'),
  ('player_protection.view',     'View the national self-exclusion registry and responsible-gambling flag queue'),
  ('player_protection.manage',   'Action responsible-gambling flags (recommend cooling-off, referrals)'),
  ('enforcement.schedule',       'Schedule inspections and assign inspectors'),
  ('enforcement.inspect',        'Carry out inspections via the mobile inspector app'),
  ('enforcement.view',           'View inspection and violation records'),
  ('finintel.file_str',          'File Suspicious Transaction Reports'),
  ('finintel.reconcile',         'Run tax reconciliation against Ghana Revenue Authority figures'),
  ('dashboard.view_national',    'View the National Gaming Intelligence Center'),
  ('dashboard.finance',          'View the Finance executive dashboard'),
  ('dashboard.compliance',       'View the Compliance executive dashboard'),
  ('dashboard.enforcement',      'View the Enforcement executive dashboard'),
  ('dashboard.audit',            'View the Audit trail dashboard'),
  ('admin.manage_users',         'Create, deactivate, and assign roles to platform users')
ON CONFLICT (code) DO NOTHING;

-- ---- Role → permission mapping -----------------------------------------

-- CEO & Commissioners: full read visibility across every dashboard, plus
-- final approval/suspension authority as the top of the escalation chain.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code IN ('CEO', 'COMMISSIONER')
  AND p.code IN ('license.approve','operator.suspend','monitoring.view',
                 'dashboard.view_national','dashboard.finance','dashboard.compliance',
                 'dashboard.enforcement','dashboard.audit','player_protection.view',
                 'admin.manage_users')
ON CONFLICT DO NOTHING;

-- Directors: departmental oversight, review + escalate, schedule enforcement,
-- suspend operators, broad read access.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'DIRECTOR'
  AND p.code IN ('license.review','license.approve','operator.suspend','enforcement.schedule',
                 'monitoring.view','player_protection.view','dashboard.view_national')
ON CONFLICT DO NOTHING;

-- Licensing Officers: the day-to-day licensing workflow, but NOT final
-- approval, that requires Director sign-off per the mapping above.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'LICENSING_OFFICER'
  AND p.code IN ('license.apply','license.manage','license.review')
ON CONFLICT DO NOTHING;

-- Compliance Analysts: the AI compliance engine + responsible gambling
-- review queue + financial intelligence filing is their core workspace.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'COMPLIANCE_ANALYST'
  AND p.code IN ('license.review','monitoring.view','player_protection.view','player_protection.manage',
                 'finintel.file_str','finintel.reconcile','enforcement.schedule',
                 'dashboard.compliance')
ON CONFLICT DO NOTHING;

-- Inspectors: field work only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'INSPECTOR'
  AND p.code IN ('enforcement.inspect','enforcement.view')
ON CONFLICT DO NOTHING;

-- Finance: tax reconciliation and the finance dashboard.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'FINANCE'
  AND p.code IN ('finintel.reconcile','finintel.file_str','monitoring.view','dashboard.finance')
ON CONFLICT DO NOTHING;

-- Audit: read-only visibility into the tamper-evident audit trail.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'AUDIT'
  AND p.code IN ('dashboard.audit','monitoring.view','enforcement.view')
ON CONFLICT DO NOTHING;

-- ICT Admin: platform user administration (creating accounts, deactivating
-- them, assigning roles) is this role's actual job; monitoring/audit access
-- supports day-to-day troubleshooting. Infra-level access (DB, cluster,
-- secrets) is handled outside this app's permission system entirely.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.code = 'ICT_ADMIN'
  AND p.code IN ('admin.manage_users','monitoring.view','dashboard.audit')
ON CONFLICT DO NOTHING;

-- OPERATOR_ADMIN, OPERATOR_STAFF, PUBLIC intentionally receive no rows here:
-- operator routes are gated by requireOwnOperatorOrStaff() (identity-based,
-- not permission-based) and public routes are unauthenticated by design.
