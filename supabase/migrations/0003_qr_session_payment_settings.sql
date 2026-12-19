-- Saung Pete Cina - Sinkronisasi skema QR Token, Sesi Meja, Pembayaran QRIS/Midtrans, & Pengaturan Restoran
-- Disinkronkan dari auto-migrasi backend (server/src/config/db.js -> ensureTableQrSessionSchema)
-- Jalankan setelah 0001_init.sql dan 0002_rls.sql (aman dijalankan berulang / idempotent)

-- ============ 1. TABLES: QR TOKEN & SESI MEJA ============
ALTER TABLE tables
  ADD COLUMN IF NOT EXISTS qr_token VARCHAR(64) UNIQUE,
  ADD COLUMN IF NOT EXISTS active_session_token VARCHAR(64),
  ADD COLUMN IF NOT EXISTS session_expires_at TIMESTAMPTZ;

ALTER TABLE tables
  ALTER COLUMN qr_token SET DEFAULT ('spc-' || substr(md5(random()::text), 1, 12));

UPDATE tables
SET qr_token = 'spc-m' || table_number::text || '-' || substr(md5(random()::text || id::text), 1, 12)
WHERE qr_token IS NULL;

UPDATE tables
SET qr_code_url = '/order/' || qr_token
WHERE qr_token IS NOT NULL
  AND (qr_code_url IS NULL OR qr_code_url NOT LIKE '/order/%');

-- ============ 2. ORDERS: SESI, SUBTOTAL, PAJAK, & SERVICE CHARGE ============
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS session_token VARCHAR(64),
  ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS service_amount NUMERIC(12, 2) DEFAULT 0;

-- ============ 3. PAYMENTS: KODE BAYAR, QRIS, & MIDTRANS ============
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_code VARCHAR(64),
  ADD COLUMN IF NOT EXISTS midtrans_order_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS midtrans_transaction_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS midtrans_transaction_status VARCHAR(40),
  ADD COLUMN IF NOT EXISTS qris_url TEXT,
  ADD COLUMN IF NOT EXISTS qris_string TEXT,
  ADD COLUMN IF NOT EXISTS qris_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS gateway_mode VARCHAR(20) DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS reference_number VARCHAR(100);

UPDATE payments p
SET payment_code = 'PAY-' || o.order_number
FROM orders o
WHERE p.order_id = o.id
  AND (p.payment_code IS NULL OR p.payment_code = '');

CREATE INDEX IF NOT EXISTS idx_payments_payment_code ON payments(payment_code);
CREATE INDEX IF NOT EXISTS idx_payments_midtrans_order_id ON payments(midtrans_order_id);

-- ============ 4. RESTAURANT SETTINGS (KONFIGURASI RESTORAN) ============
CREATE TABLE IF NOT EXISTS restaurant_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  restaurant_name VARCHAR(120) NOT NULL DEFAULT 'Saung Pete Cina',
  tagline VARCHAR(255) NOT NULL DEFAULT 'Masakan Nusantara & Sunda Autentik',
  welcome_message VARCHAR(255) NOT NULL DEFAULT 'Silakan pilih menu dan pesan langsung dari meja Anda',
  address TEXT NOT NULL DEFAULT 'RT.001/RW.001, Central Karang, Karang Tengah, Tangerang City, Banten 15157 (behind/near CBD Ciledug)',
  phone VARCHAR(50) NOT NULL DEFAULT '0812-8899-7766',
  opening_hours VARCHAR(120) NOT NULL DEFAULT 'Setiap Hari, 10:00 - 22:00 WIB',
  receipt_footer TEXT NOT NULL DEFAULT 'Terima kasih telah berkunjung ke Saung Pete Cina!',
  is_ordering_open BOOLEAN NOT NULL DEFAULT TRUE,
  session_duration_minutes INTEGER NOT NULL DEFAULT 15,
  total_tables INTEGER NOT NULL DEFAULT 12,
  allow_takeaway_qr BOOLEAN NOT NULL DEFAULT TRUE,
  strict_session_lock BOOLEAN NOT NULL DEFAULT TRUE,
  auto_release_table BOOLEAN NOT NULL DEFAULT TRUE,
  enable_cash BOOLEAN NOT NULL DEFAULT TRUE,
  enable_debit BOOLEAN NOT NULL DEFAULT TRUE,
  enable_qris BOOLEAN NOT NULL DEFAULT TRUE,
  qris_merchant_name VARCHAR(120) NOT NULL DEFAULT 'SAUNG PETE CINA - QRIS',
  qris_nmid VARCHAR(80) NOT NULL DEFAULT 'ID102003004005',
  tax_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  tax_percent NUMERIC(5, 2) NOT NULL DEFAULT 10,
  service_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  service_charge_percent NUMERIC(5, 2) NOT NULL DEFAULT 5,
  sound_notification BOOLEAN NOT NULL DEFAULT TRUE,
  auto_refresh_seconds INTEGER NOT NULL DEFAULT 5,
  admin_display_name VARCHAR(120) NOT NULL DEFAULT 'Pemilik Saung',
  admin_email VARCHAR(120) NOT NULL DEFAULT 'admin@saungpetecina.com',
  admin_role_label VARCHAR(80) NOT NULL DEFAULT 'Admin Restoran',
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS restaurant_settings_set_updated_at ON restaurant_settings;
CREATE TRIGGER restaurant_settings_set_updated_at
  BEFORE UPDATE ON restaurant_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO restaurant_settings (id, total_tables)
VALUES (1, COALESCE(NULLIF((SELECT COUNT(*)::int FROM tables), 0), 12))
ON CONFLICT (id) DO NOTHING;

-- ============ 5. RLS UNTUK RESTAURANT SETTINGS ============
ALTER TABLE restaurant_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS restaurant_settings_public_read ON restaurant_settings;
CREATE POLICY restaurant_settings_public_read ON restaurant_settings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS restaurant_settings_admin_write ON restaurant_settings;
CREATE POLICY restaurant_settings_admin_write ON restaurant_settings
  FOR ALL TO authenticated
  USING (current_staff_role() = 'admin')
  WITH CHECK (current_staff_role() = 'admin');
