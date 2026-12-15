-- ============================================================
-- Accounts Department Schema
-- Run ONCE in Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- 1) Accountant users (credentials + access status)
CREATE TABLE IF NOT EXISTS public.account_users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'paused', 'revoked')),
  created_by  TEXT,
  last_login  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- 2) Confirmation Orders
CREATE TABLE IF NOT EXISTS public.confirmation_orders (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name   TEXT NOT NULL,
  project       TEXT DEFAULT '',
  amount        NUMERIC DEFAULT 0,
  currency      TEXT DEFAULT 'USD',
  date          DATE,
  status        TEXT NOT NULL DEFAULT 'Draft'
                  CHECK (status IN ('Draft', 'Sent', 'Signed')),
  file_url      TEXT,
  signed_file_url TEXT,
  notes         TEXT,
  created_by    TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- 3) Account Documents (central library)
CREATE TABLE IF NOT EXISTS public.account_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type          TEXT DEFAULT 'document',
  title         TEXT NOT NULL,
  file_url      TEXT,
  tags          TEXT[] DEFAULT '{}',
  linked_order_id UUID,
  uploaded_by   TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- 4) Activity Log (audit trail)
CREATE TABLE IF NOT EXISTS public.account_activity_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email  TEXT,
  action      TEXT,
  module      TEXT,
  details     JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ── RLS ─────────────────────────────────────────────────────
ALTER TABLE public.account_users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.confirmation_orders   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_documents     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_activity_log  ENABLE ROW LEVEL SECURITY;

-- Permissive policies (internal tool — anon + authenticated can access)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='account_users'        AND policyname='accounts_open') THEN
    CREATE POLICY accounts_open ON public.account_users        FOR ALL TO anon, authenticated USING (true) WITH CHECK (true); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='confirmation_orders'  AND policyname='accounts_open') THEN
    CREATE POLICY accounts_open ON public.confirmation_orders  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='account_documents'    AND policyname='accounts_open') THEN
    CREATE POLICY accounts_open ON public.account_documents    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='account_activity_log' AND policyname='accounts_open') THEN
    CREATE POLICY accounts_open ON public.account_activity_log FOR ALL TO anon, authenticated USING (true) WITH CHECK (true); END IF;
END $$;

-- ── SECURITY DEFINER helpers so the accountant (anon) can read ──
-- existing protected tables without needing a JWT session.

CREATE OR REPLACE FUNCTION accounts_get_expenses()
RETURNS SETOF public.expenses
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$ SELECT * FROM public.expenses ORDER BY payment_date DESC NULLS LAST; $$;

CREATE OR REPLACE FUNCTION accounts_get_salaries()
RETURNS SETOF public.salaries
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$ SELECT * FROM public.salaries WHERE deleted_at IS NULL ORDER BY id DESC; $$;

GRANT EXECUTE ON FUNCTION accounts_get_expenses()  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION accounts_get_salaries()  TO anon, authenticated;
