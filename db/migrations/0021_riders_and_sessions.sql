-- 1) Riders apply by themselves (city, vehicle, both sides of the identity card) and the owner says yes or no, like a shop.
CREATE TABLE rider_applications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  city_id     uuid NOT NULL REFERENCES cities(id),
  vehicle     text NOT NULL,
  id_front    text NOT NULL,
  id_back     text NOT NULL,
  note        text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason      text,
  decided_by  uuid REFERENCES users(id),
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX rider_applications_one_open ON rider_applications(user_id) WHERE status = 'pending';
CREATE INDEX rider_applications_user_idx ON rider_applications(user_id);
CREATE INDEX rider_applications_city_idx ON rider_applications(city_id, status);
CREATE INDEX rider_applications_decided_by_idx ON rider_applications(decided_by);
ALTER TABLE rider_applications ENABLE ROW LEVEL SECURITY;

-- 2) A login no longer ends because one answer got lost on a bad line: the key before the last one works until the new one was used.
--    remember = false: a login that should not outlive the day.
ALTER TABLE sessions ADD COLUMN prev_hash text, ADD COLUMN remember boolean NOT NULL DEFAULT true;

-- 3) Which of the three working apps a phone key belongs to: each rings only for its own work.
ALTER TABLE device_watch ADD COLUMN app text NOT NULL DEFAULT 'admin' CHECK (app IN ('admin','seller','rider'));

-- 4) Everybody chooses which kinds of news may ring. Muted kinds still stand in the list inside the app.
ALTER TABLE notification_preferences ADD COLUMN muted text[] NOT NULL DEFAULT '{}';
