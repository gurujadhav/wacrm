-- ============================================================
-- 071: Web Push subscriptions
--
-- One row per browser (PushSubscription endpoint) that a member
-- switched "Browser notifications" on in. The WhatsApp webhook sends
-- each new inbound customer message to every row of the account, so
-- the alert arrives even with every wacrm tab closed.
--
-- Only server code touches this table (service role, after the API
-- route has checked the session). RLS is on with NO policies, so the
-- table grants from 064 give anon/authenticated nothing: they can't
-- read another member's push keys. The endpoint is UNIQUE: the same
-- browser re-subscribing (or another user signing in on it) moves the
-- row instead of duplicating it.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_account
  ON push_subscriptions(account_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON push_subscriptions(user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS set_updated_at ON push_subscriptions;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Deliberately no CREATE POLICY: deny-all for every non-service role.
