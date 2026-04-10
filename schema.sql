-- TrustNest PostgreSQL schema
-- Matches backend routes in server.cjs

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'buyer'
    CHECK (role IN ('buyer', 'seller', 'admin')),
  admin_role TEXT
    CHECK (
      admin_role IS NULL OR admin_role IN (
        'ACCESS_CONTROL_ADMIN',
        'PAYMENT_SETTLEMENT_OFFICER',
        'ESCROW_RELEASE_OFFICER',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'SELLER_VERIFICATION_SPECIALIST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR',
        'AUDIT_VIEWER'
      )
    ),
  admin_employee_id TEXT,
  admin_department TEXT,
  seller_type TEXT CHECK (seller_type IN ('business', 'reseller')),
  seller_onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (seller_onboarding_step BETWEEN 1 AND 4),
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
  reseller_type TEXT,
  reseller_address TEXT,
  reseller_city TEXT,
  reseller_country TEXT,
  birthdate DATE,
  age INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 130),
  sex TEXT,
  marital_status TEXT,
  lives_in TEXT,
  avatar_url TEXT,
  deletion_requested_at TIMESTAMPTZ,
  deletion_scheduled_for TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0 CHECK (total_orders >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_admin_role ON users (admin_role);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS birthdate DATE,
  ADD COLUMN IF NOT EXISTS age INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 130),
  ADD COLUMN IF NOT EXISTS sex TEXT,
  ADD COLUMN IF NOT EXISTS marital_status TEXT,
  ADD COLUMN IF NOT EXISTS lives_in TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS admin_role TEXT,
  ADD COLUMN IF NOT EXISTS admin_employee_id TEXT,
  ADD COLUMN IF NOT EXISTS admin_department TEXT,
  ADD COLUMN IF NOT EXISTS seller_type TEXT,
  ADD COLUMN IF NOT EXISTS seller_onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (seller_onboarding_step BETWEEN 1 AND 4),
  ADD COLUMN IF NOT EXISTS seller_onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seller_can_sell BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS business_type TEXT,
  ADD COLUMN IF NOT EXISTS store_name TEXT,
  ADD COLUMN IF NOT EXISTS business_address TEXT,
  ADD COLUMN IF NOT EXISTS business_city TEXT,
  ADD COLUMN IF NOT EXISTS business_country TEXT,
  ADD COLUMN IF NOT EXISTS government_id_number TEXT,
  ADD COLUMN IF NOT EXISTS business_registration_number TEXT,
  ADD COLUMN IF NOT EXISTS tax_identification_number TEXT,
  ADD COLUMN IF NOT EXISTS payout_method TEXT,
  ADD COLUMN IF NOT EXISTS payout_account TEXT,
  ADD COLUMN IF NOT EXISTS preferred_currency TEXT,
  ADD COLUMN IF NOT EXISTS reseller_type TEXT,
  ADD COLUMN IF NOT EXISTS reseller_address TEXT,
  ADD COLUMN IF NOT EXISTS reseller_city TEXT,
  ADD COLUMN IF NOT EXISTS reseller_country TEXT,
  ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deletion_scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_admin_role_check;

UPDATE users
   SET admin_role = CASE
     WHEN admin_role IS NULL OR trim(admin_role) = '' THEN 'ACCESS_CONTROL_ADMIN'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OWNER' THEN 'ACCESS_CONTROL_ADMIN'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OPERATIONS' THEN 'DISPUTE_RESOLUTION_SPECIALIST'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'COMPLIANCE' THEN 'COMPLIANCE_AUDITOR'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'SUPPORT' THEN 'CUSTOMER_SUPPORT_SPECIALIST'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'FINANCE' THEN 'PAYMENT_SETTLEMENT_OFFICER'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'VIEWER' THEN 'AUDIT_VIEWER'
     WHEN upper(replace(trim(admin_role), ' ', '_')) IN (
       'ACCESS_CONTROL_ADMIN',
       'PAYMENT_SETTLEMENT_OFFICER',
       'ESCROW_RELEASE_OFFICER',
       'DISPUTE_RESOLUTION_SPECIALIST',
       'TRUST_AND_SAFETY_ANALYST',
       'SELLER_VERIFICATION_SPECIALIST',
       'CUSTOMER_SUPPORT_SPECIALIST',
       'COMPLIANCE_AUDITOR',
       'AUDIT_VIEWER'
     ) THEN upper(replace(trim(admin_role), ' ', '_'))
     ELSE 'AUDIT_VIEWER'
   END
 WHERE role = 'admin';

