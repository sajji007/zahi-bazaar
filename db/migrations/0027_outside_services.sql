-- Keys of outside companies that the owner writes in Admin: who sends our emails, and log in with Google. The secret part is encrypted with DATA_ENCRYPTION_KEY,
-- is never shown again and is not part of a backup. At most one company sends the emails.
CREATE TABLE IF NOT EXISTS outside_services (
  code        text PRIMARY KEY CHECK (code IN ('resend','brevo','mailjet','cloudflare','google')),
  kind        text NOT NULL CHECK (kind IN ('email','login')),
  enabled     boolean NOT NULL DEFAULT false,
  public_id   text,
  secret_enc  text NOT NULL,
  tested_at   timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS outside_one_mail ON outside_services (kind) WHERE enabled AND kind = 'email';
ALTER TABLE outside_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_handoffs ENABLE ROW LEVEL SECURITY;
