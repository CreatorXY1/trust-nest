BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';

LOCK TABLE public.store_hub_setup_invitations IN ACCESS EXCLUSIVE MODE;
LOCK TABLE public.store_hub_audit_events IN SHARE ROW EXCLUSIVE MODE;

DO $preflight$
DECLARE
  orphan_count BIGINT;
  target_orphan_count BIGINT;
  existing_check TEXT;
  audit_trigger_function TEXT;
BEGIN
  SELECT pg_get_constraintdef(c.oid, true)
    INTO existing_check
    FROM pg_constraint c
   WHERE c.conrelid = 'public.store_hub_setup_invitations'::regclass
     AND c.conname = 'store_hub_setup_invitation_redemption_consistent'
     AND c.contype = 'c'
     AND c.convalidated;

  IF existing_check IS NULL
     OR lower(existing_check) NOT LIKE '%status = ''redeemed''%'
     OR lower(existing_check) NOT LIKE '%redeemed_at is not null%'
     OR lower(existing_check) NOT LIKE '%redeemed_by is not null%'
     OR lower(existing_check) NOT LIKE '%status <> ''redeemed''%'
     OR lower(existing_check) NOT LIKE '%redeemed_by is null%' THEN
    RAISE EXCEPTION 'Expected validated invitation redemption consistency constraint is missing or incompatible';
  END IF;

  SELECT p.proname
    INTO audit_trigger_function
    FROM pg_trigger t
    JOIN pg_class r ON r.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = r.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
   WHERE n.nspname = 'public'
     AND r.relname = 'store_hub_audit_events'
     AND t.tgname = 'trg_store_hub_audit_events_append_only'
     AND NOT t.tgisinternal
     AND t.tgenabled = 'O';

  IF audit_trigger_function IS DISTINCT FROM 'reject_store_hub_audit_mutation' THEN
    RAISE EXCEPTION 'Expected enabled append-only audit trigger is missing or incompatible';
  END IF;

  SELECT COUNT(*)
    INTO orphan_count
    FROM public.store_hub_setup_invitations i
    LEFT JOIN public.users u ON u.id = i.redeemed_by
   WHERE i.redeemed_by IS NOT NULL
     AND u.id IS NULL;

  SELECT COUNT(*)
    INTO target_orphan_count
    FROM public.store_hub_setup_invitations i
    LEFT JOIN public.users u ON u.id = i.redeemed_by
   WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
     AND i.status = 'REDEEMED'
     AND i.redeemed_at = '2026-10-15T17:01:36.384087Z'::timestamptz
     AND i.redeemed_by IS NOT NULL
     AND u.id IS NULL;

  IF orphan_count > 1 OR (orphan_count = 1 AND target_orphan_count <> 1) THEN
    RAISE EXCEPTION 'Invitation redeemer drift differs from the one reviewed orphan; refusing repair';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.store_hub_setup_invitations i
     WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
       AND i.status = 'REDEEMED'
       AND i.redeemed_at IS DISTINCT FROM '2026-10-15T17:01:36.384087Z'::timestamptz
  ) THEN
    RAISE EXCEPTION 'Reviewed invitation redemption timestamp changed; refusing repair';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.store_hub_audit_events e
     WHERE e.request_id = 'migration:2026102002'
       AND e.action = 'STORE_HUB_INVITATION_REDEEMER_REFERENCE_REPAIRED'
  ) AND target_orphan_count = 1 THEN
    RAISE EXCEPTION 'Prior repair audit event exists while the reviewed orphan remains';
  END IF;
END;
$preflight$;

ALTER TABLE public.store_hub_setup_invitations
  DROP CONSTRAINT store_hub_setup_invitation_redemption_consistent;

ALTER TABLE public.store_hub_setup_invitations
  ADD CONSTRAINT store_hub_setup_invitation_redemption_consistent
  CHECK (
    (status = 'REDEEMED' AND redeemed_at IS NOT NULL)
    OR (status <> 'REDEEMED' AND redeemed_at IS NULL AND redeemed_by IS NULL)
  ) NOT VALID;

ALTER TABLE public.store_hub_setup_invitations
  VALIDATE CONSTRAINT store_hub_setup_invitation_redemption_consistent;

DO $repair$
DECLARE
  repaired_count BIGINT;
