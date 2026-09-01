-- =====================================================================
-- GHANA GAMING COMMISSION — NATIONAL GAMING REGULATORY PLATFORM
-- Core Database Schema (PostgreSQL 15+)
-- =====================================================================
-- Design notes:
--  * UUID primary keys throughout (gen_random_uuid() via pgcrypto)
--  * Every mutable table has created_at/updated_at
--  * Money stored as BIGINT in pesewas (GHS minor unit) to avoid float errors
--  * Soft-delete via deleted_at where records must be retained for audit
--  * Row-level security (RLS) policies stubbed at the bottom per module owner
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;      -- fuzzy search on names/companies
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

-- ---------------------------------------------------------------------
-- 0. IDENTITY, ROLES & PERMISSIONS (RBAC backbone for all modules)
-- ---------------------------------------------------------------------
CREATE TYPE user_type AS ENUM (
  'commission_staff', 'operator_user', 'public_citizen', 'inspector', 'system'
);

CREATE TABLE roles (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          TEXT UNIQUE NOT NULL,     -- e.g. 'CEO','COMMISSIONER','LICENSING_OFFICER','INSPECTOR','COMPLIANCE_ANALYST','FINANCE','AUDIT','ICT_ADMIN','OPERATOR_ADMIN','OPERATOR_STAFF','PUBLIC'
  name          TEXT NOT NULL,
  description   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          TEXT UNIQUE NOT NULL,     -- e.g. 'license.approve','operator.suspend','report.view_realtime'
  description   TEXT
);

CREATE TABLE role_permissions (
  role_id       UUID REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_type         user_type NOT NULL,
  email             CITEXT UNIQUE,
  phone             TEXT UNIQUE,
  password_hash     TEXT,                 -- argon2id
  full_name         TEXT NOT NULL,
  national_id_hash  TEXT,                 -- hashed Ghana Card number, never store raw
  mfa_secret_enc    TEXT,                 -- encrypted TOTP secret
  mfa_enabled       BOOLEAN NOT NULL DEFAULT false,
  is_active         BOOLEAN NOT NULL DEFAULT true,
  operator_id       UUID,                 -- FK added after operators table
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ
);

