import { createHash, timingSafeEqual } from 'node:crypto';
import client from 'prom-client';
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

// Grafana Cloud menuntut /metrics menolak request tanpa kredensial. Kalau
// env METRICS_TOKEN diisi, isi token diverifikasi (timing-safe); di platform
// tanpa env, cukup keberadaan header Bearer yang dituntut. Mode lokal tanpa
// keduanya tetap terbuka agar Prometheus Docker tidak butuh kredensial.
function authorizeMetrics(req) {
  const token = process.env.METRICS_TOKEN;
  if (token) {
    const header = req.headers.authorization ?? '';
    const provided = createHash('sha256')
      .update(header.startsWith('Bearer ') ? header.slice(7) : '')
      .digest();
    const expected = createHash('sha256').update(token).digest();
    if (!timingSafeEqual(provided, expected)) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Metrik memerlukan bearer token.');
    }
    return;
  }
  if (process.env.VERCEL) {
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ') || header.slice(7).trim() === '') {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Metrik memerlukan bearer token.');
    }
  }
}

export async function metricsHandler(req, res) {
  authorizeMetrics(req);
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
}
