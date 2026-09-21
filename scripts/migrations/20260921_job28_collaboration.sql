BEGIN;

CREATE TABLE IF NOT EXISTS case_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'HANDOVER_FAILURE',
    'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'
  )),
  case_id TEXT NOT NULL,
  admin_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  granted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  access_level TEXT NOT NULL DEFAULT 'READ_ONLY_DOCKET'
    CHECK (access_level IN ('READ_ONLY_DOCKET')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  revocation_reason VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT case_access_grants_valid_window CHECK (expires_at > created_at),
  CONSTRAINT chk_revocation_fields_consistent CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_case_access_grants_lookup
  ON case_access_grants (admin_id, case_type, case_id, expires_at)
  WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unrevoked_grant_per_admin_case
  ON case_access_grants (admin_id, case_type, case_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS case_rfis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'HANDOVER_FAILURE',
    'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'
  )),
  case_id TEXT NOT NULL,
  requesting_team TEXT NOT NULL CHECK (requesting_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
    'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW'
  )),
  target_team TEXT NOT NULL CHECK (target_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
    'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW'
  )),
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 120),
  question TEXT NOT NULL CHECK (char_length(question) BETWEEN 10 AND 2000),
  priority TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED', 'RESOLVED', 'REJECTED', 'CANCELLED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at TIMESTAMPTZ,
  response_text TEXT,
  response_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  responded_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  rejection_reason TEXT,
  rejected_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  rejected_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rfi_teams_distinct CHECK (requesting_team <> target_team)
);

DROP TRIGGER IF EXISTS trg_case_rfis_updated_at ON case_rfis;
CREATE TRIGGER trg_case_rfis_updated_at
BEFORE UPDATE ON case_rfis
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_rfis_case ON case_rfis (case_type, case_id);
CREATE INDEX IF NOT EXISTS idx_case_rfis_requesting_team ON case_rfis (requesting_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_target_team ON case_rfis (target_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_created_by ON case_rfis (created_by, created_at DESC);

CREATE TABLE IF NOT EXISTS case_rfi_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfi_id UUID NOT NULL REFERENCES case_rfis(id) ON DELETE RESTRICT,
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploader_team TEXT NOT NULL CHECK (uploader_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
    'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
  )),
  phase TEXT NOT NULL CHECK (phase IN ('REQUEST', 'RESPONSE')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN (
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp'
  )),
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  storage_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_rfi_attachments_rfi
  ON case_rfi_attachments (rfi_id, phase);

-- Add only the new collaboration capability to valid active Model A assignments.
-- Existing commercial, financial, and operational permissions are preserved.
WITH collaboration_permissions AS (
    SELECT a.id,
           CASE
             WHEN a.team = 'PLATFORM_GOVERNANCE' THEN
               CASE WHEN a.functional_role = 'PLATFORM_ADMINISTRATOR'
                    THEN ARRAY['cases.docket.view', 'cases.rfi.view', 'cases.grant.manage']::text[]
                    ELSE ARRAY['cases.docket.view', 'cases.rfi.view']::text[] END
             ELSE
               CASE WHEN a.functional_role = 'TEAM_LEADER'
                    THEN ARRAY['cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve', 'cases.grant.manage']::text[]
                    ELSE ARRAY['cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve']::text[] END
           END AS additions
      FROM admin_assignments a
     WHERE a.status = 'ACTIVE'
)
UPDATE admin_assignments a
   SET modules = CASE WHEN 'cases' = ANY(a.modules) THEN a.modules ELSE array_append(a.modules, 'cases') END,
       permissions = (
           SELECT COALESCE(jsonb_agg(permission ORDER BY permission), '[]'::jsonb)
             FROM (
                 SELECT DISTINCT value AS permission
                   FROM jsonb_array_elements_text(COALESCE(a.permissions, '[]'::jsonb))
                 UNION
                 SELECT unnest(cp.additions)
             ) permissions_set
       )
  FROM collaboration_permissions cp
 WHERE a.id = cp.id;

COMMIT;
