BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.notifications
    WHERE type IN (
      'STORE_HUB_VERIFICATION_UPDATED',
      'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
      'STORE_HUB_PAYOUT_CHANGE_REQUESTED'
    )
  ) THEN
    RAISE EXCEPTION 'Cannot remove Store Hub notification types while matching notifications exist.';
  END IF;
END $$;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED',
    'TRUST_SCORE_CHANGED', 'BADGE_EARNED', 'BADGE_LOST', 'RISK_WARNING',
    'VERIFICATION_EXPIRING', 'INFO_REQUESTED', 'MESSAGE', 'GENERAL'
  ));

COMMIT;
