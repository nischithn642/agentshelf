import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
export async function start({ port, verifyToken, appSecret, onMessage }) {
  const seen = new Set();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); const end = (code, text = '') => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(text); };
    if (url.pathname !== '/webhook') return end(404);
    if (req.method === 'GET') { const q = url.searchParams; return q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === verifyToken ? end(200, q.get('hub.challenge') ?? '') : end(403); }
    const parts = []; req.on('data', (d) => parts.push(d));
    return req.on('end', () => {
      const body = Buffer.concat(parts); const want = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(body).digest('hex')}`); const got = Buffer.from(String(req.headers['x-hub-signature-256'] ?? ''));
      if (want.length !== got.length || !timingSafeEqual(want, got)) return end(401);
      let event; try { event = JSON.parse(body); } catch { return end(400); }
      end(200);
      for (const m of (event.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? [])) {
        if (m.type !== 'text' || seen.has(m.id)) continue;
        seen.add(m.id); setImmediate(async () => { try { await onMessage({ id: m.id, from: m.from, text: m.text.body }); } catch (e) { console.error(e); } });
      }
    });
  });
  await new Promise((ok) => server.listen(port, ok));
  return { close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}
