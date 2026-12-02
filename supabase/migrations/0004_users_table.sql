-- Saung Pete Cina - Tabel users untuk autentikasi backend Express + relasi cashier_id pada payments
-- Aman dijalankan berulang (idempotent) di Supabase SQL Editor

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'cashier',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lindungi kolom password_hash dari akses langsung PostgREST anon (backend terhubung sebagai postgres)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Akun staf default:
-- admin@saungpetecina.com / admin123
-- kasir@saungpetecina.com / kasir123
-- dapur@saungpetecina.com / dapur123
INSERT INTO users (name, email, password_hash, role) VALUES
  ('Pemilik Saung', 'admin@saungpetecina.com', '$2b$10$KofWdCoEt2QxLV00iQE1TOXawvnlup25rA99NuVoFjR2RmXQN04Z2', 'admin'),
  ('Kasir Utama', 'kasir@saungpetecina.com', '$2b$10$KBKns8m4sta8qnLhoGHM3O97EtK.w7Y9OfkpaS2NFjVcXdMstB4y.', 'cashier'),
  ('Koki Dapur', 'dapur@saungpetecina.com', '$2b$10$sDa5SwO3u6OTataI8l1kH.JigjJ84ATfQ6ehv4IXK8xl.7PlPb5ti', 'kitchen')
ON CONFLICT (email) DO NOTHING;

-- Arahkan FK payments.cashier_id ke public.users(id) agar sesuai dengan backend Express
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_cashier_id_fkey;
UPDATE payments
SET cashier_id = NULL
WHERE cashier_id IS NOT NULL
  AND cashier_id NOT IN (SELECT id FROM users);

ALTER TABLE payments
  ADD CONSTRAINT payments_cashier_id_fkey
  FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL;