BEGIN
  INSERT INTO public.store_hub_audit_events
    (business_id, actor_user_id, action, target_type, target_id, reason, request_id, metadata)
  SELECT i.business_id,
         NULL,
         'STORE_HUB_INVITATION_REDEEMER_REFERENCE_REPAIRED',
         'STORE_HUB_SETUP_INVITATION',
         i.id::text,
         'Removed an orphaned redeemer link while preserving the invitation redemption status and timestamp.',
         'migration:2026102002',
         jsonb_build_object(
           'repair', 'orphan_redeemed_by_reference_to_null',
           'priorRedeemedByUserId', i.redeemed_by::text,
           'invitationStatus', i.status,
           'redeemedAt', i.redeemed_at
         )
    FROM public.store_hub_setup_invitations i
    LEFT JOIN public.users u ON u.id = i.redeemed_by
   WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
     AND i.status = 'REDEEMED'
     AND i.redeemed_at = '2026-10-15T17:01:36.384087Z'::timestamptz
     AND i.redeemed_by IS NOT NULL
     AND u.id IS NULL;

  UPDATE public.store_hub_setup_invitations i
     SET redeemed_by = NULL
   WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
     AND i.status = 'REDEEMED'
     AND i.redeemed_at = '2026-10-15T17:01:36.384087Z'::timestamptz
     AND i.redeemed_by IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.users u WHERE u.id = i.redeemed_by
     );
  GET DIAGNOSTICS repaired_count = ROW_COUNT;

  IF repaired_count > 1 THEN
    RAISE EXCEPTION 'Invitation repair affected more than the one reviewed row';
  END IF;
END;
$repair$;

DO $constraint$
DECLARE
  existing_definition TEXT;
  redeemed_by_attnum SMALLINT;
BEGIN
  SELECT pg_get_constraintdef(c.oid, true)
    INTO existing_definition
    FROM pg_constraint c
   WHERE c.conrelid = 'public.store_hub_setup_invitations'::regclass
     AND c.conname = 'store_hub_setup_invitations_redeemed_by_fkey'
     AND c.contype = 'f';

  IF existing_definition IS NOT NULL
     AND (lower(existing_definition) NOT LIKE '%foreign key (redeemed_by)%'
       OR lower(existing_definition) NOT LIKE '%references users(id)%'
       OR lower(existing_definition) NOT LIKE '%on delete set null%') THEN
    RAISE EXCEPTION 'Existing invitation redeemer foreign key has an incompatible definition';
  END IF;

  SELECT a.attnum::smallint
    INTO redeemed_by_attnum
    FROM pg_attribute a
   WHERE a.attrelid = 'public.store_hub_setup_invitations'::regclass
     AND a.attname = 'redeemed_by'
     AND NOT a.attisdropped;

  IF existing_definition IS NULL AND EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = 'public.store_hub_setup_invitations'::regclass
       AND c.contype = 'f'
       AND c.conkey @> ARRAY[redeemed_by_attnum]::smallint[]
  ) THEN
    RAISE EXCEPTION 'An unrecognized foreign key already covers redeemed_by; refusing to add a duplicate';
  END IF;

  IF existing_definition IS NULL THEN
    ALTER TABLE public.store_hub_setup_invitations
      ADD CONSTRAINT store_hub_setup_invitations_redeemed_by_fkey
      FOREIGN KEY (redeemed_by) REFERENCES public.users(id) ON DELETE SET NULL
      NOT VALID;
  END IF;
END;
$constraint$;

ALTER TABLE public.store_hub_setup_invitations
  VALIDATE CONSTRAINT store_hub_setup_invitations_redeemed_by_fkey;

DO $verify$
DECLARE
  orphan_count BIGINT;
  repaired_row_count BIGINT;
BEGIN
  SELECT COUNT(*)
    INTO orphan_count
    FROM public.store_hub_setup_invitations i
    LEFT JOIN public.users u ON u.id = i.redeemed_by
   WHERE i.redeemed_by IS NOT NULL
     AND u.id IS NULL;

  SELECT COUNT(*)
    INTO repaired_row_count
    FROM public.store_hub_setup_invitations i
   WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
     AND i.status = 'REDEEMED'
     AND i.redeemed_at = '2026-10-15T17:01:36.384087Z'::timestamptz
     AND i.redeemed_by IS NULL;

  IF orphan_count <> 0 OR repaired_row_count <> 1 THEN
    RAISE EXCEPTION 'Invitation redeemer repair postcondition failed';
  END IF;
END;
$verify$;

COMMIT;
