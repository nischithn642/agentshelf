import http from 'node:http';
export async function start(port) { let n = 0; const s = http.createServer((q, r) => { r.statusCode = ++n > 5 ? 429 : 200; r.end('{}'); }); await new Promise((ok) => s.listen(port, ok)); return { close: async () => { s.closeAllConnections(); s.close(); } }; }
