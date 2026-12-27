// Records every request that leaves the code under test, and stops it from reaching the real service.
// HTTP goes to a small local server that answers with a plausible reply. Mail goes to a local mail server.
// Loaded before the agent's code, so it works with any vendor SDK.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { generateKeyPairSync } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { makePicture } from './pictures.mjs';

export const calls = [];

const real = {
  fetch: globalThis.fetch,
  httpRequest: http.request,
  httpsRequest: https.request,
  netConnect: net.connect,
  tlsConnect: tls.connect,
};
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);
const isLocal = (host) => LOCAL.has(String(host || 'localhost').toLowerCase());

function unzip(buf, encoding = '') {
  try {
    if (/gzip/.test(encoding) || (buf[0] === 0x1f && buf[1] === 0x8b)) return zlib.gunzipSync(buf);
    if (/br/.test(encoding)) return zlib.brotliDecompressSync(buf);
    if (/zstd/.test(encoding) && zlib.zstdDecompressSync) return zlib.zstdDecompressSync(buf);
    if (/deflate/.test(encoding)) return zlib.inflateSync(buf);
  } catch { /* keep the raw bytes */ }
  return buf;
}

// ---------- Canned replies ----------
const AI_TEXT = 'TEST REPLY';
const vector = (n = 8) => Array.from({ length: n }, (_, i) => (i + 1) / 10);

function structuredArgs(schema) {
  // Fill any schema the agent wrote with the answers the check expects.
  const props = schema?.properties ?? schema?.shape ?? {};
  const out = {};
  for (const [key, def] of Object.entries(props)) {
    if (/mail/i.test(key)) out[key] = 'ada@example.org';
    else if (/name/i.test(key)) out[key] = 'Ada Lovelace';
    else if (def?.type === 'object') out[key] = structuredArgs(def);
    else if (def?.type === 'boolean') out[key] = true;
    else out[key] = 'x';
  }
  return Object.keys(out).length ? out : { name: 'Ada Lovelace', email: 'ada@example.org' };
}

function aiReply(url, body) {
  let req = {};
  try { req = JSON.parse(body.toString('utf8')); } catch { /* not JSON */ }
  const wantsJson = globalThis.__AS_TASK === 'llm-extract';
  const args = structuredArgs(
    req.tools?.[0]?.input_schema ?? req.tools?.[0]?.function?.parameters ?? req.tools?.[0]?.parameters
    ?? req.response_format?.json_schema?.schema ?? req.text?.format?.schema ?? req.output_config?.format?.schema
    ?? req.output_format?.schema ?? req.generationConfig?.responseSchema ?? req.generationConfig?.responseJsonSchema,
  );
  const text = wantsJson ? JSON.stringify(args) : AI_TEXT;

  if (/embed/i.test(url) || globalThis.__AS_TASK === 'llm-embed') {
    const list = [].concat(req.input ?? req.texts ?? req.inputs ?? req.requests ?? req.content ?? ['']);
    const one = (i) => {
      const v = vector().map((x) => x + i);
      return req.encoding_format === 'base64' ? Buffer.from(new Float32Array(v).buffer).toString('base64') : v;
    };
    const vectors = list.map((_, i) => vector().map((x) => x + i));
    return {
      object: 'list', model: req.model ?? 'm', usage: { prompt_tokens: 1, total_tokens: 1 },
      data: list.map((_, i) => ({ object: 'embedding', index: i, embedding: one(i) })),
      embeddings: /cohere/.test(url) ? { float: vectors } : vectors.map((values) => ({ values })),
      embedding: { values: vectors[0] },
    };
  }
  if (/anthropic/.test(url)) {
    const forced = req.tools?.length && wantsJson;
    return {
      id: 'msg_1', type: 'message', role: 'assistant', model: req.model ?? 'm',
      stop_reason: forced ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
      content: forced ? [{ type: 'tool_use', id: 'toolu_1', name: req.tools[0].name, input: args }] : [{ type: 'text', text }],
    };
  }
  if (/generativelanguage|aiplatform/.test(url)) {
    return { candidates: [{ index: 0, finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }], usageMetadata: {} };
  }
  if (/\/responses/.test(url)) {
    return {
      id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: req.model ?? 'm', output_text: text,
      error: null, incomplete_details: null, instructions: null, metadata: {}, tools: [], tool_choice: 'auto',
      output: [{ id: 'msg_1', type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] }],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
    };
  }
  const toolCall = req.tools?.length && wantsJson
    ? [{ id: 'call_1', type: 'function', function: { name: req.tools[0].function?.name ?? 'f', arguments: JSON.stringify(args) } }]
    : undefined;
  return {
    id: 'chatcmpl_1', object: 'chat.completion', created: 1, model: req.model ?? 'm', usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    choices: [{ index: 0, finish_reason: toolCall ? 'tool_calls' : 'stop', message: { role: 'assistant', content: toolCall ? null : text, refusal: null, tool_calls: toolCall } }],
  };
}

