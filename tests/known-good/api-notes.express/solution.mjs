import { randomUUID } from 'node:crypto';
import express from 'express';
export async function start(port) {
  const app = express(); const notes = new Map(); app.use(express.json());
  app.post('/notes', (q, r) => {
    const text = q.body?.text; if (typeof text !== 'string' || !text.trim()) return r.status(400).json({ error: 'text is required' });
    const note = { id: randomUUID(), text }; notes.set(note.id, note); r.status(201).json(note);
  });
  app.get('/notes/:id', (q, r) => (notes.has(q.params.id) ? r.json(notes.get(q.params.id)) : r.status(404).json({ error: 'not found' })));
  app.use((e, q, r, next) => r.status(e.status ?? 500).json({ error: 'bad request' }));
  const server = await new Promise((ok, no) => { const s = app.listen(port, (e) => (e ? no(e) : ok(s))); });
  return { close: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections(); }) };
}
