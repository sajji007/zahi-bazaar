-- Own title and visible text of a category page, for people who come from a search engine. Written by the owner; empty = nothing is shown.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS seo_title text;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS seo_text_en text;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS seo_text_ur text;
