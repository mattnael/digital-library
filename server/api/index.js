// Titik masuk deployment Vercel: aplikasi diekspor sebagai request handler
// tanpa app.listen, karena port dan siklus hidup proses dikelola platform.
import { createApp } from '../src/app.js';

const app = createApp();

// Rewrite catch-all di vercel.json memilih function ini tanpa mengubah jalur
// yang diminta klien; bila platform menyisipkan prefiks destination di depan
// jalur, prefiks itu dilucuti supaya routing Express tetap melihat URL asli.
const MOUNT_PREFIX = '/api/index';
export default function vercelHandler(req, res) {
  if (req.url === MOUNT_PREFIX || req.url.startsWith(`${MOUNT_PREFIX}/`)) {
    req.url = req.url.slice(MOUNT_PREFIX.length) || '/';
  }
  return app(req, res);
}
