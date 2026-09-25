BEGIN;

--  Job 2.12 Delivery implementation foundation (all gates CLOSED)
-- ============================================================

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS business_id UUID
    REFERENCES businesses(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_order_items_business_id
  ON order_items (business_id) WHERE business_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_order_item_business_id_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.business_id IS DISTINCT FROM OLD.business_id THEN
    RAISE EXCEPTION 'order_items.business_id is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_order_items_business_id_immutable ON order_items;
CREATE TRIGGER trg_order_items_business_id_immutable
BEFORE UPDATE OF business_id ON order_items
FOR EACH ROW EXECUTE FUNCTION reject_order_item_business_id_change();

CREATE TABLE IF NOT EXISTS delivery_runtime_gates (
  gate_id TEXT PRIMARY KEY CHECK (gate_id IN (
    'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'MULTI_SELLER_DELIVERY',
    'EXTERNAL_PROVIDER_AUTHENTICATION', 'EVIDENCE_RETENTION'
  )),
  state TEXT NOT NULL DEFAULT 'CLOSED' CHECK (state IN ('CLOSED', 'OPEN')),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  owner_subject_type TEXT,
  owner_subject_id UUID,
  change_reason VARCHAR(1024),
  evidence_reference VARCHAR(512),
  audit_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (owner_subject_type IS NULL AND owner_subject_id IS NULL)
    OR (owner_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT') AND owner_subject_id IS NOT NULL)
  ),
  CHECK (state = 'CLOSED' OR (
    owner_subject_type IS NOT NULL
    AND change_reason IS NOT NULL AND char_length(btrim(change_reason)) BETWEEN 1 AND 1024
    AND evidence_reference IS NOT NULL AND char_length(btrim(evidence_reference)) BETWEEN 1 AND 512
    AND changed_by IS NOT NULL
  )),
  CHECK (octet_length(audit_metadata::text) <= 8192)
);

INSERT INTO delivery_runtime_gates (gate_id, state)
VALUES
  ('CAPABILITY_MANAGEMENT', 'CLOSED'),
  ('DELIVERY_COMPLETION', 'CLOSED'),
  ('MULTI_SELLER_DELIVERY', 'CLOSED'),
  ('EXTERNAL_PROVIDER_AUTHENTICATION', 'CLOSED'),
  ('EVIDENCE_RETENTION', 'CLOSED')
ON CONFLICT (gate_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS delivery_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status_reason VARCHAR(1024) NOT NULL CHECK (char_length(btrim(status_reason)) BETWEEN 1 AND 1024),
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, business_id, user_id),
  CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_capabilities_current
  ON delivery_capabilities (business_id, user_id) WHERE status <> 'REVOKED';
CREATE INDEX IF NOT EXISTS idx_delivery_capabilities_user_status
  ON delivery_capabilities (user_id, status, business_id);

CREATE TABLE IF NOT EXISTS delivery_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name VARCHAR(160) NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 160),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  provider_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (octet_length(provider_metadata::text) <= 8192)
);

CREATE TABLE IF NOT EXISTS delivery_provider_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES delivery_providers(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reason VARCHAR(1024),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, provider_id),
  UNIQUE (id, business_id, provider_id),
  CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL)),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_provider_relationship_current
  ON delivery_provider_relationships (business_id, provider_id) WHERE status <> 'REVOKED';

CREATE TABLE IF NOT EXISTS delivery_provider_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES delivery_providers(id) ON DELETE RESTRICT,
  provider_subject_key VARCHAR(256) NOT NULL CHECK (char_length(btrim(provider_subject_key)) BETWEEN 1 AND 256),
  display_name VARCHAR(160),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  provider_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider_id, provider_subject_key),
  UNIQUE (id, provider_id),
  CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 160),
  CHECK (octet_length(provider_metadata::text) <= 8192)
);