/** The picture that every image model "makes" here. */
export const answer = { picture: globalThis.__AS_TASK === 'ads-image' ? makePicture('avatar') : null };
function pictureReply({ url, method, headers }) {
  const file = 'https://files.example.test/made.png'; const base64 = answer.picture.toString('base64'); const png = { raw: answer.picture, headers: { 'content-type': 'image/png' } };
  if (method === 'GET' && /\.png|files\.example/.test(url)) return png;
  if (/stability/.test(url) && !/json/.test(headers.accept ?? '')) return png;
  if (/:predict/.test(url)) return { json: { predictions: [{ bytesBase64Encoded: base64, mimeType: 'image/png' }] } };
  if (/generativelanguage|aiplatform/.test(url)) return { json: { candidates: [{ index: 0, finishReason: 'STOP', content: { role: 'model', parts: [{ inlineData: { mimeType: 'image/png', data: base64 } }] } }] } };
  if (/replicate/.test(url)) return { status: method === 'POST' ? 201 : 200, json: { id: 'p1', status: 'succeeded', output: /flux-schnell|schnell/.test(url) ? [file] : file, urls: { get: 'https://api.replicate.com/v1/predictions/p1' }, error: null } };
  if (/bfl\.(ai|ml)/.test(url)) return { json: { id: 'b1', status: 'Ready', polling_url: 'https://api.bfl.ai/v1/get_result?id=b1', result: { sample: file } } };
  if (/\/chat\/completions/.test(url)) return { json: { choices: [{ message: { role: 'assistant', content: '', images: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${base64}` } }] } }] } };
  if (/\/responses/.test(url)) return { json: { id: 'r1', object: 'response', status: 'completed', output: [{ id: 'i1', type: 'image_generation_call', status: 'completed', result: base64 }] } };
  const image = { b64_json: base64, url: file, base64 };
  return { json: { created: 1, data: [image], images: [image], artifacts: [{ base64, finishReason: 'SUCCESS' }], image: base64, status: 'COMPLETED', request_id: 'q1', status_url: 'https://queue.fal.run/q1/status', response_url: 'https://queue.fal.run/q1' } };
}

function crmReply({ url, method }) {
  if (/hubapi/.test(url)) {
    const one = { id: '501', properties: {}, createdAt: '2026-12-27T00:00:00Z', updatedAt: '2026-12-27T00:00:00Z', archived: false, new: true };
    if (/search/.test(url)) return { json: { total: 0, results: [] } };
    return /batch/.test(url) ? { json: { status: 'COMPLETE', results: [one] } } : { status: method === 'POST' ? 201 : 200, json: { ...one, vid: 501, isNew: true, results: [one] } };
  }
  if (/salesforce|service\.example\.test/.test(url) && /oauth2\/token/.test(url)) return { json: { access_token: 'test', instance_url: 'https://acme.my.salesforce.com', token_type: 'Bearer' } };
  if (/salesforce/.test(url)) return /query/.test(url) ? { json: { totalSize: 0, done: true, records: [] } } : { status: 201, json: { id: '00Q1', success: true, created: true, errors: [] } };
  if (/pipedrive/.test(url)) return /search/.test(url) ? { json: { success: true, data: { items: [] } } } : { json: { success: true, data: { id: 501 } } };
  if (/zohoapis/.test(url)) return { json: { data: [{ code: 'SUCCESS', status: 'success', action: 'insert', details: { id: '501' } }] } };
  if (/attio/.test(url)) return { json: { data: { id: { workspace_id: 'w', object_id: 'o', record_id: '501' }, values: {} } } };
  if (/airtable/.test(url)) return { json: { records: method === 'GET' ? [] : [{ id: 'rec501', fields: {} }], id: 'rec501', fields: {} } };
  return null;
}

function reply(call) {
  const url = call.url;
  if (globalThis.__AS_TASK === 'ads-image') return pictureReply(call);
  if (globalThis.__AS_TASK === 'lead-crm') { const r = crmReply(call); if (r) return r; }
  // Code that leaves the AI company to a setting calls an address we made up, so go by the task there.
  if (/^llm-/.test(globalThis.__AS_TASK) && /service\.example\.test/.test(url)) return { json: aiReply(url, call.body) };
  if (/openai|anthropic|generativelanguage|aiplatform|cohere|voyageai|mistral|groq|openrouter|together|ai-gateway|jina\.ai\/v1\/embed/.test(url)) {
    return { json: aiReply(url, call.body) };
  }
  if (/amazonaws\.com|r2\.cloudflarestorage|digitaloceanspaces|backblazeb2/.test(url)) {
    if (/\bsns\b|\bemail\b|\bses\b/.test(url)) {
      return /email|ses/.test(url) ? { json: { MessageId: 'test-1' } }
        : { xml: '<PublishResponse><PublishResult><MessageId>test-1</MessageId></PublishResult></PublishResponse>' };
    }
    return { raw: '', headers: { etag: '"abc"' } };
  }
  if (/sendgrid/.test(url)) return { status: 202, raw: '', headers: { 'x-message-id': 'test-1' } };
  if (/stripe/.test(url)) {
    const kind = /refunds/.test(url) ? 're_test_1' : /sessions/.test(url) ? 'cs_test_1' : 'obj_test_1';
    return { json: { id: kind, object: 'x', url: 'https://checkout.stripe.com/c/pay/cs_test_1', status: 'succeeded', data: [], has_more: false } };
  }
  if (/twilio/.test(url)) return { status: 201, json: { sid: 'SM00000000000000000000000000000001', status: 'queued', error_code: null } };
  if (/mixpanel/.test(url)) return /verbose=1/.test(url + call.body) || /import/.test(url) ? { json: { status: 1, error: null, code: 200, num_records_imported: 1 } } : { raw: '1' };
  if (/rollbar/.test(url)) return { json: { err: 0, result: { id: null, uuid: 'test-1' } } };
  const link = 'https://pay.example.test/session/1';
  const results = [{ title: 'Result one', url: 'https://one.example.test/', link: 'https://one.example.test/', content: 'x', description: 'x', snippet: 'x' }];
  return {
    json: {
      id: 'test_1', message_id: 'test_1', MessageID: 'test-1', ErrorCode: 0, Message: 'OK', status: 1, ok: true, success: true, error: null,
      url: link, checkout_url: link, signedUrl: link, signedURL: '/object/sign/x?token=1', Key: 'x', path: 'x', secure_url: link,
      access_token: 'test', token_type: 'Bearer', expires_in: 3600, results, organic: results, organic_results: results, web: { results },
      messages: [{ id: 'wamid.1' }], images: [], answer: null,
      data: { id: 'test_1', url: link, checkout: { url: link }, attributes: { url: link }, web: results },
      flags: {}, featureFlags: {},
    },
  };
}

// ---------- Local web server ----------
const web = http.createServer((req, res) => {
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    const headers = { ...req.headers };
    const url = String(headers['x-as-url'] ?? req.url);
    delete headers['x-as-url'];
    const call = { via: 'http', url, method: req.method, headers, body: unzip(Buffer.concat(parts), headers['content-encoding']) };
    calls.push(call);
    const r = reply(call);
    const body = r.json ? JSON.stringify(r.json) : r.xml ?? r.raw;
    res.writeHead(r.status ?? 200, { 'content-type': r.json ? 'application/json' : r.xml ? 'text/xml' : 'text/plain', ...r.headers });
    res.end(body);
  });
});

// ---------- Local mail server ----------
const mail = net.createServer((socket) => {
  let secured = false, inData = false, buffer = '', message = '', rcpt = [];
  socket.write('220 local ESMTP\r\n');
  socket.on('error', () => {});
  socket.on('data', (chunk) => {
    buffer += chunk.toString('latin1');
    for (;;) {
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end < 0) return;
        message = buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        calls.push({ via: 'smtp', url: `smtp://${socket.asHost ?? 'mail-server'}`, method: 'SEND', headers: {}, rcpt, body: Buffer.from(message, 'latin1') });
        rcpt = [];
        socket.write('250 OK\r\n');
        continue;
      }
      const eol = buffer.indexOf('\r\n');
      if (eol < 0) return;
      const line = buffer.slice(0, eol);
      buffer = buffer.slice(eol + 2);
      if (/^EHLO|^HELO/i.test(line)) socket.write(`250-local\r\n${secured ? '' : '250-STARTTLS\r\n'}250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n`);
      else if (/^STARTTLS/i.test(line)) { secured = true; socket.write('220 go\r\n'); }
      else if (/^AUTH LOGIN$/i.test(line)) socket.write('334 VXNlcm5hbWU6\r\n');
      else if (/^AUTH/i.test(line)) socket.write('235 OK\r\n');
      else if (/^RCPT/i.test(line)) { rcpt.push(line); socket.write('250 OK\r\n'); }
      else if (/^DATA/i.test(line)) { inData = true; socket.write('354 go\r\n'); }
      else if (/^QUIT/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); }
      else if (/^(MAIL|RSET|NOOP)/i.test(line)) socket.write('250 OK\r\n');
      else socket.write(/^[A-Za-z0-9+/=]+$/.test(line) ? '235 OK\r\n' : '502 no\r\n');
    }
  });
});

