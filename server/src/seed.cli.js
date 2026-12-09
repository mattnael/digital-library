// Menjalankan seed sekali dari laptop lalu keluar — dipakai untuk mengisi
// database + storage remote (misalnya Supabase) sebelum deploy Vercel; env
// koneksi dibaca dari .env yang sama dengan aplikasi.
import { runSeed } from './seed.js';
import { pool } from './db.js';
import { config } from './config.js';

await runSeed();
await pool.end();
console.log(
  config.database.url
    ? 'Seed selesai pada database remote (DATABASE_URL).'
    : `Seed selesai pada database lokal ${config.database.host}.`,
);
