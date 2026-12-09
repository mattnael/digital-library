import { createHash, timingSafeEqual } from 'node:crypto';
import client from 'prom-client';
import { config } from './config.js';
import { HttpError } from './middleware/errors.js';

client.collectDefaultMetrics({ prefix: 'digital_library_' });

const httpDuration = new client.Histogram({
  name: 'digital_library_http_request_duration_seconds',
  help: 'Durasi permintaan HTTP dalam detik',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

export function httpMetrics() {
  return (req, res, next) => {
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      // Route template instead of raw URL so status pages and ids
      // do not explode Prometheus label cardinality.
      const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : 'unmatched';
      end({ method: req.method, route, status: res.statusCode });
    });
    next();
  };
}

// Endpoint metrik yang terbuka ke internet (deployment Vercel) wajib ber-bearer
// token; Grafana Cloud juga menolak scrape job tanpa autentikasi. Perbandingan
// lewat hash sha256 agar timing respons tidak membocorkan token karakter demi
// karakter (timingSafeEqual menuntut panjang sama, hash menjaminnya).
function authorizeMetrics(req) {
  if (!config.metrics.token) {
    return;
  }
  const header = req.headers.authorization ?? '';
  const provided = createHash('sha256')
    .update(header.startsWith('Bearer ') ? header.slice(7) : '')
    .digest();
  const expected = createHash('sha256').update(config.metrics.token).digest();
  if (!timingSafeEqual(provided, expected)) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Metrik memerlukan bearer token.');
  }
}

export async function metricsHandler(req, res) {
  authorizeMetrics(req);
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
}