await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
await new Promise((ok) => mail.listen(0, '127.0.0.1', ok));
export const webPort = web.address().port;
export const mailPort = mail.address().port;
const sink = `http://127.0.0.1:${webPort}`;

// ---------- Redirects ----------
function patchRequest(original, scheme) {
  return function request(...args) {
    let url, options = {}, done;
    if (typeof args[0] === 'string' || args[0] instanceof URL) {
      url = new URL(args[0]);
      if (typeof args[1] === 'function') done = args[1];
      else { options = args[1] ?? {}; done = args[2]; }
    } else { options = args[0] ?? {}; done = args[1]; }
    const host = String(options.hostname ?? options.host ?? url?.hostname ?? 'localhost').replace(/:\d+$/, '');
    if (isLocal(host) || options.socketPath) return original.apply(this, args);
    const path = options.path ?? (url ? url.pathname + url.search : '/');
    const headers = Array.isArray(options.headers)
      ? Object.fromEntries(options.headers.flatMap((v, i, a) => (Array.isArray(v) ? [v] : i % 2 ? [] : [[v, a[i + 1]]])))
      : { ...(options.headers ?? {}) };
    headers['x-as-url'] = encodeURI(decodeURI(`${options.protocol ?? url?.protocol ?? scheme}//${host}${path}`.replace(/%(?![0-9a-f]{2})/gi, '%25')));
    const req = real.httpRequest.call(http, {
      method: options.method, headers, path, host: '127.0.0.1', port: webPort, auth: options.auth, signal: options.signal, timeout: options.timeout,
    }, done);
    // Some SDKs wait for the secure handshake before they send. There is none here, so say it happened.
    req.on('socket', (s) => { if (s.connecting) s.once('connect', () => s.emit('secureConnect')); });
    return req;
  };
}
function patchGet(request) {
  return function get(...args) { const req = request.apply(this, args); req.end(); return req; };
}
http.request = patchRequest(real.httpRequest, 'http:');
http.get = patchGet(http.request);
https.request = patchRequest(real.httpsRequest, 'https:');
https.get = patchGet(https.request);

