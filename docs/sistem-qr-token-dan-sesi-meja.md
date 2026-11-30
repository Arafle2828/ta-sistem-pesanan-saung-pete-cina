# Dokumentasi Sistem Token URL QR Code Acak & Batas Waktu Sesi Pemesanan Meja
## Sistem Informasi Rumah Makan Saung Pete Cina

**Tanggal Pembaruan**: 19 November 2026  
**Database Target**: PostgreSQL (`db_saoengpetecina`)

---

## 1. Latar Belakang & Tujuan Perubahan

Pada sistem pemesanan berbasis QR Code di meja rumah makan, penggunaan parameter nomor meja statis seperti `/order?table=1` memiliki dua risiko utama:
1. **Tabrakan Pesanan Antar Meja / Pelanggan**: Pelanggan dari meja lain (atau perangkat berbeda) dapat secara sengaja maupun tidak sengaja mengakses nomor meja yang sedang digunakan dan mengirimkan pesanan yang bertabrakan.
2. **Meja Terkunci Tanpa Pesanan**: Pelanggan yang hanya memindai (*scan*) QR Code lalu berpindah meja atau batal memesan dapat membuat status meja menggantung jika tidak ada batas waktu maksimal (*timeout*).

Untuk mengatasi masalah tersebut, diterapkan **Sistem Token URL QR Code Acak (`/order/:qrToken`)** yang dikombinasikan dengan **Kunci Sesi Perangkat Berbatas Waktu (15 Menit)**:
- **Token QR Dijadikan Path URL Langsung**: Setiap meja memiliki URL unik acak seperti `/order/spc-m1-a8f9c2d1e4b3`. Token hanya berada di URL (*address bar*) dan **tidak ditampilkan di dalam antarmuka halaman (UI)** agar tampilan tetap bersih bagi pelanggan.
- **Waktu Maksimal Pemesanan 15 Menit**: Saat pelanggan pertama memindai QR meja dan membuka daftar menu, sistem mengunci meja tersebut ke perangkat pelanggan dengan hitung mundur **15 menit** (`15:00`) untuk memilih menu dan melakukan *checkout*.
- **Pencegahan Tabrakan Antar Meja / Perangkat**: Selama sesi 15 menit masih berjalan atau pesanan di meja tersebut masih aktif (belum diselesaikan di kasir), perangkat lain yang memindai QR meja yang sama akan diarahkan ke layar proteksi **"Meja Sedang Digunakan"** dan hanya diizinkan memantau status pesanan aktif tanpa bisa membuat pesanan baru yang bertabrakan.
- **Dukungan Tambah Pesanan (*Add-on Order*) bagi Pemegang Sesi**: Perangkat pemesan pertama yang memegang token sesi sah tetap dapat menekan **"Tambah Pesanan Lagi (+15 Menit Sesi)"** untuk memesan menu tambahan sebelum transaksi diselesaikan di kasir.

---

## 2. Daftar File yang Diperbarui

| Komponen | File yang Diperbarui | Deskripsi Perubahan |
| :--- | :--- | :--- |
| **Skema & Auto-Migrasi DB** | `server/src/config/db.js`<br>`server/src/index.js`<br>`database/schema_db_saoengpetecina.sql`<br>`docs/database-schema.md` | Menambahkan kolom `qr_token`, `active_session_token`, dan `session_expires_at` pada tabel `tables`, kolom `session_token` pada tabel `orders`, serta fungsi auto-migrasi `ensureTableQrSessionSchema()` saat server dijalankan. |
| **Backend API Meja & QR** | `server/src/routes/table.routes.js` | Menambahkan endpoint inisialisasi/validasi sesi meja (`POST /api/tables/session/init`), pengacakan ulang QR Code per meja (`POST /api/tables/:id/regenerate-qr`), pengacakan seluruh meja (`POST /api/tables/regenerate-all-qr`), dan reset sesi manual (`POST /api/tables/:id/reset-session`). |
| **Backend API Pesanan & Kasir** | `server/src/routes/order.routes.js`<br>`server/src/routes/payment.routes.js` | Memvalidasi kepemilikan `session_token` dan batas waktu 15 menit saat `POST /api/orders`, serta otomatis membebaskan kunci sesi meja saat seluruh pesanan di meja tersebut selesai (`completed`) atau dibayar (`paid`). |
| **Routing & API Client Frontend** | `src/App.tsx`<br>`src/lib/api.ts` | Menambahkan route `/order/:qrToken` sehingga token menjadi bagian dari URL langsung, serta fungsi client API untuk manajemen sesi dan QR meja. |
| **Halaman Pelanggan** | `src/pages/CustomerOrder.tsx` | Mengubah URL browser otomatis ke `/order/<qr_token>` tanpa menampilkan teks token di halaman, menampilkan timer hitung mundur `15:00`, layar sesi habis, serta layar proteksi ketika meja sedang digunakan perangkat lain. |
| **Halaman Admin Panel** | `src/pages/AdminLayout.tsx` | Menambahkan menu **"Meja & QR Code"** untuk melihat status seluruh meja, pratinjau QR Code, sisa waktu sesi aktif, tombol **Salin URL / Buka URL**, tombol **Acak QR**, dan tombol **Reset Sesi**. |

