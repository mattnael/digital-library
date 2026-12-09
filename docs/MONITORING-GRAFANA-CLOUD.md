# Monitoring ke Grafana Cloud (Prometheus + Grafana) untuk Deployment Vercel

Panduan ini menggantikan stack monitoring Docker (`monitoring/` di repo —
tetap tersedia untuk demo lokal) dengan versi cloud untuk deployment Vercel.
Modelnya **sama persis dengan lokal** — masih *pull*:

|              | Docker lokal                          | Grafana Cloud                                        |
| ------------ | ------------------------------------- | ---------------------------------------------------- |
| Prometheus   | container `prometheus`                | hosted Prometheus milik Grafana Cloud                |
| Sumber metrik | scrape `api:3000/metrics`            | scrape `https://<app>.vercel.app/metrics` (publik)   |
| Grafana      | container `grafana` (localhost:3001)  | web Grafana Cloud (login akun)                       |
| Autentikasi  | tidak perlu (jaringan internal)       | **wajib**: bearer token `METRICS_TOKEN`              |

Grafana Cloud memang menolak scrape job tanpa autentikasi — pas dengan prinsip
repo: metrik bukan untuk konsumen publik. Itulah gunanya `METRICS_TOKEN` yang
dibuat saat [deploy](DEPLOY-VERCEL.md#3-deploy-ke-vercel-sekali-satu-project).

## Cara keduanya tersambung

```
[Grafana Cloud: Prometheus hosted]
     │  tiap 1 menit: GET https://<app>.vercel.app/metrics
     │  header: Authorization: Bearer <METRICS_TOKEN>
     ▼
[Vercel: serverless function]  —  prom-client merender text exposition
     │  (format Prometheus / OpenMetrics, hasil dari /metrics)
     ▼
Hosted Prometheus menyimpan deret waktu → dashboard Grafana Cloud menggambar
```

Tidak ada agen yang perlu dipasang: scraper-nya milik Grafana Cloud, aplikasi
hanya harus punya endpoint `/metrics` yang publik (HTTPS, sertifikat valid —
URL `*.vercel.app` sudah memenuhinya) dan ber-bearer token.

## Prasyarat

- Selesai [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md).
- Catat dua nilai: **URL aplikasi** production dan **`METRICS_TOKEN`**.

## 1. Buat akun & stack Grafana Cloud (free)

1. Masuk [grafana.com](https://grafana.com) → produk **Grafana Cloud** →
   **Create stack** (tier free cukup; pilih region terdekat, mis. Singapore).
2. Setelah jadi, kamu punya satu *stack* berisi hosted Grafana, hosted
   Prometheus, dan sebagainya. Buka URL Grafana stack-nya
   (`https://<nama>.grafana.net`).

## 2. Daftarkan scrape job (integrasi Metrics Endpoint)

1. Di menu kiri pilih **Connections** → cari dan buka **Metrics Endpoint**.
2. Di halaman konfigurasi, **Create scrape job**:
   - **Job name**: `digital-library-api` — hanya huruf/angka/dash/underscore;
     nama ini jadi label `job=` di semua metrik.
   - **URL**: `https://<app>.vercel.app/metrics` (harus HTTPS publik;
     redirect tidak didukung, jadi pakai URL production langsung).
   - **Authentication**: **Bearer token** → isi `METRICS_TOKEN`
     (tanpa awalan `Bearer`).
   - **Scrape interval**: 1 menit (bawaan — cukup; interval lebih pendek
     menaikkan jumlah sampel per menit dan kuota).
3. **Test connection** → harus sukses → **Save**. Scraping mulai otomatis.
4. Klik **Install** untuk memasang dashboard bawaan *Metrics Endpoint
   Overview*.

> Kalau test connection gagal: bukti cepatnya dari laptop —
> `curl -H "Authorization: Bearer <METRICS_TOKEN>" https://<app>.vercel.app/metrics`
> harus mengembalikan teks metrik (bukan 401/HTML).

## 3. Verifikasi data masuk

Di **Explore** (ikon kompas) → datasource Prometheus → jalankan:

```promql
up{job="digital-library-api"}
```

Harus bernilai `1` (data baru muncul 1–2 menit setelah scrape job disimpan).
Lalu cek metrik aplikasi:

```promql
digital_library_http_request_duration_seconds_count
```

Naik setiap ada request masuk ke API. Metrik default dari `prom-client`
diberi prefix `digital_library_` (contoh:
`digital_library_nodejs_heap_size_used_bytes`).

## 4. Dashboard sendiri (rekomendasi untuk demo)

Dashboards → **New** → **Add visualization** (datasource Prometheus). Panel
yang layak dipamerkan — satu baris PromQL per panel:

| Panel                        | PromQL                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Request rate (req/s)         | `sum(rate(digital_library_http_request_duration_seconds_count{job="digital-library-api"}[5m]))`                                |
| Latency p95                  | `histogram_quantile(0.95, sum by (le) (rate(digital_library_http_request_duration_seconds_bucket{job="digital-library-api"}[5m])))` |
| Request per status code      | `sum by (status) (rate(digital_library_http_request_duration_seconds_count{job="digital-library-api"}[5m]))`                   |
| Heap Node.js                 | `digital_library_nodejs_heap_size_used_bytes`                                                                                  |
| CPU process                  | `rate(digital_library_process_cpu_seconds_total[5m])`                                                                          |

Set **refresh 1m**, save sebagai `Laras — API Overview`. Saat presentasi,
buka aplikasi lalu navigasikan beberapa halaman — angka request rate naik di
dashboard sekitar satu menit kemudian (momen yang bagus untuk menjelaskan
model pull).

## Catatan serverless yang jujur

- Metrik `process_*`/`nodejs_*` **direset tiap instance serverless baru**
  muncul — grafiknya bisa terlihat "restart" sendiri. Itu perilaku normal
  serverless; metrik request (`http_*`) tetap benar secara agregat.
- Data aman saat laptop mati: deret waktu tersimpan di hosted Prometheus,
  bukan di disk lokal seperti mode Docker.

## Troubleshooting

| Gejala                                   | Sebab umum                                     | Solusi                                              |
| ---------------------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| Test connection gagal                    | token salah / URL salah / endpoint 401         | tes manual dengan `curl` (lihat catatan di atas)     |
| `up{...}` kosong                          | scrape job baru disimpan                       | tunggu 1–2 menit, pastikan filter job benar          |
| Dashboard kosong padahal data ada        | datasource/time range salah                    | pilih datasource hosted Prometheus, range 1 jam      |
| Grafik process metrics melompat-lompat   | instance serverless berganti-ganti             | wajar; fokuskan demo ke panel `http_*`               |
| Scrape job gagal terus                   | URL melalui redirect atau bukan HTTPS publik   | pakai URL production `*.vercel.app` langsung         |

## Demo lokal tetap tersedia

Untuk menjelaskan cara kerja tanpa internet saat presentasi:

```bash
docker compose up -d                          # aplikasi
docker compose -f monitoring/docker-compose.yml up -d   # prometheus + grafana
```

Prometheus di `http://localhost:9090`, Grafana di `http://localhost:3001`
(datasource Prometheus sudah ter-provision otomatis). Stack ini sengaja
dipisah ke folder `monitoring/` supaya tidak tercampur dengan kode yang
di-deploy ke Vercel.
