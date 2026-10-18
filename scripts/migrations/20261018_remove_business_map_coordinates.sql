BEGIN;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_map_coordinates_davao_check,
  DROP CONSTRAINT IF EXISTS businesses_map_coordinates_pair_check,
  DROP COLUMN IF EXISTS latitude,
  DROP COLUMN IF EXISTS longitude;

COMMIT;
