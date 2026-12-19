import express from "express";
import { query } from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = express.Router();

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidIsoDate(val) {
  return typeof val === "string" && DATE_REGEX.test(val.trim());
}

// Semua rute laporan diproteksi untuk Admin / Pemilik
router.use(authenticate, requireRole("admin"));

// 1. Ringkasan Dashboard Hari Ini (Summary Cards)
router.get("/summary", async (req, res) => {
  try {
    // Total transaksi & pendapatan hari ini (gunakan total tagihan order agar tidak menghitung uang kembalian)
    const todaySales = await query(`
      SELECT COUNT(p.id) AS total_transactions,
             COALESCE(SUM(COALESCE(o.total_amount, GREATEST(0, p.amount_paid - COALESCE(p.change_amount, 0)))), 0) AS total_revenue
      FROM payments p
      LEFT JOIN orders o ON o.id = p.order_id
      WHERE DATE(COALESCE(p.paid_at, o.created_at)) = CURRENT_DATE
        AND p.payment_status = 'paid'
    `);

    // Pesanan sedang diproses di dapur (aktif)
    const activeOrders = await query(`
      SELECT COUNT(id) AS active_orders_count
      FROM orders
      WHERE status IN ('new', 'processing', 'preparing', 'ready')
    `);

    // Menu terlaris hari ini
    const topMenu = await query(`
      SELECT m.name, SUM(oi.quantity) AS total_sold
      FROM order_items oi
      JOIN menus m ON oi.menu_id = m.id
      JOIN orders o ON oi.order_id = o.id
      WHERE DATE(o.created_at) = CURRENT_DATE AND o.status != 'cancelled'
      GROUP BY m.id, m.name
      ORDER BY total_sold DESC
      LIMIT 1
    `);

    res.json({
      success: true,
      summary: {
        total_transactions_today: parseInt(todaySales.rows[0].total_transactions, 10),
        total_revenue_today: parseFloat(todaySales.rows[0].total_revenue),
        active_orders: parseInt(activeOrders.rows[0].active_orders_count, 10),
        top_menu_today: topMenu.rows.length > 0 ? topMenu.rows[0].name : "Belum ada transaksi",
      },
    });
  } catch (error) {
    console.error("Report summary error:", error);
    res.status(500).json({ success: false, message: "Gagal memuat ringkasan laporan.", error: error.message });
  }
});

// 2. Grafik Tren Penjualan Harian (Mendukung ?days=7 maupun ?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD)
router.get("/sales-chart", async (req, res) => {
  try {
    const { days = 7, start_date, end_date } = req.query;

    const useDateRange = isValidIsoDate(start_date) && isValidIsoDate(end_date);
    let seriesCte;
    let params;

    if (useDateRange) {
      let from = start_date.trim();
      let to = end_date.trim();
      if (from > to) {
        [from, to] = [to, from];
      }
      seriesCte = `
        SELECT generate_series(
          $1::date,
          LEAST($2::date, ($1::date + INTERVAL '365 days')::date),
          INTERVAL '1 day'
        )::date AS day
      `;
      params = [from, to];
    } else {
      const safeDays = Math.min(365, Math.max(1, parseInt(days, 10) || 7));
      seriesCte = `
        SELECT generate_series(
          CURRENT_DATE - INTERVAL '1 day' * ($1 - 1),
          CURRENT_DATE,
          INTERVAL '1 day'
        )::date AS day
      `;
      params = [safeDays];
    }

    const sql = `
      WITH days_series AS (
        ${seriesCte}
      ),
      daily_pay AS (
        SELECT DATE(COALESCE(p.paid_at, o.created_at)) AS day,
               COUNT(p.id) AS transactions,
               COALESCE(SUM(COALESCE(o.total_amount, GREATEST(0, p.amount_paid - COALESCE(p.change_amount, 0)))), 0) AS revenue
        FROM payments p
        LEFT JOIN orders o ON o.id = p.order_id
        WHERE p.payment_status = 'paid'
        GROUP BY DATE(COALESCE(p.paid_at, o.created_at))
      ),
      daily_exp AS (
        SELECT expense_date AS day,
               COALESCE(SUM(amount), 0) AS expenses
        FROM expenses
        GROUP BY expense_date
      )
      SELECT CASE EXTRACT(ISODOW FROM d.day)
               WHEN 1 THEN 'Sen'
               WHEN 2 THEN 'Sel'
               WHEN 3 THEN 'Rab'
               WHEN 4 THEN 'Kam'
               WHEN 5 THEN 'Jum'
               WHEN 6 THEN 'Sab'
               WHEN 7 THEN 'Min'
             END AS day_name,
             TO_CHAR(d.day, 'YYYY-MM-DD') AS date,
             COALESCE(p.transactions, 0)::int AS transactions,
             COALESCE(p.revenue, 0)::numeric AS revenue,
             COALESCE(e.expenses, 0)::numeric AS expenses
      FROM days_series d
      LEFT JOIN daily_pay p ON p.day = d.day
      LEFT JOIN daily_exp e ON e.day = d.day
      ORDER BY d.day ASC
    `;

    const result = await query(sql, params);
    res.json({ success: true, chartData: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, message: "Gagal memuat grafik penjualan.", error: error.message });
  }
});

