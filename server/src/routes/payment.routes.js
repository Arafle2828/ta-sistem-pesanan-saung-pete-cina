import express from "express";
import crypto from "node:crypto";
import { query, pool, getRestaurantSettings } from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = express.Router();

function getMidtransConfig() {
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
  const clientKey = (process.env.MIDTRANS_CLIENT_KEY || "").trim();
  const isProduction = String(process.env.MIDTRANS_IS_PRODUCTION || "false").toLowerCase() === "true";
  const apiBase = isProduction ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";
  return {
    enabled: Boolean(serverKey),
    isProduction,
    serverKey,
    clientKey,
    apiBase,
    mode: serverKey ? (isProduction ? "midtrans_production" : "midtrans_sandbox") : "simulation",
  };
}

function buildMidtransAuthHeader(serverKey) {
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

function crc16Ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(tag, value) {
  const str = String(value);
  return `${tag}${String(str.length).padStart(2, "0")}${str}`;
}

function buildSimulatedQrisString({ merchantName, nmid, orderNumber, amount }) {
  const cleanMerchant = (merchantName || "SAUNG PETE CINA").toUpperCase().slice(0, 25);
  const cleanNmid = (nmid || "ID102003004005").replace(/\s+/g, "").slice(0, 24);
  const merchantAccount =
    tlv("00", "ID.CO.QRIS.WWW") + tlv("01", cleanNmid) + tlv("02", orderNumber.slice(0, 20));
  const body =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("26", merchantAccount) +
    tlv("52", "5812") +
    tlv("53", "360") +
    tlv("54", String(Math.round(amount))) +
    tlv("58", "ID") +
    tlv("59", cleanMerchant) +
    tlv("60", "TANGERANG") +
    tlv("62", tlv("01", orderNumber.slice(0, 20))) +
    "6304";
  return body + crc16Ccitt(body);
}

function qrImageUrlForData(data) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=10&data=${encodeURIComponent(
    data
  )}`;
}

async function releaseTableIfIdle(client, tableId, excludeOrderId = null) {
  if (!tableId) return null;
  const settings = await getRestaurantSettings(client);
  if (!settings.auto_release_table) return null;

  const remainingOrders = excludeOrderId
    ? await client.query(
        "SELECT id FROM orders WHERE table_id = $1 AND status NOT IN ('completed', 'cancelled') AND id != $2",
        [tableId, excludeOrderId]
      )
    : await client.query(
        "SELECT id FROM orders WHERE table_id = $1 AND status NOT IN ('completed', 'cancelled')",
        [tableId]
      );

  if (remainingOrders.rows.length === 0) {
    const res = await client.query(
      `UPDATE tables
       SET status = 'available',
           active_session_token = NULL,
           session_expires_at = NULL
       WHERE id = $1
       RETURNING *`,
      [tableId]
    );
    return res.rows[0] || null;
  }
  return null;
}

async function fetchOrderWithPayment(idOrCode) {
  const cleaned = String(idOrCode || "").trim();
  const stripped = cleaned.replace(/^PAY-/i, "");

  const sql = `
    SELECT o.*, t.table_number,
           p.id AS payment_id,
           COALESCE(p.payment_code, 'PAY-' || o.order_number) AS payment_code,
           COALESCE(p.payment_method::text, 'cash') AS payment_method,
           COALESCE(p.payment_status::text, 'pending') AS payment_status,
           COALESCE(p.amount_paid, 0) AS amount_paid,
           COALESCE(p.change_amount, 0) AS change_amount,
           p.paid_at,
           p.midtrans_order_id,
           p.midtrans_transaction_id,
           p.midtrans_transaction_status,
           p.qris_url,
           p.qris_string,
           p.qris_expires_at,
           COALESCE(p.gateway_mode, 'local') AS gateway_mode,
           p.reference_number,
           u.name AS cashier_name,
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
    LEFT JOIN users u ON p.cashier_id = u.id
    LEFT JOIN order_items oi ON o.id = oi.order_id
    LEFT JOIN menus m ON oi.menu_id = m.id
    WHERE o.id::text = $1
       OR UPPER(o.order_number) = UPPER($1)
       OR UPPER(o.order_number) = UPPER($2)
       OR UPPER(COALESCE(p.payment_code, '')) = UPPER($1)
       OR UPPER(COALESCE(p.midtrans_order_id, '')) = UPPER($1)
    GROUP BY o.id, t.table_number, p.id, u.name
    LIMIT 1
  `;
  const result = await query(sql, [cleaned, stripped]);
  return result.rows[0] || null;
}

// 0. Info Gateway Pembayaran (Midtrans Sandbox / Simulasi)
router.get("/gateway-info", async (req, res) => {
  const cfg = getMidtransConfig();
  const settings = await getRestaurantSettings();
  res.json({
    success: true,
    gateway: {
      provider: "midtrans",
      configured: cfg.enabled,
      mode: cfg.mode,
      is_production: cfg.isProduction,
      qris_merchant_name: settings.qris_merchant_name,
      qris_nmid: settings.qris_nmid,
      simulator_url: "https://simulator.sandbox.midtrans.com/qris/index",
    },
  });
});

// 1. Ringkasan Shift Kasir Hari Ini
router.get("/summary/today", authenticate, requireRole("admin", "cashier"), async (req, res) => {
  try {
    const paidRes = await query(`
      SELECT
        COUNT(*)::int AS paid_count,
        COALESCE(SUM(o.total_amount), 0)::numeric AS total_paid_revenue,
        COALESCE(SUM(CASE WHEN p.payment_method = 'cash' THEN o.total_amount ELSE 0 END), 0)::numeric AS cash_total,
        COUNT(*) FILTER (WHERE p.payment_method = 'cash')::int AS cash_count,
        COALESCE(SUM(CASE WHEN p.payment_method = 'qris' THEN o.total_amount ELSE 0 END), 0)::numeric AS qris_total,
        COUNT(*) FILTER (WHERE p.payment_method = 'qris')::int AS qris_count,
        COALESCE(SUM(CASE WHEN p.payment_method = 'debit' THEN o.total_amount ELSE 0 END), 0)::numeric AS debit_total,
        COUNT(*) FILTER (WHERE p.payment_method = 'debit')::int AS debit_count
      FROM payments p
      JOIN orders o ON o.id = p.order_id
      WHERE p.payment_status = 'paid'
        AND DATE(COALESCE(p.paid_at, o.created_at)) = CURRENT_DATE
    `);

    const pendingRes = await query(`
      SELECT
        COUNT(*)::int AS pending_count,
        COALESCE(SUM(o.total_amount), 0)::numeric AS pending_total
      FROM orders o
      LEFT JOIN payments p ON o.id = p.order_id
      WHERE o.status != 'cancelled'
        AND COALESCE(p.payment_status::text, 'pending') != 'paid'
    `);

    const paid = paidRes.rows[0] || {};
    const pending = pendingRes.rows[0] || {};

    res.json({
      success: true,
      summary: {
        paid_count: Number(paid.paid_count || 0),
        total_paid_revenue: Number(paid.total_paid_revenue || 0),
        cash_total: Number(paid.cash_total || 0),
        cash_count: Number(paid.cash_count || 0),
        qris_total: Number(paid.qris_total || 0),
        qris_count: Number(paid.qris_count || 0),
        debit_total: Number(paid.debit_total || 0),
        debit_count: Number(paid.debit_count || 0),
        pending_count: Number(pending.pending_count || 0),
        pending_total: Number(pending.pending_total || 0),
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memuat ringkasan kasir hari ini.",
      error: error.message,
    });
  }
});

// 2. Cari Pesanan via Kode Pembayaran QR / Nomor Pesanan (Scanner Kasir)
router.get("/lookup/:code", authenticate, requireRole("admin", "cashier"), async (req, res) => {
  try {
    const rawCode = decodeURIComponent(req.params.code || "").trim();
    if (!rawCode) {
      return res.status(400).json({ success: false, message: "Kode pembayaran wajib diisi." });
    }

    // Dukung format QR JSON, URL, atau teks langsung (PAY-ORD-... / ORD-...)
    let searchKey = rawCode;
    try {
      if (rawCode.startsWith("{")) {
        const parsed = JSON.parse(rawCode);
        searchKey = parsed.payment_code || parsed.order_number || parsed.order_id || rawCode;
      }
    } catch {
      // Gunakan rawCode apa adanya
    }

    const order = await fetchOrderWithPayment(searchKey);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: `Tagihan dengan kode "${searchKey}" tidak ditemukan.`,
      });
    }

    res.json({ success: true, order });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mencari kode pembayaran.",
      error: error.message,
    });
  }
});

// 3. Buat / Ambil QRIS (Midtrans Sandbox Core API atau Mode Simulasi Lokal Cadangan)
router.post("/:order_id/qris", async (req, res) => {
  try {
    const { order_id } = req.params;
    const forceRefresh = Boolean(req.body?.force_refresh);

    const order = await fetchOrderWithPayment(order_id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    if (order.payment_status === "paid") {
      return res.json({
        success: true,
        already_paid: true,
        message: "Pesanan ini sudah lunas.",
        qris: {
          order_id: order.id,
          order_number: order.order_number,
          payment_code: order.payment_code,
          payment_status: "paid",
          gateway_mode: order.gateway_mode,
          amount: Number(order.total_amount),
          qris_url: order.qris_url,
          qris_string: order.qris_string,
          qris_expires_at: order.qris_expires_at,
          midtrans_order_id: order.midtrans_order_id,
          midtrans_transaction_status: order.midtrans_transaction_status || "settlement",
        },
      });
    }

    // Jika sudah ada QRIS aktif & belum kedaluwarsa, kembalikan saja
    const existingExpires = order.qris_expires_at ? new Date(order.qris_expires_at) : null;
    if (
      !forceRefresh &&
      order.qris_url &&
      existingExpires &&
      existingExpires.getTime() > Date.now() + 15_000
    ) {
      return res.json({
        success: true,
        message: "QRIS aktif berhasil dimuat.",
        qris: {
          order_id: order.id,
          order_number: order.order_number,
          payment_code: order.payment_code,
          payment_status: order.payment_status,
          gateway_mode: order.gateway_mode,
          amount: Number(order.total_amount),
          qris_url: order.qris_url,
          qris_string: order.qris_string,
          qris_expires_at: order.qris_expires_at,
          midtrans_order_id: order.midtrans_order_id,
          midtrans_transaction_status: order.midtrans_transaction_status || "pending",
          simulator_url: "https://simulator.sandbox.midtrans.com/qris/index",
        },
      });
    }

    const cfg = getMidtransConfig();
    const settings = await getRestaurantSettings();
    const grossAmount = Math.max(100, Math.round(Number(order.total_amount || 0)));
    const suffix = Date.now().toString().slice(-5);
    const midtransOrderId = `${order.order_number}-QR${suffix}`;

    let gatewayMode = "simulation";
    let qrisUrl = null;
    let qrisString = null;
    let midtransTxId = null;
    let midtransTxStatus = "pending";
    let expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    let fallbackReason = null;

    if (cfg.enabled) {
      try {
        const response = await fetch(`${cfg.apiBase}/v2/charge`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: buildMidtransAuthHeader(cfg.serverKey),
          },
          body: JSON.stringify({
            payment_type: "qris",
            transaction_details: {
              order_id: midtransOrderId,
              gross_amount: grossAmount,
            },
            qris: {
              acquirer: "gopay",
            },
            custom_expiry: {
              expiry_duration: 15,
              unit: "minute",
            },
            customer_details: {
              first_name: order.customer_name || "Pelanggan",
            },
          }),
        });

        const data = await response.json();
        const qrAction = Array.isArray(data.actions)
          ? data.actions.find(
              (a) => a.name === "generate-qr-code" || a.name === "generate-qr-code-v2"
            )
          : null;

        if (response.ok && (qrAction?.url || data.qr_string)) {
          gatewayMode = cfg.isProduction ? "midtrans_production" : "midtrans_sandbox";
          qrisString = data.qr_string || null;
          qrisUrl = qrAction?.url || qrImageUrlForData(qrisString);
          midtransTxId = data.transaction_id || null;
          midtransTxStatus = data.transaction_status || "pending";
          if (data.expiry_time) {
            const parsedExp = new Date(String(data.expiry_time).replace(" ", "T") + "+07:00");
            if (!Number.isNaN(parsedExp.getTime())) {
              expiresAt = parsedExp.toISOString();
            }
          }
        } else {
          fallbackReason = data.status_message || `Midtrans HTTP ${response.status}`;
          console.warn("⚠️ Midtrans QRIS charge gagal, beralih ke mode simulasi:", fallbackReason);
        }
      } catch (err) {
        fallbackReason = err.message;
        console.warn("⚠️ Midtrans tidak dapat dijangkau, beralih ke mode simulasi:", err.message);
      }
    }

    if (!qrisUrl) {
      gatewayMode = "simulation";
      qrisString = buildSimulatedQrisString({
        merchantName: settings.qris_merchant_name,
        nmid: settings.qris_nmid,
        orderNumber: order.order_number,
        amount: grossAmount,
      });
      qrisUrl = qrImageUrlForData(qrisString);
      midtransTxId = `SIM-QRIS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      midtransTxStatus = "pending";
    }

    const paymentCode = order.payment_code || `PAY-${order.order_number}`;
    await query(
      `INSERT INTO payments (
         order_id, payment_code, payment_method, amount_paid, change_amount, payment_status,
         midtrans_order_id, midtrans_transaction_id, midtrans_transaction_status,
         qris_url, qris_string, qris_expires_at, gateway_mode
       )
       VALUES ($1, $2, 'qris', $3, 0, 'pending', $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (order_id) DO UPDATE
       SET payment_code = COALESCE(payments.payment_code, EXCLUDED.payment_code),
           payment_method = 'qris',
           amount_paid = EXCLUDED.amount_paid,
           midtrans_order_id = EXCLUDED.midtrans_order_id,
           midtrans_transaction_id = EXCLUDED.midtrans_transaction_id,
           midtrans_transaction_status = EXCLUDED.midtrans_transaction_status,
           qris_url = EXCLUDED.qris_url,
           qris_string = EXCLUDED.qris_string,
           qris_expires_at = EXCLUDED.qris_expires_at,
           gateway_mode = EXCLUDED.gateway_mode`,
      [
        order.id,
        paymentCode,
        grossAmount,
        midtransOrderId,
        midtransTxId,
        midtransTxStatus,
        qrisUrl,
        qrisString,
        expiresAt,
        gatewayMode,
      ]
    );

    res.json({
      success: true,
      message:
        gatewayMode === "simulation"
          ? "QRIS Mode Simulasi berhasil dibuat."
          : "QRIS Midtrans Sandbox berhasil dibuat.",
      fallback_reason: fallbackReason,
      qris: {
        order_id: order.id,
        order_number: order.order_number,
        payment_code: paymentCode,
        payment_status: "pending",
        gateway_mode: gatewayMode,
        amount: grossAmount,
        qris_url: qrisUrl,
        qris_string: qrisString,
        qris_expires_at: expiresAt,
        midtrans_order_id: midtransOrderId,
        midtrans_transaction_id: midtransTxId,
        midtrans_transaction_status: midtransTxStatus,
        merchant_name: settings.qris_merchant_name,
        nmid: settings.qris_nmid,
        simulator_url: "https://simulator.sandbox.midtrans.com/qris/index",
      },
    });
  } catch (error) {
    console.error("Error generating QRIS:", error);
    res.status(500).json({
      success: false,
      message: "Gagal membuat QR Code QRIS.",
      error: error.message,
    });
  }
});

