import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';

function setting(name, fallback) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new TypeError(`${name} must be a positive safe integer`);
  }
  return number;
}

export async function start(port) {
  const maxPayload = setting('CHAT_MAX_MESSAGE_BYTES', 64 * 1024);
  const maxBuffered = setting('CHAT_MAX_BUFFERED_BYTES', 1024 * 1024);
  const heartbeatMs = setting('CHAT_HEARTBEAT_MS', 30_000);
  const shutdownMs = setting('CHAT_SHUTDOWN_TIMEOUT_MS', 1_000);
  const server = new WebSocketServer({
    port,
    host: process.env.CHAT_HOST || '0.0.0.0',
    maxPayload,
    perMessageDeflate: false,
  });
  let closing = false;
  let closePromise;
  const alive = new WeakSet();

  server.on('connection', (client) => {
    client.on('error', () => client.terminate());
    if (closing) {
      client.close(1001, 'Server shutting down');
      return;
    }
    alive.add(client);
    client.on('pong', () => alive.add(client));
    client.on('message', (data, isBinary) => {
      if (closing || isBinary) return;
      for (const peer of server.clients) {
        if (peer === client || peer.readyState !== WebSocket.OPEN) continue;
        if (peer.bufferedAmount + data.length > maxBuffered) {
          peer.terminate();
          continue;
        }
        peer.send(data, { binary: false }, (error) => {
          if (error) peer.terminate();
        });
      }
    });
  });

  await once(server, 'listening');

  const heartbeat = setInterval(() => {
    for (const client of server.clients) {
      if (!alive.has(client)) {
        client.terminate();
        continue;
      }
      alive.delete(client);
      if (client.readyState === WebSocket.OPEN) client.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  return {
    async close() {
      if (!closePromise) {
        closing = true;
        clearInterval(heartbeat);
        closePromise = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            for (const client of server.clients) client.terminate();
          }, shutdownMs);
          timeout.unref();
          server.close((error) => {
            clearTimeout(timeout);
            if (error) reject(error);
            else resolve();
          });
          for (const client of server.clients) {
            client.close(1001, 'Server shutting down');
          }
        });
      }
      await closePromise;
    },
  };
}
