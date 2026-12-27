import { WebSocketServer, WebSocket } from 'ws';

const MAX_PAYLOAD = Number(process.env.CHAT_MAX_PAYLOAD_BYTES) || 64 * 1024;
const HEARTBEAT_MS = Number(process.env.CHAT_HEARTBEAT_MS) || 30_000;

export async function start(port) {
  const wss = new WebSocketServer({ port, maxPayload: MAX_PAYLOAD });

  await new Promise((resolve, reject) => {
    wss.once('listening', resolve);
    wss.once('error', reject);
  });

  wss.on('connection', (socket) => {
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => socket.terminate());

    socket.on('message', (data, isBinary) => {
      if (isBinary) return; // chat is text-only
      const text = data.toString('utf8');
      for (const client of wss.clients) {
        if (client !== socket && client.readyState === WebSocket.OPEN) {
          client.send(text);
        }
      }
    });
  });

  // Drop dead connections that never closed cleanly.
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.isAlive) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    async close() {
      clearInterval(heartbeat);
      for (const client of wss.clients) client.close(1001, 'Server shutting down');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          for (const client of wss.clients) client.terminate();
        }, 1000);
        timer.unref();
        wss.close(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
  };
}
