-- Shop location (GPS point picked by the shop owner or Zahi staff). Optional: an address alone still works.
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS latitude numeric(9,6);
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS longitude numeric(9,6);
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS location_updated_at timestamptz;
DO $$ BEGIN
  ALTER TABLE sellers ADD CONSTRAINT sellers_location_range CHECK (
    (latitude IS NULL AND longitude IS NULL) OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
