-- =====================================================================
-- MIGRATION 002 — Responsible Gambling AI (module 11)
-- Additive to database/schema.sql — run after the base schema.
-- =====================================================================

-- Note on linking: `gaming_transactions.player_ref_hash` is expected to be
-- computed with the same canonical hashing method as `players.national_id_hash`
-- (a Commission-published spec operators must follow), so behavior can be
-- aggregated for a single player across every licensed operator, not just
-- within one platform. This is what makes national-level detection possible
-- instead of each operator only seeing its own slice of a player's activity.

CREATE TABLE player_daily_activity (
  player_ref_hash   TEXT NOT NULL,
  activity_date     DATE NOT NULL,
  total_stake_pesewas    BIGINT NOT NULL DEFAULT 0,
  total_payout_pesewas   BIGINT NOT NULL DEFAULT 0,
  net_loss_pesewas       BIGINT NOT NULL DEFAULT 0, -- stake - payout, can be negative (net win)
  deposit_count          INT NOT NULL DEFAULT 0,
  deposit_total_pesewas  BIGINT NOT NULL DEFAULT 0,
  session_count          INT NOT NULL DEFAULT 0,     -- distinct play sessions (gap-based, see job)
  longest_session_minutes INT NOT NULL DEFAULT 0,
  distinct_operators     INT NOT NULL DEFAULT 0,      -- how many operators this player used same-day
  PRIMARY KEY (player_ref_hash, activity_date)
);

CREATE TABLE responsible_gambling_flags (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_ref_hash   TEXT NOT NULL,
  flag_type         TEXT NOT NULL,        -- 'excessive_loss','continuous_play','rapid_deposits',
                                           -- 'borrowing_pattern','multi_operator_chasing'
  severity          TEXT NOT NULL DEFAULT 'medium', -- low/medium/high
  confidence        NUMERIC(5,2),
  evidence          JSONB,
  recommended_action TEXT,                -- 'cooling_off_24h','cooling_off_7d','resource_referral','operator_alert'
  action_taken      TEXT,                 -- what actually happened, once acted on
  status            TEXT NOT NULL DEFAULT 'open', -- open/actioned/dismissed
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  actioned_at       TIMESTAMPTZ,
  actioned_by       UUID REFERENCES users(id) -- null if the system auto-actioned it
);

CREATE INDEX idx_rg_flags_player ON responsible_gambling_flags(player_ref_hash);
CREATE INDEX idx_rg_flags_status ON responsible_gambling_flags(status);

-- Track which cooling-off periods were system-recommended vs. self-initiated,
-- without altering the original table's shape.
ALTER TABLE cooling_off_periods ADD COLUMN IF NOT EXISTS initiated_by TEXT NOT NULL DEFAULT 'self'; -- 'self' | 'system_ai'
ALTER TABLE cooling_off_periods ADD COLUMN IF NOT EXISTS source_flag_id UUID REFERENCES responsible_gambling_flags(id);
