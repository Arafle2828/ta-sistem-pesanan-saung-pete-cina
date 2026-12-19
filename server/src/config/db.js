import pkg from "pg";
import crypto from "node:crypto";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const { Pool } = pkg;

const rawHost = (process.env.DB_HOST || "localhost")
  .trim()
  .replace(/^https?:\/\//i, "")
  .replace(/\/.*$/, "");

const connectionString = (process.env.DATABASE_URL || "").trim();

const isRemoteSsl =
  process.env.DB_SSL === "true" ||
  rawHost.includes("supabase.co") ||
  rawHost.includes("supabase.com") ||
  connectionString.includes("supabase.co") ||
  connectionString.includes("supabase.com");

const poolConfig = connectionString
  ? {
      connectionString,
      ssl: isRemoteSsl ? { rejectUnauthorized: false } : false,
    }
  : {
      host: rawHost,
      port: parseInt((process.env.DB_PORT || "5432").trim(), 10),
      user: (process.env.DB_USER || "postgres").trim(),
      password: process.env.DB_PASSWORD || "",
      database: (process.env.DB_NAME || "db_saoengpetecina").trim(),
      ssl: isRemoteSsl ? { rejectUnauthorized: false } : false,
    };

export const pool = new Pool({
  ...poolConfig,
  max: process.env.VERCEL ? 5 : 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});
pool.on("connect", () => {
  console.log("✅ Terhubung ke database PostgreSQL:", process.env.DB_NAME || "db_saoengpetecina");
});

pool.on("error", (err) => {
  console.error("❌ Kesalahan database PostgreSQL:", err.message);
});

export const query = (text, params) => pool.query(text, params);

export function generateQrToken(tableNumber) {
  const rand = crypto.randomBytes(6).toString("hex");
  return `spc-m${tableNumber}-${rand}`;
}

export const DEFAULT_RESTAURANT_SETTINGS = {
  restaurant_name: "Saung Pete Cina",
  tagline: "Masakan Nusantara & Sunda Autentik",
  welcome_message: "Silakan pilih menu dan pesan langsung dari meja Anda",
  address: "RT.001/RW.001, Central Karang, Karang Tengah, Tangerang City, Banten 15157 (behind/near CBD Ciledug)",
  phone: "0812-8899-7766",
  opening_hours: "Setiap Hari, 10:00 - 22:00 WIB",
  receipt_footer: "Terima kasih telah berkunjung ke Saung Pete Cina!",
  is_ordering_open: true,
  session_duration_minutes: 15,
  total_tables: 12,
  allow_takeaway_qr: true,
  strict_session_lock: true,
  auto_release_table: true,
  enable_cash: true,
  enable_debit: true,
  enable_qris: true,
  qris_merchant_name: "SAUNG PETE CINA - QRIS",
  qris_nmid: "ID102003004005",
  tax_enabled: false,
  tax_percent: 10,
  service_charge_enabled: false,
  service_charge_percent: 5,
  sound_notification: true,
  auto_refresh_seconds: 5,
  admin_display_name: "Pemilik Saung",
  admin_email: "admin@saungpetecina.com",
  admin_role_label: "Admin Restoran",
};

export function normalizeSettingsRow(row = {}) {
  const d = DEFAULT_RESTAURANT_SETTINGS;
  return {
    restaurant_name: row.restaurant_name ?? d.restaurant_name,
    tagline: row.tagline ?? d.tagline,
    welcome_message: row.welcome_message ?? d.welcome_message,
    address: row.address ?? d.address,
    phone: row.phone ?? d.phone,
    opening_hours: row.opening_hours ?? d.opening_hours,
    receipt_footer: row.receipt_footer ?? d.receipt_footer,
    is_ordering_open:
      row.is_ordering_open !== undefined ? Boolean(row.is_ordering_open) : d.is_ordering_open,
    session_duration_minutes: Math.max(
      1,
      parseInt(row.session_duration_minutes ?? d.session_duration_minutes, 10) || 15
    ),
    total_tables: Math.max(1, parseInt(row.total_tables ?? d.total_tables, 10) || 12),
    allow_takeaway_qr:
      row.allow_takeaway_qr !== undefined ? Boolean(row.allow_takeaway_qr) : d.allow_takeaway_qr,
    strict_session_lock:
      row.strict_session_lock !== undefined
        ? Boolean(row.strict_session_lock)
        : d.strict_session_lock,
    auto_release_table:
      row.auto_release_table !== undefined ? Boolean(row.auto_release_table) : d.auto_release_table,
    enable_cash: row.enable_cash !== undefined ? Boolean(row.enable_cash) : d.enable_cash,
    enable_debit: row.enable_debit !== undefined ? Boolean(row.enable_debit) : d.enable_debit,
    enable_qris: row.enable_qris !== undefined ? Boolean(row.enable_qris) : d.enable_qris,
    qris_merchant_name: row.qris_merchant_name ?? d.qris_merchant_name,
    qris_nmid: row.qris_nmid ?? d.qris_nmid,
    tax_enabled: row.tax_enabled !== undefined ? Boolean(row.tax_enabled) : d.tax_enabled,
    tax_percent: Math.max(0, parseFloat(row.tax_percent ?? d.tax_percent) || 0),
    service_charge_enabled:
      row.service_charge_enabled !== undefined
        ? Boolean(row.service_charge_enabled)
        : d.service_charge_enabled,
    service_charge_percent: Math.max(
      0,
      parseFloat(row.service_charge_percent ?? d.service_charge_percent) || 0
    ),
    sound_notification:
      row.sound_notification !== undefined ? Boolean(row.sound_notification) : d.sound_notification,
    auto_refresh_seconds: Math.max(
      2,
      parseInt(row.auto_refresh_seconds ?? d.auto_refresh_seconds, 10) || 5
    ),
    admin_display_name: row.admin_display_name ?? d.admin_display_name,
    admin_email: row.admin_email ?? d.admin_email,
    admin_role_label: row.admin_role_label ?? d.admin_role_label,
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

export async function getRestaurantSettings(clientOrPool = pool) {
  try {
    const res = await clientOrPool.query("SELECT * FROM restaurant_settings WHERE id = 1 LIMIT 1");
    if (res.rows.length > 0) {
      return normalizeSettingsRow(res.rows[0]);
    }
  } catch {
    // Fallback to defaults if table does not exist yet
  }
  return normalizeSettingsRow(DEFAULT_RESTAURANT_SETTINGS);
}

export async function ensureTableQrSessionSchema() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role user_role NOT NULL DEFAULT 'cashier',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      INSERT INTO users (name, email, password_hash, role) VALUES
        ('Pemilik Saung', 'admin@saungpetecina.com', '$2b$10$KofWdCoEt2QxLV00iQE1TOXawvnlup25rA99NuVoFjR2RmXQN04Z2', 'admin'),
        ('Kasir Utama', 'kasir@saungpetecina.com', '$2b$10$KBKns8m4sta8qnLhoGHM3O97EtK.w7Y9OfkpaS2NFjVcXdMstB4y.', 'cashier'),
        ('Koki Dapur', 'dapur@saungpetecina.com', '$2b$10$sDa5SwO3u6OTataI8l1kH.JigjJ84ATfQ6ehv4IXK8xl.7PlPb5ti', 'kitchen')
      ON CONFLICT (email) DO NOTHING;
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.table_constraints tc
          JOIN information_schema.constraint_column_usage ccu
            ON tc.constraint_name = ccu.constraint_name
          WHERE tc.table_name = 'payments'
            AND tc.constraint_name = 'payments_cashier_id_fkey'
            AND ccu.table_name = 'profiles'
        ) THEN
          ALTER TABLE payments DROP CONSTRAINT payments_cashier_id_fkey;
          UPDATE payments SET cashier_id = NULL WHERE cashier_id IS NOT NULL AND cashier_id NOT IN (SELECT id FROM users);
          ALTER TABLE payments
            ADD CONSTRAINT payments_cashier_id_fkey
            FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await pool.query(`
      ALTER TABLE tables
        ADD COLUMN IF NOT EXISTS qr_token VARCHAR(64) UNIQUE,
        ADD COLUMN IF NOT EXISTS active_session_token VARCHAR(64),
        ADD COLUMN IF NOT EXISTS session_expires_at TIMESTAMP WITH TIME ZONE;
    `);

    await pool.query(`
      ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS session_token VARCHAR(64),
        ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(12,2),
        ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS service_amount NUMERIC(12,2) DEFAULT 0;
    `);

    await pool.query(`
      ALTER TABLE payments
        ADD COLUMN IF NOT EXISTS payment_code VARCHAR(64),
        ADD COLUMN IF NOT EXISTS midtrans_order_id VARCHAR(120),
        ADD COLUMN IF NOT EXISTS midtrans_transaction_id VARCHAR(120),
        ADD COLUMN IF NOT EXISTS midtrans_transaction_status VARCHAR(40),
        ADD COLUMN IF NOT EXISTS qris_url TEXT,
        ADD COLUMN IF NOT EXISTS qris_string TEXT,
        ADD COLUMN IF NOT EXISTS qris_expires_at TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS gateway_mode VARCHAR(20) DEFAULT 'local',
        ADD COLUMN IF NOT EXISTS reference_number VARCHAR(100);
    `);

    await pool.query(`
      UPDATE payments p
      SET payment_code = 'PAY-' || o.order_number
      FROM orders o
      WHERE p.order_id = o.id
        AND (p.payment_code IS NULL OR p.payment_code = '');
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS restaurant_settings (
        id INTEGER PRIMARY KEY DEFAULT 1,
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
        tax_percent NUMERIC(5,2) NOT NULL DEFAULT 10,
        service_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        service_charge_percent NUMERIC(5,2) NOT NULL DEFAULT 5,
        sound_notification BOOLEAN NOT NULL DEFAULT TRUE,
        auto_refresh_seconds INTEGER NOT NULL DEFAULT 5,
        admin_display_name VARCHAR(120) NOT NULL DEFAULT 'Pemilik Saung',
        admin_email VARCHAR(120) NOT NULL DEFAULT 'admin@saungpetecina.com',
        admin_role_label VARCHAR(80) NOT NULL DEFAULT 'Admin Restoran',
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const countRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM tables");
    const currentTableCount = countRes.rows[0]?.cnt || 12;

    await pool.query(
      `INSERT INTO restaurant_settings (id, total_tables)
       VALUES (1, $1)
       ON CONFLICT (id) DO NOTHING`,
      [Math.max(1, currentTableCount)]
    );

    const tablesWithoutToken = await pool.query(
      "SELECT id, table_number FROM tables WHERE qr_token IS NULL OR qr_code_url IS NULL OR qr_code_url NOT LIKE '/order/%'"
    );

    for (const row of tablesWithoutToken.rows) {
      const token = generateQrToken(row.table_number);
      await pool.query(
        "UPDATE tables SET qr_token = COALESCE(qr_token, $1), qr_code_url = '/order/' || COALESCE(qr_token, $1) WHERE id = $2",
        [token, row.id]
      );
    }
    console.log("🔒 Skema QR Token, Sesi Meja & Pengaturan Restoran siap digunakan.");
  } catch (err) {
    console.warn("⚠️ Gagal menjalankan auto-migrasi skema sesi meja & pengaturan:", err.message);
  }
}
