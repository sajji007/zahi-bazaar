-- Log in with Google. `google_sub` is Google's own lasting number of the person (an email address can change hands, this cannot).
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;
-- The browser gives the finished login to our Android app with a one-time code. Only the app that asked can use it: it alone knows the word behind `challenge`.
CREATE TABLE IF NOT EXISTS login_handoffs (
  code_hash   text PRIMARY KEY,
  challenge   text NOT NULL,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
