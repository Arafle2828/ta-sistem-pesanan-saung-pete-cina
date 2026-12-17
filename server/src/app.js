import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import authRoutes from "./routes/auth.routes.js";
import menuRoutes from "./routes/menu.routes.js";
import tableRoutes from "./routes/table.routes.js";
import orderRoutes from "./routes/order.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import reportRoutes from "./routes/report.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import userRoutes from "./routes/user.routes.js";
import { ensureTableQrSessionSchema } from "./config/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

let schemaInitPromise = null;

function ensureSchemaOnce() {
  if (!schemaInitPromise) {
    schemaInitPromise = ensureTableQrSessionSchema().catch((err) => {
      schemaInitPromise = null;
      console.warn("⚠️ Gagal inisialisasi skema:", err?.message || err);
    });
  }
  return schemaInitPromise;
}

export function createApp(io = null) {
  const app = express();

  app.set("io", io);

  // Middleware
  app.use(cors());
  app.use(express.json());

  // Logging sederhana untuk request
  app.use((req, res, next) => {
    console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url}`);
    next();
  });

  // Health Check (langsung merespons tanpa menunggu auto-migrasi)
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      app: "Saung Pete Cina Backend API",
      runtime: process.env.VERCEL ? "vercel-serverless" : "node-server",
      database: process.env.DB_NAME || "postgres",
      timestamp: new Date().toISOString(),
    });
  });

  // Auto-migrasi ringan hanya untuk dev lokal; di Vercel skema sudah dimigrasi via Supabase SQL
  if (!process.env.VERCEL) {
    app.use("/api", async (req, res, next) => {
      await ensureSchemaOnce();
      next();
    });
  }

  // Routes Registrations
  app.use("/api/auth", authRoutes);
  app.use("/api/menus", menuRoutes);
  app.use("/api/tables", tableRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/users", userRoutes);

  // 404 Handler
  app.use((req, res) => {
    res.status(404).json({ success: false, message: "Endpoint API tidak ditemukan." });
  });

  // Error Handler
  app.use((err, req, res, next) => {
    console.error("Unhandled error:", err);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan internal pada server.",
      error: err.message,
    });
  });

  return app;
}

export default createApp;
