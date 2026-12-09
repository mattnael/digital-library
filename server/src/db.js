import pg from 'pg';
import { config } from './config.js';

// Satu-satunya titik akses database. Semua teks SQL di aplikasi berupa
// literal statis; nilai dikirim lewat array bound parameter $n.
// DATABASE_URL menunjuk transaction pooler Supabase (serverless), jadi pool
// dibuat kecil: setiap instance Vercel membawa pool-nya sendiri.
export const pool = new pg.Pool({
  ...(config.database.url
    ? { connectionString: config.database.url }
    : {
        host: config.database.host,
        port: config.database.port,
        user: config.database.user,
        password: config.database.password,
        database: config.database.name,
      }),
  ssl: config.database.ssl ? { rejectUnauthorized: true } : undefined,
  max: config.database.poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});