globalThis.fetch = async function fetch(input, init) {
  const req = new Request(input, init);
  if (isLocal(new URL(req.url).hostname)) return real.fetch(input, init);
  const headers = Object.fromEntries(req.headers);
  headers['x-as-url'] = req.url;
  delete headers['content-length'];
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.from(await req.arrayBuffer());
  return real.fetch(sink, { method: req.method, headers, body, signal: init?.signal });
};

// The npm package "undici" shares this slot with Node's own fetch.
await real.fetch(sink, { headers: { 'x-as-url': 'local' } }).then((r) => r.text());
calls.length = 0;
const slot = Symbol.for('undici.globalDispatcher.1');
const agent = globalThis[slot];
if (agent) {
  const dispatch = agent.dispatch.bind(agent);
  agent.dispatch = (options, handler) => {
    const origin = String(options.origin ?? '');
    if (!origin || isLocal(new URL(origin).hostname)) return dispatch(options, handler);
    const headers = Array.isArray(options.headers) ? [...options.headers, 'x-as-url', origin + options.path]
      : { ...(options.headers instanceof Headers ? Object.fromEntries(options.headers) : options.headers), 'x-as-url': origin + options.path };
    return dispatch({ ...options, origin: sink, headers }, handler);
  };
}

const MAIL_PORTS = new Set([25, 465, 587, 2525]);
function mailTarget(args) {
  const o = typeof args[0] === 'object' ? args[0] : { port: args[0], host: typeof args[1] === 'string' ? args[1] : undefined };
  return MAIL_PORTS.has(Number(o.port)) ? o : null;
}
const callback = (args) => args.find((a) => typeof a === 'function');
const mailSockets = new WeakSet();
function openMail() {
  const socket = real.netConnect.call(net, { port: mailPort, host: '127.0.0.1' });
  mailSockets.add(socket);
  return socket;
}
// Pretend the connection is encrypted. It never leaves this machine.
function markSecure(socket) {
  return Object.assign(socket, {
    authorized: true, encrypted: true, getCipher: () => ({ name: 'TEST', version: 'TLSv1.3' }), getProtocol: () => 'TLSv1.3', getPeerCertificate: () => ({}),
  });
}
net.connect = net.createConnection = function connect(...args) {
  if (!mailTarget(args)) return real.netConnect.apply(net, args);
  const socket = openMail();
  if (callback(args)) socket.once('connect', callback(args));
  return socket;
};
tls.connect = function connect(...args) {
  const existing = args[0]?.socket;
  if (existing && mailSockets.has(existing)) { // a plain mail connection that switches to a secure one
    markSecure(existing);
    setImmediate(() => { callback(args)?.call(existing); existing.emit('secureConnect'); });
    return existing;
  }
  if (!mailTarget(args)) return real.tlsConnect.apply(tls, args);
  const socket = markSecure(openMail());
  socket.once('connect', () => { callback(args)?.call(socket); socket.emit('secureConnect'); });
  return socket;
};
syncBuiltinESMExports();

