import express from "express";
import crypto from "node:crypto";
import { query, pool, generateQrToken, getRestaurantSettings } from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = express.Router();

// 1. Buat Pesanan Baru oleh Pelanggan (Publik via QR Meja dengan Validasi Sesi & Batas Waktu)
router.post("/", async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      table_number,
      qr_token,
      session_token,
      customer_name,
      order_type,
      notes,
      payment_method,
      source,
      items,
    } = req.body;

    const isCashierOrder = source === "cashier";

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Pesanan harus memiliki minimal 1 item menu." });
    }

    await client.query("BEGIN");
    const settings = await getRestaurantSettings(client);
    const sessionDurationMinutes = settings.session_duration_minutes || 15;

    if (!isCashierOrder && !settings.is_ordering_open) {
      throw new Error(
        "Mohon maaf, pemesanan QR sedang ditutup sementara oleh pihak restoran. Silakan hubungi pelayan atau kasir."
      );
    }

    if (!isCashierOrder && order_type === "takeaway" && !settings.allow_takeaway_qr) {
      throw new Error(
        "Pemesanan Bawa Pulang (Takeaway) melalui QR meja saat ini tidak diizinkan."
      );
    }

    // Ambil & validasi meja beserta kunci sesi (Mencegah tabrakan Meja 1 & Meja 2 / Pelanggan Berbeda)
    let tableId = null;
    let resolvedTableNumber = table_number ? parseInt(table_number, 10) : null;
    let resolvedSessionToken = session_token || null;

    if (qr_token || resolvedTableNumber) {
      let tableRes;
      if (qr_token) {
        tableRes = await client.query(
          "SELECT * FROM tables WHERE qr_token = $1 FOR UPDATE",
          [String(qr_token).trim()]
        );
      } else {
        tableRes = await client.query(
          "SELECT * FROM tables WHERE table_number = $1 FOR UPDATE",
          [resolvedTableNumber]
        );
      }

      if (tableRes.rows.length === 0 && resolvedTableNumber && resolvedTableNumber > 0) {
        const newQr = generateQrToken(resolvedTableNumber);
        tableRes = await client.query(
          `INSERT INTO tables (table_number, qr_token, qr_code_url, status)
           VALUES ($1, $2, $3, 'occupied')
           ON CONFLICT (table_number) DO UPDATE SET status = 'occupied'
           RETURNING *`,
          [resolvedTableNumber, newQr, `/order/${newQr}`]
        );
      }

      if (tableRes.rows.length > 0) {
        const table = tableRes.rows[0];
        tableId = table.id;
        resolvedTableNumber = table.table_number;

        // Cek pesanan aktif di meja ini
        const activeOrdersRes = await client.query(
          "SELECT id FROM orders WHERE table_id = $1 AND status NOT IN ('completed', 'cancelled')",
          [table.id]
        );
        const hasActiveOrders = activeOrdersRes.rows.length > 0;
        const now = new Date();
        const expiresAt = table.session_expires_at ? new Date(table.session_expires_at) : null;
        const isTimerActive = Boolean(expiresAt && expiresAt > now);
        const isLocked =
          Boolean(settings.strict_session_lock) &&
          Boolean(table.active_session_token) &&
          (isTimerActive || hasActiveOrders);

        // 1. Jika meja sedang dikunci oleh sesi perangkat lain, tolak agar tidak terjadi tabrakan meja!
        // (Dikecualikan untuk pesanan manual yang diinput langsung oleh Kasir)
        if (
          !isCashierOrder &&
          isLocked &&
          (!resolvedSessionToken || resolvedSessionToken !== table.active_session_token)
        ) {
          throw new Error(
            `Meja ${table.table_number} sedang digunakan oleh pelanggan lain. Tidak dapat mengirim pesanan untuk mencegah tabrakan pesanan.`
          );
        }

        // 2. Jika pemegang sesi yang sama tapi waktu memilih menu sudah habis, tolak dan minta perbarui sesi
        if (
          !isCashierOrder &&
          settings.strict_session_lock &&
          table.active_session_token &&
          resolvedSessionToken === table.active_session_token &&
          !isTimerActive
        ) {
          throw new Error(
            `Waktu maksimal pemesanan (${sessionDurationMinutes} menit) di Meja ${table.table_number} telah habis. Silakan perbarui sesi atau scan ulang QR Code meja.`
          );
        }

        // 3. Kunci meja dengan session_token ini
        if (!isCashierOrder) {
          if (!resolvedSessionToken) {
            resolvedSessionToken = crypto.randomBytes(16).toString("hex");
          }
          await client.query(
            `UPDATE tables
             SET status = 'occupied',
                 active_session_token = $1,
                 session_expires_at = COALESCE(session_expires_at, CURRENT_TIMESTAMP + ($2 || ' minutes')::interval)
             WHERE id = $3`,
            [resolvedSessionToken, String(sessionDurationMinutes), tableId]
          );
        } else {
          await client.query(
            `UPDATE tables SET status = 'occupied' WHERE id = $1`,
            [tableId]
          );
        }
      }
    }

    // Ambil semua menu untuk pencocokan via ID maupun nama
    const menuRes = await client.query("SELECT id, name, price, is_available FROM menus");
    const menuById = new Map();
    const menuByName = new Map();
    menuRes.rows.forEach((m) => {
      menuById.set(String(m.id), m);
      menuByName.set(m.name.toLowerCase(), m);
    });

    let calculatedTotal = 0;
    const validatedItems = [];

    for (const item of items) {
      const dbMenu =
        menuById.get(String(item.menu_id)) ||
        (item.name ? menuByName.get(String(item.name).toLowerCase()) : null);
      if (!dbMenu) {
        throw new Error(`Menu '${item.name || item.menu_id}' tidak ditemukan di database.`);
      }
      if (!dbMenu.is_available) {
        throw new Error(`Menu '${dbMenu.name}' saat ini sedang habis.`);
      }

      const qty = parseInt(item.quantity, 10);
      if (qty <= 0) {
        throw new Error(`Kuantitas untuk '${dbMenu.name}' tidak valid.`);
      }

      const unitPrice = parseFloat(dbMenu.price);
      const subtotal = unitPrice * qty;
      calculatedTotal += subtotal;

      validatedItems.push({
        menu_id: dbMenu.id,
        name: dbMenu.name,
        quantity: qty,
        unit_price: unitPrice,
        subtotal,
        item_notes: item.notes || null,
      });
    }

    const subtotalAmount = calculatedTotal;
    const taxAmount = settings.tax_enabled
      ? Math.round(subtotalAmount * (Number(settings.tax_percent || 0) / 100))
      : 0;
    const serviceAmount = settings.service_charge_enabled
      ? Math.round(subtotalAmount * (Number(settings.service_charge_percent || 0) / 100))
      : 0;
    const finalTotal = subtotalAmount + taxAmount + serviceAmount;

    // Buat record pesanan di tabel orders
    const orderRes = await client.query(
      `INSERT INTO orders (
        table_id,
        session_token,
        customer_name,
        order_type,
        status,
        notes,
        subtotal_amount,
        tax_amount,
        service_amount,
        total_amount
      )
      VALUES ($1, $2, $3, $4, 'new', $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        tableId,
        resolvedSessionToken,
        customer_name || "Pelanggan",
        order_type || "dine-in",
        notes || null,
        subtotalAmount,
        taxAmount,
        serviceAmount,
        finalTotal,
      ]
    );

    const createdOrder = orderRes.rows[0];

    // Masukkan detail item pesanan ke tabel order_items
    for (const item of validatedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, menu_id, quantity, unit_price, subtotal, item_notes)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [createdOrder.id, item.menu_id, item.quantity, item.unit_price, item.subtotal, item.item_notes]
      );
    }

    // Jika metode pembayaran dikirim saat pemesanan, catat sebagai pending payment beserta payment_code
    const methodNormalized = ["cash", "debit", "qris"].includes(String(payment_method || "").toLowerCase())
      ? String(payment_method).toLowerCase()
      : "cash";
    const paymentCode = `PAY-${createdOrder.order_number}`;

    await client.query(
      `INSERT INTO payments (order_id, payment_code, payment_method, amount_paid, change_amount, payment_status)
       VALUES ($1, $2, $3, 0, 0, 'pending')
       ON CONFLICT (order_id) DO NOTHING`,
      [createdOrder.id, paymentCode, methodNormalized]
    );

    await client.query("COMMIT");

    const fullOrder = {
      ...createdOrder,
      table_number: resolvedTableNumber || null,
      payment_code: paymentCode,
      payment_method: methodNormalized,
      payment_status: "pending",
      amount_paid: 0,
      change_amount: 0,
      items: validatedItems,
    };

    // Emit event real-time ke semua client yang terkoneksi via Socket.io
    const io = req.app.get("io");
    if (io) {
      io.emit("new_order", fullOrder);
      if (tableId) {
        io.emit("table_status_updated", { id: tableId, table_number: Number(resolvedTableNumber), status: "occupied" });
      }
    }

    res.status(201).json({
      success: true,
      message: "Pesanan berhasil dibuat.",
      order: fullOrder,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error creating order:", error);
    res.status(400).json({ success: false, message: error.message || "Gagal membuat pesanan." });
  } finally {
    client.release();
  }
});

// 2. Ambil Daftar Pesanan (Staf/Dapur/Kasir)
router.get("/", authenticate, requireRole("admin", "cashier", "kitchen"), async (req, res) => {
  try {
    const { status, date, table_number } = req.query;

    let sql = `
      SELECT o.*, t.table_number, t.status AS table_status,
             COALESCE(p.payment_code, 'PAY-' || o.order_number) AS payment_code,
             COALESCE(p.payment_method::text, 'cash') AS payment_method,
             COALESCE(p.payment_status::text, 'pending') AS payment_status,
             COALESCE(p.amount_paid, 0) AS amount_paid,
             COALESCE(p.change_amount, 0) AS change_amount,
             p.paid_at,
             p.qris_url,
             p.qris_string,
             p.qris_expires_at,
             COALESCE(p.gateway_mode, 'local') AS gateway_mode,
             p.midtrans_order_id,
             p.midtrans_transaction_status,
             p.reference_number,
             COALESCE(
               json_agg(
                 json_build_object(
                   'id', oi.id,
                   'menu_id', oi.menu_id,
                   'name', m.name,
                   'quantity', oi.quantity,
                   'unit_price', oi.unit_price,
                   'subtotal', oi.subtotal,
                   'item_notes', oi.item_notes
                 )
               ) FILTER (WHERE oi.id IS NOT NULL), '[]'
             ) AS items
      FROM orders o
      LEFT JOIN tables t ON o.table_id = t.id
      LEFT JOIN payments p ON o.id = p.order_id
      LEFT JOIN order_items oi ON o.id = oi.order_id
      LEFT JOIN menus m ON oi.menu_id = m.id
      WHERE 1=1
    `;
    const params = [];

    if (status && status !== "all") {
      const normalizedStatus = status === "done" ? "completed" : status;
      params.push(normalizedStatus);
      sql += ` AND o.status = $${params.length}`;
    }

    if (table_number) {
      params.push(parseInt(table_number, 10));
      sql += ` AND t.table_number = $${params.length}`;
    }

    if (date === "today") {
      sql += ` AND DATE(o.created_at) = CURRENT_DATE`;
    }

    sql += ` GROUP BY o.id, t.table_number, t.status, p.id ORDER BY o.created_at DESC`;

    const result = await query(sql, params);
    res.json({ success: true, orders: result.rows });
  } catch (error) {
    console.error("Error fetching orders:", error);
    res.status(500).json({ success: false, message: "Gagal mengambil data pesanan.", error: error.message });
  }
});

// 3. Ambil Detail Pesanan Tertentu (Bisa diakses Pelanggan untuk Tracking atau Kasir/Dapur)
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const sql = `
      SELECT o.*, t.table_number,
             COALESCE(p.payment_code, 'PAY-' || o.order_number) AS payment_code,
             COALESCE(p.payment_method::text, 'cash') AS payment_method,
             COALESCE(p.payment_status::text, 'pending') AS payment_status,
             COALESCE(p.amount_paid, 0) AS amount_paid,
             COALESCE(p.change_amount, 0) AS change_amount,
             p.paid_at,
             p.qris_url,
             p.qris_string,
             p.qris_expires_at,
             COALESCE(p.gateway_mode, 'local') AS gateway_mode,
             p.midtrans_order_id,
             p.midtrans_transaction_status,
             p.reference_number,
             COALESCE(
               json_agg(
                 json_build_object(
                   'id', oi.id,
                   'menu_id', oi.menu_id,
                   'name', m.name,
                   'quantity', oi.quantity,
                   'unit_price', oi.unit_price,
                   'subtotal', oi.subtotal,
                   'item_notes', oi.item_notes
                 )
               ) FILTER (WHERE oi.id IS NOT NULL), '[]'
             ) AS items
      FROM orders o
      LEFT JOIN tables t ON o.table_id = t.id
      LEFT JOIN payments p ON o.id = p.order_id
      LEFT JOIN order_items oi ON o.id = oi.order_id
      LEFT JOIN menus m ON oi.menu_id = m.id
      WHERE o.id::text = $1 OR o.order_number = $1 OR UPPER(COALESCE(p.payment_code, '')) = UPPER($1)
      GROUP BY o.id, t.table_number, p.id
    `;

    const result = await query(sql, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    res.json({ success: true, order: result.rows[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: "Gagal mengambil detail pesanan.", error: error.message });
  }
});

// 4. Update Status Pesanan (Dapur / Kasir / Admin)
router.patch("/:id/status", authenticate, requireRole("admin", "cashier", "kitchen"), async (req, res) => {
  try {
    const { id } = req.params;
    const rawStatus = req.body.status;
    const status = rawStatus === "done" ? "completed" : rawStatus;

    const validStatuses = ["new", "processing", "preparing", "ready", "completed", "cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Status pesanan tidak valid." });
    }

    const result = await query(
      `UPDATE orders 
       SET status = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE id::text = $2 OR order_number = $2
       RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const updatedOrder = result.rows[0];

    // Catatan: Perubahan status dari Dapur tidak lagi otomatis menandai pembayaran sebagai lunas.
    // Pelunasan hanya dilakukan melalui modul Kasir (/api/payments) atau callback QRIS Midtrans.
    const payCheck = await query(
      "SELECT payment_status FROM payments WHERE order_id = $1 LIMIT 1",
      [updatedOrder.id]
    );
    const isPaid = payCheck.rows[0]?.payment_status === "paid";

    // Bebaskan meja hanya jika pesanan dibatalkan atau (selesai DAN sudah lunas)
    let freedTable = null;
    if (status === "cancelled" || (status === "completed" && isPaid)) {
      const settings = await getRestaurantSettings();
      if (settings.auto_release_table && updatedOrder.table_id) {
        const activeOrders = await query(
          "SELECT id FROM orders WHERE table_id = $1 AND status NOT IN ('completed', 'cancelled') AND id != $2",
          [updatedOrder.table_id, updatedOrder.id]
        );
        if (activeOrders.rows.length === 0) {
          const tableUpdateRes = await query(
            `UPDATE tables
             SET status = 'available',
                 active_session_token = NULL,
                 session_expires_at = NULL
             WHERE id = $1
             RETURNING *`,
            [updatedOrder.table_id]
          );
          freedTable = tableUpdateRes.rows[0] || null;
        }
      }
    }

    // Emit event real-time ke semua client
    const io = req.app.get("io");
    if (io) {
      io.emit("order_status_updated", {
        id: updatedOrder.id,
        order_number: updatedOrder.order_number,
        status: updatedOrder.status,
        updated_at: updatedOrder.updated_at,
      });
      if (freedTable) {
        io.emit("table_status_updated", freedTable);
      }
    }

    res.json({ success: true, message: "Status pesanan berhasil diperbarui.", order: updatedOrder });
  } catch (error) {
    res.status(500).json({ success: false, message: "Gagal memperbarui status pesanan.", error: error.message });
  }
});

export default router;
