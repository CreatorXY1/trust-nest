BEGIN;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(9,6);

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.businesses'::regclass
       AND conname = 'businesses_map_coordinates_pair_check'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_map_coordinates_pair_check
      CHECK ((latitude IS NULL) = (longitude IS NULL)) NOT VALID;
  END IF;
END;
$constraint$;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.businesses'::regclass
       AND conname = 'businesses_map_coordinates_davao_check'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_map_coordinates_davao_check
      CHECK (latitude IS NULL OR (latitude BETWEEN 6.8 AND 7.5 AND longitude BETWEEN 125.1 AND 126.1)) NOT VALID;
  END IF;
END;
$constraint$;

ALTER TABLE public.businesses
  VALIDATE CONSTRAINT businesses_map_coordinates_pair_check;
ALTER TABLE public.businesses
  VALIDATE CONSTRAINT businesses_map_coordinates_davao_check;

COMMIT;