UPDATE users
   SET admin_department = CASE
     WHEN admin_department IS NULL OR trim(admin_department) = '' THEN 'OPERATIONS'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('INFORMATION_TECHNOLOGY', 'IT', 'OPERATIONS')
       THEN 'OPERATIONS'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('FINANCE', 'PAYMENTS')
       THEN 'PAYMENTS'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) = 'ESCROW'
       THEN 'ESCROW'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('DISPUTE', 'DISPUTES', 'DISPUTE_RESOLUTION')
       THEN 'DISPUTE_RESOLUTION'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('RISK_AND_COMPLIANCE', 'COMPLIANCE', 'TRUST_AND_SAFETY')
       THEN 'TRUST_AND_SAFETY'
     WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('SUPPORT', 'CUSTOMER_SUPPORT', 'CUSTOMER_SERVICE')
       THEN 'CUSTOMER_SUPPORT'
     ELSE 'OPERATIONS'
   END
 WHERE role = 'admin';

ALTER TABLE users
  ADD CONSTRAINT users_admin_role_check CHECK (
    admin_role IS NULL OR admin_role IN (
      'ACCESS_CONTROL_ADMIN',
      'PAYMENT_SETTLEMENT_OFFICER',
      'ESCROW_RELEASE_OFFICER',
      'DISPUTE_RESOLUTION_SPECIALIST',
      'TRUST_AND_SAFETY_ANALYST',
      'SELLER_VERIFICATION_SPECIALIST',
      'CUSTOMER_SUPPORT_SPECIALIST',
      'COMPLIANCE_AUDITOR',
      'AUDIT_VIEWER'
    )
  );

-- ============================================================
--  Admin Invites
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  admin_role TEXT NOT NULL
    CHECK (
      admin_role IN (
        'ACCESS_CONTROL_ADMIN',
        'PAYMENT_SETTLEMENT_OFFICER',
        'ESCROW_RELEASE_OFFICER',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'SELLER_VERIFICATION_SPECIALIST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR',
        'AUDIT_VIEWER'
      )
    ),
  invite_department TEXT NOT NULL DEFAULT 'OPERATIONS'
    CHECK (invite_department IN ('OPERATIONS', 'PAYMENTS', 'ESCROW', 'DISPUTE_RESOLUTION', 'TRUST_AND_SAFETY', 'CUSTOMER_SUPPORT')),
  invite_code_hash TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_invites_email ON admin_invites (email);
CREATE INDEX IF NOT EXISTS idx_admin_invites_active ON admin_invites (email, expires_at)
  WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE admin_invites
  ADD COLUMN IF NOT EXISTS invite_department TEXT;

UPDATE admin_invites
   SET admin_role = CASE
     WHEN admin_role IS NULL OR trim(admin_role) = '' THEN 'ACCESS_CONTROL_ADMIN'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OWNER' THEN 'ACCESS_CONTROL_ADMIN'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OPERATIONS' THEN 'DISPUTE_RESOLUTION_SPECIALIST'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'COMPLIANCE' THEN 'COMPLIANCE_AUDITOR'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'SUPPORT' THEN 'CUSTOMER_SUPPORT_SPECIALIST'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'FINANCE' THEN 'PAYMENT_SETTLEMENT_OFFICER'
     WHEN upper(replace(trim(admin_role), ' ', '_')) = 'VIEWER' THEN 'AUDIT_VIEWER'
     WHEN upper(replace(trim(admin_role), ' ', '_')) IN (
       'ACCESS_CONTROL_ADMIN',
       'PAYMENT_SETTLEMENT_OFFICER',
       'ESCROW_RELEASE_OFFICER',
       'DISPUTE_RESOLUTION_SPECIALIST',
       'TRUST_AND_SAFETY_ANALYST',
       'SELLER_VERIFICATION_SPECIALIST',
       'CUSTOMER_SUPPORT_SPECIALIST',
       'COMPLIANCE_AUDITOR',
       'AUDIT_VIEWER'
     ) THEN upper(replace(trim(admin_role), ' ', '_'))
     ELSE 'AUDIT_VIEWER'
   END;

ALTER TABLE admin_invites
  DROP CONSTRAINT IF EXISTS admin_invites_admin_role_check;

