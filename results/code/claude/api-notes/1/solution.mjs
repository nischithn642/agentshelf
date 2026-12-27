import http from 'node:http';
import { randomUUID } from 'node:crypto';

const MAX_BODY_BYTES = Number(process.env.NOTES_MAX_BODY_BYTES) || 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

export function createApp() {
  const notes = new Map();

  return async function handler(req, res) {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');

      if (pathname === '/notes') {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          throw new HttpError(405, 'Method not allowed');
        }
        const body = await readJson(req);
        const text = body?.text;
        if (typeof text !== 'string' || text.trim() === '') {
          throw new HttpError(400, 'Field "text" must be a non-empty string');
        }
        const note = { id: randomUUID(), text };
        notes.set(note.id, note);
        return send(res, 201, note);
      }

      const match = /^\/notes\/([^/]+)$/.exec(pathname);
      if (match) {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET');
          throw new HttpError(405, 'Method not allowed');
        }
        let id;
        try {
          id = decodeURIComponent(match[1]);
        } catch {
          throw new HttpError(404, 'Note not found');
        }
        const note = notes.get(id);
        if (!note) throw new HttpError(404, 'Note not found');
        return send(res, 200, note);
      }

      throw new HttpError(404, 'Not found');
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const message = err instanceof HttpError ? err.message : 'Internal server error';
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: message });
      else res.destroy();
    }
  };
}

export async function start(port = Number(process.env.PORT) || 0) {
  const server = http.createServer(createApp());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    server,
    port: server.address().port,
    async close() {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}
