-- A deleted place gives its name free, so the owner can add it again.
ALTER TABLE areas DROP CONSTRAINT IF EXISTS areas_city_id_name_en_key;
CREATE UNIQUE INDEX IF NOT EXISTS areas_city_name_live ON areas (city_id, name_en) WHERE deleted_at IS NULL;
