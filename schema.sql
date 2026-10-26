-- TrustNest PostgreSQL schema
-- Matches backend routes in server.cjs

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SEQUENCE IF NOT EXISTS store_hub_employee_id_seq AS BIGINT START WITH 1;

-- ============================================================
--  Shared trigger helper
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
--  Users
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  first_name TEXT,
  middle_name TEXT,
  last_name TEXT,
  email TEXT,
  password_hash TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'buyer'
    CHECK (role IN ('buyer', 'seller', 'store_hub', 'admin')),
  admin_role TEXT
    CHECK (
      admin_role IS NULL OR admin_role = 'ADMIN'
    ),
  admin_employee_id TEXT,
  store_hub_employee_id TEXT,
  admin_department TEXT,
  seller_type TEXT CHECK (seller_type IS NULL OR seller_type = 'business'),
  seller_onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (seller_onboarding_step BETWEEN 1 AND 5),
  seller_onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  seller_can_sell BOOLEAN NOT NULL DEFAULT FALSE,
  business_type TEXT,
  store_name TEXT,
  business_address TEXT,
  business_city TEXT,
  business_country TEXT,
  government_id_number TEXT,
  business_registration_number TEXT,
  tax_identification_number TEXT,
  payout_method TEXT,
  payout_account TEXT,
  preferred_currency TEXT,
  email_verification_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (email_verification_status IN ('PENDING','VERIFIED','REJECTED')),
  email_verified_at TIMESTAMPTZ,
  phone_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (phone_verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED')),
  phone_verified_at TIMESTAMPTZ,
  birthdate DATE,
  age INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 130),
  sex TEXT,
  marital_status TEXT,
  lives_in TEXT,
  avatar_url TEXT,
  deletion_requested_at TIMESTAMPTZ,
  deletion_scheduled_for TIMESTAMPTZ,
  auth_token_version INTEGER NOT NULL DEFAULT 0 CHECK (auth_token_version >= 0),
  account_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CONSTRAINT users_account_status_check CHECK (account_status IN ('ACTIVE','SUSPENDED')),
  account_status_reason TEXT,
  account_status_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  account_status_changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0 CHECK (total_orders >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_store_hub_employee_id_format CHECK (
    store_hub_employee_id IS NULL OR store_hub_employee_id ~ '^SH-[0-9]{9}$'
  )
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status_changed_by UUID REFERENCES users(id) ON DELETE SET NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_account_status_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_account_status_check
      CHECK (account_status IN ('ACTIVE','SUSPENDED'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_users_account_status ON users (account_status, role);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('buyer', 'seller', 'store_hub', 'admin'));
CREATE INDEX IF NOT EXISTS idx_users_admin_role ON users (admin_role);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique ON users (LOWER(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users (email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_admin_employee_id_unique ON users (admin_employee_id) WHERE admin_employee_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_store_hub_employee_id_unique ON users (store_hub_employee_id) WHERE store_hub_employee_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS admin_user_account_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  previous_status TEXT NOT NULL CHECK (previous_status IN ('ACTIVE','SUSPENDED')),
  new_status TEXT NOT NULL CHECK (new_status IN ('ACTIVE','SUSPENDED')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (previous_status <> new_status)
);
CREATE INDEX IF NOT EXISTS idx_admin_user_account_status_events_target
  ON admin_user_account_status_events (target_user_id, created_at DESC);
CREATE OR REPLACE FUNCTION prevent_admin_user_account_status_event_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Admin user account status events are append-only.' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_admin_user_account_status_events_append_only ON admin_user_account_status_events;
CREATE TRIGGER trg_admin_user_account_status_events_append_only
BEFORE UPDATE OR DELETE ON admin_user_account_status_events
FOR EACH ROW EXECUTE FUNCTION prevent_admin_user_account_status_event_mutation();

-- Add Google OAuth support
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE;
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users (google_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id_unique 
ON users (google_id) WHERE google_id IS NOT NULL;


ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_admin_role_check;

UPDATE users
    SET admin_role = 'ADMIN',
       admin_department = NULL
  WHERE role = 'admin';

ALTER TABLE users
  ADD CONSTRAINT users_admin_role_check CHECK (
    admin_role IS NULL OR admin_role = 'ADMIN'
  );

-- ============================================================
--  Admin Access Codes (standalone codes for admin registration)
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id TEXT NOT NULL,
  credential_hash TEXT NOT NULL UNIQUE,
  target_team TEXT NOT NULL CHECK (target_team IN (
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS',
    'FINANCE_AND_ESCROW',
    'PLATFORM_GOVERNANCE'
  )),
  target_functional_role TEXT NOT NULL CHECK (target_functional_role IN (
    'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
  )),
  target_modules TEXT[] NOT NULL DEFAULT '{}',
  target_permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_team TEXT CHECK (created_by_team IS NULL OR created_by_team IN (
    'TRUST_SAFETY_AND_RESOLUTION', 'MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
  )),
  created_by_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  consumed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_enrollments_one_active_per_employee
  ON admin_enrollments (employee_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_admin_enrollments_lifecycle
  ON admin_enrollments (consumed_at, revoked_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_admin_enrollments_created_by
  ON admin_enrollments (created_by);

CREATE INDEX IF NOT EXISTS idx_admin_enrollments_employee_id
  ON admin_enrollments (employee_id);

-- ============================================================
--  Admin Assignments (Governed Model A)
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team TEXT NOT NULL CHECK (team IN (
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS',
    'FINANCE_AND_ESCROW',
    'PLATFORM_GOVERNANCE'
  )),
  functional_role TEXT NOT NULL CHECK (functional_role IN (
    'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
  )),
  modules TEXT[] NOT NULL DEFAULT '{}',
  permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN (
    'ACTIVE', 'SUSPENDED', 'REVOKED'
  )),
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  suspended_at TIMESTAMPTZ,
  suspended_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);

-- INV-A: At most one ACTIVE assignment per admin
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_per_admin
  ON admin_assignments (user_id) WHERE status = 'ACTIVE';

-- INV-M: At most one ACTIVE Team Leader per functional team
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_team_leader_per_team
  ON admin_assignments (team, functional_role)
  WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER';

CREATE INDEX IF NOT EXISTS idx_admin_assignments_user_active
  ON admin_assignments (user_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_admin_assignments_team_active
  ON admin_assignments (team) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_admin_assignments_team_role_active
  ON admin_assignments (team, functional_role) WHERE status = 'ACTIVE';

-- ============================================================
--  Seller Management Actions
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_seller_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL CHECK (
    action_type IN (
      'TRAINING_PROVIDED',
      'SUPPORT_NOTE',
      'WARNING_ISSUED',
      'PENALTY_APPLIED',
      'APPROVED_FOR_LISTING',
      'SENT_BACK_FOR_REVIEW'
    )
  ),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_seller_actions_seller_created
  ON admin_seller_actions (seller_id, created_at DESC);






-- ============================================================
--  Products
-- ============================================================
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Furniture',
  condition TEXT NOT NULL DEFAULT 'NEW' CHECK (condition IN ('NEW', 'USED')),
  condition_note TEXT,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  original_price NUMERIC(12,2) CHECK (original_price IS NULL OR original_price >= 0),
  seller_currency TEXT NOT NULL DEFAULT 'PHP' CHECK (seller_currency = 'PHP'),
  seller_price NUMERIC(12,2) CHECK (seller_price IS NULL OR seller_price >= 0),
  seller_original_price NUMERIC(12,2) CHECK (seller_original_price IS NULL OR seller_original_price >= 0),
  discount INTEGER CHECK (discount IS NULL OR (discount >= 0 AND discount <= 100)),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  specs JSONB NOT NULL DEFAULT '[]'::JSONB,
  variants JSONB NOT NULL DEFAULT '[]'::JSONB,
  escrow_fee NUMERIC(12,2) NOT NULL DEFAULT 2.50 CHECK (escrow_fee >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  archive_expires_at TIMESTAMPTZ,
  purged_at TIMESTAMPTZ,
  avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  sales_count INTEGER NOT NULL DEFAULT 0 CHECK (sales_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_products_updated_at ON products;
CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_products_seller_id ON products (seller_id);
CREATE INDEX IF NOT EXISTS idx_products_active_category ON products (is_active, category);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON products (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_sales_count ON products (sales_count DESC);
CREATE INDEX IF NOT EXISTS idx_products_price ON products (price);
CREATE INDEX IF NOT EXISTS idx_products_avg_rating ON products (avg_rating DESC);
CREATE INDEX IF NOT EXISTS idx_products_archive_status ON products (seller_id, archived_at, archive_expires_at, purged_at);


-- ============================================================
--  Orders
-- ============================================================
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (
      status IN (
        'PENDING',
        'PAYMENT_HELD',
        'CONFIRMED',
        'PROCESSING',
        'SHIPPED',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'HANDOVER_VERIFIED',
        'COMPLETED',
        'DISPUTED',
        'CANCELLED',
        'REFUNDED'
      )
    ),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  shipping NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  escrow_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (escrow_fee >= 0),
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  shipping_address JSONB NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'CARD',
  payment_intent_id TEXT,
  checkout_key TEXT,
  courier_partner TEXT,
  courier_tracking_id TEXT,
  courier_label_url TEXT,
  pickup_requested_at TIMESTAMPTZ,
  estimated_delivery_date TIMESTAMPTZ,
  delivery_proof_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders;
CREATE TRIGGER trg_orders_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON orders (buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_buyer_checkout_key
  ON orders (buyer_id, checkout_key) WHERE checkout_key IS NOT NULL;

-- One-time server-issued delivery handover tokens. The signed QR payload is
-- never trusted by itself; this row binds its hash to the buyer/order and is
-- consumed inside the same transaction as the handover and escrow release.
CREATE TABLE IF NOT EXISTS order_handover_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_handover_tokens_active
  ON order_handover_tokens (order_id, buyer_id, expires_at)
  WHERE consumed_at IS NULL;

-- ============================================================
--  Escrow Financial Management
-- ============================================================
CREATE TABLE IF NOT EXISTS seller_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  available_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  held_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (held_balance >= 0),
  released_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (released_balance >= 0),
  refunded_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (refunded_balance >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_seller_wallets_updated_at ON seller_wallets;
CREATE TRIGGER trg_seller_wallets_updated_at
BEFORE UPDATE ON seller_wallets
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_seller_wallets_seller_id ON seller_wallets (seller_id);

CREATE TABLE IF NOT EXISTS escrow_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  refunded_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  financial_state TEXT NOT NULL DEFAULT 'HELD'
    CHECK (financial_state IN ('HELD','PENDING_RELEASE','RELEASED','REFUNDED','PARTIALLY_REFUNDED','FROZEN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, seller_id)
);

CREATE INDEX IF NOT EXISTS idx_escrow_payments_order_seller ON escrow_payments (order_id, seller_id);
CREATE INDEX IF NOT EXISTS idx_escrow_payments_seller_state ON escrow_payments (seller_id, financial_state);
CREATE INDEX IF NOT EXISTS idx_escrow_payments_state_order ON escrow_payments (financial_state, order_id);

CREATE TABLE IF NOT EXISTS escrow_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  seller_id UUID REFERENCES users(id) ON DELETE SET NULL,
  buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  transaction_type TEXT NOT NULL
    CHECK (transaction_type IN ('PAYMENT_HELD','RELEASE','REFUND','PARTIAL_REFUND','ADJUSTMENT','REVERSAL')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  balance_before NUMERIC(14,2) NOT NULL CHECK (balance_before >= 0),
  balance_after NUMERIC(14,2) NOT NULL CHECK (balance_after >= 0),
  reference_id TEXT,
  notes TEXT,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escrow_ledger_order ON escrow_ledger (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escrow_ledger_seller ON escrow_ledger (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escrow_ledger_type ON escrow_ledger (transaction_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escrow_ledger_reference ON escrow_ledger (reference_id);

CREATE TABLE IF NOT EXISTS settlement_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  release_method TEXT NOT NULL
    CHECK (release_method IN ('AUTO','MANUAL','ADMIN_OVERRIDE')),
  status TEXT NOT NULL DEFAULT 'COMPLETED'
    CHECK (status IN ('PENDING','PROCESSING','COMPLETED','FAILED')),
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_settlement_releases_unique_completed
  ON settlement_releases (order_id, seller_id) WHERE status = 'COMPLETED';

DROP TRIGGER IF EXISTS trg_settlement_releases_updated_at ON settlement_releases;
CREATE TRIGGER trg_settlement_releases_updated_at
BEFORE UPDATE ON settlement_releases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_settlement_releases_seller ON settlement_releases (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_settlement_releases_order ON settlement_releases (order_id);
CREATE INDEX IF NOT EXISTS idx_settlement_releases_status ON settlement_releases (status);

CREATE TABLE IF NOT EXISTS escrow_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  refund_type TEXT NOT NULL CHECK (refund_type IN ('FULL','PARTIAL')),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING','PROCESSING','COMPLETED','FAILED')),
  reason TEXT,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_full
  ON escrow_refunds (order_id, seller_id) WHERE refund_type = 'FULL';
CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_partial
  ON escrow_refunds (order_id, seller_id, amount) WHERE refund_type = 'PARTIAL';

CREATE INDEX IF NOT EXISTS idx_escrow_refunds_order_seller ON escrow_refunds (order_id, seller_id);
CREATE INDEX IF NOT EXISTS idx_escrow_refunds_created ON escrow_refunds (created_at DESC);

CREATE TABLE IF NOT EXISTS escrow_freezes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'FROZEN' CHECK (status IN ('FROZEN','UNFROZEN','RESOLVED')),
  reason TEXT,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_freezes_unique_frozen
  ON escrow_freezes (order_id, seller_id) WHERE status = 'FROZEN';

CREATE INDEX IF NOT EXISTS idx_escrow_freezes_order_seller ON escrow_freezes (order_id, seller_id);
CREATE INDEX IF NOT EXISTS idx_escrow_freezes_status ON escrow_freezes (status);

CREATE TABLE IF NOT EXISTS escrow_review_timers (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  remaining_seconds INTEGER NOT NULL CHECK (remaining_seconds >= 0),
  running_since TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT escrow_review_timer_one_state CHECK (
    (completed_at IS NOT NULL AND running_since IS NULL AND paused_at IS NULL)
    OR (completed_at IS NULL AND running_since IS NOT NULL AND paused_at IS NULL)
    OR (completed_at IS NULL AND running_since IS NULL AND paused_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_escrow_review_timers_running
  ON escrow_review_timers (running_since) WHERE completed_at IS NULL AND paused_at IS NULL;

CREATE TABLE IF NOT EXISTS escrow_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
  reason TEXT,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escrow_adjustments_order_seller ON escrow_adjustments (order_id, seller_id);
CREATE INDEX IF NOT EXISTS idx_escrow_adjustments_created ON escrow_adjustments (created_at DESC);

CREATE TABLE IF NOT EXISTS audit_trail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  amount NUMERIC(14,2),
  ip_address INET,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_trail_user ON audit_trail (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_trail_order ON audit_trail (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_trail_action ON audit_trail (action, created_at DESC);

-- ============================================================
-- Governed Case Dockets & Information Requests (Job 2.8)
-- ============================================================
CREATE TABLE IF NOT EXISTS case_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'HANDOVER_FAILURE',
    'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'
  )),
  case_id TEXT NOT NULL,
  admin_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  granted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  access_level TEXT NOT NULL DEFAULT 'READ_ONLY_DOCKET'
    CHECK (access_level IN ('READ_ONLY_DOCKET')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  revocation_reason VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT case_access_grants_valid_window CHECK (expires_at > created_at),
  CONSTRAINT chk_revocation_fields_consistent CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_case_access_grants_lookup
  ON case_access_grants (admin_id, case_type, case_id, expires_at)
  WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unrevoked_grant_per_admin_case
  ON case_access_grants (admin_id, case_type, case_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS case_rfis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'HANDOVER_FAILURE',
    'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'
  )),
  case_id TEXT NOT NULL,
  requesting_team TEXT NOT NULL CHECK (requesting_team IN (
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG', 'STORE_HUB_AND_ACCOUNT_OPERATIONS', 'FINANCE_AND_ESCROW'
  )),
  target_team TEXT NOT NULL CHECK (target_team IN (
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG', 'STORE_HUB_AND_ACCOUNT_OPERATIONS', 'FINANCE_AND_ESCROW'
  )),
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 120),
  question TEXT NOT NULL CHECK (char_length(question) BETWEEN 10 AND 2000),
  priority TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED', 'RESOLVED', 'REJECTED', 'CANCELLED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at TIMESTAMPTZ,
  response_text TEXT,
  response_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  responded_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  rejection_reason TEXT,
  rejected_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  rejected_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rfi_teams_distinct CHECK (requesting_team <> target_team)
);

DROP TRIGGER IF EXISTS trg_case_rfis_updated_at ON case_rfis;
CREATE TRIGGER trg_case_rfis_updated_at
BEFORE UPDATE ON case_rfis
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_rfis_case ON case_rfis (case_type, case_id);
CREATE INDEX IF NOT EXISTS idx_case_rfis_requesting_team ON case_rfis (requesting_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_target_team ON case_rfis (target_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_created_by ON case_rfis (created_by, created_at DESC);

CREATE TABLE IF NOT EXISTS case_rfi_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfi_id UUID NOT NULL REFERENCES case_rfis(id) ON DELETE RESTRICT,
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploader_team TEXT NOT NULL CHECK (uploader_team IN (
    'TRUST_SAFETY_AND_RESOLUTION',
    'MARKETPLACE_AND_CATALOG', 'STORE_HUB_AND_ACCOUNT_OPERATIONS', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
  )),
  phase TEXT NOT NULL CHECK (phase IN ('REQUEST', 'RESPONSE')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN (
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp'
  )),
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  storage_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_rfi_attachments_rfi
  ON case_rfi_attachments (rfi_id, phase);

CREATE OR REPLACE VIEW escrow_records AS
SELECT
  ep.id,
  ep.order_id,
  ep.seller_id,
  ep.buyer_id,
  ep.amount,
  ep.refunded_amount,
  ep.financial_state,
  o.status AS order_status,
  o.total AS order_total,
  sw.available_balance,
  sw.held_balance,
  sw.released_balance,
  sw.refunded_balance,
  ep.created_at,
  ep.updated_at
FROM escrow_payments ep
JOIN orders o ON o.id = ep.order_id
LEFT JOIN seller_wallets sw ON sw.seller_id = ep.seller_id;

-- ============================================================
--  Order Items
-- ============================================================
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_seller_id ON order_items (seller_id);

-- ============================================================
--  Order Tracking
-- ============================================================
CREATE TABLE IF NOT EXISTS order_tracking (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_tracking_order_id ON order_tracking (order_id);
CREATE INDEX IF NOT EXISTS idx_order_tracking_created_at ON order_tracking (created_at ASC);

CREATE TABLE IF NOT EXISTS order_tracking_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  label TEXT,
  latitude NUMERIC(10,6) NOT NULL,
  longitude NUMERIC(10,6) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_tracking_locations_order_id
ON order_tracking_locations (order_id, created_at ASC);

-- ============================================================
--  Dispute Center & Resolution System (Phase 4)
-- ============================================================
DROP TABLE IF EXISTS disputes CASCADE;

CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE', 'INVESTIGATION', 'RESOLUTION_PENDING', 'RESOLVED', 'CLOSED', 'APPEALED')),
  category TEXT NOT NULL
    CHECK (category IN ('WRONG_ITEM', 'DAMAGED_PRODUCT', 'MISSING_PRODUCT', 'COUNTERFEIT_PRODUCT', 'INCOMPLETE_ORDER', 'SELLER_MISREPRESENTATION', 'ITEM_NOT_RECEIVED', 'UNAUTHORIZED_TRANSACTION', 'OTHER')),
  description TEXT NOT NULL,
  requested_resolution TEXT NOT NULL,
  seller_response TEXT
    CHECK (seller_response IS NULL OR seller_response IN ('ACCEPT_CLAIM', 'REJECT_CLAIM', 'SUBMIT_EVIDENCE', 'OFFER_PARTIAL_REFUND', 'OFFER_FULL_REFUND', 'PROVIDE_EXPLANATION')),
  seller_response_note TEXT,
  seller_response_deadline TIMESTAMPTZ,
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_disputes_updated_at ON disputes;
CREATE TRIGGER trg_disputes_updated_at
BEFORE UPDATE ON disputes
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_disputes_order_id ON disputes (order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_buyer_id ON disputes (buyer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_seller_id ON disputes (seller_id);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON disputes (status);
CREATE INDEX IF NOT EXISTS idx_disputes_created_at ON disputes (created_at DESC);

CREATE TABLE IF NOT EXISTS dispute_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  s3_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispute_evidence_dispute_id ON dispute_evidence (dispute_id);

CREATE TABLE IF NOT EXISTS dispute_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute_id ON dispute_messages (dispute_id, created_at ASC);

CREATE TABLE IF NOT EXISTS dispute_status_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispute_status_logs_dispute_id ON dispute_status_logs (dispute_id, created_at DESC);

-- Trigger to auto-log dispute status changes
CREATE OR REPLACE FUNCTION log_dispute_status_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO dispute_status_logs (dispute_id, old_status, new_status, changed_by)
    VALUES (NEW.id, OLD.status, NEW.status, NULL);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_log_dispute_status ON disputes;
CREATE TRIGGER trg_log_dispute_status
AFTER UPDATE ON disputes
FOR EACH ROW EXECUTE FUNCTION log_dispute_status_change();

CREATE TABLE IF NOT EXISTS dispute_resolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL UNIQUE REFERENCES disputes(id) ON DELETE CASCADE,
  resolution_type TEXT NOT NULL
    CHECK (resolution_type IN ('BUYER_WINS', 'SELLER_WINS', 'PARTIAL_SETTLEMENT', 'REPLACEMENT_APPROVED', 'MUTUAL_AGREEMENT', 'ADMINISTRATIVE_OVERRIDE')),
  decision_summary TEXT NOT NULL,
  evidence_considered TEXT,
  admin_notes TEXT,
  refund_amount NUMERIC(14,2) DEFAULT 0 CHECK (refund_amount >= 0),
  resolved_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dispute_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  appeal_reason TEXT NOT NULL,
  written_justification TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'CLOSED')),
  final_decision_note TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispute_appeals_dispute_id ON dispute_appeals (dispute_id);

CREATE TABLE IF NOT EXISTS dispute_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispute_notifications_user_id ON dispute_notifications (user_id, is_read);

-- ============================================================
--  Reviews
-- ============================================================
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, product_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_id ON reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_created_at ON reviews (created_at DESC);

-- ============================================================
--  Product Comments
-- ============================================================
CREATE TABLE IF NOT EXISTS product_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(trim(content)) >= 1 AND char_length(content) <= 1000),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_comments_active_feed
  ON product_comments (product_id, created_at DESC)
  WHERE is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS idx_product_comments_user_id
  ON product_comments (user_id);

CREATE TABLE IF NOT EXISTS product_moderation_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  dispute_id UUID REFERENCES disputes(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'OTHER'
    CHECK (category IN ('LISTING_DELIVERED_MISMATCH','DESCRIPTION_INACCURATE','IMAGE_MISMATCH','SPECIFICATION_MISMATCH','REPEATED_BUYER_DISPUTES','OTHER')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_product_moderation_flags_open
  ON product_moderation_flags (product_id, created_at DESC) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_product_moderation_flags_dispute
  ON product_moderation_flags (dispute_id, created_at DESC) WHERE dispute_id IS NOT NULL;

-- ============================================================
--  Conversations and Messages
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (buyer_id, seller_id, product_id)
);

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON conversations;
CREATE TRIGGER trg_conversations_updated_at
BEFORE UPDATE ON conversations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_conversations_buyer_id ON conversations (buyer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_seller_id ON conversations (seller_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_product_id ON conversations (product_id);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  attachment_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  CHECK (length(trim(content)) > 0 OR attachment_url IS NOT NULL)
);

DROP TRIGGER IF EXISTS trg_messages_updated_at ON messages;
CREATE TRIGGER trg_messages_updated_at
BEFORE UPDATE ON messages
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages (conversation_id, is_read, sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages (sender_id, created_at DESC);


-- ============================================================
--  Feedback
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_feedback_entries_updated_at ON feedback_entries;
CREATE TRIGGER trg_feedback_entries_updated_at
BEFORE UPDATE ON feedback_entries
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_feedback_entries_user_id
ON feedback_entries (user_id, created_at DESC);

-- ============================================================
--  Addresses
-- ============================================================
CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  line1 TEXT NOT NULL,
  line2 TEXT,
  city TEXT NOT NULL,
  province TEXT NOT NULL,
  zip TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Philippines',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_addresses_updated_at ON addresses;
CREATE TRIGGER trg_addresses_updated_at
BEFORE UPDATE ON addresses
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_one_default_per_user
ON addresses (user_id)
WHERE is_default = TRUE;

-- ============================================================
--  Evidence uploads
-- ============================================================
CREATE TABLE IF NOT EXISTS evidence_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  uploader_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('image', 'video')),
  s3_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_files_order_id ON evidence_files (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_evidence_files_uploader_id ON evidence_files (uploader_id);

-- ============================================================
--  Trust System Extensions
-- ============================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS trust_score INTEGER DEFAULT 50 CHECK (trust_score BETWEEN 0 AND 100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS trust_category TEXT DEFAULT 'MODERATE' CHECK (trust_category IN ('EXCELLENT','GOOD','MODERATE','RISKY','HIGH_RISK'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED'));
ALTER TABLE users ALTER COLUMN verification_status SET DEFAULT 'UNVERIFIED';
UPDATE users
   SET verification_status = 'UNVERIFIED'
 WHERE verification_status IS NULL
    OR trim(verification_status) = '';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_verification_status_check;
ALTER TABLE users ADD CONSTRAINT users_verification_status_check
  CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS response_time_avg INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

--  Seller Verifications
CREATE TABLE IF NOT EXISTS seller_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('UNVERIFIED','INCOMPLETE','PENDING','SUBMITTED','UNDER_REVIEW',
                      'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  submission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  review_date TIMESTAMPTZ,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  additional_info_request TEXT,
  suspension_reason TEXT,
  reinstatement_reason TEXT,
  expiration_date TIMESTAMPTZ,
  government_id_type TEXT,
  government_id_url TEXT,
  selfie_url TEXT,
  business_permit_url TEXT,
  store_name TEXT,
  store_description TEXT,
  contact_phone TEXT,
  contact_email TEXT,
  bank_name TEXT,
  bank_account_number TEXT,
  gcash_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

--  Verification Documents
CREATE TABLE IF NOT EXISTS verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id UUID NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL
    CHECK (document_type IN ('GOVERNMENT_ID','GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK',
                             'SELFIE','SELFIE_LIVENESS','BUSINESS_PERMIT','BUSINESS_REGISTRATION',
                             'TAX_DOCUMENT','PROOF_OF_ADDRESS','AUTHORIZATION_DOCUMENT',
                             'STORE_PHOTO','ADDITIONAL_COMPLIANCE','OTHER')),
  file_url TEXT NOT NULL,
  s3_key TEXT,
  storage_key TEXT,
  file_name TEXT,
  file_size INTEGER,
  mime_type TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','APPROVED','VERIFIED',
                      'REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  rejection_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

--  Verification Logs
CREATE TABLE IF NOT EXISTS verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id UUID NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
  action TEXT NOT NULL
    CHECK (action IN ('SUBMITTED','APPROVED','REJECTED','SUSPENDED',
                       'REQUEST_INFO','RESUBMITTED','EXPIRED','UNSUSPENDED',
                       'UNDER_REVIEW','NEEDS_RESUBMISSION','PAYOUT_REVIEWED')),
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  previous_status TEXT,
  new_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

--  Trust Scores
CREATE TABLE IF NOT EXISTS trust_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 50 CHECK (score BETWEEN 0 AND 100),
  category TEXT NOT NULL DEFAULT 'MODERATE'
    CHECK (category IN ('EXCELLENT','GOOD','MODERATE','RISKY','HIGH_RISK')),
  verification_score INTEGER NOT NULL DEFAULT 0,
  account_age_score INTEGER NOT NULL DEFAULT 0,
  order_completion_score INTEGER NOT NULL DEFAULT 0,
  delivery_success_score INTEGER NOT NULL DEFAULT 0,
  customer_rating_score INTEGER NOT NULL DEFAULT 0,
  dispute_history_score INTEGER NOT NULL DEFAULT 0,
  refund_frequency_score INTEGER NOT NULL DEFAULT 0,
  response_time_score INTEGER NOT NULL DEFAULT 0,
  cancellation_rate_score INTEGER NOT NULL DEFAULT 0,
  last_calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  calculation_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seller_id)
);

--  Trust Score History
CREATE TABLE IF NOT EXISTS trust_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  previous_score INTEGER,
  new_score INTEGER NOT NULL,
  previous_category TEXT,
  new_category TEXT NOT NULL,
  change_reason TEXT,
  triggered_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

--  Seller Badges
CREATE TABLE IF NOT EXISTS seller_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_type TEXT NOT NULL
    CHECK (badge_type IN ('VERIFIED_SELLER','TOP_SELLER','TRUSTED_SELLER',
                          'FAST_RESPONDER','HIGH_VOLUME','RISING_STAR')),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  criteria_snapshot JSONB,
  UNIQUE (seller_id, badge_type)
);

--  Seller Risk Flags
CREATE TABLE IF NOT EXISTS seller_risk_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  flag_type TEXT NOT NULL
    CHECK (flag_type IN ('HIGH_REFUND_RATE','FREQUENT_DISPUTES','MULTIPLE_COMPLAINTS',
                         'SUSPICIOUS_REVIEWS','SUSPICIOUS_TRANSACTIONS','ACCOUNT_FLAG',
                         'RAPID_PRICE_CHANGES','FAKE_STOCK', 'FAKE_EVIDENCE', 'COLLUSION_ATTEMPT', 'SELLER_FRAUD')),
  severity TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  description TEXT,
  evidence JSONB,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED','DISMISSED')),
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Buyer Risk Flags
CREATE TABLE IF NOT EXISTS buyer_risk_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  flag_type TEXT NOT NULL
    CHECK (flag_type IN ('REPEATED_CLAIMS', 'FAKE_EVIDENCE', 'SUSPICIOUS_ACCOUNT', 'COLLUSION_ATTEMPT')),
  severity TEXT NOT NULL DEFAULT 'MEDIUM'
    CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  description TEXT,
  evidence JSONB,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED','DISMISSED')),
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

--  Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL
    CHECK (type IN ('VERIFICATION_SUBMITTED','VERIFICATION_APPROVED','VERIFICATION_REJECTED',
                     'TRUST_SCORE_CHANGED','BADGE_EARNED','BADGE_LOST','RISK_WARNING',
                     'VERIFICATION_EXPIRING','INFO_REQUESTED','MESSAGE','GENERAL','ORDER_CREATED',
                     'STORE_HUB_VERIFICATION_UPDATED','STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
                     'STORE_HUB_PAYOUT_CHANGE_REQUESTED')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  data JSONB,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices for optimization
CREATE INDEX IF NOT EXISTS idx_seller_verifications_seller_id ON seller_verifications (seller_id);
CREATE INDEX IF NOT EXISTS idx_seller_verifications_status ON seller_verifications (status);
CREATE INDEX IF NOT EXISTS idx_verification_documents_verification_id ON verification_documents (verification_id);
CREATE INDEX IF NOT EXISTS idx_verification_logs_verification_id ON verification_logs (verification_id);
CREATE INDEX IF NOT EXISTS idx_trust_scores_seller_id ON trust_scores (seller_id);
CREATE INDEX IF NOT EXISTS idx_trust_score_history_seller_id ON trust_score_history (seller_id);
CREATE INDEX IF NOT EXISTS idx_seller_badges_seller_id ON seller_badges (seller_id);
CREATE INDEX IF NOT EXISTS idx_seller_risk_flags_seller_id ON seller_risk_flags (seller_id);
CREATE INDEX IF NOT EXISTS idx_seller_risk_flags_status ON seller_risk_flags (status);
CREATE INDEX IF NOT EXISTS idx_buyer_risk_flags_buyer_id ON buyer_risk_flags (buyer_id);
CREATE INDEX IF NOT EXISTS idx_buyer_risk_flags_status ON buyer_risk_flags (status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (user_id, is_read);

-- ============================================================
--  Seller Portal business and membership boundary
--
--  Existing commerce/finance rows remain keyed by seller_id. The
--  seller_account_id column identifies that existing resource owner for a
--  business while memberships authorize employees to operate it.
-- ============================================================
CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
  legacy_source_user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  legal_name TEXT,
  business_type TEXT,
  business_address TEXT,
  barangay TEXT,
  business_city TEXT,
  business_region TEXT,
  postal_code TEXT,
  business_country TEXT,
  business_contact_number TEXT,
  business_email TEXT,
  website_social TEXT,
  profile_image_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','SUSPENDED','INACTIVE')),
  migration_status TEXT NOT NULL DEFAULT 'READY'
    CHECK (migration_status IN ('READY','REVIEW_REQUIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_legacy_source_user
  ON businesses (legacy_source_user_id)
  WHERE legacy_source_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_businesses_seller_account ON businesses (seller_account_id);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses (status, verification_status);

CREATE TABLE IF NOT EXISTS business_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_email TEXT NOT NULL,
  authority_model TEXT NOT NULL DEFAULT 'LEGACY'
    CONSTRAINT business_memberships_authority_model_check
    CHECK (authority_model IN ('LEGACY','STORE_HUB')),
  business_role TEXT NOT NULL DEFAULT 'STAFF'
    CONSTRAINT business_memberships_authority_role_check
    CHECK (
      (authority_model = 'LEGACY' AND business_role IN ('OWNER','MANAGER','STAFF'))
      OR (authority_model = 'STORE_HUB' AND business_role IN ('MANAGER','SELLER'))
    ),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','REVOKED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id),
  UNIQUE (business_id, company_email)
);

CREATE INDEX IF NOT EXISTS idx_business_memberships_user_status
  ON business_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_business_memberships_business_status
  ON business_memberships (business_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_active_manager_per_business
  ON business_memberships (business_id)
  WHERE authority_model = 'STORE_HUB' AND business_role = 'MANAGER' AND status = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_membership_email_per_business
  ON business_memberships (business_id, LOWER(company_email))
  WHERE authority_model = 'STORE_HUB' AND status IN ('INVITED','ACTIVE','SUSPENDED');

CREATE TABLE IF NOT EXISTS seller_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  business_role TEXT NOT NULL DEFAULT 'STAFF'
    CHECK (business_role IN ('MANAGER','STAFF')),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ACCEPTED','EXPIRED','REVOKED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_invitations_email
  ON seller_invitations (email, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_seller_invitations_business
  ON seller_invitations (business_id, status);

-- Store Hub invitations use an explicit relationship type and one-time setup
-- token. Legacy seller_invitations remain available for compatibility until
-- the old invitation flow is retired in a later rollout stage.
CREATE TABLE IF NOT EXISTS store_hub_setup_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL CHECK (account_type IN ('MANAGER','SELLER','DELIVERY_WORKER')),
  employee_id TEXT NOT NULL,
  employee_name TEXT,
  email TEXT NOT NULL,
  contact_phone TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','REDEEMED','EXPIRED','REVOKED')),
  invited_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_setup_invitation_valid_window CHECK (expires_at > created_at),
  CONSTRAINT store_hub_setup_invitation_employee_id_format CHECK (employee_id ~ '^SH-[0-9]{9}$'),
  CONSTRAINT store_hub_delivery_invitation_phone CHECK (
    account_type <> 'DELIVERY_WORKER' OR status <> 'PENDING'
    OR (contact_phone IS NOT NULL AND char_length(contact_phone) BETWEEN 5 AND 40)
  ),
  CONSTRAINT store_hub_setup_invitation_redemption_consistent CHECK (
    (status = 'REDEEMED' AND redeemed_at IS NOT NULL)
    OR (status <> 'REDEEMED' AND redeemed_at IS NULL AND redeemed_by IS NULL)
  ),
  CONSTRAINT store_hub_setup_invitation_revocation_consistent CHECK (
    (status = 'REVOKED' AND revoked_at IS NOT NULL)
    OR (status <> 'REVOKED' AND revoked_at IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_setup_invitation_employee_id_unique
  ON store_hub_setup_invitations (employee_id);

CREATE INDEX IF NOT EXISTS idx_store_hub_setup_invitations_email
  ON store_hub_setup_invitations (LOWER(email), status, expires_at);
CREATE INDEX IF NOT EXISTS idx_store_hub_setup_invitations_business
  ON store_hub_setup_invitations (business_id, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_pending_invitation_per_recipient
  ON store_hub_setup_invitations (business_id, account_type, LOWER(email))
  WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS delivery_worker_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','REVOKED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  activated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id),
  CONSTRAINT delivery_worker_membership_phone_length CHECK (char_length(contact_phone) BETWEEN 5 AND 40)
);

CREATE INDEX IF NOT EXISTS idx_delivery_worker_memberships_user_status
  ON delivery_worker_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_delivery_worker_memberships_business_status
  ON delivery_worker_memberships (business_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_worker_membership_email_per_business
  ON delivery_worker_memberships (business_id, LOWER(email));

CREATE TABLE IF NOT EXISTS business_manager_recovery_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  code_version INTEGER NOT NULL CHECK (code_version > 0),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  failed_attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempt_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT business_manager_recovery_valid_window CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_business_manager_recovery_one_current_code
  ON business_manager_recovery_credentials (business_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS store_hub_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  reason TEXT,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_hub_audit_business_created
  ON store_hub_audit_events (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_audit_actor_created
  ON store_hub_audit_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_audit_action_created
  ON store_hub_audit_events (action, created_at DESC);

DROP TRIGGER IF EXISTS trg_business_memberships_updated_at ON business_memberships;
CREATE TRIGGER trg_business_memberships_updated_at
BEFORE UPDATE ON business_memberships
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_store_hub_setup_invitations_updated_at ON store_hub_setup_invitations;
CREATE TRIGGER trg_store_hub_setup_invitations_updated_at
BEFORE UPDATE ON store_hub_setup_invitations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_delivery_worker_memberships_updated_at ON delivery_worker_memberships;
CREATE TRIGGER trg_delivery_worker_memberships_updated_at
BEFORE UPDATE ON delivery_worker_memberships
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION reject_store_hub_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Store Hub audit records are append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_audit_events_append_only ON store_hub_audit_events;
CREATE TRIGGER trg_store_hub_audit_events_append_only
BEFORE UPDATE OR DELETE ON store_hub_audit_events
FOR EACH ROW EXECUTE FUNCTION reject_store_hub_audit_mutation();

CREATE TABLE IF NOT EXISTS store_hub_business_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE RESTRICT,
  registrant_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  designated_manager_name TEXT,
  designated_manager_email TEXT,
  designated_manager_phone TEXT,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  review_reason TEXT,
  legal_owner_name TEXT,
  legal_owner_email TEXT,
  legal_owner_phone TEXT,
  legal_owner_email_verified_at TIMESTAMPTZ,
  government_id_type TEXT,
  government_id_number_encrypted TEXT,
  registration_type TEXT,
  registration_number_encrypted TEXT,
  tax_identification_number_encrypted TEXT,
  tax_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  proof_of_address_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registrant_id, idempotency_key),
  CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status IN ('PENDING','SUBMITTED') AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_store_hub_business_registrations_status
  ON store_hub_business_registrations (status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_registration_idempotency_key
  ON store_hub_business_registrations (idempotency_key);
DROP TRIGGER IF EXISTS trg_store_hub_business_registrations_updated_at ON store_hub_business_registrations;
CREATE TRIGGER trg_store_hub_business_registrations_updated_at
BEFORE UPDATE ON store_hub_business_registrations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS store_hub_business_verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL CHECK (document_type IN (
    'GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK','SELFIE_LIVENESS',
    'BUSINESS_REGISTRATION','TAX_DOCUMENT','PROOF_OF_ADDRESS',
    'AUTHORIZATION_DOCUMENT','ADDITIONAL_COMPLIANCE'
  )),
  storage_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 12582912),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
    'SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SUPERSEDED','DELETED'
  )),
  rejection_note TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  deletion_reason TEXT,
  superseded_by UUID REFERENCES store_hub_business_verification_documents(id) ON DELETE SET NULL,
  purge_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
  purge_requested_at TIMESTAMPTZ,
  purge_requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  purge_reason TEXT,
  purged_at TIMESTAMPTZ,
  purged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  purge_error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE store_hub_business_verification_documents
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT,
  ADD COLUMN IF NOT EXISTS superseded_by UUID REFERENCES store_hub_business_verification_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purge_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
  ADD COLUMN IF NOT EXISTS purge_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purge_requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purge_reason TEXT,
  ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purge_error_code TEXT;
ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_status_check;
ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_purge_status_check
  CHECK (purge_status IN ('NOT_REQUESTED','PENDING','FAILED','PURGED'));
ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_state_check;
ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_purge_state_check
  CHECK (
    (purge_status='NOT_REQUESTED' AND purge_requested_at IS NULL AND purged_at IS NULL AND purge_error_code IS NULL)
    OR (purge_status='PENDING' AND purge_requested_at IS NOT NULL AND purged_at IS NULL AND purge_error_code IS NULL)
    OR (purge_status='FAILED' AND purge_requested_at IS NOT NULL AND purged_at IS NULL AND purge_error_code IS NOT NULL)
    OR (purge_status='PURGED' AND purge_requested_at IS NOT NULL AND purged_at IS NOT NULL AND purge_error_code IS NULL)
  );
ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_status_check;
ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_status_check
  CHECK (status IN (
    'SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SUPERSEDED','DELETED'
  ));
CREATE INDEX IF NOT EXISTS idx_store_hub_verification_documents_business
  ON store_hub_business_verification_documents (business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_store_hub_verification_documents_active
  ON store_hub_business_verification_documents (business_id, status)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS store_hub_owner_email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_owner_email_token_valid_window CHECK (expires_at > created_at),
  CONSTRAINT store_hub_owner_email_token_terminal CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_owner_email_one_current_token
  ON store_hub_owner_email_verification_tokens (business_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_store_hub_owner_email_tokens_expiry
  ON store_hub_owner_email_verification_tokens (expires_at);

CREATE TABLE IF NOT EXISTS store_hub_manager_recovery_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_manager_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  authorization_path TEXT NOT NULL CHECK (authorization_path IN ('OWNER_CODE','ADMIN_VERIFIED_OWNER')),
  recovery_credential_id UUID REFERENCES business_manager_recovery_credentials(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','APPROVED','REJECTED','CANCELLED')),
  proof_reference TEXT,
  opened_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  decision_reason TEXT,
  decided_at TIMESTAMPTZ,
  previous_manager_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_recovery_case_path_consistent CHECK (
    (authorization_path = 'OWNER_CODE' AND recovery_credential_id IS NOT NULL AND proof_reference IS NULL)
    OR (authorization_path = 'ADMIN_VERIFIED_OWNER' AND recovery_credential_id IS NULL AND proof_reference IS NOT NULL)
  ),
  CONSTRAINT store_hub_recovery_case_decision_consistent CHECK (
    (status = 'OPEN' AND decided_by IS NULL AND decided_at IS NULL)
    OR (status <> 'OPEN' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
  )
);
ALTER TABLE store_hub_manager_recovery_cases
  ADD COLUMN IF NOT EXISTS previous_manager_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_open_recovery_case
  ON store_hub_manager_recovery_cases (business_id) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_store_hub_recovery_cases_status
  ON store_hub_manager_recovery_cases (status, created_at);
DROP TRIGGER IF EXISTS trg_store_hub_recovery_cases_updated_at ON store_hub_manager_recovery_cases;
CREATE TRIGGER trg_store_hub_recovery_cases_updated_at
BEFORE UPDATE ON store_hub_manager_recovery_cases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Normalized five-step seller onboarding state. Sensitive identifiers are
-- encrypted application data; seller-facing responses expose only masks.
CREATE TABLE IF NOT EXISTS seller_onboarding_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID REFERENCES businesses(id) ON DELETE SET NULL,
  current_step INTEGER NOT NULL DEFAULT 2 CHECK (current_step BETWEEN 2 AND 5),
  account_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED'
    CHECK (account_status IN ('ACCOUNT_CREATED','VERIFIED')),
  business_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (business_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  ownership_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (ownership_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  compliance_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (compliance_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  payout_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (payout_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  overall_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED'
    CHECK (overall_status IN ('ACCOUNT_CREATED','BUSINESS_CREATED','OWNERSHIP_SUBMITTED','COMPLIANCE_INCOMPLETE','COMPLIANCE_SUBMITTED','COMPLIANCE_APPROVED','PAYOUT_SUBMITTED','PAYOUT_VERIFIED','PAYOUT_NEEDS_RESUBMISSION','UNDER_REVIEW','REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SELLER_ACTIVATED')),
  government_id_type TEXT,
  government_id_number_encrypted TEXT,
  registration_type TEXT,
  registration_number TEXT,
  registration_number_encrypted TEXT,
  tax_identification_number TEXT,
  tax_identification_number_encrypted TEXT,
  tax_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  proof_of_address_type TEXT,
  rejection_reason TEXT,
  seller_activated BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_ownership (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  registrant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_owner BOOLEAN NOT NULL,
  registrant_role TEXT NOT NULL,
  owner_representative_name TEXT NOT NULL,
  owner_id_number_encrypted TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  authorization_type TEXT,
  authorization_document_id UUID REFERENCES verification_documents(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'INCOMPLETE'
    CHECK (status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS beneficial_owners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  ownership_percentage NUMERIC(5,2) NOT NULL CHECK (ownership_percentage > 0 AND ownership_percentage <= 100),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_payout_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('BANK_ACCOUNT')),
  account_holder_name TEXT NOT NULL,
  provider TEXT,
  account_identifier_encrypted TEXT NOT NULL,
  account_identifier_last4 TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  verification_status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (verification_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  verification_reason TEXT,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seller_payout_accounts_active_seller
  ON seller_payout_accounts (seller_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_status
  ON seller_onboarding_applications (overall_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_business
  ON seller_onboarding_applications (business_id);
CREATE INDEX IF NOT EXISTS idx_business_ownership_registrant
  ON business_ownership (registrant_id, status);
CREATE INDEX IF NOT EXISTS idx_beneficial_owners_business
  ON beneficial_owners (business_id, status);
CREATE INDEX IF NOT EXISTS idx_seller_payout_accounts_business
  ON seller_payout_accounts (business_id, verification_status);

-- Deterministic legacy reconciliation: one business and one OWNER
-- membership per existing business seller. Missing store names remain visible
-- for review instead of being silently treated as complete business metadata.
INSERT INTO businesses (
  seller_account_id,
  legacy_source_user_id,
  display_name,
  legal_name,
  business_type,
  business_address,
  business_city,
  business_country,
  verification_status,
  status,
  migration_status
)
SELECT
  u.id,
  u.id,
  COALESCE(NULLIF(TRIM(u.store_name), ''), NULLIF(TRIM(u.name), ''), 'TrustNest business'),
  NULLIF(TRIM(u.store_name), ''),
  u.business_type,
  u.business_address,
  u.business_city,
  u.business_country,
  COALESCE(u.verification_status, 'UNVERIFIED'),
  CASE
    WHEN u.deleted_at IS NOT NULL THEN 'INACTIVE'
    WHEN COALESCE(u.verification_status, 'UNVERIFIED') = 'SUSPENDED' THEN 'SUSPENDED'
    ELSE 'ACTIVE'
  END,
  CASE
    WHEN NULLIF(TRIM(u.store_name), '') IS NULL THEN 'REVIEW_REQUIRED'
    ELSE 'READY'
  END
FROM users u
LEFT JOIN businesses existing ON existing.legacy_source_user_id = u.id
WHERE u.role = 'seller'
  AND existing.id IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM businesses owned WHERE owned.seller_account_id = u.id
  );

INSERT INTO business_memberships (
  business_id,
  user_id,
  company_email,
  business_role,
  status,
  joined_at
)
SELECT
  b.id,
  u.id,
  LOWER(u.email),
  'OWNER',
  CASE WHEN u.deleted_at IS NULL THEN 'ACTIVE' ELSE 'REVOKED' END,
  NOW()
FROM users u
JOIN businesses b ON b.legacy_source_user_id = u.id
LEFT JOIN business_memberships existing
  ON existing.business_id = b.id
 AND existing.user_id = u.id
WHERE u.role = 'seller'
  AND existing.id IS NULL;

-- ============================================================
--  Job 2.12 Delivery implementation foundation (all gates CLOSED)
-- ============================================================

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS business_id UUID
    REFERENCES businesses(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_order_items_business_id
  ON order_items (business_id) WHERE business_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_order_item_business_id_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.business_id IS DISTINCT FROM OLD.business_id THEN
    RAISE EXCEPTION 'order_items.business_id is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_order_items_business_id_immutable ON order_items;
CREATE TRIGGER trg_order_items_business_id_immutable
BEFORE UPDATE OF business_id ON order_items
FOR EACH ROW EXECUTE FUNCTION reject_order_item_business_id_change();

CREATE TABLE IF NOT EXISTS delivery_runtime_gates (
  gate_id TEXT PRIMARY KEY CHECK (gate_id IN (
    'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'MULTI_SELLER_DELIVERY',
    'EXTERNAL_PROVIDER_AUTHENTICATION', 'EVIDENCE_RETENTION'
  )),
  state TEXT NOT NULL DEFAULT 'CLOSED' CHECK (state IN ('CLOSED', 'OPEN')),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  owner_subject_type TEXT,
  owner_subject_id UUID,
  change_reason VARCHAR(1024),
  evidence_reference VARCHAR(512),
  audit_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (owner_subject_type IS NULL AND owner_subject_id IS NULL)
    OR (owner_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT') AND owner_subject_id IS NOT NULL)
  ),
  CHECK (state = 'CLOSED' OR (
    owner_subject_type IS NOT NULL
    AND change_reason IS NOT NULL AND char_length(btrim(change_reason)) BETWEEN 1 AND 1024
    AND evidence_reference IS NOT NULL AND char_length(btrim(evidence_reference)) BETWEEN 1 AND 512
    AND changed_by IS NOT NULL
  )),
  CHECK (octet_length(audit_metadata::text) <= 8192)
);

INSERT INTO delivery_runtime_gates (gate_id, state)
VALUES
  ('CAPABILITY_MANAGEMENT', 'CLOSED'),
  ('DELIVERY_COMPLETION', 'CLOSED'),
  ('MULTI_SELLER_DELIVERY', 'CLOSED'),
  ('EXTERNAL_PROVIDER_AUTHENTICATION', 'CLOSED'),
  ('EVIDENCE_RETENTION', 'CLOSED')
ON CONFLICT (gate_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS delivery_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status_reason VARCHAR(1024) NOT NULL CHECK (char_length(btrim(status_reason)) BETWEEN 1 AND 1024),
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, business_id, user_id),
  CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_capabilities_current
  ON delivery_capabilities (business_id, user_id) WHERE status <> 'REVOKED';
CREATE INDEX IF NOT EXISTS idx_delivery_capabilities_user_status
  ON delivery_capabilities (user_id, status, business_id);
CREATE INDEX IF NOT EXISTS idx_delivery_capabilities_business_status
  ON delivery_capabilities (business_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS delivery_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name VARCHAR(160) NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 160),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  provider_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (octet_length(provider_metadata::text) <= 8192)
);

CREATE TABLE IF NOT EXISTS delivery_provider_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES delivery_providers(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reason VARCHAR(1024),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, provider_id),
  UNIQUE (id, business_id, provider_id),
  CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL)),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_provider_relationship_current
  ON delivery_provider_relationships (business_id, provider_id) WHERE status <> 'REVOKED';

CREATE TABLE IF NOT EXISTS delivery_provider_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES delivery_providers(id) ON DELETE RESTRICT,
  provider_subject_key VARCHAR(256) NOT NULL CHECK (char_length(btrim(provider_subject_key)) BETWEEN 1 AND 256),
  display_name VARCHAR(160),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  provider_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider_id, provider_subject_key),
  UNIQUE (id, provider_id),
  CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 160),
  CHECK (octet_length(provider_metadata::text) <= 8192)
);

CREATE TABLE IF NOT EXISTS delivery_provider_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  relationship_id UUID NOT NULL,
  provider_id UUID NOT NULL,
  provider_subject_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  scope TEXT NOT NULL DEFAULT 'DELIVERY_EXECUTION' CHECK (scope = 'DELIVERY_EXECUTION'),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  changed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reason VARCHAR(1024),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (relationship_id, provider_id)
    REFERENCES delivery_provider_relationships(id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_subject_id, provider_id)
    REFERENCES delivery_provider_subjects(id, provider_id) ON DELETE RESTRICT,
  UNIQUE (id, relationship_id, provider_subject_id, provider_id),
  CHECK (valid_until IS NULL OR valid_until > valid_from),
  CHECK (status <> 'REVOKED' OR (changed_by IS NOT NULL AND reason IS NOT NULL)),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_provider_authorization_current
  ON delivery_provider_authorizations (relationship_id, provider_subject_id) WHERE status <> 'REVOKED';

CREATE TABLE IF NOT EXISTS delivery_provider_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id UUID NOT NULL,
  relationship_id UUID NOT NULL,
  provider_subject_id UUID NOT NULL,
  provider_id UUID NOT NULL,
  session_token_hash CHAR(64) NOT NULL UNIQUE CHECK (session_token_hash ~ '^[0-9a-f]{64}$'),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (authorization_id, relationship_id, provider_subject_id, provider_id)
    REFERENCES delivery_provider_authorizations(id, relationship_id, provider_subject_id, provider_id) ON DELETE RESTRICT,
  CHECK (expires_at > issued_at),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE INDEX IF NOT EXISTS idx_delivery_provider_sessions_subject_expiry
  ON delivery_provider_sessions (provider_subject_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS delivery_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT')),
  user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  display_name VARCHAR(160) NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 160),
  dispatch_identifier VARCHAR(128),
  operational_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (subject_type = 'INTERNAL_USER' AND user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (dispatch_identifier IS NULL OR char_length(btrim(dispatch_identifier)) BETWEEN 1 AND 128),
  CHECK (octet_length(operational_metadata::text) <= 8192)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_profile_internal_subject
  ON delivery_profiles (business_id, user_id) WHERE subject_type = 'INTERNAL_USER';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_profile_provider_subject
  ON delivery_profiles (business_id, provider_subject_id) WHERE subject_type = 'EXTERNAL_PROVIDER_SUBJECT';

CREATE TABLE IF NOT EXISTS delivery_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  obligation_key TEXT NOT NULL CHECK (obligation_key = 'standard_delivery'),
  status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN (
    'NOT_STARTED', 'IN_PROGRESS', 'FAILED', 'COMPLETED', 'RETURNED', 'CANCELLED'
  )),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  terminal_at TIMESTAMPTZ,
  terminal_reason VARCHAR(1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, obligation_key),
  UNIQUE (id, business_id),
  CHECK (terminal_reason IS NULL OR char_length(btrim(terminal_reason)) BETWEEN 1 AND 1024)
);
CREATE INDEX IF NOT EXISTS idx_delivery_tasks_business_status
  ON delivery_tasks (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_delivery_tasks_order_status
  ON delivery_tasks (order_id, status);

CREATE OR REPLACE FUNCTION reject_delivery_task_identity_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.obligation_key IS DISTINCT FROM OLD.obligation_key THEN
    RAISE EXCEPTION 'delivery task identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_task_identity_immutable ON delivery_tasks;
CREATE TRIGGER trg_delivery_task_identity_immutable
BEFORE UPDATE OF business_id, order_id, obligation_key ON delivery_tasks
FOR EACH ROW EXECUTE FUNCTION reject_delivery_task_identity_change();

CREATE TABLE IF NOT EXISTS delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL,
  business_id UUID NOT NULL,
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_id UUID,
  provider_subject_id UUID,
  provider_relationship_id UUID,
  provider_authorization_id UUID,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL CHECK (status IN (
    'PROPOSED', 'ASSIGNED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'REASSIGNED', 'CANCELLED', 'CLOSED'
  )),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  reason VARCHAR(1024),
  decline_contact_phone TEXT,
  predecessor_assignment_id UUID,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (task_id, business_id) REFERENCES delivery_tasks(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_subject_id, provider_id)
    REFERENCES delivery_provider_subjects(id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_relationship_id, business_id, provider_id)
    REFERENCES delivery_provider_relationships(id, business_id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_authorization_id, provider_relationship_id, provider_subject_id, provider_id)
    REFERENCES delivery_provider_authorizations(id, relationship_id, provider_subject_id, provider_id) ON DELETE RESTRICT,
  FOREIGN KEY (predecessor_assignment_id, task_id, business_id)
    REFERENCES delivery_assignments(id, task_id, business_id) ON DELETE RESTRICT,
  UNIQUE (id, task_id, business_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, actor_user_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, provider_subject_id),
  UNIQUE (id, task_id, business_id, actor_subject_type, actor_user_id, provider_subject_id),
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_id IS NULL
      AND provider_subject_id IS NULL AND provider_relationship_id IS NULL AND provider_authorization_id IS NULL)
    OR
    (actor_subject_type = 'EXTERNAL_PROVIDER' AND actor_user_id IS NULL AND provider_id IS NOT NULL
      AND provider_subject_id IS NOT NULL AND provider_relationship_id IS NOT NULL AND provider_authorization_id IS NOT NULL)
  ),
  CHECK (predecessor_assignment_id IS NULL OR predecessor_assignment_id <> id),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024),
  CONSTRAINT delivery_assignment_decline_contact_phone_check CHECK (decline_contact_phone IS NULL OR
    (status = 'DECLINED' AND char_length(btrim(decline_contact_phone)) BETWEEN 5 AND 40)),
  CHECK (status <> 'ACCEPTED' OR accepted_at IS NOT NULL),
  CHECK (status NOT IN ('DECLINED', 'REVOKED', 'REASSIGNED', 'CANCELLED', 'CLOSED') OR closed_at IS NOT NULL),
  CHECK (status <> 'ACCEPTED' OR accepted_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_active_primary
  ON delivery_assignments (task_id)
  WHERE is_primary AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED');
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_single_accepted
  ON delivery_assignments (task_id) WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_assignment_one_successor
  ON delivery_assignments (predecessor_assignment_id) WHERE predecessor_assignment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_task_state
  ON delivery_assignments (task_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_actor
  ON delivery_assignments (actor_user_id, status) WHERE actor_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_provider_subject
  ON delivery_assignments (provider_subject_id, status) WHERE provider_subject_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS delivery_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL,
  assignment_id UUID NOT NULL,
  business_id UUID NOT NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  actor_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCEEDED', 'FAILED', 'RETURNED', 'CANCELLED')),
  failure_reason VARCHAR(1024),
  bounded_evidence_reference VARCHAR(512),
  correlation_id VARCHAR(128),
  started_at TIMESTAMPTZ NOT NULL,
  finalized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (assignment_id, task_id, business_id)
    REFERENCES delivery_assignments(id, task_id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (assignment_id, task_id, business_id, actor_subject_type, actor_user_id)
    REFERENCES delivery_assignments(id, task_id, business_id, actor_subject_type, actor_user_id) ON DELETE RESTRICT,
  FOREIGN KEY (assignment_id, task_id, business_id, actor_subject_type, provider_subject_id)
    REFERENCES delivery_assignments(id, task_id, business_id, actor_subject_type, provider_subject_id) ON DELETE RESTRICT,
  UNIQUE (task_id, attempt_number),
  UNIQUE (id, task_id, business_id),
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (failure_reason IS NULL OR char_length(btrim(failure_reason)) BETWEEN 1 AND 1024),
  CHECK (bounded_evidence_reference IS NULL OR char_length(btrim(bounded_evidence_reference)) BETWEEN 1 AND 512),
  CHECK (correlation_id IS NULL OR char_length(btrim(correlation_id)) BETWEEN 1 AND 128),
  CHECK (octet_length(actor_snapshot::text) <= 4096)
);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_task_finalized
  ON delivery_attempts (task_id, finalized_at DESC);

CREATE OR REPLACE FUNCTION reject_delivery_attempt_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery_attempts are immutable and append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_attempts_immutable ON delivery_attempts;
CREATE TRIGGER trg_delivery_attempts_immutable
BEFORE UPDATE OR DELETE ON delivery_attempts
FOR EACH ROW EXECUTE FUNCTION reject_delivery_attempt_mutation();

CREATE TABLE IF NOT EXISTS delivery_command_idempotency (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN ('INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT')),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  command_type VARCHAR(64) NOT NULL CHECK (command_type ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  idempotency_key_hash CHAR(64) NOT NULL CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  task_id UUID REFERENCES delivery_tasks(id) ON DELETE RESTRICT,
  assignment_id UUID REFERENCES delivery_assignments(id) ON DELETE RESTRICT,
  business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  replay_command_data JSONB NOT NULL CHECK (octet_length(replay_command_data::text) <= 8192),
  reservation_owner_token_hash CHAR(64) NOT NULL CHECK (reservation_owner_token_hash ~ '^[0-9a-f]{64}$'),
  reservation_version BIGINT NOT NULL DEFAULT 1 CHECK (reservation_version > 0),
  lease_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL CHECK (status IN ('PROCESSING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL')),
  result_reference JSONB,
  result_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (
    (actor_subject_type = 'INTERNAL_USER' AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  ),
  CHECK (expires_at > created_at),
  CHECK (status = 'PROCESSING' OR completed_at IS NOT NULL),
  CHECK (result_payload IS NULL OR octet_length(result_payload::text) <= 8192),
  CHECK (result_reference IS NULL OR octet_length(result_reference::text) <= 2048)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_idempotency_internal_scope
  ON delivery_command_idempotency (actor_subject_type, actor_user_id, command_type, idempotency_key_hash)
  WHERE actor_subject_type = 'INTERNAL_USER';
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_idempotency_provider_scope
  ON delivery_command_idempotency (actor_subject_type, provider_subject_id, command_type, idempotency_key_hash)
  WHERE actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT';
CREATE INDEX IF NOT EXISTS idx_delivery_idempotency_recovery
  ON delivery_command_idempotency (lease_expires_at, updated_at) WHERE status IN ('PROCESSING', 'FAILED_RETRYABLE');

CREATE TABLE IF NOT EXISTS delivery_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL,
  task_id UUID NOT NULL,
  business_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PHOTO', 'SIGNATURE_REFERENCE', 'NOTE')),
  content_type TEXT,
  size_bytes BIGINT,
  sha256 CHAR(64),
  object_key VARCHAR(512),
  note TEXT,
  captured_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (attempt_id, task_id, business_id)
    REFERENCES delivery_attempts(id, task_id, business_id) ON DELETE RESTRICT,
  CHECK (
    (kind = 'NOTE' AND note IS NOT NULL AND char_length(note) BETWEEN 1 AND 1024
      AND content_type IS NULL AND size_bytes IS NULL AND sha256 IS NULL AND object_key IS NULL)
    OR
    (kind <> 'NOTE' AND note IS NULL AND content_type IN ('image/jpeg', 'image/png', 'application/pdf')
      AND size_bytes IS NOT NULL AND size_bytes BETWEEN 1 AND 10485760
      AND sha256 IS NOT NULL AND sha256 ~ '^[0-9a-f]{64}$'
      AND object_key IS NOT NULL AND char_length(btrim(object_key)) BETWEEN 1 AND 512)
  )
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_attempt
  ON delivery_evidence (attempt_id, created_at);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_business
  ON delivery_evidence (business_id, created_at DESC);

CREATE OR REPLACE FUNCTION enforce_delivery_evidence_bounds()
RETURNS TRIGGER AS $$
DECLARE
  existing_count INTEGER;
  existing_bytes BIGINT;
  new_bytes BIGINT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'delivery_evidence is immutable and append-only'
      USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM delivery_attempts WHERE id = NEW.attempt_id FOR UPDATE;
  SELECT COUNT(*), COALESCE(SUM(CASE WHEN kind = 'NOTE' THEN octet_length(note) ELSE size_bytes END), 0)
    INTO existing_count, existing_bytes
    FROM delivery_evidence WHERE attempt_id = NEW.attempt_id;
  new_bytes := CASE WHEN NEW.kind = 'NOTE' THEN octet_length(NEW.note) ELSE NEW.size_bytes END;
  IF existing_count >= 10 OR existing_bytes + new_bytes > 26214400 THEN
    RAISE EXCEPTION 'delivery evidence bounds exceeded'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_evidence_bounds ON delivery_evidence;
CREATE TRIGGER trg_delivery_evidence_bounds
BEFORE INSERT OR UPDATE OR DELETE ON delivery_evidence
FOR EACH ROW EXECUTE FUNCTION enforce_delivery_evidence_bounds();

CREATE TABLE IF NOT EXISTS delivery_evidence_retention (
  evidence_id UUID PRIMARY KEY REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  state TEXT NOT NULL DEFAULT 'RETAINED' CHECK (state IN (
    'RETAINED', 'DISPOSITION_PENDING', 'DISPOSED', 'DISPOSITION_FAILED'
  )),
  retain_until TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 8),
  next_attempt_at TIMESTAMPTZ,
  last_error_class VARCHAR(128),
  disposed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((state = 'DISPOSED') = (disposed_at IS NOT NULL)),
  CHECK (last_error_class IS NULL OR char_length(btrim(last_error_class)) BETWEEN 1 AND 128)
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_retention_due
  ON delivery_evidence_retention (retain_until, next_attempt_at)
  WHERE state IN ('RETAINED', 'DISPOSITION_FAILED');

CREATE TABLE IF NOT EXISTS delivery_evidence_legal_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RELEASED')),
  reason VARCHAR(1024) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1024),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  released_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ,
  UNIQUE (id, evidence_id),
  CHECK (
    (status = 'ACTIVE' AND released_by IS NULL AND released_at IS NULL)
    OR (status = 'RELEASED' AND released_by IS NOT NULL AND released_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_evidence_active_legal_hold
  ON delivery_evidence_legal_holds (evidence_id) WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS delivery_evidence_access_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES delivery_evidence(id) ON DELETE RESTRICT,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN (
    'INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT', 'GOVERNED_ADMIN'
  )),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('READ', 'SUBMIT', 'DISPOSITION')),
  outcome TEXT NOT NULL CHECK (outcome IN ('ALLOWED', 'DENIED', 'FAILED')),
  request_id VARCHAR(128),
  correlation_id VARCHAR(128),
  ip_address INET,
  user_agent VARCHAR(512),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (actor_subject_type IN ('INTERNAL_USER', 'GOVERNED_ADMIN') AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_delivery_evidence_access_audit_item
  ON delivery_evidence_access_audit (evidence_id, created_at DESC);

CREATE TABLE IF NOT EXISTS delivery_operational_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(64) NOT NULL CHECK (event_type ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  actor_subject_type TEXT NOT NULL CHECK (actor_subject_type IN (
    'INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT', 'SYSTEM', 'GOVERNED_ADMIN'
  )),
  actor_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  provider_subject_id UUID REFERENCES delivery_provider_subjects(id) ON DELETE RESTRICT,
  business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
  task_id UUID REFERENCES delivery_tasks(id) ON DELETE RESTRICT,
  assignment_id UUID REFERENCES delivery_assignments(id) ON DELETE RESTRICT,
  attempt_id UUID REFERENCES delivery_attempts(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES orders(id) ON DELETE RESTRICT,
  command_type VARCHAR(64),
  idempotency_key_hash CHAR(64),
  fingerprint_hash CHAR(64),
  prior_state VARCHAR(32),
  resulting_state VARCHAR(32),
  reason VARCHAR(1024),
  correlation_id VARCHAR(128),
  governance_context JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (actor_subject_type IN ('INTERNAL_USER', 'GOVERNED_ADMIN') AND actor_user_id IS NOT NULL AND provider_subject_id IS NULL)
    OR (actor_subject_type = 'EXTERNAL_PROVIDER_SUBJECT' AND actor_user_id IS NULL AND provider_subject_id IS NOT NULL)
    OR (actor_subject_type = 'SYSTEM' AND actor_user_id IS NULL AND provider_subject_id IS NULL)
  ),
  CHECK (idempotency_key_hash IS NULL OR idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  CHECK (fingerprint_hash IS NULL OR fingerprint_hash ~ '^[0-9a-f]{64}$'),
  CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 1024),
  CHECK (correlation_id IS NULL OR char_length(btrim(correlation_id)) BETWEEN 1 AND 128),
  CHECK (octet_length(governance_context::text) <= 8192)
);
CREATE INDEX IF NOT EXISTS idx_delivery_operational_audit_task
  ON delivery_operational_audit (task_id, created_at DESC) WHERE task_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_operational_audit_order
  ON delivery_operational_audit (order_id, created_at DESC) WHERE order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_delivery_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery audit records are append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_evidence_access_audit_append_only ON delivery_evidence_access_audit;
CREATE TRIGGER trg_delivery_evidence_access_audit_append_only
BEFORE UPDATE OR DELETE ON delivery_evidence_access_audit
FOR EACH ROW EXECUTE FUNCTION reject_delivery_audit_mutation();
DROP TRIGGER IF EXISTS trg_delivery_operational_audit_append_only ON delivery_operational_audit;
CREATE TRIGGER trg_delivery_operational_audit_append_only
BEFORE UPDATE OR DELETE ON delivery_operational_audit
FOR EACH ROW EXECUTE FUNCTION reject_delivery_audit_mutation();

CREATE TABLE IF NOT EXISTS delivery_migration_history (
  version BIGINT PRIMARY KEY,
  migration_name TEXT NOT NULL UNIQUE,
  checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION reject_delivery_migration_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'delivery migration history is immutable'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_delivery_migration_history_immutable ON delivery_migration_history;
CREATE TRIGGER trg_delivery_migration_history_immutable
BEFORE UPDATE OR DELETE ON delivery_migration_history
FOR EACH ROW EXECUTE FUNCTION reject_delivery_migration_history_mutation();

COMMIT;

-- ── Trusted Devices (Remember Me) ────────────────────────────────────────────
-- A row is created when a user completes OTP with "Remember me" checked.
-- The plaintext device_token is returned to the client once; only the SHA-256
-- hash is stored here so a DB breach cannot be used to bypass OTP.
-- portal scopes the trust to one sign-in surface: buyer marketplace, the legacy
-- seller portal, or the Store Hub (Manager/Seller/Delivery Worker) login, so
-- trust records are never shared across authentication contexts.
CREATE TABLE IF NOT EXISTS trusted_devices (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- portal keeps buyer, seller, and Store Hub trust records isolated
  portal          TEXT        NOT NULL CHECK (portal IN ('buyer','seller','store_hub')),
  device_token_hash TEXT      NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at      TIMESTAMPTZ NOT NULL,
  last_used_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, portal, device_token_hash)
);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user_portal
  ON trusted_devices (user_id, portal);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_expires_at
  ON trusted_devices (expires_at);
-- Stage 4: persist business ownership and auditable payout lifecycle.
-- Existing products are deliberately UNRESOLVED. A missing business_id is
-- not evidence that a row belongs to the legacy seller model.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS product_origin TEXT NOT NULL DEFAULT 'UNRESOLVED';
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS business_id UUID;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_business_id_fkey
    FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_origin_check
    CHECK (product_origin IN ('LEGACY_SELLER','STORE_HUB_BUSINESS','UNRESOLVED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_origin_business_consistency_check
    CHECK (
      (product_origin = 'STORE_HUB_BUSINESS' AND business_id IS NOT NULL)
      OR (product_origin IN ('LEGACY_SELLER','UNRESOLVED') AND business_id IS NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_business_origin
  ON products (business_id, product_origin, archived_at, purged_at);

CREATE OR REPLACE FUNCTION prevent_product_business_identity_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.product_origin IS DISTINCT FROM OLD.product_origin
     OR NEW.business_id IS DISTINCT FROM OLD.business_id THEN
    RAISE EXCEPTION 'Product business identity is immutable.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_business_identity_immutable ON products;
CREATE TRIGGER trg_products_business_identity_immutable
BEFORE UPDATE OF product_origin, business_id ON products
FOR EACH ROW EXECUTE FUNCTION prevent_product_business_identity_change();

CREATE TABLE IF NOT EXISTS store_hub_payout_destinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  method TEXT NOT NULL CHECK (method IN ('BANK_ACCOUNT','GCASH','MAYA')),
  account_holder_name TEXT NOT NULL CHECK (char_length(account_holder_name) BETWEEN 2 AND 120),
  provider TEXT NOT NULL CHECK (char_length(provider) BETWEEN 2 AND 100),
  account_identifier_encrypted TEXT NOT NULL,
  account_identifier_last4 TEXT NOT NULL CHECK (char_length(account_identifier_last4) = 4),
  currency TEXT NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','VERIFIED','REJECTED','SUPERSEDED')),
  verification_reason TEXT,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, version)
);
ALTER TABLE store_hub_payout_destinations ALTER COLUMN request_id SET NOT NULL;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_method_check;
ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destinations_method_check
  CHECK (method IN ('BANK_ACCOUNT','GCASH','MAYA'));
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_check;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_check1;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destination_current_status_check;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destination_review_fields_check;
ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_current_status_check
  CHECK ((status = 'VERIFIED') = is_current);
ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_review_fields_check
  CHECK ((verified_by IS NULL AND verified_at IS NULL) OR (verified_by IS NOT NULL AND verified_at IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_payout_destination_request
  ON store_hub_payout_destinations (request_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_current_payout_destination
  ON store_hub_payout_destinations (business_id) WHERE is_current = TRUE;
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_history
  ON store_hub_payout_destinations (business_id, version DESC);

CREATE TABLE IF NOT EXISTS store_hub_payout_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','APPROVED','DECLINED','COMPLETED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  review_reason TEXT,
  reviewed_at TIMESTAMPTZ,
  completed_destination_id UUID REFERENCES store_hub_payout_destinations(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_requests_check;
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_request_review_fields_check;
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_request_completion_check;
ALTER TABLE store_hub_payout_change_requests ADD CONSTRAINT store_hub_payout_change_request_review_fields_check
  CHECK ((status = 'OPEN' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (status IN ('APPROVED','DECLINED','COMPLETED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));
ALTER TABLE store_hub_payout_change_requests ADD CONSTRAINT store_hub_payout_change_request_completion_check
  CHECK ((status = 'COMPLETED') = (completed_destination_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_open_payout_change_request
  ON store_hub_payout_change_requests (business_id) WHERE status IN ('OPEN','APPROVED');
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_business
  ON store_hub_payout_change_requests (business_id, status, created_at DESC);

DO $$ BEGIN
  ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_request_fkey
    FOREIGN KEY (request_id) REFERENCES store_hub_payout_change_requests(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS store_hub_payout_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'CHANGE_REQUESTED','CHANGE_REQUEST_REVIEWED','DESTINATION_SUBMITTED',
    'DESTINATION_VERIFIED','DESTINATION_REJECTED','DESTINATION_SUPERSEDED'
  )),
  target_id UUID NOT NULL,
  reason TEXT,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_events_business
  ON store_hub_payout_events (business_id, created_at DESC);

-- Manager-controlled business payout requests. Requests reserve released
-- business revenue until Finance/Admin completes or rejects them.
CREATE TABLE IF NOT EXISTS store_hub_payout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  destination_id UUID NOT NULL REFERENCES store_hub_payout_destinations(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  eligible_balance_snapshot NUMERIC(14,2) NOT NULL CHECK (eligible_balance_snapshot >= 0),
  reserved_amount NUMERIC(14,2) NOT NULL CHECK (reserved_amount > 0),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','PROCESSING','PAID','FAILED','CANCELLED')),
  manager_note TEXT CHECK (manager_note IS NULL OR char_length(manager_note) <= 500),
  review_reason TEXT CHECK (review_reason IS NULL OR char_length(review_reason) <= 500),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  executed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ,
  execution_note TEXT CHECK (execution_note IS NULL OR char_length(execution_note) <= 500),
  external_reference TEXT CHECK (external_reference IS NULL OR char_length(external_reference) BETWEEN 1 AND 160),
  idempotency_key TEXT NOT NULL CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, idempotency_key),
  CHECK (reserved_amount = amount),
  CHECK ((reviewed_by IS NULL AND reviewed_at IS NULL) OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK ((executed_by IS NULL AND executed_at IS NULL) OR (executed_by IS NOT NULL AND executed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_business_status
  ON store_hub_payout_requests (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_destination
  ON store_hub_payout_requests (destination_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_active_business_payout_request
  ON store_hub_payout_requests (business_id)
  WHERE status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','PROCESSING');
ALTER TABLE store_hub_payout_events DROP CONSTRAINT IF EXISTS store_hub_payout_events_event_type_check;
ALTER TABLE store_hub_payout_events ADD CONSTRAINT store_hub_payout_events_event_type_check
  CHECK (event_type IN (
    'CHANGE_REQUESTED','CHANGE_REQUEST_REVIEWED','DESTINATION_SUBMITTED',
    'DESTINATION_VERIFIED','DESTINATION_REJECTED','DESTINATION_SUPERSEDED',
    'PAYOUT_REQUEST_SUBMITTED','PAYOUT_REQUEST_REVIEWED','PAYOUT_REQUEST_PROCESSING',
    'PAYOUT_REQUEST_PAID','PAYOUT_REQUEST_FAILED','PAYOUT_REQUEST_CANCELLED'
  ));
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_payout_requests_updated_at ON store_hub_payout_requests;
CREATE TRIGGER trg_store_hub_payout_requests_updated_at
BEFORE UPDATE ON store_hub_payout_requests
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_store_hub_payout_destinations_updated_at ON store_hub_payout_destinations;
CREATE TRIGGER trg_store_hub_payout_destinations_updated_at
BEFORE UPDATE ON store_hub_payout_destinations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_store_hub_payout_requests_updated_at ON store_hub_payout_change_requests;
CREATE TRIGGER trg_store_hub_payout_requests_updated_at
BEFORE UPDATE ON store_hub_payout_change_requests
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_store_hub_payout_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Store Hub payout events are append-only.' USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_store_hub_payout_events_immutable ON store_hub_payout_events;
CREATE TRIGGER trg_store_hub_payout_events_immutable
BEFORE UPDATE OR DELETE ON store_hub_payout_events
FOR EACH ROW EXECUTE FUNCTION prevent_store_hub_payout_event_mutation();

-- Stage 4 follow-up: Business catalog identity, SKU, and listing linkage.
-- Stage 4: Business-controlled product identity and Store Hub listing links.
-- Historical products are not inferred into catalog entries. Existing
-- Store Hub listings without a catalog link remain unavailable to checkout.

CREATE TABLE IF NOT EXISTS store_hub_product_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  sku TEXT NOT NULL CHECK (char_length(btrim(sku)) BETWEEN 1 AND 64),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  description TEXT,
  category TEXT NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 100),
  barcode TEXT CHECK (barcode IS NULL OR char_length(btrim(barcode)) BETWEEN 1 AND 128),
  gtin TEXT CHECK (gtin IS NULL OR gtin ~ '^[0-9]{8}([0-9]{4,6})?$'),
  images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  specifications JSONB NOT NULL DEFAULT '[]'::JSONB,
  variants JSONB NOT NULL DEFAULT '[]'::JSONB,
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  original_price NUMERIC(12,2) CHECK (original_price IS NULL OR original_price >= 0),
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  final_price NUMERIC(12,2) CHECK (final_price IS NULL OR final_price >= 0),
  escrow_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 2.50 CHECK (escrow_fee_percent >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, business_id)
);

CREATE TABLE IF NOT EXISTS platform_escrow_fee_policy (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  fee_percent NUMERIC(5,2) NOT NULL CHECK (fee_percent BETWEEN 0 AND 100),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_escrow_fee_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  previous_fee_percent NUMERIC(5,2) NOT NULL,
  new_fee_percent NUMERIC(5,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_escrow_fee_audit_created
  ON platform_escrow_fee_audit (created_at DESC);
DROP TRIGGER IF EXISTS trg_platform_escrow_fee_audit_append_only ON platform_escrow_fee_audit;
CREATE TRIGGER trg_platform_escrow_fee_audit_append_only
BEFORE UPDATE OR DELETE ON platform_escrow_fee_audit
FOR EACH ROW EXECUTE FUNCTION reject_store_hub_audit_mutation();

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_sku
  ON store_hub_product_catalog (business_id, LOWER(BTRIM(sku)));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_barcode
  ON store_hub_product_catalog (business_id, BTRIM(barcode)) WHERE barcode IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_gtin
  ON store_hub_product_catalog (business_id, gtin) WHERE gtin IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_store_hub_product_catalog_active
  ON store_hub_product_catalog (business_id, status, LOWER(name));
CREATE INDEX IF NOT EXISTS idx_store_hub_product_catalog_category_active
  ON store_hub_product_catalog (business_id, status, LOWER(category), LOWER(name));

DROP TRIGGER IF EXISTS trg_store_hub_product_catalog_updated_at ON store_hub_product_catalog;
CREATE TRIGGER trg_store_hub_product_catalog_updated_at
BEFORE UPDATE ON store_hub_product_catalog
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS catalog_product_id UUID;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_catalog_business_fkey
    FOREIGN KEY (catalog_product_id, business_id)
    REFERENCES store_hub_product_catalog(id, business_id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_catalog_product
  ON products (catalog_product_id) WHERE catalog_product_id IS NOT NULL;

CREATE OR REPLACE FUNCTION enforce_store_hub_catalog_listing()
RETURNS TRIGGER AS $$
DECLARE
  catalog_status TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.product_origin = 'STORE_HUB_BUSINESS' THEN
    IF NEW.catalog_product_id IS NULL THEN
      RAISE EXCEPTION 'Store Hub listings require a Business catalog product.' USING ERRCODE = '23514';
    END IF;
    SELECT status INTO catalog_status
      FROM store_hub_product_catalog
     WHERE id = NEW.catalog_product_id AND business_id = NEW.business_id;
    IF catalog_status IS DISTINCT FROM 'ACTIVE' THEN
      RAISE EXCEPTION 'Store Hub listing requires an active Business catalog product.' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.product_origin = 'STORE_HUB_BUSINESS'
        AND NEW.catalog_product_id IS DISTINCT FROM OLD.catalog_product_id THEN
    RAISE EXCEPTION 'Store Hub listing catalog identity is immutable.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_catalog_listing_guard ON products;
CREATE TRIGGER trg_store_hub_catalog_listing_guard
BEFORE INSERT OR UPDATE OF catalog_product_id ON products
FOR EACH ROW EXECUTE FUNCTION enforce_store_hub_catalog_listing();

CREATE TABLE IF NOT EXISTS store_hub_account_transition_cases (
    id UUID PRIMARY KEY,
    dataset_id TEXT NOT NULL CHECK (length(dataset_id) BETWEEN 1 AND 160),
    inventory_run_id TEXT NOT NULL CHECK (length(inventory_run_id) BETWEEN 1 AND 160),
    inventory_query_sha256 TEXT NOT NULL CHECK (inventory_query_sha256 ~ '^[0-9a-f]{64}$'),
    source_revision TEXT NOT NULL CHECK (length(source_revision) BETWEEN 1 AND 160),
    schema_revision TEXT NOT NULL CHECK (length(schema_revision) BETWEEN 1 AND 160),
    provenance TEXT NOT NULL CHECK (provenance IN ('SYNTHETIC','LOCAL_REDACTED','AUTHORIZED_REAL_CASE')),
    scope_reference TEXT NOT NULL CHECK (length(scope_reference) BETWEEN 1 AND 500),
    inventory_case_key TEXT NOT NULL CHECK (length(inventory_case_key) BETWEEN 1 AND 200),
    subject_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    business_id UUID REFERENCES businesses(id) ON DELETE RESTRICT,
    target_relationship_type TEXT NOT NULL CHECK (target_relationship_type IN ('MANAGER','SELLER','DELIVERY_WORKER')),
    inventory_disposition TEXT NOT NULL CHECK (inventory_disposition IN (
        'BLOCKED_CONFLICT','UNRESOLVED','ELIGIBLE_AT_CREATION','REVIEWED_INVITATION_REQUIRED',
        'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION','NO_STORE_HUB_CANDIDACY'
    )),
    inventory_reason_codes TEXT[] NOT NULL DEFAULT '{}',
    evidence_references JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence_references)='object'),
    primary_outcome TEXT CHECK (primary_outcome IN (
        'KEEP_LEGACY','APPROVE_STORE_HUB_TRANSITION','REJECT_TRANSITION','BLOCKED_CONFLICT','UNRESOLVED'
    )),
    primary_rationale TEXT,
    primary_reviewer_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    primary_authority_reference TEXT,
    primary_conflict_check TEXT CHECK (primary_conflict_check IN ('CLEAR','RECUSAL')),
    primary_decided_at TIMESTAMPTZ,
    appeal_requested BOOLEAN NOT NULL DEFAULT FALSE,
    appeal_reason TEXT,
    appeal_evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(appeal_evidence_references)='array'),
    appeal_reviewer_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    appeal_authority_reference TEXT,
    appeal_conflict_check TEXT CHECK (appeal_conflict_check IN ('CLEAR','RECUSAL')),
    appeal_outcome TEXT CHECK (appeal_outcome IN (
        'KEEP_LEGACY','APPROVE_STORE_HUB_TRANSITION','REJECT_TRANSITION','BLOCKED_CONFLICT','UNRESOLVED'
    )),
    appeal_rationale TEXT,
    appeal_decided_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DECIDED','APPEAL_OPEN','APPEALED','CLOSED')),
    account_unchanged BOOLEAN NOT NULL DEFAULT TRUE CHECK (account_unchanged=TRUE),
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (dataset_id,inventory_run_id,inventory_case_key),
    CHECK ((primary_outcome IS NULL AND primary_reviewer_id IS NULL AND primary_decided_at IS NULL)
        OR (primary_outcome IS NOT NULL AND primary_reviewer_id IS NOT NULL AND primary_authority_reference IS NOT NULL AND primary_conflict_check IS NOT NULL AND primary_decided_at IS NOT NULL)),
    CHECK ((NOT appeal_requested AND appeal_reviewer_id IS NULL AND appeal_outcome IS NULL)
        OR (appeal_requested AND primary_outcome IS NOT NULL AND appeal_reason IS NOT NULL AND jsonb_array_length(appeal_evidence_references)>0)),
    CHECK (appeal_reviewer_id IS NULL OR appeal_reviewer_id <> primary_reviewer_id),
    CHECK ((appeal_outcome IS NULL AND appeal_decided_at IS NULL)
        OR (appeal_outcome IS NOT NULL AND appeal_reviewer_id IS NOT NULL AND appeal_authority_reference IS NOT NULL AND appeal_conflict_check IS NOT NULL AND appeal_rationale IS NOT NULL AND appeal_decided_at IS NOT NULL)),
    CHECK (primary_reviewer_id IS NULL OR primary_reviewer_id <> subject_user_id),
    CHECK (appeal_reviewer_id IS NULL OR appeal_reviewer_id <> subject_user_id)
);

CREATE INDEX IF NOT EXISTS idx_store_hub_transition_cases_status_created
    ON store_hub_account_transition_cases(status,created_at,id);
CREATE INDEX IF NOT EXISTS idx_store_hub_transition_cases_subject
    ON store_hub_account_transition_cases(subject_user_id,created_at DESC);
DROP TRIGGER IF EXISTS trg_store_hub_transition_cases_updated_at ON store_hub_account_transition_cases;
CREATE TRIGGER trg_store_hub_transition_cases_updated_at
BEFORE UPDATE ON store_hub_account_transition_cases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS store_hub_account_transition_case_events (
    id UUID PRIMARY KEY,
    case_id UUID NOT NULL REFERENCES store_hub_account_transition_cases(id) ON DELETE RESTRICT,
    actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_type TEXT NOT NULL CHECK (event_type IN ('CASE_CREATED','PRIMARY_DECIDED','APPEAL_OPENED','APPEAL_DECIDED','CASE_CLOSED','REVIEWER_RECUSED')),
    authority_reference TEXT,
    event_metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_metadata)='object'),
    CHECK (event_type<>'REVIEWER_RECUSED' OR event_metadata->>'stage' IN ('primary','appeal')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_hub_transition_case_events_case
    ON store_hub_account_transition_case_events(case_id,created_at,id);

CREATE OR REPLACE FUNCTION prevent_store_hub_transition_event_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Store Hub account-transition case events are append-only.' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_store_hub_transition_events_append_only ON store_hub_account_transition_case_events;
CREATE TRIGGER trg_store_hub_transition_events_append_only
BEFORE UPDATE OR DELETE ON store_hub_account_transition_case_events
FOR EACH ROW EXECUTE FUNCTION prevent_store_hub_transition_event_mutation();