CREATE TABLE IF NOT EXISTS delivery_provider_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  relationship_id UUID NOT NULL,
  provider_id UUID NOT NULL,
  provider_subject_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  scope TEXT NOT NULL DEFAULT 'DELIVERY_EXECUTION' CHECK (scope = 'DELIVERY_EXECUTION'),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reason VARCHAR(1024),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (relationship_id, provider_id)
    REFERENCES delivery_provider_relationships(id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_subject_id, provider_id)
    REFERENCES delivery_provider_subjects(id, provider_id) ON DELETE RESTRICT,
  UNIQUE (id, relationship_id, provider_subject_id, provider_id),
  CHECK (valid_until IS NULL OR valid_until > valid_from),
  CHECK (status <> 'REVOKED' OR (changed_by IS NOT NULL AND reason IS NOT NULL)),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_provider_authorization_current
  ON delivery_provider_authorizations (relationship_id, provider_subject_id) WHERE status <> 'REVOKED';

CREATE TABLE IF NOT EXISTS delivery_provider_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id UUID NOT NULL,
  relationship_id UUID NOT NULL,
  provider_subject_id UUID NOT NULL,
  provider_id UUID NOT NULL,
  session_token_hash CHAR(64) NOT NULL UNIQUE CHECK (session_token_hash ~ '^[0-9a-f]{64}$'),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (authorization_id, relationship_id, provider_subject_id, provider_id)
    REFERENCES delivery_provider_authorizations(id, relationship_id, provider_subject_id, provider_id) ON DELETE RESTRICT,
  CHECK (expires_at > issued_at),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE INDEX IF NOT EXISTS idx_delivery_provider_sessions_subject_expiry
  ON delivery_provider_sessions (provider_subject_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS delivery_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT')),
  user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  display_name VARCHAR(160) NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 160),
  dispatch_identifier VARCHAR(128),
  operational_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (subject_type = 'INTERNAL_USER' AND user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (dispatch_identifier IS NULL OR char_length(btrim(dispatch_identifier)) BETWEEN 1 AND 128),
  CHECK (octet_length(operational_metadata::text) <= 8192)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_profile_internal_subject
  ON delivery_profiles (business_id, user_id) WHERE subject_type = 'INTERNAL_USER';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_profile_provider_subject
  ON delivery_profiles (business_id, provider_subject_id) WHERE subject_type = 'EXTERNAL_PROVIDER_SUBJECT';

CREATE TABLE IF NOT EXISTS delivery_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  obligation_key TEXT NOT NULL CHECK (obligation_key = 'standard_delivery'),
  status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN (
    'NOT_STARTED', 'IN_PROGRESS', 'FAILED', 'COMPLETED', 'RETURNED', 'CANCELLED'
  )),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  terminal_at TIMESTAMPTZ,
  terminal_reason VARCHAR(1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, obligation_key),
  UNIQUE (id, business_id),
  CHECK (terminal_reason IS NULL OR char_length(btrim(terminal_reason)) BETWEEN 1 AND 1024)
);
CREATE INDEX IF NOT EXISTS idx_delivery_tasks_business_status
  ON delivery_tasks (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_delivery_tasks_order_status
  ON delivery_tasks (order_id, status);

CREATE OR REPLACE FUNCTION reject_delivery_task_identity_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.obligation_key IS DISTINCT FROM OLD.obligation_key THEN
    RAISE EXCEPTION 'delivery task identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_task_identity_immutable ON delivery_tasks;
CREATE TRIGGER trg_delivery_task_identity_immutable
BEFORE UPDATE OF business_id, order_id, obligation_key ON delivery_tasks
FOR EACH ROW EXECUTE FUNCTION reject_delivery_task_identity_change();

CREATE TABLE IF NOT EXISTS delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL,
  business_id UUID NOT NULL,
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_id UUID,
  provider_subject_id UUID,
  provider_relationship_id UUID,
  provider_authorization_id UUID,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL CHECK (status IN (
    'PROPOSED', 'ASSIGNED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'REASSIGNED', 'CANCELLED', 'CLOSED'
  )),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  reason VARCHAR(1024),
  predecessor_assignment_id UUID,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (task_id, business_id) REFERENCES delivery_tasks(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_subject_id, provider_id)
    REFERENCES delivery_provider_subjects(id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_relationship_id, business_id, provider_id)
    REFERENCES delivery_provider_relationships(id, business_id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_authorization_id, provider_relationship_id, provider_subject_id, provider_id)
    REFERENCES delivery_provider_authorizations(id, relationship_id, provider_subject_id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (predecessor_assignment_id, task_id, business_id)
    REFERENCES delivery_assignments(id, task_id, business_id) ON DELETE RESTRICT,
  UNIQUE (id, task_id, business_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, actor_user_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, provider_subject_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, actor_user_id, provider_subject_id),
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_id IS NULL
      AND provider_subject_id IS NULL AND provider_relationship_id IS NULL AND provider_authorization_id IS NULL)
    OR
    (actor_subject_type = 'EXTERNAL_PROVIDER' AND actor_user_id IS NULL AND provider_id IS NOT NULL
      AND provider_subject_id IS NOT NULL AND provider_relationship_id IS NOT NULL AND provider_authorization_id IS NOT NULL)
  ),
  CHECK (predecessor_assignment_id IS NULL OR predecessor_assignment_id <> id),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024),
  CHECK (status <> 'ACCEPTED' OR accepted_at IS NOT NULL),
  CHECK (status NOT IN ('DECLINED', 'REVOKED', 'REASSIGNED', 'CANCELLED', 'CLOSED') OR closed_at IS NOT NULL),
  CHECK (status <> 'ACCEPTED' OR accepted_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_active_primary
  ON delivery_assignments (task_id)
  WHERE is_primary AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED');
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_single_accepted
  ON delivery_assignments (task_id) WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_one_successor
  ON delivery_assignments (predecessor_assignment_id) WHERE predecessor_assignment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_task_state
  ON delivery_assignments (task_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_actor
  ON delivery_assignments (actor_user_id, status) WHERE actor_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_provider_subject
  ON delivery_assignments (provider_subject_id, status) WHERE provider_subject_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS delivery_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL,
  assignment_id UUID NOT NULL,
  business_id UUID NOT NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  actor_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCEEDED', 'FAILED', 'RETURNED', 'CANCELLED')),
  failure_reason VARCHAR(1024),
  bounded_evidence_reference VARCHAR(512),
  correlation_id VARCHAR(128),
  started_at TIMESTAMPTZ NOT NULL,
  finalized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (assignment_id, task_id, business_id)
    REFERENCES delivery_assignments(id, task_id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (assignment_id, task_id, business_id, actor_subject_type, actor_user_id)
    REFERENCES delivery_assignments(id, task_id, business_id, actor_subject_type, actor_user_id) ON DELETE RESTRICT,
  FOREIGN KEY (assignment_id, task_id, business_id, actor_subject_type, provider_subject_id)
    REFERENCES delivery_assignments(id, task_id, business_id, actor_subject_type, provider_subject_id) ON DELETE RESTRICT,
  UNIQUE (task_id, attempt_number),
  UNIQUE (id, task_id, business_id),
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (failure_reason IS NULL OR char_length(btrim(failure_reason)) BETWEEN 1 AND 1024),
  CHECK (bounded_evidence_reference IS NULL OR char_length(btrim(bounded_evidence_reference)) BETWEEN 1 AND 512),
  CHECK (correlation_id IS NULL OR char_length(btrim(correlation_id)) BETWEEN 1 AND 128),
  CHECK (octet_length(actor_snapshot::text) <= 4096)
);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_task_finalized
  ON delivery_attempts (task_id, finalized_at DESC);

CREATE OR REPLACE FUNCTION reject_delivery_attempt_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery_attempts are immutable and append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_attempts_immutable ON delivery_attempts;
CREATE TRIGGER trg_delivery_attempts_immutable
BEFORE UPDATE OR DELETE ON delivery_attempts
FOR EACH ROW EXECUTE FUNCTION reject_delivery_attempt_mutation();

CREATE TABLE IF NOT EXISTS delivery_command_idempotency (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  command_type VARCHAR(64) NOT NULL CHECK (command_type ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  idempotency_key_hash CHAR(64) NOT NULL CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  task_id UUID REFERENCES delivery_tasks(id) ON DELETE RESTRICT,
  assignment_id UUID REFERENCES delivery_assignments(id) ON DELETE RESTRICT,
  business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  replay_command_data JSONB NOT NULL CHECK (octet_length(replay_command_data::text) <= 8192),
  reservation_owner_token_hash CHAR(64) NOT NULL CHECK (reservation_owner_token_hash ~ '^[0-9a-f]{64}$'),
  reservation_version BIGINT NOT NULL DEFAULT 1 CHECK (reservation_version > 0),
  lease_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL CHECK (status IN ('PROCESSING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL')),
  result_reference JSONB,
  result_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (expires_at > created_at),
  CHECK (status = 'PROCESSING' OR completed_at IS NOT NULL),
  CHECK (result_payload IS NULL OR octet_length(result_payload::text) <= 8192),
  CHECK (result_reference IS NULL OR octet_length(result_reference::text) <= 2048)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_idempotency_internal_scope
  ON delivery_command_idempotency (actor_subject_type, actor_user_id, command_type, idempotency_key_hash)
  WHERE actor_subject_type = 'INTERNAL_USER';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_idempotency_provider_scope
  ON delivery_command_idempotency (actor_subject_type, provider_subject_id, command_type, idempotency_key_hash)
  WHERE actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT';
CREATE INDEX IF NOT EXISTS idx_delivery_idempotency_recovery
  ON delivery_command_idempotency (lease_expires_at, updated_at) WHERE status IN ('PROCESSING', 'FAILED_RETRYABLE');

CREATE TABLE IF NOT EXISTS delivery_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL,
  task_id UUID NOT NULL,
  business_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PHOTO', 'SIGNATURE_REFERENCE', 'NOTE')),
  content_type TEXT,
  size_bytes BIGINT,
  sha256 CHAR(64),
  object_key VARCHAR(512),
  note TEXT,
  captured_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (attempt_id, task_id, business_id)
    REFERENCES delivery_attempts(id, task_id, business_id) ON DELETE RESTRICT,
  CHECK (
    (kind = 'NOTE' AND note IS NOT NULL AND char_length(note) BETWEEN 1 AND 1024
      AND content_type IS NULL AND size_bytes IS NULL AND sha256 IS NULL AND object_key IS NULL)
    OR
    (kind <> 'NOTE' AND note IS NULL AND content_type IN ('image/jpeg', 'image/png', 'application/pdf')
      AND size_bytes IS NOT NULL AND size_bytes BETWEEN 1 AND 10485760
      AND sha256 IS NOT NULL AND sha256 ~ '^[0-9a-f]{64}$'
      AND object_key IS NOT NULL AND char_length(btrim(object_key)) BETWEEN 1 AND 512)
  )
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_attempt
  ON delivery_evidence (attempt_id, created_at);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_business
  ON delivery_evidence (business_id, created_at DESC);

CREATE OR REPLACE FUNCTION enforce_delivery_evidence_bounds()
RETURNS TRIGGER AS $$
DECLARE
  existing_count INTEGER;
  existing_bytes BIGINT;
  new_bytes BIGINT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'delivery_evidence is immutable and append-only'
      USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM delivery_attempts WHERE id = NEW.attempt_id FOR UPDATE;
  SELECT COUNT(*), COALESCE(SUM(CASE WHEN kind = 'NOTE' THEN octet_length(note) ELSE size_bytes END), 0)
    INTO existing_count, existing_bytes
    FROM delivery_evidence WHERE attempt_id = NEW.attempt_id;
  new_bytes := CASE WHEN NEW.kind = 'NOTE' THEN octet_length(NEW.note) ELSE NEW.size_bytes END;
  IF existing_count >= 10 OR existing_bytes + new_bytes > 26214400 THEN
    RAISE EXCEPTION 'delivery evidence bounds exceeded'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_evidence_bounds ON delivery_evidence;
CREATE TRIGGER trg_delivery_evidence_bounds
BEFORE INSERT OR UPDATE OR DELETE ON delivery_evidence
FOR EACH ROW EXECUTE FUNCTION enforce_delivery_evidence_bounds();

CREATE TABLE IF NOT EXISTS delivery_evidence_retention (
  evidence_id UUID PRIMARY KEY REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  state TEXT NOT NULL DEFAULT 'RETAINED' CHECK (state IN (
    'RETAINED', 'DISPOSITION_PENDING', 'DISPOSED', 'DISPOSITION_FAILED'
  )),
  retain_until TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 8),
  next_attempt_at TIMESTAMPTZ,
  last_error_class VARCHAR(128),
  disposed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((state = 'DISPOSED') = (disposed_at IS NOT NULL)),
  CHECK (last_error_class IS NULL OR char_length(btrim(last_error_class)) BETWEEN 1 AND 128)
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_retention_due
  ON delivery_evidence_retention (retain_until, next_attempt_at)
  WHERE state IN ('RETAINED', 'DISPOSITION_FAILED');

CREATE TABLE IF NOT EXISTS delivery_evidence_legal_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RELEASED')),
  reason VARCHAR(1024) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1024),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  released_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ,
  UNIQUE (id, evidence_id),
  CHECK (
    (status = 'ACTIVE' AND released_by IS NULL AND released_at IS NULL)
    OR (status = 'RELEASED' AND released_by IS NOT NULL AND released_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_evidence_active_legal_hold
  ON delivery_evidence_legal_holds (evidence_id) WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS delivery_evidence_access_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN (
    'INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT', 'GOVERNED_ADMIN'
  )),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('READ', 'SUBMIT', 'DISPOSITION')),
  outcome TEXT NOT NULL CHECK (outcome IN ('ALLOWED', 'DENIED', 'FAILED')),
  request_id VARCHAR(128),
  correlation_id VARCHAR(128),
  ip_address INET,
  user_agent VARCHAR(512),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (actor_subject_type IN ('INTERNAL_USER', 'GOVERNED_ADMIN') AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_access_audit_item
  ON delivery_evidence_access_audit (evidence_id, created_at DESC);

CREATE TABLE IF NOT EXISTS delivery_operational_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(64) NOT NULL CHECK (event_type ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN (
    'INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT', 'SYSTEM', 'GOVERNED_ADMIN'
  )),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
  task_id UUID REFERENCES delivery_tasks(id) ON DELETE RESTRICT,
  assignment_id UUID REFERENCES delivery_assignments(id) ON DELETE RESTRICT,
  attempt_id UUID REFERENCES delivery_attempts(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES orders(id) ON DELETE RESTRICT,
  command_type VARCHAR(64),
  idempotency_key_hash CHAR(64),
  fingerprint_hash CHAR(64),
  prior_state VARCHAR(32),
  resulting_state VARCHAR(32),
  reason VARCHAR(1024),
  correlation_id VARCHAR(128),
  governance_context JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (actor_subject_type IN ('INTERNAL_USER', 'GOVERNED_ADMIN') AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
    OR (actor_subject_type = 'SYSTEM' AND actor_user_id IS NULL AND provider_subject_id IS NULL)
  ),
  CHECK (idempotency_key_hash IS NULL OR idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  CHECK (fingerprint_hash IS NULL OR fingerprint_hash ~ '^[0-9a-f]{64}$'),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024),
  CHECK (correlation_id IS NULL OR char_length(btrim(correlation_id)) BETWEEN 1 AND 128),
  CHECK (octet_length(governance_context::text) <= 8192)
);
CREATE INDEX IF NOT EXISTS idx_delivery_operational_audit_task
  ON delivery_operational_audit (task_id, created_at DESC) WHERE task_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_operational_audit_order
  ON delivery_operational_audit (order_id, created_at DESC) WHERE order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_delivery_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery audit records are append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_evidence_access_audit_append_only ON delivery_evidence_access_audit;
CREATE TRIGGER trg_delivery_evidence_access_audit_append_only
BEFORE UPDATE OR DELETE ON delivery_evidence_access_audit
FOR EACH ROW EXECUTE FUNCTION reject_delivery_audit_mutation();
DROP TRIGGER IF EXISTS trg_delivery_operational_audit_append_only ON delivery_operational_audit;
CREATE TRIGGER trg_delivery_operational_audit_append_only
BEFORE UPDATE OR DELETE ON delivery_operational_audit
FOR EACH ROW EXECUTE FUNCTION reject_delivery_audit_mutation();

CREATE TABLE IF NOT EXISTS delivery_migration_history (
  version BIGINT PRIMARY KEY,
  migration_name TEXT NOT NULL UNIQUE,
  checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION reject_delivery_migration_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery migration history is immutable'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_migration_history_immutable ON delivery_migration_history;
CREATE TRIGGER trg_delivery_migration_history_immutable
BEFORE UPDATE OR DELETE ON delivery_migration_history
FOR EACH ROW EXECUTE FUNCTION reject_delivery_migration_history_mutation();


COMMIT;
