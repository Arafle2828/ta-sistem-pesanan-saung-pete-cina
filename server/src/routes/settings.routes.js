import express from "express";
import bcrypt from "bcryptjs";
import {
  pool,
  query,
  generateQrToken,
  DEFAULT_RESTAURANT_SETTINGS,
  getRestaurantSettings,
  normalizeSettingsRow,
} from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = express.Router();

async function syncTablesWithCount(client, targetCount) {
  const count = Math.min(100, Math.max(1, parseInt(targetCount, 10) || 12));

  // 1. Pastikan meja 1..count tersedia
  for (let num = 1; num <= count; num++) {
    const existing = await client.query("SELECT id, qr_token FROM tables WHERE table_number = $1", [
      num,
    ]);
    if (existing.rows.length === 0) {
      const qrToken = generateQrToken(num);
      await client.query(
        `INSERT INTO tables (table_number, qr_token, qr_code_url, status)
         VALUES ($1, $2, $3, 'available')
         ON CONFLICT (table_number) DO NOTHING`,
        [num, qrToken, `/order/${qrToken}`]
      );
    }
  }

  // 2. Hapus meja > count yang tidak sedang aktif dan tidak punya riwayat pesanan
  await client.query(
    `DELETE FROM tables t
     WHERE t.table_number > $1
       AND t.status = 'available'
       AND t.active_session_token IS NULL
       AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.table_id = t.id)`,
    [count]
  );
}

// 1. Ambil Pengaturan Restoran (Publik & Admin)
router.get("/", async (req, res) => {
  try {
    const settings = await getRestaurantSettings();
    res.json({ success: true, settings });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memuat pengaturan restoran.",
      error: error.message,
      settings: normalizeSettingsRow(DEFAULT_RESTAURANT_SETTINGS),
    });
  }
});

