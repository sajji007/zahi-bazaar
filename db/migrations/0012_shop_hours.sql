-- Shop opening hours (Pakistan time). A shop that is closed now takes no new orders and shows when it opens.
-- opens_at/closes_at NULL = open all day; closed_days uses 0 = Sunday … 6 = Saturday; is_closed_now = "closed for now" switch.
ALTER TABLE stores ADD COLUMN IF NOT EXISTS opens_at time;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS closes_at time;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS closed_days smallint[] NOT NULL DEFAULT ARRAY[]::smallint[];
ALTER TABLE stores ADD COLUMN IF NOT EXISTS is_closed_now boolean NOT NULL DEFAULT false;