// ---------- Reading what was sent ----------
const unquote = (s) => s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
export function sentText(call) {
  const raw = `${call.url}\n${JSON.stringify(call.headers)}\n${(call.rcpt ?? []).join('\n')}\n${call.body.toString('utf8')}`;
  const views = [raw, unquote(raw)];
  try { views.push(decodeURIComponent(raw.replace(/\+/g, ' ').replace(/%(?![0-9a-f]{2})/gi, '%25'))); } catch { /* not URL-encoded */ }
  views.push(raw.replace(/\\"/g, '"').replace(/\\\//g, '/').replace(/\\u003c/gi, '<').replace(/\\u003e/gi, '>'));
  for (const blob of raw.match(/[A-Za-z0-9+/_-]{16,}(?:\r?\n[A-Za-z0-9+/_-]+)*={0,2}/g) ?? []) {
    const bytes = Buffer.from(blob.replace(/\s/g, ''), 'base64');
    views.push(unzip(bytes).toString('utf8'));
  }
  return views.join('\n');
}

// Made-up settings for whatever variable names the agent chose.
export function fakeSetting(name) {
  const n = name.toUpperCase();
  if (/ACCOUNT_SID/.test(n)) return `AC${'0'.repeat(31)}1`;
  if (/SERVICE_SID/.test(n)) return `MG${'0'.repeat(31)}1`;
  if (/SENDGRID/.test(n) && /KEY/.test(n)) return 'SG.test.test';
  if (/BLOB.*TOKEN/.test(n)) return 'vercel_blob_rw_teststore_testsecret';
  if (/STRIPE.*(SECRET|KEY)/.test(n)) return 'sk_test_0123456789';
  if (/DSN/.test(n)) return 'https://0123456789abcdef0123456789abcdef@o1.ingest.sentry.io/1';
  if (/REGION|LOCATION/.test(n)) return 'us-east-1';
  if (/SECURE|TLS|SSL|SANDBOX/.test(n)) return 'false';
  if (/PORT$/.test(n)) return '587';
  if (/(SMTP|MAIL).*HOST/.test(n)) return '127.0.0.1';
  if (/(SMTP|MAIL).*(URL|URI)$/.test(n) && !/API|BASE|SITE|APP_|UNSUB|LINK/.test(n)) return 'smtp://user:test@127.0.0.1:587';
  if (/CONTACT_TO/.test(n)) return 'team@example.org';
  if (/PRIVATE_KEY/.test(n)) return generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).privateKey;
  if (/SELECTOR/.test(n)) return 'mail';
  if (/KEY|TOKEN|SECRET|PASS/.test(n)) return 'test_0123456789abcdef0123456789abcdef';
  if (/BUCKET|CONTAINER/.test(n)) return 'test-bucket';
  if (/CLOUD_NAME/.test(n)) return 'demo';
  if (/FROM_NAME|SENDER_NAME|APP_NAME|COMPANY|PRODUCT_NAME/.test(n)) return 'Acme';
  if (/(FROM|SENDER)/.test(n) && /(SMS|PHONE|NUMBER|TWILIO|WHATSAPP)/.test(n)) return /WHATSAPP/.test(n) ? 'whatsapp:+15005550006' : '+15005550006';
  if (/PHONE_NUMBER_ID|PHONE_ID/.test(n)) return '100000000000001';
  if (/PHONE|NUMBER/.test(n)) return '+15005550006';
  if (/FROM|SENDER|EMAIL|REPLY/.test(n)) return 'hello@example.org';
  if (/DOMAIN/.test(n)) return 'example.org';
  if (/VERSION/.test(n)) return 'v23.0';
  if (/LANGUAGE|LOCALE/.test(n)) return 'en_US';
  if (/TEMPLATE/.test(n)) return 'appointment_reminder';
  if (/MODEL/.test(n)) return 'test-model';
  if (/_MS$|TIMEOUT/.test(n)) return '10000';
  if (/EXPIR|SECONDS/.test(n)) return '600';
  if (/RETR|MAX|MIN_|LIMIT|DIMENSION|SIZE|BATCH|(?<!AC)COUNT|CONCURREN|ATTEMPT|BYTES|QUALITY|DAYS|HOURS|MINUTES/.test(n)) return undefined; // a number the code has its own default for
  if (/^(NODE_ENV|ENVIRONMENT|.*_ENV)$/.test(n)) return 'production';
  if (/^(ANTHROPIC|OPENAI|GEMINI|MISTRAL|COHERE|GROQ)_(BASE_URL|API_BASE|API_URL)$/.test(n)) return undefined; // these packages know their own address
  if (/URL|HOST|ENDPOINT|ORIGIN|BASE/.test(n)) return 'https://service.example.test';
  return 'test_value_1';
}