---

## 3. Diagram Alur Sesi Pemesanan & Pencegahan Tabrakan

```mermaid
sequenceDiagram
    autonumber
    actor P1 as Pelanggan 1 (HP Pemilik Sesi)
    actor P2 as Pelanggan Lain (HP Kedua)
    participant FE as Frontend (/order/:qrToken)
    participant BE as Backend API & PostgreSQL
    actor K as Kasir / Admin

    P1->>FE: Scan QR Meja 1 (/order/spc-m1-xxxx)
    FE->>BE: POST /api/tables/session/init { qr_token }
    BE-->>FE: Meja Kosong -> Buat session_token & Kunci Meja (Timer 15 Menit)
    FE-->>P1: Tampilkan Katalog Menu + Countdown Timer 15:00

    P2->>FE: Scan QR Meja 1 dari HP berbeda
    FE->>BE: POST /api/tables/session/init { qr_token, client_session_token: null }
    BE-->>FE: is_owner: false, locked_by_other: true
    FE-->>P2: Tampilkan Layar "Meja 1 Sedang Digunakan" (Hanya Bisa Lihat Status Pesanan)

    P1->>FE: Pilih Menu & Kirim Pesanan
    FE->>BE: POST /api/orders { qr_token, session_token, items }
    BE->>BE: Validasi session_token cocok & timer <= 15 menit
    BE-->>FE: 201 Created (ORD-0001)

    K->>BE: Proses Pembayaran / Selesaikan Pesanan (completed / paid)
    BE->>BE: Reset status = 'available', active_session_token = NULL, session_expires_at = NULL
```

---

## 4. Perubahan Struktur Database PostgreSQL

### 4.1 Tabel `tables`
```sql
CREATE TABLE IF NOT EXISTS tables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_number INT UNIQUE NOT NULL,
    qr_token VARCHAR(64) UNIQUE DEFAULT ('spc-' || substr(md5(random()::text), 1, 12)),
    qr_code_url TEXT,
    active_session_token VARCHAR(64),
    session_expires_at TIMESTAMP WITH TIME ZONE,
    status table_status DEFAULT 'available',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

- **`qr_token`**: Token acak unik yang menjadi path URL QR Code meja (`/order/<qr_token>`).
- **`qr_code_url`**: Path URL relatif meja, contoh: `/order/spc-m1-9f8a7b6c5d4e`.
- **`active_session_token`**: Token sesi unik yang disimpan di `localStorage` perangkat pelanggan pertama yang memindai meja.
- **`session_expires_at`**: Waktu kedaluwarsa sesi pemilihan menu (`CURRENT_TIMESTAMP + INTERVAL '15 minutes'`).

### 4.2 Tabel `orders`
- Menambahkan kolom **`session_token VARCHAR(64)`** untuk mencatat token sesi meja yang membuat pesanan tersebut.

---

## 5. Spesifikasi Endpoint REST API

### 5.1 Inisialisasi & Validasi Sesi Meja
- **Endpoint**: `POST /api/tables/session/init`
- **Body Request**:
  ```json
  {
    "qr_token": "spc-m5-8f3a1b9c2d4e",
    "client_session_token": "e4d909c290d0fb1ca068ffaddf22cbd0",
    "renew": false
  }
  ```
- **Perilaku**:
  1. Membersihkan otomatis sesi meja yang sudah lewat 15 menit dan tidak memiliki pesanan aktif.
  2. Jika meja belum terkunci, membuat `session_token` baru dengan durasi **15 menit** dan mengembalikan `is_owner: true, locked_by_other: false`.
  3. Jika meja sudah terkunci dan `client_session_token` sama dengan `active_session_token` di database, mengizinkan akses (`is_owner: true`) serta memperpanjang timer 15 menit apabila `renew: true` (saat pelanggan menekan *Tambah Pesanan Lagi*).
  4. Jika meja sedang terkunci oleh perangkat lain, mengembalikan `is_owner: false, locked_by_other: true` beserta daftar `active_orders` di meja tersebut.

### 5.2 Validasi Sesi Saat Membuat Pesanan
- **Endpoint**: `POST /api/orders`
- **Validasi Keamanan**:
  - Menolak pembuatan pesanan jika meja sedang dikunci oleh `active_session_token` milik perangkat lain.
  - Menolak pembuatan pesanan jika waktu sesi 15 menit telah habis (`session_expires_at <= CURRENT_TIMESTAMP`).

### 5.3 Acak Ulang Token URL QR & Reset Sesi (Admin / Kasir)
- **`POST /api/tables/:id/regenerate-qr`**: Mengacak ulang `qr_token` dan `qr_code_url` (`/order/<token_baru>`) untuk satu meja tertentu.
- **`POST /api/tables/regenerate-all-qr`**: Mengacak ulang `qr_token` untuk seluruh meja sekaligus.
- **`POST /api/tables/:id/reset-session`**: Membuka kunci sesi meja secara manual (`active_session_token = NULL`, `session_expires_at = NULL`, `status = 'available'`).
