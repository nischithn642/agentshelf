import express from 'express';
import { rateLimit } from 'express-rate-limit';
export async function start(port) {
  const app = express(); app.use(rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: true })); app.get('/ping', (q, r) => r.json({ ok: true }));
  const server = await new Promise((ok) => { const s = app.listen(port, () => ok(s)); });
  return { close: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections(); }) };
}
