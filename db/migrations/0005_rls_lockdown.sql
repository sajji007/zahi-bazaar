-- Migration 0005: defence in depth.
-- Clients never talk to PostgreSQL directly; the API (table owner role) enforces authorization.
-- On Supabase, the "anon" and "authenticated" roles could otherwise read tables through the
-- auto-generated REST API. Enabling RLS with NO policies denies them everything, while the
-- owner role used by the Zahi Bazaar API is unaffected (no FORCE).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;
