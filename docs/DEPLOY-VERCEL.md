# Deploy ke Vercel — satu project untuk frontend + API, database & storage Supabase

Panduan ini memindahkan aplikasi Laras dari Docker lokal ke platform gratis:

| Komponen                        | Sebelumnya (Docker)      | Sekarang (cloud)                       |
| ------------------------------- | ------------------------ | -------------------------------------- |
| Web (SPA React) **dan** API (Express) | container `web` + `api` | **Satu project Vercel** (frontend statis + serverless function) |
| Database PostgreSQL             | container `db`           | Supabase (transaction pooler)          |
| Berkas PDF/EPUB unggahan        | volume `uploads`         | Supabase Storage (bucket private)      |
| Monitoring                      | `monitoring/` di Docker  | Grafana Cloud (panduan terpisah: [MONITORING-GRAFANA-CLOUD.md](MONITORING-GRAFANA-CLOUD.md)) |

Mode Docker lokal **tetap jalan seperti biasa** (`docker compose up`) — semua
penyesuaian di bawah ini otomatis: bila env Supabase kosong, berkas tetap ke
disk dan database tetap ke container `db`.

## Arsitektur hasil deploy

```
[Browser]
   │  https://<nama-app>.vercel.app  (satu domain untuk semuanya)
   ▼
┌─ Vercel ──────────────────────────────────────────────┐
│  /            → SPA React (hasil build Vite)          │
│  /api/*       → serverless function (api/index.js,    │
│                  Express 5)                           │
│  /metrics     → function yang sama; di produksi wajib │
│                  Bearer METRICS_TOKEN                 │
└──────────────┬───────────────────────┬────────────────┘
               ▼                       ▼
    [Supabase Postgres]      [Supabase Storage:
     transaction pooler       bucket "dokumen" (private)]
     (port 6543)
```

Karena satu domain, cookie refresh token tetap *first-party* dan tidak perlu
proxy antar project — tidak ada URL yang perlu diedit setelah deploy. File
[`vercel.json`](../vercel.json) berisi routing internal + header keamanan dan
tidak perlu disentuh sama sekali.

Tiga fakta platform yang menjadi alasan penyesuaian di panduan ini:

1. **Tidak ada proses yang hidup 24 jam** — kode jalan sebagai serverless
   function, jadi tidak ada `app.listen` dan tidak ada volume disk yang
   persisten; berkas unggahan wajib pindah ke object storage.
2. **Batas request body 4.5 MB** — batas unggahan di Vercel diturunkan jadi
   4 MB (`MAX_UPLOAD_MB=4`). Docker lokal tetap boleh 25 MB.
3. **nginx digantikan `vercel.json`** — SPA fallback, routing `/api`, dan
   header keamanan diset di situ (dulu pekerjaan `nginx/conf.d/default.conf`).

---

## 1. Siapkan repo pribadi (bukan fork)

Fork GitHub dari repo publik **tidak bisa dibuat privat** (aturan GitHub:
visibilitas fork mengikuti repo asal). Karena repo ini milik kelompok dan kamu
hanya perlu salinan untuk deploy, buat repo privat baru:

```bash
git remote rename origin upstream          # repo kelompok tetap tersimpan
git status                                  # pastikan bersih (tidak ada .env ikut)

# Buat repo privat baru + push (butuh GitHub CLI; atau lewat web UI github.com)
gh repo create digital-library-deploy --private --source . --remote origin --push
```

Tanpa `gh`: buat repo kosong privat di github.com (**New repository**, pilih
**Private**, jangan tambahkan README/.gitignore — harus kosong), lalu:

```bash
git remote rename origin upstream
git remote add origin https://github.com/<username>/digital-library-deploy.git
git push -u origin main
```

`.env` sudah gitignored dan tidak akan ikut ke GitHub.

## 2. Siapkan Supabase (database + storage)