// 3. Daftar Menu Terlaris (Best Seller) - mendukung filter tanggal opsional
router.get("/best-sellers", async (req, res) => {
  try {
    const { limit = 6, start_date, end_date } = req.query;
    const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 6));

    const params = [];
    const conditions = ["o.status != 'cancelled'"];

    if (isValidIsoDate(start_date)) {
      params.push(start_date.trim());
      conditions.push(`DATE(o.created_at) >= $${params.length}`);
    }

    if (isValidIsoDate(end_date)) {
      params.push(end_date.trim());
      conditions.push(`DATE(o.created_at) <= $${params.length}`);
    }

    params.push(safeLimit);

    const sql = `
      SELECT m.id, m.name, m.price,
             SUM(oi.quantity)::int AS sold,
             SUM(oi.subtotal)::numeric AS revenue
      FROM order_items oi
      JOIN menus m ON oi.menu_id = m.id
      JOIN orders o ON oi.order_id = o.id
      WHERE ${conditions.join(" AND ")}
      GROUP BY m.id, m.name, m.price
      ORDER BY sold DESC, revenue DESC
      LIMIT $${params.length}
    `;

    const result = await query(sql, params);
    res.json({ success: true, bestSellers: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, message: "Gagal memuat menu terlaris.", error: error.message });
  }
});

// 4. Laporan Rinci Transaksi Lunas untuk Tabel Laporan & Export PDF/CSV
router.get("/transactions", async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    let sql = `
      SELECT o.id,
             o.order_number,
             o.created_at,
             o.customer_name,
             o.order_type,
             o.status,
             o.total_amount,
             t.table_number,
             p.payment_method,
             p.payment_status,
             p.amount_paid,
             p.change_amount,
             p.paid_at,
             u.name AS cashier_name
      FROM orders o
      LEFT JOIN tables t ON o.table_id = t.id
      JOIN payments p ON o.id = p.order_id
      LEFT JOIN users u ON p.cashier_id = u.id
      WHERE p.payment_status = 'paid'
    `;
    const params = [];

    if (isValidIsoDate(start_date)) {
      params.push(start_date.trim());
      sql += ` AND DATE(COALESCE(p.paid_at, o.created_at)) >= $${params.length}`;
    }

    if (isValidIsoDate(end_date)) {
      params.push(end_date.trim());
      sql += ` AND DATE(COALESCE(p.paid_at, o.created_at)) <= $${params.length}`;
    }

    sql += ` ORDER BY COALESCE(p.paid_at, o.created_at) DESC`;

    const result = await query(sql, params);
    res.json({ success: true, transactions: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, message: "Gagal memuat riwayat transaksi.", error: error.message });
  }
});

