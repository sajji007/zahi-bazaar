-- Migration 0009: photos kept in the database until Cloudflare R2 is switched on.
-- R2 needs a payment card on the Cloudflare account (the owner's decision). Until then the API stores uploaded
-- files here (MEDIA_FALLBACK=database), with a size cap. When R2 is added, the files are copied to R2 with the
-- same keys (no link changes) and removed from this table.
CREATE TABLE media_blobs (
  bucket       text NOT NULL CHECK (bucket IN ('public', 'private')),
  storage_key  text NOT NULL,
  content_type text NOT NULL,
  byte_size    integer NOT NULL CHECK (byte_size > 0),
  data         bytea NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, storage_key)
);
-- Same defence as 0005: Supabase's REST roles get nothing; the API (owner) is unaffected.
ALTER TABLE media_blobs ENABLE ROW LEVEL SECURITY;

-- Cloud backups copied to the owner's PC by the Windows control room are recorded as kind 'offline_export'
-- (who took it is requested_by); details holds the table and file counts.
ALTER TABLE backup_records ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