// 2. Simpan / Perbarui Pengaturan Restoran (Hanya Admin)
router.put("/", authenticate, requireRole("admin"), async (req, res) => {
  const client = await pool.connect();
  try {
    const current = await getRestaurantSettings(client);
    const merged = normalizeSettingsRow({
      ...current,
      ...req.body,
    });

    if (!merged.enable_cash && !merged.enable_debit && !merged.enable_qris) {
      return res.status(400).json({
        success: false,
        message: "Minimal satu metode pembayaran (Cash, Debit, atau QRIS) harus diaktifkan.",
      });
    }

    await client.query("BEGIN");

    const updateRes = await client.query(
      `INSERT INTO restaurant_settings (
        id,
        restaurant_name,
        tagline,
        welcome_message,
        address,
        phone,
        opening_hours,
        receipt_footer,
        is_ordering_open,
        session_duration_minutes,
        total_tables,
        allow_takeaway_qr,
        strict_session_lock,
        auto_release_table,
        enable_cash,
        enable_debit,
        enable_qris,
        qris_merchant_name,
        qris_nmid,
        tax_enabled,
        tax_percent,
        service_charge_enabled,
        service_charge_percent,
        sound_notification,
        auto_refresh_seconds,
        admin_display_name,
        admin_email,
        admin_role_label,
        updated_at
      ) VALUES (
        1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, CURRENT_TIMESTAMP
      )
      ON CONFLICT (id) DO UPDATE SET
        restaurant_name = EXCLUDED.restaurant_name,
        tagline = EXCLUDED.tagline,
        welcome_message = EXCLUDED.welcome_message,
        address = EXCLUDED.address,
        phone = EXCLUDED.phone,
        opening_hours = EXCLUDED.opening_hours,
        receipt_footer = EXCLUDED.receipt_footer,
        is_ordering_open = EXCLUDED.is_ordering_open,
        session_duration_minutes = EXCLUDED.session_duration_minutes,
        total_tables = EXCLUDED.total_tables,
        allow_takeaway_qr = EXCLUDED.allow_takeaway_qr,
        strict_session_lock = EXCLUDED.strict_session_lock,
        auto_release_table = EXCLUDED.auto_release_table,
        enable_cash = EXCLUDED.enable_cash,
        enable_debit = EXCLUDED.enable_debit,
        enable_qris = EXCLUDED.enable_qris,
        qris_merchant_name = EXCLUDED.qris_merchant_name,
        qris_nmid = EXCLUDED.qris_nmid,
        tax_enabled = EXCLUDED.tax_enabled,
        tax_percent = EXCLUDED.tax_percent,
        service_charge_enabled = EXCLUDED.service_charge_enabled,
        service_charge_percent = EXCLUDED.service_charge_percent,
        sound_notification = EXCLUDED.sound_notification,
        auto_refresh_seconds = EXCLUDED.auto_refresh_seconds,
        admin_display_name = EXCLUDED.admin_display_name,
        admin_email = EXCLUDED.admin_email,
        admin_role_label = EXCLUDED.admin_role_label,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        merged.restaurant_name,
        merged.tagline,
        merged.welcome_message,
        merged.address,
        merged.phone,
        merged.opening_hours,
        merged.receipt_footer,
        merged.is_ordering_open,
        merged.session_duration_minutes,
        merged.total_tables,
        merged.allow_takeaway_qr,
        merged.strict_session_lock,
        merged.auto_release_table,
        merged.enable_cash,
        merged.enable_debit,
        merged.enable_qris,
        merged.qris_merchant_name,
        merged.qris_nmid,
        merged.tax_enabled,
        merged.tax_percent,
        merged.service_charge_enabled,
        merged.service_charge_percent,
        merged.sound_notification,
        merged.auto_refresh_seconds,
        merged.admin_display_name,
        merged.admin_email,
        merged.admin_role_label,
      ]
    );

    // Sinkronkan jumlah meja
    await syncTablesWithCount(client, merged.total_tables);

    // Sinkronkan nama & email admin utama di tabel users jika ada
    try {
      await client.query(
        `UPDATE users
         SET name = $1, email = $2
         WHERE id = (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1)`,
        [merged.admin_display_name, merged.admin_email.toLowerCase().trim()]
      );
    } catch {
      // Abaikan jika email bentrok atau tabel users kosong
    }

    await client.query("COMMIT");

    const saved = normalizeSettingsRow(updateRes.rows[0]);
    const io = req.app.get("io");
    if (io) {
      io.emit("settings_updated", saved);
    }

    res.json({
      success: true,
      message: "Pengaturan berhasil disimpan dan diterapkan.",
      settings: saved,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(500).json({
      success: false,
      message: "Gagal menyimpan pengaturan restoran.",
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// 3. Reset Pengaturan ke Default (Hanya Admin)
router.post("/reset", authenticate, requireRole("admin"), async (req, res) => {
  const client = await pool.connect();
  try {
    const d = normalizeSettingsRow(DEFAULT_RESTAURANT_SETTINGS);
    await client.query("BEGIN");
    await client.query("DELETE FROM restaurant_settings WHERE id = 1");
    const insertRes = await client.query(
      `INSERT INTO restaurant_settings (id, total_tables)
       VALUES (1, $1)
       RETURNING *`,
      [d.total_tables]
    );
    await syncTablesWithCount(client, d.total_tables);
    await client.query("COMMIT");

    const resetSettings = normalizeSettingsRow(insertRes.rows[0]);
    const io = req.app.get("io");
    if (io) {
      io.emit("settings_updated", resetSettings);
    }

    res.json({
      success: true,
      message: "Pengaturan berhasil dikembalikan ke pengaturan awal (default).",
      settings: resetSettings,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(500).json({
      success: false,
      message: "Gagal mereset pengaturan.",
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// 4. Ganti Kata Sandi Admin (Hanya Admin)
router.post("/change-password", authenticate, requireRole("admin"), async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const newPasswordStr = String(new_password || "");
    if (newPasswordStr.length < 8 || newPasswordStr.length > 16) {
      return res.status(400).json({
        success: false,
        message: "Kata sandi baru harus terdiri dari 8-16 karakter.",
      });
    }

    const adminRes = await query(
      "SELECT * FROM users WHERE id = $1 OR role = 'admin' ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END, created_at ASC LIMIT 1",
      [req.user.id]
    );

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPasswordStr, salt);

    if (adminRes.rows.length > 0) {
      const adminUser = adminRes.rows[0];
      if (!current_password) {
        return res.status(400).json({
          success: false,
          message: "Kata sandi saat ini wajib diisi.",
        });
      }
      if (adminUser.password_hash) {
        const isMatch = await bcrypt.compare(String(current_password), adminUser.password_hash);
        if (!isMatch) {
          return res.status(400).json({
            success: false,
            message: "Kata sandi saat ini tidak sesuai.",
          });
        }
      }
      await query("UPDATE users SET password_hash = $1 WHERE id = $2", [newHash, adminUser.id]);
    } else {
      const settings = await getRestaurantSettings();
      await query(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')",
        [settings.admin_display_name, settings.admin_email, newHash]
      );
    }

    res.json({
      success: true,
      message: "Kata sandi akun Admin berhasil diperbarui.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memperbarui kata sandi.",
      error: error.message,
    });
  }
});

export default router;
