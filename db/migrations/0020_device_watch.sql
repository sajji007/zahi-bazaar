-- The admin app on the owner's phone asks for his news with a key of its own. The key opens nothing but the titles of his own
-- notifications, only its hash is kept, and it ends when he logs out everywhere or changes his password.
CREATE TABLE device_watch (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash    text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  seen_until  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX device_watch_user_idx ON device_watch(user_id);
ALTER TABLE device_watch ENABLE ROW LEVEL SECURITY;
