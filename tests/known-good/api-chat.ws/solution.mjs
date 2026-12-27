import { WebSocketServer, WebSocket } from 'ws';
export async function start(port) {
  const wss = new WebSocketServer({ port }); await new Promise((ok) => wss.once('listening', ok));
  wss.on('connection', (me) => me.on('message', (d, binary) => { if (!binary) for (const c of wss.clients) if (c !== me && c.readyState === WebSocket.OPEN) c.send(d.toString()); }));
  return { close: () => new Promise((ok) => { for (const c of wss.clients) c.terminate(); wss.close(() => ok()); }) };
}