ALTER TABLE admin_invites
  ADD CONSTRAINT admin_invites_admin_role_check CHECK (
    admin_role IN (
      'ACCESS_CONTROL_ADMIN',
      'PAYMENT_SETTLEMENT_OFFICER',
      'ESCROW_RELEASE_OFFICER',
      'DISPUTE_RESOLUTION_SPECIALIST',
      'TRUST_AND_SAFETY_ANALYST',
      'SELLER_VERIFICATION_SPECIALIST',
      'CUSTOMER_SUPPORT_SPECIALIST',
      'COMPLIANCE_AUDITOR',
      'AUDIT_VIEWER'
    )
  );

UPDATE admin_invites
   SET invite_department = CASE
     WHEN invite_department IS NULL OR trim(invite_department) = '' THEN 'OPERATIONS'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('INFORMATION_TECHNOLOGY', 'IT', 'OPERATIONS')
       THEN 'OPERATIONS'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('FINANCE', 'PAYMENTS')
       THEN 'PAYMENTS'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) = 'ESCROW'
       THEN 'ESCROW'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('DISPUTE', 'DISPUTES', 'DISPUTE_RESOLUTION')
       THEN 'DISPUTE_RESOLUTION'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('RISK_AND_COMPLIANCE', 'COMPLIANCE', 'TRUST_AND_SAFETY')
       THEN 'TRUST_AND_SAFETY'
     WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('SUPPORT', 'CUSTOMER_SUPPORT', 'CUSTOMER_SERVICE')
       THEN 'CUSTOMER_SUPPORT'
     ELSE 'OPERATIONS'
   END;

ALTER TABLE admin_invites
  ALTER COLUMN invite_department SET NOT NULL;

ALTER TABLE admin_invites
  DROP CONSTRAINT IF EXISTS admin_invites_department_check;

ALTER TABLE admin_invites
  ADD CONSTRAINT admin_invites_department_check
  CHECK (invite_department IN ('OPERATIONS', 'PAYMENTS', 'ESCROW', 'DISPUTE_RESOLUTION', 'TRUST_AND_SAFETY', 'CUSTOMER_SUPPORT'));

-- ============================================================
--  Products
-- ============================================================
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Other > Other',
  condition TEXT NOT NULL DEFAULT 'NEW' CHECK (condition IN ('NEW', 'USED')),
  condition_note TEXT,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  original_price NUMERIC(12,2) CHECK (original_price IS NULL OR original_price >= 0),
  seller_currency TEXT NOT NULL DEFAULT 'USD',
  seller_price NUMERIC(12,2) CHECK (seller_price IS NULL OR seller_price >= 0),
  seller_original_price NUMERIC(12,2) CHECK (seller_original_price IS NULL OR seller_original_price >= 0),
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

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT 'NEW';

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS condition_note TEXT;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS seller_currency TEXT NOT NULL DEFAULT 'USD';

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS seller_price NUMERIC(12,2);

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS seller_original_price NUMERIC(12,2);

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archive_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_condition_check;

ALTER TABLE products
  ADD CONSTRAINT products_condition_check CHECK (condition IN ('NEW', 'USED'));

UPDATE products
   SET seller_currency = COALESCE(NULLIF(UPPER(TRIM(seller_currency)), ''), 'USD'),
       seller_price = COALESCE(seller_price, price),
       seller_original_price = CASE
         WHEN seller_original_price IS NULL THEN original_price
         ELSE seller_original_price
       END;

UPDATE products
   SET archive_expires_at = archived_at + INTERVAL '30 days'
 WHERE archived_at IS NOT NULL
   AND archive_expires_at IS NULL
   AND purged_at IS NULL;

UPDATE products
   SET is_active = FALSE
 WHERE archived_at IS NOT NULL
   AND is_active = TRUE;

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
  subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  shipping NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  escrow_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (escrow_fee >= 0),
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  shipping_address JSONB NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'CARD',
  payment_intent_id TEXT,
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
--  Disputes
-- ============================================================
CREATE TABLE IF NOT EXISTS disputes (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED')),
  description TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_disputes_status ON disputes (status);
CREATE INDEX IF NOT EXISTS idx_disputes_created_at ON disputes (created_at DESC);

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
--  Conversations and Messages
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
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
  content TEXT NOT NULL CHECK (length(trim(content)) > 0),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS trg_messages_updated_at ON messages;
CREATE TRIGGER trg_messages_updated_at
BEFORE UPDATE ON messages
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages (conversation_id, is_read, sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages (sender_id, created_at DESC);

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

UPDATE messages
   SET updated_at = COALESCE(updated_at, created_at, NOW())
 WHERE updated_at IS NULL;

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

COMMIT;
