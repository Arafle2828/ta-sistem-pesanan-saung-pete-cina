import http from "http";
import { Server as SocketIOServer } from "socket.io";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createApp } from "./app.js";
import { ensureTableQrSessionSchema } from "./config/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = createApp();
const server = http.createServer(app);

// Inisialisasi Socket.IO untuk pembaruan pesanan real-time (mode server lokal)
const io = new SocketIOServer(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  },
});

app.set("io", io);

// Socket.IO Connection Handler
io.on("connection", (socket) => {
  console.log("🔌 Klien terhubung ke WebSocket:", socket.id);

  socket.on("join_table", (tableNumber) => {
    socket.join(`table_${tableNumber}`);
    console.log(`Pelanggan bergabung ke channel meja: table_${tableNumber}`);
  });

  socket.on("disconnect", () => {
    console.log("🔌 Klien terputus:", socket.id);
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, async () => {
  console.log(`====================================================`);
  console.log(`🚀 Server Backend Saung Pete Cina berjalan di port ${PORT}`);
  console.log(`📡 URL API: http://localhost:${PORT}/api`);
  console.log(`🗄️ Database: ${process.env.DB_NAME || "db_saoengpetecina"}`);
  console.log(`====================================================`);
  await ensureTableQrSessionSchema();
});
