import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { query } from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = express.Router();

const VALID_ROLES = new Set(["admin", "cashier", "kitchen"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 16;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getJwtSecret() {
  return process.env.JWT_SECRET || "saung_pete_cina_secret_key_2026_super_secure";
}

function normalizeEmail(email) {
  return String(email || "")
    .toLowerCase()
    .trim();
}

function mapUserRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    created_at: row.created_at,
    handled_transactions: Number(row.handled_transactions || 0),
  };
}

// Semua endpoint manajemen pengguna hanya dapat diakses oleh Admin
router.use(authenticate, requireRole("admin"));

// 1. Ambil daftar semua pengguna staf + jumlah transaksi diproses
router.get("/", async (req, res) => {
  try {
    const { role, search } = req.query;
    const params = [];
    const conditions = [];

    if (role && VALID_ROLES.has(String(role).toLowerCase())) {
      params.push(String(role).toLowerCase());
      conditions.push(`u.role = $${params.length}`);
    }

    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         u.created_at,
         COUNT(p.id)::int AS handled_transactions
       FROM users u
       LEFT JOIN payments p
         ON p.cashier_id = u.id
         AND p.payment_status = 'paid'
       ${whereClause}
       GROUP BY u.id, u.name, u.email, u.role, u.created_at
       ORDER BY
         CASE u.role
           WHEN 'admin' THEN 1
           WHEN 'cashier' THEN 2
           WHEN 'kitchen' THEN 3
           ELSE 4
         END,
         u.created_at ASC`,
      params
    );

    res.json({
      success: true,
      users: result.rows.map(mapUserRow),
    });
  } catch (error) {
    console.error("Get users error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memuat daftar pengguna.",
      error: error.message,
    });
  }
});

// 2. Tambah akun pengguna staf baru
router.post("/", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const role = String(req.body?.role || "").toLowerCase().trim();

    if (!name || !email || !password || !role) {
      return res.status(400).json({
        success: false,
        message: "Nama, email, kata sandi, dan role wajib diisi.",
      });
    }

    if (name.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Nama lengkap maksimal 100 karakter.",
      });
    }

    if (!EMAIL_REGEX.test(email) || email.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Format email tidak valid.",
      });
    }

    if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Kata sandi harus terdiri dari ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} karakter.`,
      });
    }

    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({
        success: false,
        message: "Role tidak valid. Pilih admin, cashier, atau kitchen.",
      });
    }

    const existing = await query("SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1", [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Email tersebut sudah terdaftar pada akun lain.",
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const insertRes = await query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, created_at`,
      [name, email, passwordHash, role]
    );

    res.status(201).json({
      success: true,
      message: `Akun staf "${name}" berhasil dibuat.`,
      user: mapUserRow({ ...insertRes.rows[0], handled_transactions: 0 }),
    });
  } catch (error) {
    console.error("Create user error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal membuat akun pengguna baru.",
      error: error.message,
    });
  }
});

// 3. Perbarui data pengguna (nama, email, role)
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ success: false, message: "ID pengguna tidak valid." });
    }

    const targetRes = await query("SELECT id, name, email, role FROM users WHERE id = $1 LIMIT 1", [
      id,
    ]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pengguna tidak ditemukan." });
    }
    const target = targetRes.rows[0];

    const name = String(req.body?.name ?? target.name).trim();
    const email = normalizeEmail(req.body?.email ?? target.email);
    const role = String(req.body?.role ?? target.role).toLowerCase().trim();

    if (!name || !email || !role) {
      return res.status(400).json({
        success: false,
        message: "Nama, email, dan role wajib diisi.",
      });
    }

    if (name.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Nama lengkap maksimal 100 karakter.",
      });
    }

    if (!EMAIL_REGEX.test(email) || email.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Format email tidak valid.",
      });
    }

    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({
        success: false,
        message: "Role tidak valid. Pilih admin, cashier, atau kitchen.",
      });
    }

    const isSelf = String(req.user.id) === String(target.id);
    if (isSelf && role !== "admin") {
      return res.status(400).json({
        success: false,
        message: "Anda tidak dapat mengubah role akun Admin yang sedang digunakan.",
      });
    }

    if (target.role === "admin" && role !== "admin") {
      const adminCountRes = await query(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin'"
      );
      if ((adminCountRes.rows[0]?.cnt || 0) <= 1) {
        return res.status(400).json({
          success: false,
          message: "Tidak dapat mengubah role karena minimal harus ada satu akun Admin aktif.",
        });
      }
    }

    const duplicate = await query(
      "SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1",
      [email, id]
    );
    if (duplicate.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Email tersebut sudah digunakan oleh akun lain.",
      });
    }

    await query("UPDATE users SET name = $1, email = $2, role = $3 WHERE id = $4", [
      name,
      email,
      role,
      id,
    ]);

    const updatedRes = await query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         u.created_at,
         COUNT(p.id)::int AS handled_transactions
       FROM users u
       LEFT JOIN payments p
         ON p.cashier_id = u.id
         AND p.payment_status = 'paid'
       WHERE u.id = $1
       GROUP BY u.id, u.name, u.email, u.role, u.created_at`,
      [id]
    );

    const updatedUser = mapUserRow(updatedRes.rows[0]);

    let token;
    if (isSelf) {
      token = jwt.sign(
        {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role,
        },
        getJwtSecret(),
        { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
      );
    }

    res.json({
      success: true,
      message: `Data pengguna "${updatedUser.name}" berhasil diperbarui.`,
      user: updatedUser,
      ...(token ? { token } : {}),
    });
  } catch (error) {
    console.error("Update user error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memperbarui data pengguna.",
      error: error.message,
    });
  }
});

// 4. Reset kata sandi pengguna oleh Admin
router.patch("/:id/password", async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ success: false, message: "ID pengguna tidak valid." });
    }

    const newPassword = String(req.body?.new_password || "");
    if (newPassword.length < PASSWORD_MIN_LENGTH || newPassword.length > PASSWORD_MAX_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Kata sandi baru harus terdiri dari ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} karakter.`,
      });
    }

    const targetRes = await query("SELECT id, name FROM users WHERE id = $1 LIMIT 1", [id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pengguna tidak ditemukan." });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, id]);

    res.json({
      success: true,
      message: `Kata sandi untuk "${targetRes.rows[0].name}" berhasil diperbarui.`,
    });
  } catch (error) {
    console.error("Reset password error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal mereset kata sandi pengguna.",
      error: error.message,
    });
  }
});

// 5. Hapus akun pengguna (dengan proteksi akun sendiri & admin terakhir)
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ success: false, message: "ID pengguna tidak valid." });
    }

    if (String(req.user.id) === String(id)) {
      return res.status(400).json({
        success: false,
        message: "Anda tidak dapat menghapus akun yang sedang digunakan.",
      });
    }

    const targetRes = await query("SELECT id, name, role FROM users WHERE id = $1 LIMIT 1", [id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pengguna tidak ditemukan." });
    }

    const target = targetRes.rows[0];
    if (target.role === "admin") {
      const adminCountRes = await query(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin'"
      );
      if ((adminCountRes.rows[0]?.cnt || 0) <= 1) {
        return res.status(400).json({
          success: false,
          message: "Tidak dapat menghapus akun Admin terakhir di sistem.",
        });
      }
    }

    await query("DELETE FROM users WHERE id = $1", [id]);

    res.json({
      success: true,
      message: `Akun pengguna "${target.name}" berhasil dihapus.`,
    });
  } catch (error) {
    console.error("Delete user error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menghapus akun pengguna.",
      error: error.message,
    });
  }
});

export default router;
