// Entrypoint service "server" di Vercel: aplikasi diekspor tanpa app.listen
// karena port dan siklus hidup proses dikelola platform. src/index.js tetap
// dipakai untuk Docker dan pengembangan lokal.
import { createApp } from './src/app.js';

export default createApp();
