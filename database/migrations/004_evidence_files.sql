-- =====================================================================
-- MIGRATION 003, Evidence file attachments for public reports (module 10)
-- Additive to database/schema.sql, run after migration 002.
-- =====================================================================

-- Citizens reporting illegal gaming or filing a complaint can attach
-- photos, receipts, or screenshots as evidence. One report can have
-- several files, so this is a separate table rather than a single
-- file_url column on the report tables.
CREATE TABLE report_evidence_files (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type       TEXT NOT NULL,        -- 'illegal_gaming_report' | 'public_complaint'
  report_id         UUID NOT NULL,        -- FK to illegal_gaming_reports.id or public_complaints.id, no formal
                                           -- constraint since it targets two different tables by report_type
  original_filename TEXT NOT NULL,
  stored_filename   TEXT NOT NULL,        -- the sanitized name actually written to disk/object storage
  mime_type         TEXT NOT NULL,
  size_bytes         BIGINT NOT NULL,
  file_url          TEXT NOT NULL,        -- path/URL to retrieve the file
  uploaded_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_evidence_report ON report_evidence_files (report_type, report_id);
