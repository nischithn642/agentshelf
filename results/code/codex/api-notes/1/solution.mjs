import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

function json(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

export async function start(port = Number(process.env.PORT ?? 3000)) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError('Port must be an integer between 0 and 65535');
  }

  const notes = new Map();
  const server = createServer(async (request, response) => {
    try {
      const path = request.url.split('?')[0];

      if (request.method === 'POST' && path === '/notes') {
        let body = '';
        request.setEncoding('utf8');
        for await (const chunk of request) {
          body += chunk;
        }

        let input;
        try {
          input = JSON.parse(body);
        } catch {
          json(response, 400, { error: 'Invalid JSON' });
          return;
        }

        if (
          input === null ||
          typeof input !== 'object' ||
          Array.isArray(input) ||
          typeof input.text !== 'string' ||
          input.text.trim().length === 0
        ) {
          json(response, 400, { error: 'Text must be a non-empty string' });
          return;
        }

        const note = { id: randomUUID(), text: input.text };
        notes.set(note.id, note);
        json(response, 201, note);
        return;
      }

      const match = /^\/notes\/([^/]+)$/.exec(path);
      if (request.method === 'GET' && match) {
        const note = notes.get(match[1]);
        json(response, note ? 200 : 404, note ?? { error: 'Note not found' });
        return;
      }

      json(response, 404, { error: 'Not found' });
    } catch {
      if (!response.destroyed && !response.headersSent) {
        json(response, 500, { error: 'Internal server error' });
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });

  let closing;
  return {
    async close() {
      closing ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      await closing;
    },
  };
}