// 5. Ambil Daftar Pengeluaran Operasional (Expenses) berdasarkan periode opsional
router.get("/expenses", async (req, res) => {
  try {
    const { start_date, end_date, category } = req.query;
    const params = [];
    const conditions = [];

    if (isValidIsoDate(start_date)) {
      params.push(start_date.trim());
      conditions.push(`expense_date >= $${params.length}`);
    }

    if (isValidIsoDate(end_date)) {
      params.push(end_date.trim());
      conditions.push(`expense_date <= $${params.length}`);
    }

    if (category && String(category).trim() && category !== "Semua") {
      params.push(String(category).trim());
      conditions.push(`LOWER(category) = LOWER($${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await query(
      `SELECT id,
              description,
              amount::numeric AS amount,
              category,
              TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
              created_at
       FROM expenses
       ${whereClause}
       ORDER BY expense_date DESC, created_at DESC`,
      params
    );

    const totalExpenses = result.rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    res.json({
      success: true,
      expenses: result.rows.map((r) => ({ ...r, amount: Number(r.amount || 0) })),
      total_expenses: totalExpenses,
    });
  } catch (error) {
    console.error("Get expenses error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memuat data pengeluaran.",
      error: error.message,
    });
  }
});

// 6. Catat Pengeluaran Operasional Baru
router.post("/expenses", async (req, res) => {
  try {
    const description = String(req.body?.description || "").trim();
    const amount = Number(req.body?.amount);
    const category = String(req.body?.category || "Operasional").trim() || "Operasional";
    const rawDate = req.body?.expense_date;

    if (!description) {
      return res.status(400).json({
        success: false,
        message: "Deskripsi pengeluaran wajib diisi.",
      });
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Nominal pengeluaran harus lebih besar dari 0.",
      });
    }

    if (category.length > 50) {
      return res.status(400).json({
        success: false,
        message: "Nama kategori pengeluaran maksimal 50 karakter.",
      });
    }

    if (rawDate && !isValidIsoDate(rawDate)) {
      return res.status(400).json({
        success: false,
        message: "Format tanggal pengeluaran tidak valid (gunakan YYYY-MM-DD).",
      });
    }

    const insertRes = rawDate
      ? await query(
          `INSERT INTO expenses (description, amount, category, expense_date)
           VALUES ($1, $2, $3, $4::date)
           RETURNING id, description, amount::numeric AS amount, category,
                     TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date, created_at`,
          [description, amount, category, rawDate.trim()]
        )
      : await query(
          `INSERT INTO expenses (description, amount, category, expense_date)
           VALUES ($1, $2, $3, CURRENT_DATE)
           RETURNING id, description, amount::numeric AS amount, category,
                     TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date, created_at`,
          [description, amount, category]
        );

    const row = insertRes.rows[0];
    res.status(201).json({
      success: true,
      message: "Pengeluaran operasional berhasil dicatat.",
      expense: { ...row, amount: Number(row.amount || 0) },
    });
  } catch (error) {
    console.error("Create expense error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal mencatat pengeluaran.",
      error: error.message,
    });
  }
});

// 7. Ubah Data Pengeluaran Operasional
router.put("/expenses/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ success: false, message: "ID pengeluaran tidak valid." });
    }

    const existing = await query("SELECT * FROM expenses WHERE id = $1 LIMIT 1", [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Data pengeluaran tidak ditemukan." });
    }
    const prev = existing.rows[0];

    const description = String(req.body?.description ?? prev.description).trim();
    const amount = req.body?.amount !== undefined ? Number(req.body.amount) : Number(prev.amount);
    const category = String(req.body?.category ?? prev.category).trim() || "Operasional";
    const rawDate = req.body?.expense_date;

    if (!description) {
      return res.status(400).json({ success: false, message: "Deskripsi pengeluaran wajib diisi." });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Nominal pengeluaran harus lebih besar dari 0.",
      });
    }
    if (category.length > 50) {
      return res.status(400).json({
        success: false,
        message: "Nama kategori pengeluaran maksimal 50 karakter.",
      });
    }
    if (rawDate && !isValidIsoDate(rawDate)) {
      return res.status(400).json({
        success: false,
        message: "Format tanggal pengeluaran tidak valid (gunakan YYYY-MM-DD).",
      });
    }

    const updateRes = await query(
      `UPDATE expenses
       SET description = $1,
           amount = $2,
           category = $3,
           expense_date = COALESCE($4::date, expense_date)
       WHERE id = $5
       RETURNING id, description, amount::numeric AS amount, category,
                 TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date, created_at`,
      [description, amount, category, rawDate ? rawDate.trim() : null, id]
    );

    const row = updateRes.rows[0];
    res.json({
      success: true,
      message: "Data pengeluaran berhasil diperbarui.",
      expense: { ...row, amount: Number(row.amount || 0) },
    });
  } catch (error) {
    console.error("Update expense error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memperbarui pengeluaran.",
      error: error.message,
    });
  }
});

// 8. Hapus Data Pengeluaran Operasional
router.delete("/expenses/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ success: false, message: "ID pengeluaran tidak valid." });
    }

    const delRes = await query("DELETE FROM expenses WHERE id = $1 RETURNING id", [id]);
    if (delRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Data pengeluaran tidak ditemukan." });
    }

    res.json({ success: true, message: "Data pengeluaran berhasil dihapus." });
  } catch (error) {
    console.error("Delete expense error:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menghapus pengeluaran.",
      error: error.message,
    });
  }
});

export default router;