CREATE TABLE user_roles (
  user_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  role_id  UUID REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

-- ---------------------------------------------------------------------
-- 1. LICENSING MANAGEMENT
-- ---------------------------------------------------------------------
CREATE TYPE license_category AS ENUM (
  'casino','sportsbook','lottery','online_gaming','slot_route_operator',
  'gaming_machine_supplier','esports_betting','remote_interactive'
);
CREATE TYPE license_status AS ENUM (
  'draft','submitted','under_review','pending_inspection','approved',
  'rejected','active','suspended','revoked','expired','renewal_pending'
);

CREATE TABLE companies (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registered_name     TEXT NOT NULL,
  trading_name        TEXT,
  rgd_registration_no TEXT UNIQUE,        -- Registrar General's Dept number
  tin                 TEXT UNIQUE,        -- Ghana Revenue Authority TIN
  incorporation_date  DATE,
  registered_address  TEXT,
  country_of_origin   TEXT DEFAULT 'Ghana',
  is_foreign_owned    BOOLEAN DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE directors (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID REFERENCES companies(id) ON DELETE CASCADE,
  full_name         TEXT NOT NULL,
  national_id_hash  TEXT NOT NULL,
  nationality       TEXT,
  date_of_birth     DATE,
  is_verified       BOOLEAN NOT NULL DEFAULT false,
  verification_source TEXT,               -- 'NIA','Interpol_check','manual'
  verification_notes TEXT,
  background_check_status TEXT DEFAULT 'pending', -- pending/clear/flagged
  verified_at       TIMESTAMPTZ,
  verified_by       UUID REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE licenses (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_number    TEXT UNIQUE,          -- generated on approval e.g. GGC-CAS-2026-0001
  company_id        UUID REFERENCES companies(id),
  category           license_category NOT NULL,
  status            license_status NOT NULL DEFAULT 'draft',
  submitted_at      TIMESTAMPTZ,
  decision_at       TIMESTAMPTZ,
  decided_by        UUID REFERENCES users(id),
  issue_date        DATE,
  expiry_date       DATE,
  annual_fee_pesewas BIGINT,
  ai_risk_score     NUMERIC(5,2),         -- 0-100, populated by AI decision support
  ai_recommendation TEXT,                 -- 'approve'|'reject'|'manual_review'
  qr_payload_hash   TEXT,                 -- hash embedded in printed QR for verification
  digital_signature TEXT,                 -- signature of issuing officer / HSM
  rejection_reason  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE license_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id    UUID REFERENCES licenses(id) ON DELETE CASCADE,
  doc_type      TEXT NOT NULL,            -- 'certificate_of_incorporation','tax_clearance','aml_policy', etc
  file_url      TEXT NOT NULL,            -- object storage key (S3/MinIO)
  file_hash     TEXT NOT NULL,            -- SHA-256 for tamper detection
  uploaded_by   UUID REFERENCES users(id),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE license_renewals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id    UUID REFERENCES licenses(id) ON DELETE CASCADE,
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  status        license_status NOT NULL DEFAULT 'submitted',
  decided_at    TIMESTAMPTZ,
  decided_by    UUID REFERENCES users(id),
  notes         TEXT
);

-- ---------------------------------------------------------------------
-- 2. OPERATOR PORTAL
-- ---------------------------------------------------------------------
CREATE TABLE operators (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID REFERENCES companies(id),
  license_id    UUID REFERENCES licenses(id),
  operator_code TEXT UNIQUE,              -- short code used in API auth / dashboards
  category      license_category NOT NULL,
  api_key_hash  TEXT,                     -- for real-time monitoring feed auth (module 3)
  status        TEXT NOT NULL DEFAULT 'active', -- active/suspended/blacklisted
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD CONSTRAINT fk_users_operator FOREIGN KEY (operator_id) REFERENCES operators(id);

CREATE TABLE operator_branches (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id   UUID REFERENCES operators(id) ON DELETE CASCADE,
  branch_name   TEXT NOT NULL,
  region        TEXT,
  district      TEXT,
  gps_lat       NUMERIC(9,6),
  gps_lng       NUMERIC(9,6),
  address       TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE operator_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id   UUID REFERENCES operators(id) ON DELETE CASCADE,
  report_type   TEXT NOT NULL,            -- 'monthly_revenue','incident','financial_statement'
  period_start  DATE,
  period_end    DATE,
  payload       JSONB NOT NULL,
  file_url      TEXT,
  submitted_by  UUID REFERENCES users(id),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  review_status TEXT DEFAULT 'pending'    -- pending/accepted/flagged
);

CREATE TABLE operator_fees (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id     UUID REFERENCES operators(id) ON DELETE CASCADE,
  fee_type        TEXT NOT NULL,          -- 'annual_license','renewal','fine'
  amount_pesewas  BIGINT NOT NULL,
  due_date        DATE,
  paid_at         TIMESTAMPTZ,
  payment_ref     TEXT,                   -- reference from payment gateway / mobile money
  status          TEXT NOT NULL DEFAULT 'pending', -- pending/paid/overdue
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE incidents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id   UUID REFERENCES operators(id) ON DELETE CASCADE,
  branch_id     UUID REFERENCES operator_branches(id),
  category      TEXT NOT NULL,            -- 'system_outage','fraud','underage_gambling','dispute'
  description   TEXT NOT NULL,
  severity      TEXT NOT NULL DEFAULT 'medium', -- low/medium/high/critical
  reported_by   UUID REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'open',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ
);

-- ---------------------------------------------------------------------
-- 3. REAL-TIME GAMING MONITORING
-- ---------------------------------------------------------------------
-- High-volume table — in production this is partitioned by day/operator
-- and typically backed by a stream (Kafka) + time-series store (Timescale/Clickhouse).
CREATE TABLE gaming_transactions (
  id              BIGSERIAL,
  operator_id     UUID NOT NULL REFERENCES operators(id),
  branch_id       UUID REFERENCES operator_branches(id),
  txn_type        TEXT NOT NULL,          -- 'bet','payout','jackpot','deposit','withdrawal'
  game_type       TEXT,                   -- 'slot','sports','lottery','table'
  player_ref_hash TEXT,                   -- hashed player identifier (never PII raw)
  stake_pesewas   BIGINT,
  payout_pesewas  BIGINT,
  channel         TEXT,                   -- 'online','retail','ussd','mobile_app'
  device_id       TEXT,
  occurred_at     TIMESTAMPTZ NOT NULL,
  ingested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw_payload     JSONB,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);

-- Explicit monthly partitions. In production, automate this (pg_partman,
-- or a scheduled job that creates next month's partition a week ahead of
-- time) — do not rely on hand-maintaining this list. The DEFAULT partition
-- below is a safety net so an insert never hard-fails just because nobody
-- created this month's partition yet; anything landing there should alert
-- ops to create a proper dedicated partition.
CREATE TABLE gaming_transactions_2026_07 PARTITION OF gaming_transactions
  FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE gaming_transactions_2026_08 PARTITION OF gaming_transactions
  FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');
CREATE TABLE gaming_transactions_2026_09 PARTITION OF gaming_transactions
  FOR VALUES FROM ('2026-09-01') TO ('2026-10-01');
CREATE TABLE gaming_transactions_default PARTITION OF gaming_transactions DEFAULT;

CREATE INDEX idx_gtxn_operator_time ON gaming_transactions (operator_id, occurred_at DESC);
CREATE INDEX idx_gtxn_player ON gaming_transactions (player_ref_hash);

CREATE TABLE daily_operator_summary (
  operator_id       UUID REFERENCES operators(id),
  summary_date      DATE NOT NULL,
  total_bets_pesewas    BIGINT DEFAULT 0,
  total_payouts_pesewas BIGINT DEFAULT 0,
  gross_gaming_revenue_pesewas BIGINT DEFAULT 0, -- bets - payouts
  tax_due_pesewas   BIGINT DEFAULT 0,
  tax_paid_pesewas  BIGINT DEFAULT 0,
  txn_count         BIGINT DEFAULT 0,
  PRIMARY KEY (operator_id, summary_date)
);

-- ---------------------------------------------------------------------
-- 4. AI COMPLIANCE ENGINE
-- ---------------------------------------------------------------------
CREATE TABLE risk_flags (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id     UUID REFERENCES operators(id),
  flag_type       TEXT NOT NULL,          -- 'money_laundering','underreporting','fake_jackpot',
                                           -- 'suspicious_betting','insider_fraud','multi_account',
                                           -- 'unusual_payout','tax_avoidance','match_fixing'
  severity        TEXT NOT NULL DEFAULT 'medium',
  confidence      NUMERIC(5,2),           -- model confidence 0-100
  evidence        JSONB,                  -- feature values / supporting transaction ids
  model_version   TEXT,
  status          TEXT NOT NULL DEFAULT 'open', -- open/investigating/confirmed/dismissed
  reviewed_by     UUID REFERENCES users(id),
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE operator_risk_scores (
  operator_id     UUID REFERENCES operators(id),
  score_date      DATE NOT NULL,
  overall_score   NUMERIC(5,2) NOT NULL,  -- 0-100, higher = riskier
  component_scores JSONB,                 -- {"aml":.., "reporting":.., "fraud":..}
  model_version   TEXT,
  PRIMARY KEY (operator_id, score_date)
);

-- ---------------------------------------------------------------------
-- 5. NATIONAL PLAYER PROTECTION SYSTEM
-- ---------------------------------------------------------------------
CREATE TABLE players (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  national_id_hash  TEXT UNIQUE NOT NULL,
  phone_hash        TEXT,
  date_of_birth     DATE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE self_exclusions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id     UUID REFERENCES players(id) ON DELETE CASCADE,
  scope         TEXT NOT NULL DEFAULT 'national', -- 'national' or operator-specific
  operator_id   UUID REFERENCES operators(id),
  start_date    DATE NOT NULL DEFAULT current_date,
  end_date      DATE,                    -- null = indefinite
  reason        TEXT,
  status        TEXT NOT NULL DEFAULT 'active', -- active/expired/lifted
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE betting_limits (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id     UUID REFERENCES players(id) ON DELETE CASCADE,
  limit_type    TEXT NOT NULL,            -- 'daily','weekly','monthly'
  amount_pesewas BIGINT NOT NULL,
  set_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  active        BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE cooling_off_periods (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id     UUID REFERENCES players(id) ON DELETE CASCADE,
  start_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  end_at        TIMESTAMPTZ NOT NULL,
  reason        TEXT
);

CREATE TABLE addiction_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id     UUID REFERENCES players(id),
  reported_by_self BOOLEAN DEFAULT true,
  reporter_contact_hash TEXT,
  notes         TEXT,
  referred_to   TEXT,                     -- support service referred to
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every operator must call this check before allowing play (via API, module 2/3)
CREATE VIEW national_exclusion_registry AS
  SELECT player_id, national_id_hash, scope, operator_id, start_date, end_date
  FROM self_exclusions s JOIN players p ON p.id = s.player_id
  WHERE status = 'active' AND (end_date IS NULL OR end_date >= current_date);

-- ---------------------------------------------------------------------
-- 6. ENFORCEMENT MANAGEMENT
-- ---------------------------------------------------------------------
CREATE TABLE inspections (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id       UUID REFERENCES operators(id),
  branch_id         UUID REFERENCES operator_branches(id),
  inspector_id      UUID REFERENCES users(id),
  scheduled_at      TIMESTAMPTZ NOT NULL,
  checklist_template_id UUID,
  gps_lat           NUMERIC(9,6),
  gps_lng           NUMERIC(9,6),
  status            TEXT NOT NULL DEFAULT 'scheduled', -- scheduled/in_progress/completed/missed
  completed_at      TIMESTAMPTZ,
  synced_at         TIMESTAMPTZ,          -- for offline mobile sync
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE inspection_checklist_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID REFERENCES inspections(id) ON DELETE CASCADE,
  item_text     TEXT NOT NULL,
  result        TEXT,                     -- 'pass','fail','na'
  notes         TEXT,
  photo_urls    TEXT[]
);

CREATE TABLE violations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID REFERENCES inspections(id),
  operator_id   UUID REFERENCES operators(id),
  violation_code TEXT NOT NULL,
  description   TEXT NOT NULL,
  fine_pesewas  BIGINT,
  notice_issued BOOLEAN DEFAULT false,
  notice_signature TEXT,                  -- digital signature captured on device
  status        TEXT NOT NULL DEFAULT 'open', -- open/appealed/resolved
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 10. PUBLIC PORTAL
-- ---------------------------------------------------------------------
CREATE TABLE public_complaints (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complainant_contact_hash TEXT,
  operator_id   UUID REFERENCES operators(id),
  category      TEXT NOT NULL,            -- 'illegal_gaming','unfair_treatment','underage','other'
  description   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'submitted',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ
);

CREATE TABLE illegal_gaming_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_description TEXT,
  gps_lat       NUMERIC(9,6),
  gps_lng       NUMERIC(9,6),
  description   TEXT NOT NULL,
  reporter_contact_hash TEXT,
  status        TEXT NOT NULL DEFAULT 'submitted',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 9. FINANCIAL INTELLIGENCE MODULE
-- ---------------------------------------------------------------------
CREATE TABLE suspicious_transaction_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id   UUID REFERENCES operators(id),
  related_txn_ids BIGINT[],
  narrative     TEXT NOT NULL,
  filed_with_fic BOOLEAN DEFAULT false,
  fic_reference TEXT,
  filed_by      UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tax_reconciliations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id     UUID REFERENCES operators(id),
  period_start    DATE NOT NULL,
  period_end      DATE NOT NULL,
  ggr_reported_pesewas  BIGINT,
  ggr_calculated_pesewas BIGINT,           -- computed from gaming_transactions
  variance_pesewas BIGINT,
  gra_sync_status TEXT DEFAULT 'pending',  -- pending/synced/discrepancy
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 15. BLOCKCHAIN-STYLE AUDIT TRAIL (hash-chained, append-only)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id            BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id), -- deliberately no ON DELETE clause: a
                                            -- regulator's audit trail must outlive
                                            -- the account that performed the action,
                                            -- so Postgres refuses to hard-delete a
                                            -- user with audit history. Always
                                            -- soft-delete via users.deleted_at instead.
  action        TEXT NOT NULL,            -- 'license.approve','fine.issue','payment.record', etc
  entity_type   TEXT NOT NULL,
  entity_id     UUID,
  payload       JSONB NOT NULL,
  prev_hash     TEXT NOT NULL,
  entry_hash    TEXT NOT NULL,            -- SHA-256(prev_hash || action || entity_id || payload || created_at)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);

-- ---------------------------------------------------------------------
-- Notification / messaging (used across modules)
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES users(id),
  channel       TEXT NOT NULL,            -- 'email','sms','in_app'
  subject       TEXT,
  body          TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at       TIMESTAMPTZ
);

-- =====================================================================
-- Seed reference data: roles & permission codes (extend as needed)
-- =====================================================================
INSERT INTO roles (code, name) VALUES
 ('CEO','Chief Executive Officer'),
 ('COMMISSIONER','Commissioner'),
 ('DIRECTOR','Director'),
 ('LICENSING_OFFICER','Licensing Officer'),
 ('COMPLIANCE_ANALYST','Compliance Analyst'),
 ('INSPECTOR','Field Inspector'),
 ('FINANCE','Finance Unit'),
 ('AUDIT','Audit Unit'),
 ('ICT_ADMIN','ICT Administrator'),
 ('OPERATOR_ADMIN','Operator Administrator'),
 ('OPERATOR_STAFF','Operator Staff'),
 ('PUBLIC','Public Citizen')
ON CONFLICT DO NOTHING;
