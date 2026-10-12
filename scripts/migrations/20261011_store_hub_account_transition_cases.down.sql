BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM store_hub_account_transition_cases)
     OR EXISTS (SELECT 1 FROM store_hub_account_transition_case_events) THEN
    RAISE EXCEPTION 'Cannot remove Store Hub account transition case records; preserve and reconcile the protected decision history first.';
  END IF;
END $$;

DROP TABLE IF EXISTS store_hub_account_transition_case_events;
DROP TABLE IF EXISTS store_hub_account_transition_cases;
DROP FUNCTION IF EXISTS prevent_store_hub_transition_event_mutation();

COMMIT;