Kalau sudah terbiasa Supabase, bagian ini standar: satu project baru, satu
skema, satu bucket, dua kredensial.

1. **Buat project** di [supabase.com](https://supabase.com) (tier free), pilih
   region terdekat (mis. Singapore), simpan **password database**-nya.
2. **Buat skema**: buka **SQL Editor** → tempel seluruh isi
   [`db/init/01-schema.sql`](../db/init/01-schema.sql) → **Run**. Semua tabel +
   fungsi `list_contents`/`list_activity_logs` ikut dibuat.
3. **Buat bucket**: **Storage** → **New bucket** → nama `dokumen`, biarkan
   **Private** (jangan centang public) → Create.
4. **Ambil kredensial**:
   - **Project Settings → API**: *Project URL* (dipakai `SUPABASE_URL`) dan
     *service_role secret* (dipakai `SUPABASE_SERVICE_ROLE_KEY` — kunci ini
     hanya untuk server, jangan pernah dipasang di frontend).
   - **Project Settings → Database → Connection string → tab "Transaction
     pooler"** (port **6543**). Formatnya:

     ```
     postgresql://postgres.<ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres
     ```

   Kenapa *Transaction pooler*, bukan koneksi langsung: API di serverless
   membuat banyak instance, tiap instance membawa pool sendiri; koneksi
   langsung (5432) cepat kehabisan slot, pooler dirancang untuk pola ini.

## 3. Deploy ke Vercel (sekali, satu project)

1. Buka [vercel.com](https://vercel.com) → **Add New → Project** → import repo
   pribadi yang tadi dibuat.
2. Vercel akan mendeteksi Vite otomatis (framework preset **Vite**) — biarkan.
   **Tidak ada Root Directory atau build command yang perlu diubah**, dan
   `vercel.json` di root tidak perlu disentuh.
3. **Environment Variables** (untuk Production dan Preview):

   | Kunci                       | Nilai                                                        |
   | --------------------------- | ------------------------------------------------------------ |
   | `NODE_ENV`                  | `production`                                                 |
   | `DATABASE_URL`              | string koneksi Transaction pooler dari langkah 2             |
   | `DB_SSL`                    | `true`                                                       |
   | `DB_POOL_MAX`               | `3`                                                          |
   | `JWT_ACCESS_SECRET`         | string acak panjang: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `COOKIE_SECURE`             | `true` (aplikasi disajikan lewat HTTPS)                      |
   | `CORS_ORIGIN`               | URL aplikasi, mis. `https://digital-library.vercel.app` (tanpa garis miring di akhir) |
   | `MAX_UPLOAD_MB`             | `4` (batas request body Vercel 4.5 MB)                       |
   | `SUPABASE_URL`              | `https://<ref>.supabase.co`                                  |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role secret dari langkah 2                           |
   | `SUPABASE_STORAGE_BUCKET`   | `dokumen`                                                    |
   | `METRICS_TOKEN`             | acak: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` — simpan, dipakai Grafana Cloud |
   | `GEMINI_API_KEY`            | opsional (fitur chatbot)                                     |

   `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME` tidak perlu di Vercel — seed
   dijalankan dari laptop (langkah 4).

4. **Deploy**. Catat URL production-nya (mis.
   `https://digital-library.vercel.app`) — dipakai juga untuk scrape job di
   panduan monitoring.
5. **Cek cepat** (ganti `<app>` dengan URL-mu):
   - `https://<app>.vercel.app/` → landing page tampil
   - `https://<app>.vercel.app/api/health` → `{"status":"ok"}`
   - `https://<app>.vercel.app/metrics` tanpa token → JSON 401 (proteksi jalan)

> Kalau nanti menambah dependency di `server/package.json`, tambahkan yang
> sama di `package.json` root (dipakai function Vercel). Mode Docker tetap
> membaca `server/package.json`.

## 4. Isi database + storage (seed sekali dari laptop)

```bash
cd server
npm install

# Isi .env di root repo dengan nilai Supabase dari langkah 2:
#   DATABASE_URL, DB_SSL=true, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
#   SUPABASE_STORAGE_BUCKET, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME
npm run seed          # script membaca ../.env otomatis (node --env-file)
```

Jika Node kamu lebih tua dari 20.6 (`--env-file` belum ada), jalankan
`set -a; source ../.env; set +a; npm run seed` di Git Bash.

Output sukses: `Seed selesai pada database remote (DATABASE_URL).` — cek
**Table Editor** (tabel terisi) dan **Storage → dokumen** (PDF contoh masuk).

Seed idempoten: hanya mengisi saat tabel `users` masih kosong. Sandi admin
bawaan `Admin12345` akan ditolak saat `NODE_ENV=production` — isi
`ADMIN_PASSWORD` yang layak di `.env`.

> Catatan: setelah `DATABASE_URL` diisi di `.env`, `docker compose` lokal juga
> akan menyambung ke Supabase (env file yang sama). Kalau mau kembali main
> lokal, kosongkan lagi `DATABASE_URL`-nya.

## 5. Verifikasi end-to-end

| Cek                                              | Harapan                          |
| ------------------------------------------------ | -------------------------------- |
| Buka URL aplikasi                                | Landing page tampil              |
| Register → Login                                 | Masuk tanpa error                |
| Katalog                                          | Konten contoh hasil seed tampil  |
| Buka e-book (PDF contoh)                         | Pembaca PDF tampil (stream dari Supabase Storage, tetap auth-gated) |
| Admin: tambah konten dengan PDF kecil (< 4 MB)   | Konten masuk & bisa dibuka       |
| Chatbot                                          | Membalas (bila `GEMINI_API_KEY` diisi) |
| DevTools → Cookies                               | `dl_rt` ada di domain aplikasi (first-party) |

## 6. Batasan yang perlu kamu tahu (jujur)

- **Unggahan maksimum ±4 MB** di Vercel (batas request body platform 4.5 MB);
  Docker lokal tetap 25 MB.
- **Cold start**: instance serverless baru butuh beberapa detik saat pertama
  menerima trafik — request pertama terasa lambat, selanjutnya normal.
- **Rate limit & metrik proses per-instance**: `express-rate-limit` menyimpan
  hitungan di memori tiap instance; metrik `process_*` ikut reset saat
  instance baru muncul. Metrik request (`http_*`) tetap akurat secara
  agregat.
- Kuota Hobby Vercel cukup untuk demo/penilaian, bukan untuk trafik produksi.

## 7. Troubleshooting

| Gejala                                           | Sebab umum                                   | Solusi                                              |
| ------------------------------------------------ | -------------------------------------------- | --------------------------------------------------- |
| `/api/health` 500 saat pertama                    | env kurang atau skema belum dijalankan       | cek **Logs** di dashboard Vercel; jalankan SQL skema |
| Login ditolak, console penuh CORS                 | `CORS_ORIGIN` tidak persis sama dengan URL aplikasi | samakan persis (tanpa `/` akhir), redeploy   |
| Sesi hilang terus setelah 15 menit                | COOKIE_SECURE false / akses lewat URL yang berbeda | set `COOKIE_SECURE=true`, selalu buka domain yang sama |
| Upload gagal 413                                  | berkas > 4.5 MB                              | kompres PDF atau set `MAX_UPLOAD_MB` lebih kecil    |
| Upload gagal "Supabase Storage menolak unggahan"  | bucket belum dibuat / nama beda / kunci anon terpakai | cek nama bucket dan pakai service_role    |
| Koneksi DB: SSL/certificate error                 | memakai host koneksi langsung                | pakai host `pooler.supabase.com` + `DB_SSL=true`    |
| Landing page tampil tapi katalog kosong/error     | env Supabase belum lengkap                   | lengkapi `SUPABASE_*`, redeploy                     |