// 4. Cek Status Pembayaran (Tarik langsung dari Midtrans Sandbox jika mode Midtrans)
router.get("/:order_id/check-status", async (req, res) => {
  try {
    const { order_id } = req.params;
    const order = await fetchOrderWithPayment(order_id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const cfg = getMidtransConfig();
    let paymentStatus = order.payment_status || "pending";
    let txStatus = order.midtrans_transaction_status || (paymentStatus === "paid" ? "settlement" : "pending");
    let paidAt = order.paid_at;

    if (
      paymentStatus !== "paid" &&
      cfg.enabled &&
      order.midtrans_order_id &&
      order.gateway_mode !== "simulation"
    ) {
      try {
        const resp = await fetch(
          `${cfg.apiBase}/v2/${encodeURIComponent(order.midtrans_order_id)}/status`,
          {
            headers: {
              Accept: "application/json",
              Authorization: buildMidtransAuthHeader(cfg.serverKey),
            },
          }
        );
        const data = await resp.json();
        if (resp.ok && data.transaction_status) {
          txStatus = data.transaction_status;
          if (txStatus === "settlement" || txStatus === "capture") {
            paymentStatus = "paid";
            paidAt = new Date().toISOString();
            await query(
              `UPDATE payments
               SET payment_status = 'paid',
                   amount_paid = $2,
                   change_amount = 0,
                   midtrans_transaction_id = COALESCE($3, midtrans_transaction_id),
                   midtrans_transaction_status = $4,
                   paid_at = CURRENT_TIMESTAMP
               WHERE order_id = $1`,
              [order.id, order.total_amount, data.transaction_id || null, txStatus]
            );

            const io = req.app.get("io");
            if (io) {
              io.emit("payment_completed", {
                order_id: order.id,
                order_number: order.order_number,
                payment_method: "qris",
                payment_status: "paid",
                gateway_mode: order.gateway_mode,
              });
            }
          } else {
            await query(
              "UPDATE payments SET midtrans_transaction_status = $2 WHERE order_id = $1",
              [order.id, txStatus]
            );
          }
        }
      } catch (err) {
        console.warn("⚠️ Gagal cek status Midtrans:", err.message);
      }
    }

    res.json({
      success: true,
      order_id: order.id,
      order_number: order.order_number,
      order_status: order.status,
      payment_code: order.payment_code,
      payment_method: order.payment_method,
      payment_status: paymentStatus,
      amount_paid: Number(order.amount_paid || 0),
      change_amount: Number(order.change_amount || 0),
      total_amount: Number(order.total_amount || 0),
      paid_at: paidAt,
      gateway_mode: order.gateway_mode,
      qris_url: order.qris_url,
      qris_string: order.qris_string,
      qris_expires_at: order.qris_expires_at,
      midtrans_order_id: order.midtrans_order_id,
      midtrans_transaction_status: txStatus,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mengecek status pembayaran.",
      error: error.message,
    });
  }
});

// 5. Webhook Callback Otomatis Midtrans Sandbox/Production
router.post("/midtrans-webhook", async (req, res) => {
  try {
    const {
      order_id: midtransOrderId,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      transaction_id,
    } = req.body || {};

    if (!midtransOrderId || !transaction_status) {
      return res.status(400).json({ success: false, message: "Payload webhook Midtrans tidak lengkap." });
    }

    const cfg = getMidtransConfig();
    if (cfg.enabled && signature_key) {
      const expected = crypto
        .createHash("sha512")
        .update(`${midtransOrderId}${status_code}${gross_amount}${cfg.serverKey}`)
        .digest("hex");
      if (expected !== signature_key) {
        return res.status(403).json({ success: false, message: "Signature Midtrans tidak valid." });
      }
    }

    const order = await fetchOrderWithPayment(midtransOrderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order Midtrans tidak ditemukan." });
    }

    if (transaction_status === "settlement" || transaction_status === "capture") {
      await query(
        `UPDATE payments
         SET payment_status = 'paid',
             payment_method = 'qris',
             amount_paid = $2,
             change_amount = 0,
             midtrans_transaction_id = COALESCE($3, midtrans_transaction_id),
             midtrans_transaction_status = $4,
             paid_at = CURRENT_TIMESTAMP
         WHERE order_id = $1`,
        [order.id, order.total_amount, transaction_id || null, transaction_status]
      );

      const io = req.app.get("io");
      if (io) {
        io.emit("payment_completed", {
          order_id: order.id,
          order_number: order.order_number,
          payment_method: "qris",
          payment_status: "paid",
          via: "midtrans_webhook",
        });
      }
    } else {
      await query(
        `UPDATE payments
         SET midtrans_transaction_id = COALESCE($2, midtrans_transaction_id),
             midtrans_transaction_status = $3
         WHERE order_id = $1`,
        [order.id, transaction_id || null, transaction_status]
      );
    }

    res.json({ success: true, message: "Webhook Midtrans diproses." });
  } catch (error) {
    console.error("Error processing Midtrans webhook:", error);
    res.status(500).json({ success: false, message: "Gagal memproses webhook Midtrans." });
  }
});

// 6. Simulasi Pembayaran QRIS Sukses (Khusus Mode Simulasi / Sandbox Testing)
router.post("/:order_id/simulate-qris", async (req, res) => {
  try {
    const cfg = getMidtransConfig();
    if (cfg.isProduction) {
      return res.status(403).json({
        success: false,
        message: "Simulasi pembayaran dinonaktifkan pada mode produksi.",
      });
    }

    const { order_id } = req.params;
    const order = await fetchOrderWithPayment(order_id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const payRes = await query(
      `INSERT INTO payments (
         order_id, payment_code, payment_method, amount_paid, change_amount, payment_status,
         midtrans_transaction_status, gateway_mode, paid_at
       )
       VALUES ($1, $2, 'qris', $3, 0, 'paid', 'settlement', 'simulation', CURRENT_TIMESTAMP)
       ON CONFLICT (order_id) DO UPDATE
       SET payment_method = 'qris',
           amount_paid = EXCLUDED.amount_paid,
           change_amount = 0,
           payment_status = 'paid',
           midtrans_transaction_status = 'settlement',
           paid_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [order.id, order.payment_code || `PAY-${order.order_number}`, order.total_amount]
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("payment_completed", {
        order_id: order.id,
        order_number: order.order_number,
        payment_method: "qris",
        payment_status: "paid",
        via: "simulation",
      });
    }

    res.json({
      success: true,
      message: "Simulasi pembayaran QRIS berhasil! Status kini Lunas.",
      payment: payRes.rows[0],
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal mensimulasikan pembayaran QRIS.",
      error: error.message,
    });
  }
});

// 7. Proses / Validasi Pembayaran di Kasir (Tunai, Debit, atau Validasi QRIS)
router.post("/", authenticate, requireRole("cashier", "admin"), async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      order_id,
      payment_method,
      amount_paid,
      reference_number,
      mark_order_completed = true,
    } = req.body;

    if (!order_id || !payment_method) {
      return res.status(400).json({
        success: false,
        message: "ID pesanan dan metode bayar wajib diisi.",
      });
    }

    const method = String(payment_method).toLowerCase();
    if (!["cash", "debit", "qris"].includes(method)) {
      return res.status(400).json({
        success: false,
        message: "Metode pembayaran tidak valid (pilih cash, debit, atau qris).",
      });
    }

    await client.query("BEGIN");

    const orderRes = await client.query(
      "SELECT * FROM orders WHERE id::text = $1 OR UPPER(order_number) = UPPER($1) FOR UPDATE",
      [String(order_id).trim().replace(/^PAY-/i, "")]
    );
    if (orderRes.rows.length === 0) {
      throw new Error("Pesanan tidak ditemukan.");
    }

    const order = orderRes.rows[0];
    const totalAmount = parseFloat(order.total_amount);
    const paid =
      amount_paid !== undefined && amount_paid !== null && amount_paid !== ""
        ? parseFloat(amount_paid)
        : totalAmount;

    if (Number.isNaN(paid)) {
      throw new Error("Nominal pembayaran tidak valid.");
    }

    if (method === "cash" && paid < totalAmount) {
      throw new Error(
        `Nominal tunai kurang. Total: Rp ${totalAmount.toLocaleString("id-ID")}, Diterima: Rp ${paid.toLocaleString("id-ID")}`
      );
    }

    const effectivePaid = method === "cash" ? paid : totalAmount;
    const changeAmount = method === "cash" ? Math.max(0, effectivePaid - totalAmount) : 0;
    const paymentCode = `PAY-${order.order_number}`;

    const payRes = await client.query(
      `INSERT INTO payments (
         order_id, cashier_id, payment_code, payment_method, amount_paid, change_amount,
         payment_status, reference_number, midtrans_transaction_status, paid_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'paid', $7, $8, CURRENT_TIMESTAMP)
       ON CONFLICT (order_id) DO UPDATE
       SET cashier_id = COALESCE(EXCLUDED.cashier_id, payments.cashier_id),
           payment_code = COALESCE(payments.payment_code, EXCLUDED.payment_code),
           payment_method = EXCLUDED.payment_method,
           amount_paid = EXCLUDED.amount_paid,
           change_amount = EXCLUDED.change_amount,
           payment_status = 'paid',
           reference_number = COALESCE(EXCLUDED.reference_number, payments.reference_number),
           midtrans_transaction_status = CASE
             WHEN EXCLUDED.payment_method = 'qris' THEN 'settlement'
             ELSE payments.midtrans_transaction_status
           END,
           paid_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        order.id,
        req.user?.id || null,
        paymentCode,
        method,
        effectivePaid,
        changeAmount,
        reference_number ? String(reference_number).trim() : null,
        method === "qris" ? "settlement" : null,
      ]
    );

    let updatedOrderStatus = order.status;
    let freedTable = null;

    if (mark_order_completed) {
      await client.query(
        "UPDATE orders SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [order.id]
      );
      updatedOrderStatus = "completed";
      freedTable = await releaseTableIfIdle(client, order.table_id, order.id);
    }

    await client.query("COMMIT");

    const payment = payRes.rows[0];
    const io = req.app.get("io");
    if (io) {
      io.emit("payment_completed", {
        order_id: order.id,
        order_number: order.order_number,
        status: updatedOrderStatus,
        payment,
      });
      if (freedTable) {
        io.emit("table_status_updated", freedTable);
      }
    }

    res.json({
      success: true,
      message:
        method === "qris"
          ? "Pembayaran QRIS berhasil divalidasi lunas."
          : method === "debit"
          ? "Pembayaran Debit berhasil dicatat."
          : "Pembayaran Tunai berhasil dicatat.",
      payment: {
        ...payment,
        order_number: order.order_number,
        order_status: updatedOrderStatus,
        total_amount: totalAmount,
        change_amount: changeAmount,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error processing payment:", error);
    res.status(400).json({ success: false, message: error.message || "Gagal memproses pembayaran." });
  } finally {
    client.release();
  }
});

// 8. Selesaikan Pesanan & Bebaskan Meja (Untuk pesanan yang sudah lunas QRIS & selesai makan)
router.post("/:order_id/complete-order", authenticate, requireRole("cashier", "admin"), async (req, res) => {
  const client = await pool.connect();
  try {
    const { order_id } = req.params;
    await client.query("BEGIN");

    const orderRes = await client.query(
      `SELECT o.*, COALESCE(p.payment_status::text, 'pending') AS payment_status
       FROM orders o
       LEFT JOIN payments p ON o.id = p.order_id
       WHERE o.id::text = $1 OR UPPER(o.order_number) = UPPER($1)
       FOR UPDATE OF o`,
      [order_id]
    );
    if (orderRes.rows.length === 0) {
      throw new Error("Pesanan tidak ditemukan.");
    }

    const order = orderRes.rows[0];
    if (order.payment_status !== "paid") {
      throw new Error("Pesanan belum lunas. Selesaikan pembayaran terlebih dahulu.");
    }

    await client.query(
      "UPDATE orders SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
      [order.id]
    );

    const freedTable = await releaseTableIfIdle(client, order.table_id, order.id);
    await client.query("COMMIT");

    const io = req.app.get("io");
    if (io) {
      io.emit("order_status_updated", {
        id: order.id,
        order_number: order.order_number,
        status: "completed",
      });
      if (freedTable) {
        io.emit("table_status_updated", freedTable);
      }
    }

    res.json({
      success: true,
      message: `Pesanan ${order.order_number} selesai & meja berhasil dibebaskan.`,
      table_freed: Boolean(freedTable),
    });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ success: false, message: error.message || "Gagal menyelesaikan pesanan." });
  } finally {
    client.release();
  }
});

// 9. Ambil Struk / Invoice Pembayaran Lengkap
router.get("/:order_id/receipt", async (req, res) => {
  try {
    const { order_id } = req.params;
    const order = await fetchOrderWithPayment(order_id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Struk tidak ditemukan." });
    }

    const settings = await getRestaurantSettings();
    res.json({
      success: true,
      receipt: {
        id: order.id,
        order_number: order.order_number,
        payment_code: order.payment_code,
        customer_name: order.customer_name,
        order_type: order.order_type,
        table_number: order.table_number,
        created_at: order.created_at,
        subtotal_amount: Number(order.subtotal_amount ?? order.total_amount),
        tax_amount: Number(order.tax_amount || 0),
        service_amount: Number(order.service_amount || 0),
        total_amount: Number(order.total_amount || 0),
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        amount_paid: Number(order.amount_paid || 0),
        change_amount: Number(order.change_amount || 0),
        paid_at: order.paid_at,
        reference_number: order.reference_number,
        midtrans_order_id: order.midtrans_order_id,
        midtrans_transaction_id: order.midtrans_transaction_id,
        gateway_mode: order.gateway_mode,
        cashier_name: order.cashier_name || "Kasir Saung",
        items: order.items,
        restaurant: {
          name: settings.restaurant_name,
          tagline: settings.tagline,
          address: settings.address,
          phone: settings.phone,
          receipt_footer: settings.receipt_footer,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Gagal memuat struk belanja.",
      error: error.message,
    });
  }
});

export default router;
