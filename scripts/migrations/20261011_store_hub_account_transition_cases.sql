BEGIN;

CREATE TABLE IF NOT EXISTS store_hub_account_transition_cases (
    id UUID PRIMARY KEY,
    dataset_id TEXT NOT NULL CHECK (length(dataset_id) BETWEEN 1 AND 160),
    inventory_run_id TEXT NOT NULL CHECK (length(inventory_run_id) BETWEEN 1 AND 160),
    inventory_query_sha256 TEXT NOT NULL CHECK (inventory_query_sha256 ~ '^[0-9a-f]{64}$'),
    source_revision TEXT NOT NULL CHECK (length(source_revision) BETWEEN 1 AND 160),
    schema_revision TEXT NOT NULL CHECK (length(schema_revision) BETWEEN 1 AND 160),
    provenance TEXT NOT NULL CHECK (provenance IN ('SYNTHETIC','LOCAL_REDACTED','AUTHORIZED_REAL_CASE')),
    scope_reference TEXT NOT NULL CHECK (length(scope_reference) BETWEEN 1 AND 500),
    inventory_case_key TEXT NOT NULL CHECK (length(inventory_case_key) BETWEEN 1 AND 200),
    subject_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
    target_relationship_type TEXT NOT NULL CHECK (target_relationship_type IN ('MANAGER','SELLER','DELIVERY_WORKER')),
    inventory_disposition TEXT NOT NULL CHECK (inventory_disposition IN (
        'BLOCKED_CONFLICT','UNRESOLVED','ELIGIBLE_AT_CREATION','REVIEWED_INVITATION_REQUIRED',
        'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION','NO_STORE_HUB_CANDIDACY'
    )),
    inventory_reason_codes TEXT[] NOT NULL DEFAULT '{}',
    evidence_references JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence_references)='object'),
    primary_outcome TEXT CHECK (primary_outcome IN (
        'KEEP_LEGACY','APPROVE_STORE_HUB_TRANSITION','REJECT_TRANSITION','BLOCKED_CONFLICT','UNRESOLVED'
    )),
    primary_rationale TEXT,
    primary_reviewer_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    primary_authority_reference TEXT,
    primary_conflict_check TEXT CHECK (primary_conflict_check IN ('CLEAR','RECUSAL')),
    primary_decided_at TIMESTAMPTZ,
    appeal_requested BOOLEAN NOT NULL DEFAULT FALSE,
    appeal_reason TEXT,
    appeal_evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(appeal_evidence_references)='array'),
    appeal_reviewer_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    appeal_authority_reference TEXT,
    appeal_conflict_check TEXT CHECK (appeal_conflict_check IN ('CLEAR','RECUSAL')),
    appeal_outcome TEXT CHECK (appeal_outcome IN (
        'KEEP_LEGACY','APPROVE_STORE_HUB_TRANSITION','REJECT_TRANSITION','BLOCKED_CONFLICT','UNRESOLVED'
    )),
    appeal_rationale TEXT,
    appeal_decided_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DECIDED','APPEAL_OPEN','APPEALED','CLOSED')),
    account_unchanged BOOLEAN NOT NULL DEFAULT TRUE CHECK (account_unchanged=TRUE),
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (dataset_id,inventory_run_id,inventory_case_key),
    CHECK ((primary_outcome IS NULL AND primary_reviewer_id IS NULL AND primary_decided_at IS NULL)
        OR (primary_outcome IS NOT NULL AND primary_reviewer_id IS NOT NULL AND primary_authority_reference IS NOT NULL AND primary_conflict_check IS NOT NULL AND primary_decided_at IS NOT NULL)),
    CHECK ((NOT appeal_requested AND appeal_reviewer_id IS NULL AND appeal_outcome IS NULL)
        OR (appeal_requested AND primary_outcome IS NOT NULL AND appeal_reason IS NOT NULL AND jsonb_array_length(appeal_evidence_references)>0)),
    CHECK (appeal_reviewer_id IS NULL OR appeal_reviewer_id <> primary_reviewer_id),
    CHECK ((appeal_outcome IS NULL AND appeal_decided_at IS NULL)
        OR (appeal_outcome IS NOT NULL AND appeal_reviewer_id IS NOT NULL AND appeal_authority_reference IS NOT NULL AND appeal_conflict_check IS NOT NULL AND appeal_rationale IS NOT NULL AND appeal_decided_at IS NOT NULL)),
    CHECK (primary_reviewer_id IS NULL OR primary_reviewer_id <> subject_user_id),
    CHECK (appeal_reviewer_id IS NULL OR appeal_reviewer_id <> subject_user_id)
);

CREATE INDEX IF NOT EXISTS idx_store_hub_transition_cases_status_created
    ON store_hub_account_transition_cases(status,created_at,id);
CREATE INDEX IF NOT EXISTS idx_store_hub_transition_cases_subject
    ON store_hub_account_transition_cases(subject_user_id,created_at DESC);
DROP TRIGGER IF EXISTS trg_store_hub_transition_cases_updated_at ON store_hub_account_transition_cases;
CREATE TRIGGER trg_store_hub_transition_cases_updated_at
BEFORE UPDATE ON store_hub_account_transition_cases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS store_hub_account_transition_case_events (
    id UUID PRIMARY KEY,
    case_id UUID NOT NULL REFERENCES store_hub_account_transition_cases(id) ON DELETE RESTRICT,
    actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_type TEXT NOT NULL CHECK (event_type IN ('CASE_CREATED','PRIMARY_DECIDED','APPEAL_OPENED','APPEAL_DECIDED','CASE_CLOSED','REVIEWER_RECUSED')),
    authority_reference TEXT,
    event_metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_metadata)='object'),
    CHECK (event_type<>'REVIEWER_RECUSED' OR event_metadata->>'stage' IN ('primary','appeal')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_hub_transition_case_events_case
    ON store_hub_account_transition_case_events(case_id,created_at,id);

CREATE OR REPLACE FUNCTION prevent_store_hub_transition_event_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Store Hub account-transition case events are append-only.' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_store_hub_transition_events_append_only ON store_hub_account_transition_case_events;
CREATE TRIGGER trg_store_hub_transition_events_append_only
BEFORE UPDATE OR DELETE ON store_hub_account_transition_case_events
FOR EACH ROW EXECUTE FUNCTION prevent_store_hub_transition_event_mutation();

COMMIT;
