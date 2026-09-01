-- =====================================================================
-- SEED DATA, demo accounts and sample operator data
-- Run this after schema.sql and every migration in database/migrations/
-- (002 through 005), including 003_seed_permissions.sql, which this file
-- depends on: it assigns users to roles (CEO, LICENSING_OFFICER, etc.)
-- but does not define what those roles can do, that's 003's job. Running
-- this before 003 leaves every seeded account with an empty permission
-- set.
-- Safe to re-run: every insert is idempotent (ON CONFLICT DO NOTHING /
-- DO UPDATE), so running it twice will not create duplicate rows.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. A demo operator company, for the Operator Admin demo login.
--    Deliberately named as a demo entity, not a real Ghanaian operator,
--    since this seeds a login account and no real company's staff
--    credentials belong in a public demo.
-- ---------------------------------------------------------------------
INSERT INTO companies (id, registered_name, trading_name, rgd_registration_no, tin, incorporation_date, registered_address)
VALUES ('00000000-0000-0000-0000-000000000001', 'Demo Gaming Operator Ltd', 'Demo Gaming Operator', 'RGD-DEMO-0001', 'TIN-DEMO-0001', '2020-01-01', '12 Liberation Road, Accra')
ON CONFLICT (id) DO NOTHING;

INSERT INTO licenses (id, license_number, company_id, category, status, issue_date, expiry_date, annual_fee_pesewas)
VALUES ('00000000-0000-0000-0000-000000000002', 'GGC-CAS-2026-0001', '00000000-0000-0000-0000-000000000001', 'casino', 'active', '2026-01-01', '2027-01-01', 4500000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO operators (id, company_id, license_id, operator_code, category, status)
VALUES ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'DEMOOP001', 'casino', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO operator_branches (operator_id, branch_name, region, status)
VALUES
  ('00000000-0000-0000-0000-000000000003', 'Accra Flagship', 'Greater Accra', 'active'),
  ('00000000-0000-0000-0000-000000000003', 'Kumasi Branch', 'Ashanti', 'active')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 2. Demo user accounts, one per official role, all is_demo = true so
--    they bypass MFA and are visibly flagged as demo accounts in the DB.
--    Shared password for every seeded account: GgcDemo2026!
--    (hashed below with argon2id, this is a real, working password hash,
--    not a placeholder, generated once at seed-authoring time.)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  demo_hash TEXT := '$argon2id$v=19$m=65536,t=3,p=4$TeZX8C5hYrcKJf5l/SORhA$c3a6PLlXV+Fq6l922+bmkZ9uZrtmthkFvajyARpCsh0';
  u_id UUID; r_id UUID;
BEGIN
  -- CEO
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'ceo.demo@ggc.gov.gh', demo_hash, 'Ama Serwaa Osei, Chief Executive Officer', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'CEO';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Commissioner
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'commissioner.demo@ggc.gov.gh', demo_hash, 'Kwabena Boateng, Commissioner', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'COMMISSIONER';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Licensing Officer
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'licensing.demo@ggc.gov.gh', demo_hash, 'Efua Mensah, Licensing Officer', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'LICENSING_OFFICER';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Compliance Analyst
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'compliance.demo@ggc.gov.gh', demo_hash, 'Yaw Adjei, Compliance Analyst', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'COMPLIANCE_ANALYST';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Finance Officer
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'finance.demo@ggc.gov.gh', demo_hash, 'Abena Owusu, Finance Officer', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'FINANCE';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Audit Officer
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'audit.demo@ggc.gov.gh', demo_hash, 'Kojo Asante, Audit Officer', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'AUDIT';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- ICT Administrator (system admin, manages other users)
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('commission_staff', 'admin.demo@ggc.gov.gh', demo_hash, 'Nana Kwame Boateng, ICT Administrator', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'ICT_ADMIN';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Field Inspector (user_type = inspector, drives the Mobile Inspector app)
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo)
    VALUES ('inspector', 'inspector.demo@ggc.gov.gh', demo_hash, 'David Owusu, Field Inspector', true, true, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'INSPECTOR';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;

  -- Operator Admin (user_type = operator_user, linked to the demo operator above)
  INSERT INTO users (user_type, email, password_hash, full_name, is_active, mfa_enabled, is_demo, operator_id)
    VALUES ('operator_user', 'operator.demo@ggc.gov.gh', demo_hash, 'Grace Nkrumah, Compliance Officer (Demo Gaming Operator Ltd)', true, true, true, '00000000-0000-0000-0000-000000000003')
    ON CONFLICT (email) DO UPDATE SET password_hash = demo_hash, is_demo = true, is_active = true, operator_id = '00000000-0000-0000-0000-000000000003'
    RETURNING id INTO u_id;
  SELECT id INTO r_id FROM roles WHERE code = 'OPERATOR_ADMIN';
  INSERT INTO user_roles (user_id, role_id) VALUES (u_id, r_id) ON CONFLICT DO NOTHING;
END $$;

-- ---------------------------------------------------------------------
-- 3. Sample licensed operators for a realistic, populated Public Portal
--    and Intelligence Center. Trading names below match real,
--    well-known Ghanaian betting brands, used here only in neutral,
--    positive contexts (an "active, licensed" demo entry) with sample
--    license numbers, not the operators' actual government-issued
--    license numbers. No risk flags, fraud indicators, or negative
--    compliance data are attached to any real company name anywhere in
--    this seed file, that stays confined to clearly fictional examples
--    further down, to avoid misrepresenting any real business.
-- ---------------------------------------------------------------------
INSERT INTO companies (registered_name, trading_name, rgd_registration_no, tin, incorporation_date, registered_address) VALUES
  ('Sports Betting Group Ghana Limited', 'Betway Ghana', 'RGD-SAMPLE-1001', 'TIN-SAMPLE-1001', '2016-06-01', '32 Castle Road, Adabraka, Accra'),
  ('Digital Sports Ghana Limited', 'SoccaBet', 'RGD-SAMPLE-1002', 'TIN-SAMPLE-1002', '2018-03-15', 'Spintex Road, Accra'),
  ('Msport Ghana Limited', 'MSport', 'RGD-SAMPLE-1003', 'TIN-SAMPLE-1003', '2019-09-01', 'SEDCO House, Tabon Street, Accra')
ON CONFLICT (rgd_registration_no) DO NOTHING;

DO $$
DECLARE
  c_betway UUID; c_soccabet UUID; c_msport UUID;
  l_betway UUID; l_soccabet UUID; l_msport UUID;
BEGIN
  SELECT id INTO c_betway FROM companies WHERE rgd_registration_no = 'RGD-SAMPLE-1001';
  SELECT id INTO c_soccabet FROM companies WHERE rgd_registration_no = 'RGD-SAMPLE-1002';
  SELECT id INTO c_msport FROM companies WHERE rgd_registration_no = 'RGD-SAMPLE-1003';

  INSERT INTO licenses (license_number, company_id, category, status, issue_date, expiry_date, annual_fee_pesewas)
    VALUES ('GGC-SPT-2026-1001', c_betway, 'sportsbook', 'active', '2026-01-15', '2027-01-15', 4000000)
    ON CONFLICT (license_number) DO NOTHING RETURNING id INTO l_betway;
  INSERT INTO licenses (license_number, company_id, category, status, issue_date, expiry_date, annual_fee_pesewas)
    VALUES ('GGC-SPT-2026-1002', c_soccabet, 'sportsbook', 'active', '2026-02-01', '2027-02-01', 4000000)
    ON CONFLICT (license_number) DO NOTHING RETURNING id INTO l_soccabet;
  INSERT INTO licenses (license_number, company_id, category, status, issue_date, expiry_date, annual_fee_pesewas)
    VALUES ('GGC-SPT-2026-1003', c_msport, 'sportsbook', 'active', '2026-01-20', '2027-01-20', 4000000)
    ON CONFLICT (license_number) DO NOTHING RETURNING id INTO l_msport;

  IF l_betway IS NOT NULL THEN
    INSERT INTO operators (company_id, license_id, operator_code, category, status)
    VALUES (c_betway, l_betway, 'BETWAY001', 'sportsbook', 'active');
  END IF;
  IF l_soccabet IS NOT NULL THEN
    INSERT INTO operators (company_id, license_id, operator_code, category, status)
    VALUES (c_soccabet, l_soccabet, 'SOCCABET001', 'sportsbook', 'active');
  END IF;
  IF l_msport IS NOT NULL THEN
    INSERT INTO operators (company_id, license_id, operator_code, category, status)
    VALUES (c_msport, l_msport, 'MSPORT001', 'sportsbook', 'active');
  END IF;
END $$;
