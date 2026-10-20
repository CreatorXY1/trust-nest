BEGIN;

LOCK TABLE public.store_hub_audit_events IN SHARE ROW EXCLUSIVE MODE;

DO $migration$
DECLARE
  orphan_count BIGINT;
  trigger_function TEXT;
  existing_constraint TEXT;
BEGIN
  SELECT p.proname
    INTO trigger_function
    FROM pg_trigger t
    JOIN pg_class r ON r.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = r.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
   WHERE n.nspname = 'public'
     AND r.relname = 'store_hub_audit_events'
     AND t.tgname = 'trg_store_hub_audit_events_append_only'
     AND NOT t.tgisinternal
     AND t.tgenabled <> 'D';

  IF trigger_function IS DISTINCT FROM 'reject_store_hub_audit_mutation' THEN
    RAISE EXCEPTION 'Expected enabled append-only trigger is missing or incompatible; refusing audit repair';
  END IF;

  SELECT COUNT(*)
    INTO orphan_count
    FROM public.store_hub_audit_events e
    LEFT JOIN public.users u ON u.id = e.actor_user_id
   WHERE e.actor_user_id IS NOT NULL
     AND u.id IS NULL;

  IF orphan_count > 2 THEN
    RAISE EXCEPTION 'Found % orphan audit actor references; approved repair is bounded to at most 2', orphan_count;
  END IF;

  SELECT pg_get_constraintdef(c.oid, true)
    INTO existing_constraint
    FROM pg_constraint c
   WHERE c.conrelid = 'public.store_hub_audit_events'::regclass
     AND c.conname = 'store_hub_audit_events_actor_user_id_fkey'
     AND c.contype = 'f';

  IF existing_constraint IS NOT NULL
     AND (lower(existing_constraint) NOT LIKE '%foreign key (actor_user_id)%'
       OR lower(existing_constraint) NOT LIKE '%references users(id)%'
       OR lower(existing_constraint) NOT LIKE '%on delete set null%') THEN
    RAISE EXCEPTION 'Existing actor user foreign key has an incompatible definition: %', existing_constraint;
  END IF;

  IF orphan_count > 0 THEN
    INSERT INTO public.store_hub_audit_events
      (business_id, actor_user_id, action, target_type, target_id, reason, request_id, metadata)
    SELECT e.business_id,
           NULL,
           'AUDIT_ACTOR_REFERENCE_REDACTED',
           'SCHEMA_REMEDIATION',
           'store_hub_audit_events.actor_user_id',
           'Orphan actor references were nulled before restoring the actor user foreign key.',
           'migration:2026102001',
           jsonb_build_object('repair', 'orphan_actor_user_id_to_null', 'count', COUNT(*))
      FROM public.store_hub_audit_events e
      LEFT JOIN public.users u ON u.id = e.actor_user_id
     WHERE e.actor_user_id IS NOT NULL
       AND u.id IS NULL
     GROUP BY e.business_id;

    DROP TRIGGER trg_store_hub_audit_events_append_only ON public.store_hub_audit_events;

    UPDATE public.store_hub_audit_events e
       SET actor_user_id = NULL
     WHERE e.actor_user_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = e.actor_user_id);

    CREATE TRIGGER trg_store_hub_audit_events_append_only
    BEFORE UPDATE OR DELETE ON public.store_hub_audit_events
    FOR EACH ROW EXECUTE FUNCTION public.reject_store_hub_audit_mutation();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class r ON r.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = r.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE n.nspname = 'public'
      AND r.relname = 'store_hub_audit_events'
      AND t.tgname = 'trg_store_hub_audit_events_append_only'
      AND p.proname = 'reject_store_hub_audit_mutation'
      AND NOT t.tgisinternal
      AND t.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Append-only audit trigger was not restored';
  END IF;
END;
$migration$;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'public.store_hub_audit_events'::regclass
      AND c.conname = 'store_hub_audit_events_actor_user_id_fkey'
      AND c.contype = 'f'
  ) THEN
    ALTER TABLE public.store_hub_audit_events
      ADD CONSTRAINT store_hub_audit_events_actor_user_id_fkey
      FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL
      NOT VALID;
  END IF;
END;
$constraint$;

ALTER TABLE public.store_hub_audit_events
  VALIDATE CONSTRAINT store_hub_audit_events_actor_user_id_fkey;

DO $verify$
DECLARE
  orphan_count BIGINT;
BEGIN
  SELECT COUNT(*)
    INTO orphan_count
    FROM public.store_hub_audit_events e
    LEFT JOIN public.users u ON u.id = e.actor_user_id
   WHERE e.actor_user_id IS NOT NULL
     AND u.id IS NULL;
  IF orphan_count <> 0 THEN
    RAISE EXCEPTION 'Audit actor repair postcondition failed: % orphan references remain', orphan_count;
  END IF;
END;
$verify$;

COMMIT;
