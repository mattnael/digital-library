// Titik masuk deployment Vercel: frontend dan API jadi satu project satu
// domain, jadi cookie sesi tetap first-party tanpa proxy antar project dan
// tidak ada URL yang perlu diedit pasca deploy. Platform yang mengelola port
// dan siklus hidup proses, jadi tanpa app.listen.
import { createApp } from '../server/src/app.js';

const app = createApp();

// Rewrite catch-all di vercel.json memilih function ini; bila platform
// menyisipkan prefiks destination di depan jalur, prefiks dilucuti supaya
// routing Express tetap melihat URL yang diminta klien.
const MOUNT_PREFIX = '/api/index';
export default function vercelHandler(req, res) {
  if (req.url === MOUNT_PREFIX || req.url.startsWith(`${MOUNT_PREFIX}/`)) {
    req.url = req.url.slice(MOUNT_PREFIX.length) || '/';
  }
  return app(req, res);
}
