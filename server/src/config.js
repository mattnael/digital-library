import { randomBytes } from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';

// String kosong dari .env diperlakukan sama dengan tidak diisi, supaya
// menyalin .env.example yang masih kosong selalu gagal cepat, bukan jalan
// dengan nilai aneh.
function read(name) {
  const value = process.env[name];
  return value === '' || value === undefined ? undefined : value;
}

function required(name) {
  const value = read(name);
  if (!value) {
    throw new Error(`Variabel lingkungan wajib tidak ditemukan: ${name}`);
  }
  return value;
}

// Dev-only ephemeral secrets let the API run without a .env; every restart
// invalidates existing refresh tokens, which is the desired failure mode for
// a machine without persisted secrets.
const devSecret = () => randomBytes(32).toString('hex');

// Nama POSTGRES_* adalah yang dipakai image postgres di container db; api
// menerima .env yang sama via env_file, jadi ia menerima kedua nama ini.
// DATABASE_URL (string koneksi Supabase) menggantikan kredensial per-kolom,
// jadi wajib-nya DB_PASSWORD hanya berlaku saat URL itu tidak dipakai.
const dbUrl = read('DATABASE_URL');
const dbPassword =
  read('DB_PASSWORD') ?? read('POSTGRES_PASSWORD')
  ?? (isProd ? undefined : 'library_dev_password');
if (isProd && !dbUrl && !dbPassword) {
  throw new Error('DB_PASSWORD atau POSTGRES_PASSWORD wajib diisi di .env');
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  isProd,
  port: Number(read('PORT') ?? 3000),
  corsOrigin: read('CORS_ORIGIN') ?? 'http://localhost:5173',
  database: {
    host: read('DB_HOST') ?? 'localhost',
    port: Number(read('DB_PORT') ?? 5432),
    user: read('DB_USER') ?? read('POSTGRES_USER') ?? 'library',
    // Kredensial hanya punya fallback di development; produksi menolak jalan
    // tanpa env agar tidak ada sandi bawaan yang published di git.
    password: dbPassword,
    name: read('DB_NAME') ?? read('POSTGRES_DB') ?? 'digital_library',
    // Pool kecil itu wajib di serverless: tiap instance membawa pool sendiri
    // dan transaction pooler (Supabase) menolak tumpukan koneksi besar.
    url: dbUrl,
    ssl: read('DB_SSL') === 'true',
    poolMax: Number(read('DB_POOL_MAX') ?? 10),
  },
  jwt: {
    // Refresh tokens are opaque random strings (hashed in the DB), so only
    // the access token needs a signing secret.
    accessSecret: isProd ? required('JWT_ACCESS_SECRET') : devSecret(),
    accessTtl: read('JWT_ACCESS_TTL') ?? '15m',
    refreshTtlDays: Number(read('JWT_REFRESH_TTL_DAYS') ?? 7),
  },
  cookie: {
    secure: read('COOKIE_SECURE') === 'true',
    // Scoped path: the browser only attaches the refresh token to /api/auth/*
    // requests, never to ordinary API calls.
    path: '/api/auth',
  },
  // Driver supabase aktif saat kredensialnya diisi: filesystem serverless
  // (Vercel) tidak persisten, berkas unggahan harus pindah ke object storage.
  // Tanpa kredensial, unggahan tetap di disk seperti mode Docker lokal.
  storage: {
    driver: read('SUPABASE_URL') && read('SUPABASE_SERVICE_ROLE_KEY') ? 'supabase' : 'disk',
    supabaseUrl: read('SUPABASE_URL') ?? '',
    supabaseServiceKey: read('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    bucket: read('SUPABASE_STORAGE_BUCKET') ?? 'dokumen',
  },
  // /metrics terbuka ke internet pada deployment Vercel; bearer token ini
  // dipakai juga sebagai kredensial scrape job Grafana Cloud. Kosong untuk
  // monitoring lokal, karena endpoint tidak diekspos ke publik.
  metrics: {
    token: read('METRICS_TOKEN'),
  },
  upload: {
    dir: read('UPLOAD_DIR') ?? 'uploads',
    maxMb: Number(read('MAX_UPLOAD_MB') ?? 25),
  },
  // Kunci Gemini sengaja opsional saat boot: API tetap jalan tanpa .env AI,
  // dan /api/chat membalas 503 sampai kunci diisi. gemini-2.5-flash sudah
  // ditutup untuk pengguna baru (404 dari upstream, Desember 2026).
  gemini: {
    apiKey: read('GEMINI_API_KEY'),
    model: read('GEMINI_MODEL') ?? 'gemini-3.5-flash',
  },
  seed: {
    adminEmail: read('ADMIN_EMAIL') ?? 'admin@kampus.ac.id',
    // Sandi admin hanya dibutuhkan saat menjalankan seed (npm run seed), yang
    // kini bisa dijalankan dari laptop ke database remote; tidak boleh wajib
    // saat boot aplikasi di Vercel karena seed tidak jalan di sana.
    adminPassword: read('ADMIN_PASSWORD') ?? 'Admin12345',
    adminName: read('ADMIN_NAME') ?? 'Admin Perpustakaan',
  },
  logLevel: read('LOG_LEVEL') ?? (isProd ? 'info' : 'debug'),
};

// Upload ke disk pasti gagal di serverless (filesystem hanya-baca); lebih
// baik menolak boot dengan pesan jelas daripada gagal diam-diam saat admin
// mencoba unggahan pertama kali.
if (isProd && process.env.VERCEL && config.storage.driver !== 'supabase') {
  throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi di Vercel untuk penyimpanan unggahan');
}
