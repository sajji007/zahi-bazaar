-- How many emails each company has taken from us, per day in Pakistan, so the owner can see what is left of his plan. Numbers only, no addresses.
CREATE TABLE IF NOT EXISTS outside_usage (
  code   text NOT NULL,
  day    date NOT NULL,
  sent   integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  PRIMARY KEY (code, day)
);
ALTER TABLE outside_usage ENABLE ROW LEVEL SECURITY;
-- the size of the owner's plan; empty = the usual size of the plan he starts with, 0 = no limit
ALTER TABLE outside_services ADD COLUMN IF NOT EXISTS day_limit integer CHECK (day_limit >= 0), ADD COLUMN IF NOT EXISTS month_limit integer CHECK (month_limit >= 0);
