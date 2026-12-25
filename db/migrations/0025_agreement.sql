-- The shop's agreement, signed on the phone. A signature is never changed or deleted: it keeps the exact words that were signed.
CREATE TABLE seller_agreement_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seller_id uuid NOT NULL REFERENCES sellers(id), user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  version integer NOT NULL, signed_name text NOT NULL, signature_path text NOT NULL, facts jsonb NOT NULL, body_en text NOT NULL, body_ur text NOT NULL, body_hash text NOT NULL,
  user_agent text, signed_at timestamptz NOT NULL DEFAULT now(), UNIQUE (seller_id, version));
CREATE INDEX seller_agreement_user_idx ON seller_agreement_signatures(user_id);
ALTER TABLE seller_agreement_signatures ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION zb_agreement_fixed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS NULL AND (to_jsonb(NEW) - 'user_id') = (to_jsonb(OLD) - 'user_id') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'a signed agreement cannot be changed'; END $$;
CREATE TRIGGER seller_agreement_fixed BEFORE UPDATE OR DELETE ON seller_agreement_signatures FOR EACH ROW EXECUTE FUNCTION zb_agreement_fixed();
ALTER TABLE sellers ADD COLUMN ntn text, ADD COLUMN strn text;
ALTER TABLE seller_documents ADD COLUMN purged_at timestamptz;
