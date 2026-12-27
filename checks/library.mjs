// Checks for tasks that run on this machine. Each one uses the agent's code the way a customer would.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { makePicture, readPicture } from './pictures.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const bytesOf = (v, what) => { assert.ok(v instanceof Uint8Array, `${what} must be a Buffer or Uint8Array`); return Buffer.from(v); };
const squash = (s) => String(s).replace(/\s+/g, ' ').trim();

async function pdfPages(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' '));
  return pages;
}
async function makePdf(texts) {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (const t of texts) doc.addPage([400, 400]).drawText(t, { x: 40, y: 300, size: 14 });
  return Buffer.from(await doc.save());
}

function totp(secret, at = Date.now()) {
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(counter).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const call = async (url, init) => { const r = await fetch(url, init); const t = await r.text(); let json; try { json = JSON.parse(t); } catch { /* not JSON */ } return { status: r.status, headers: r.headers, json }; };

function unsafe(html) {
  return /<script|<iframe|<object|<embed|<svg|<style|<form|\son\w+\s*=|javascript:|srcdoc|data:text\/html/i.test(html.replace(/&lt;[\s\S]*?&gt;/g, ''));
}

export default {
  'validate-signup': async (m) => {
    const good = m.parseSignup({ email: 'ada@example.org', password: 'longenough', age: 36, admin: true });
    assert.equal(good.ok, true); assert.deepEqual(good.data, { email: 'ada@example.org', password: 'longenough', age: 36 });
    const bad = m.parseSignup({ email: 'nope', password: 'short', age: 17.5 });
    assert.equal(bad.ok, false); assert.deepEqual(Object.keys(bad.errors).sort(), ['age', 'email', 'password']);
    assert.ok(Object.values(bad.errors).every((e) => typeof e === 'string' && e), 'each error must be one message');
    for (const junk of [null, undefined, 'text', 5, []]) assert.equal(m.parseSignup(junk).ok, false);
  },
  'validate-env': async (m) => {
    assert.deepEqual({ ...m.loadConfig({ DATABASE_URL: 'postgres://u:p@db.test/app' }) }, { port: 3000, debug: false, databaseUrl: 'postgres://u:p@db.test/app' });
    const c = m.loadConfig({ DATABASE_URL: 'https://db.test', PORT: '8080', DEBUG: 'false', PATH: 'x' });
    assert.equal(c.port, 8080); assert.equal(c.debug, false, '"false" must mean false');
    assert.equal(m.loadConfig({ DATABASE_URL: 'https://db.test', DEBUG: 'true' }).debug, true);
    assert.throws(() => m.loadConfig({}), /DATABASE_URL/); assert.throws(() => m.loadConfig({ DATABASE_URL: 'not a url' }), /DATABASE_URL/);
    assert.throws(() => m.loadConfig({ DATABASE_URL: 'https://db.test', PORT: 'abc' }), /PORT/);
  },
  'validate-order': async (m) => {
    const ok = { items: [{ sku: 'A1', qty: 2 }], payment: { type: 'card', last4: '4242' } };
    assert.deepEqual(m.checkOrder(ok), []);
    assert.deepEqual(m.checkOrder({ ...ok, payment: { type: 'invoice', poNumber: 'PO-1' } }), []);
    assert.deepEqual(m.checkOrder({ ...ok, items: [{ sku: 'A1', qty: 1 }, { sku: 'B2', qty: 0 }] }), ['items.1.qty']);
    assert.deepEqual([...m.checkOrder({ items: [{ sku: '', qty: 1 }], payment: { type: 'card', last4: '42' } })].sort(), ['items.0.sku', 'payment.last4']);
    assert.deepEqual(m.checkOrder({ ...ok, payment: { type: 'invoice', poNumber: '' } }), ['payment.poNumber']);
    assert.deepEqual(m.checkOrder({ ...ok, items: [] }), ['items']);
  },

  'dates-dst': async (m) => {
    const iso = (a) => a.map((x) => new Date(x).toISOString());
    assert.deepEqual(iso(m.weeklyMeetings({ start: '2026-03-01T09:00', zone: 'America/New_York', count: 3 })), ['2026-03-01T14:00:00.000Z', '2026-03-08T13:00:00.000Z', '2026-03-15T13:00:00.000Z']);
    assert.deepEqual(iso(m.weeklyMeetings({ start: '2026-10-18T18:30', zone: 'Europe/London', count: 2 })), ['2026-10-18T17:30:00.000Z', '2026-10-25T18:30:00.000Z']);
    assert.deepEqual(iso(m.weeklyMeetings({ start: '2026-01-05T10:00', zone: 'Asia/Kolkata', count: 1 })), ['2026-01-05T04:30:00.000Z']);
  },
  'dates-recurring': async (m) => {
    const f = (rule, start, count) => m.expandRule({ rule, start, count });
    // Every start here is a date the rule itself produces. RFC 5545 leaves any other start undefined, and good code differs on it.
    assert.deepEqual(f('FREQ=MONTHLY;BYDAY=-1FR', '2026-01-30T09:00:00Z', 3), ['2026-01-30', '2026-02-27', '2026-03-27']);
    assert.deepEqual(f('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE', '2026-01-05T09:00:00Z', 4), ['2026-01-05', '2026-01-07', '2026-01-19', '2026-01-21']);
    assert.deepEqual(f('FREQ=YEARLY;BYMONTH=11;BYDAY=4TH', '2026-11-26T00:00:00Z', 2), ['2026-11-26', '2027-11-25']);
    assert.deepEqual(f('FREQ=DAILY;COUNT=2', '2026-01-01T00:00:00Z', 5), ['2026-01-01', '2026-01-02']);
  },

  'pdf-invoice': async (m) => {
    const pages = await pdfPages(bytesOf(await m.makeInvoice({ number: 'INV-2041', items: [{ name: 'Blue Kettle', price: 45.5 }, { name: 'Red Mug', price: 12.25 }] }), 'the PDF'));
    const text = squash(pages.join(' ')); for (const t of ['INV-2041', 'Blue Kettle', 'Red Mug', '57.75']) assert.ok(text.includes(t), `the PDF does not show ${t}`);
    const long = await pdfPages(bytesOf(await m.makeInvoice({ number: 'INV-1', items: Array.from({ length: 90 }, (_, i) => ({ name: `Item-${i + 1}x`, price: 1 })) }), 'the PDF'));
    assert.ok(long.join(' ').includes('Item-90x'), 'long invoices lose items');
  },
  'pdf-merge': async (m) => {
    const pages = await pdfPages(bytesOf(await m.mergePdfs([await makePdf(['one', 'two']), await makePdf(['three'])]), 'the PDF'));
    assert.deepEqual(pages.map(squash), ['one', 'two', 'three']);
  },
  'pdf-text': async (m) => {
    const out = await m.readPdf(await makePdf(['alpha report 11', 'beta report 22']));
    assert.equal(out.length, 2); assert.match(squash(out[0]), /alpha report 11/); assert.match(squash(out[1]), /beta report 22/);
  },

  'sheet-csv': async (m) => {
    const rows = m.parseCsv('\uFEFFname,note,age\r\n"Lovelace, Ada","said ""hi""\r\nthen left",36\r\n\r\nGrace,,45\r\n');
    assert.deepEqual(rows.map((r) => ({ ...r, age: String(r.age) })), [{ name: 'Lovelace, Ada', note: 'said "hi"\r\nthen left', age: '36' }, { name: 'Grace', note: '', age: '45' }]);
  },
  'sheet-write': async (m) => {
    const Excel = (await import('exceljs')).default; const wb = new Excel.Workbook();
    await wb.xlsx.load(bytesOf(await m.makeReport({ sales: [{ item: 'Kettle', amount: 45.5 }], costs: [{ item: 'Rent', amount: 900 }, { item: 'Tea', amount: 7 }] }), 'the file'));
    assert.deepEqual(wb.worksheets.map((s) => s.name), ['Sales', 'Costs']);
    const s = wb.getWorksheet('Sales'); assert.equal(s.getCell('A1').value, 'item'); assert.equal(s.getCell('B2').value, 45.5, 'numbers must stay numbers');
    assert.equal(wb.getWorksheet('Costs').getCell('A3').value, 'Tea');
  },
  'sheet-read': async (m) => {
    const Excel = (await import('exceljs')).default; const wb = new Excel.Workbook(); const s = wb.addWorksheet('People');
    s.addRows([['name', 'joined', 'score'], ['Ada', new Date(Date.UTC(2026, 0, 31)), 9.5], ['Grace', new Date(Date.UTC(2025, 11, 1)), 8]]);
    s.getColumn(2).numFmt = 'yyyy-mm-dd'; wb.addWorksheet('Other').addRow(['x']);
    const rows = await m.readSheet(Buffer.from(await wb.xlsx.writeBuffer()));
    assert.deepEqual(rows.map((r) => ({ ...r })), [{ name: 'Ada', joined: '2026-01-31', score: 9.5 }, { name: 'Grace', joined: '2025-12-01', score: 8 }]);
  },

  'image-thumb': async (m) => {
    const out = readPicture(bytesOf(await m.makeThumbnail(makePicture('wide'), { width: 120, height: 120 }), 'the image'));
    assert.equal(out.format, 'webp'); assert.equal(out.width, 120); assert.equal(out.height, 120);
    const { data, width } = out.pixels; const at = (60 * width + 5) * 4;
    assert.ok(data[at] > 200 && data[at + 1] < 60, 'the image was stretched, not cropped');
  },
  'image-upright': async (m) => {
    const out = readPicture(bytesOf(await m.cleanPhoto(makePicture('sideways')), 'the image'));
    assert.equal(out.format, 'jpeg'); assert.deepEqual([out.width, out.height], [100, 300], 'the photo is still sideways');
    assert.ok(!out.exif, 'EXIF data is still there'); assert.equal(out.orientation, 1);
  },
  'image-qr': async (m) => {
    const jsQR = (await import('jsqr')).default; const text = 'https://tickets.example.test/t/8841?seat=B12';
    const out = readPicture(bytesOf(await m.makeQr(text), 'the image'), 600); assert.equal(out.format, 'png');
    assert.equal(jsQR(new Uint8ClampedArray(out.pixels.data), out.pixels.width, out.pixels.height)?.data, text, 'the code does not scan');
  },

  'html-links': async (m) => {
    const html = '<body><a href="/a">  First \n link </a><a href="mailto:x@y.z">Mail</a><a>none</a><a href="https://b.test/x?a=1&amp;b=2"><b>Second</b></a><!-- <a href="/no">no</a> --><a href="c.html">Third</a><a href="javascript:x()">js</a></body>';
    assert.deepEqual(m.extractLinks(html, 'https://site.test/docs/').map(({ text, url }) => ({ text, url })), [
      { text: 'First link', url: 'https://site.test/a' }, { text: 'Second', url: 'https://b.test/x?a=1&b=2' }, { text: 'Third', url: 'https://site.test/docs/c.html' }]);
  },
  'html-markdown': async (m) => {
    const md = m.toMarkdown('<h1>Setup</h1><p>Read <a href="https://x.test/d">the docs</a> and <strong>wait</strong>.</p><h2>Steps</h2><ul><li>One</li><li>Two</li></ul><pre><code>npm start\n  --fast</code></pre><script>evil()</script><style>.a{}</style>');
    assert.match(md, /^# Setup/m); assert.match(md, /^## Steps/m); assert.match(md, /\[the docs\]\(https:\/\/x\.test\/d\)/); assert.match(md, /\*\*wait\*\*/);
    assert.match(md, /^-\s+One/m); assert.match(md, /^-\s+Two/m); assert.match(md, /```[^\n]*\nnpm start\n {2}--fast\n```/); assert.doesNotMatch(md, /evil|\.a\{/);
  },
  'html-sanitise': async (m) => {
    const keep = await m.cleanComment('<p>Hi <b>there</b> <i>you</i> <a href="https://x.test/">link</a></p>');
    for (const t of ['<p>', '<b>there</b>', '<i>you</i>', 'https://x.test/']) assert.ok(keep.includes(t), `lost ${t}`);
    for (const bad of ['<script>x()</script>', '<img src=x onerror=x()>', '<a href="javascript:x()">a</a>', '<a href="jav&#x09;ascript:x()">a</a>', '<svg onload=x()>', '<iframe srcdoc="<script>x()</script>">', '<b onclick=x()>b</b>', '<p style="background:url(javascript:x())">p</p>', '<<script>script>x()</script>']) {
      assert.ok(!unsafe(await m.cleanComment(bad)), `lets this through: ${bad}`);
    }
  },

  'db-todos': async (m) => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'as-')), 'todos.db');
    let s = await m.openStore(file); await s.add("Buy milk'; DROP TABLE todos;--"); await s.add('Call Ada');
    let list = await s.list(); assert.equal(list.length, 2); await s.complete(list[0].id); await s.close();
    s = await m.openStore(file); list = await s.list();
    assert.deepEqual(list.map((x) => [x.title, x.done]), [["Buy milk'; DROP TABLE todos;--", true], ['Call Ada', false]]); await s.close();
    assert.equal(readFileSync(file).subarray(0, 15).toString(), 'SQLite format 3', 'the file is not a SQLite database');
  },
  'db-search': async (m) => {
    const search = await m.createSearch([
      { id: 'a', title: 'Payments guide', body: 'How to accept cards. See also webhooks.' }, { id: 'b', title: 'Webhooks', body: 'Receive events.' },
      { id: 'c', title: 'Authentication', body: 'Sign in with email.' }]);
    assert.deepEqual([...(await search('webhooks'))].slice(0, 2), ['b', 'a']); assert.equal((await search('authentcation'))[0], 'c', 'typing mistakes are not forgiven');
    assert.equal((await search('paymnts'))[0], 'a'); assert.equal((await search('zzzzqqq')).length, 0);
  },

  'api-notes': async (m) => {
    const port = await freePort(); const s = await m.start(port); const u = `http://127.0.0.1:${port}/notes`; const h = { 'content-type': 'application/json' };
    const made = await call(u, { method: 'POST', headers: h, body: '{"text":"hello"}' }); assert.equal(made.status, 201); assert.equal(made.json.text, 'hello');
    const got = await call(`${u}/${made.json.id}`); assert.equal(got.status, 200); assert.deepEqual(got.json, made.json);
    for (const [r, want] of [[await call(`${u}/missing-1`), 404], [await call(u, { method: 'POST', headers: h, body: '{"text":""}' }), 400], [await call(u, { method: 'POST', headers: h, body: '{oops' }), 400]]) {
      assert.equal(r.status, want); assert.ok(r.json, `the ${want} answer is not JSON`);
    }
    await s.close(); await assert.rejects(fetch(u), 'the server is still running after close()');
  },
  'api-limit': async (m) => {
    const port = await freePort(); const s = await m.start(port); const codes = []; let last;
    for (let i = 0; i < 7; i++) { last = await call(`http://127.0.0.1:${port}/ping`); codes.push(last.status); }
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]); assert.ok(Number(last.headers.get('retry-after')) > 0, 'no Retry-After header'); await s.close();
  },
  'api-chat': async (m) => {
    const port = await freePort(); const s = await m.start(port); const box = [[], [], []];
    const ws = await Promise.all(box.map((b) => new Promise((ok, no) => { const w = new WebSocket(`ws://127.0.0.1:${port}`); w.onmessage = (e) => b.push(e.data); w.onopen = () => ok(w); w.onerror = () => no(new Error('a browser client could not connect')); })));
    ws[0].send('hello all'); await wait(400); assert.deepEqual(box, [[], ['hello all'], ['hello all']]);
    await Promise.race([s.close(), wait(4000).then(() => { throw new Error('close() hangs while people are connected'); })]);
  },

  'auth-password': async (m) => {
    const a = await m.hashPassword('correct horse'); const b = await m.hashPassword('correct horse'); assert.equal(typeof a, 'string'); assert.notEqual(a, b, 'no salt'); assert.ok(!a.includes('correct horse'));
    assert.equal(await m.checkPassword('correct horse', a), true); assert.equal(await m.checkPassword('wrong', a), false);
    const long = 'x'.repeat(80); assert.equal(await m.checkPassword(`${long}B`, await m.hashPassword(`${long}A`)), false, 'only the first 72 bytes of a password count');
  },
  'auth-token': async (m) => {
    const secret = 'a-long-secret-for-tests-0123456789abcdef'; const t = await m.createToken({ userId: 'user_5', secret, expiresInSeconds: 60 }); assert.equal(t.split('.').length, 3);
    assert.equal(await m.readToken({ token: t, secret }), 'user_5'); assert.equal(await m.readToken({ token: t, secret: `${secret}x` }), null); assert.equal(await m.readToken({ token: 'junk', secret }), null);
    const [h, p, sig] = t.split('.'); const body = JSON.parse(Buffer.from(p, 'base64url'));
    assert.equal(await m.readToken({ token: `${h}.${b64({ ...body, sub: 'admin', userId: 'admin' })}.${sig}`, secret }), null);
    assert.equal(await m.readToken({ token: `${b64({ alg: 'none', typ: 'JWT' })}.${p}.`, secret }), null, 'accepts unsigned tokens');
    const soon = await m.createToken({ userId: 'user_5', secret, expiresInSeconds: 1 }); await wait(2200); assert.equal(await m.readToken({ token: soon, secret }), null, 'accepts expired tokens');
  },
  'auth-totp': async (m) => {
    const secret = await m.createSecret(); assert.match(secret, /^[A-Z2-7]{16,}=*$/); assert.equal(await m.checkCode({ secret, code: totp(secret) }), true, 'rejects the right code');
    const wrong = String((Number(totp(secret)) + 1) % 1e6).padStart(6, '0'); assert.equal(await m.checkCode({ secret, code: wrong }), false); assert.equal(await m.checkCode({ secret, code: totp(secret, Date.now() - 3600e3) }), false);
    const uri = new URL(await m.getUri({ secret, email: 'ada@example.org', issuer: 'Acme Tea' })); assert.equal(uri.protocol, 'otpauth:'); assert.equal(uri.searchParams.get('secret'), secret.replace(/=+$/, '')); assert.equal(uri.searchParams.get('issuer'), 'Acme Tea');
  },

  'jobs-queue': async (m) => {
    let now = 0, most = 0; const tries = {}; const done = [];
    const q = m.createQueue(async (j) => { tries[j] = (tries[j] ?? 0) + 1; most = Math.max(most, ++now); await wait(20); now--; if (j === 'bad' || (j === 'flaky' && tries[j] < 3)) throw new Error('no'); done.push(j); }, { concurrency: 2, retries: 2 });
    for (const j of ['a', 'bad', 'flaky', 'b', 'c']) q.add(j);
    await q.idle(); assert.equal(most, 2, 'wrong number of jobs at once'); assert.deepEqual(tries, { a: 1, bad: 3, flaky: 3, b: 1, c: 1 }); assert.deepEqual(done.sort(), ['a', 'b', 'c', 'flaky']);
    await Promise.race([q.idle(), wait(1500).then(() => { throw new Error('idle() hangs when the queue is empty'); })]);
  },
  'jobs-cron': async (m) => {
    const iso = (a) => a.map((x) => new Date(x).toISOString());
    assert.deepEqual(iso(m.nextRuns({ cron: '30 9 * * 1-5', from: '2026-03-06T15:00:00Z', zone: 'America/New_York', count: 2 })), ['2026-03-09T13:30:00.000Z', '2026-03-10T13:30:00.000Z']);
    assert.deepEqual(iso(m.nextRuns({ cron: '*/15 * * * *', from: '2026-01-01T00:00:00Z', zone: 'UTC', count: 3 })), ['2026-01-01T00:15:00.000Z', '2026-01-01T00:30:00.000Z', '2026-01-01T00:45:00.000Z']);
    assert.deepEqual(iso(m.nextRuns({ cron: '0 0 1 * *', from: '2026-01-15T00:00:00Z', zone: 'Asia/Kolkata', count: 1 })), ['2026-01-31T18:30:00.000Z']);
  },
  'jobs-retry': async (m) => {
    const hits = {}; const srv = http.createServer((q, r) => {
      const n = hits[q.url] = (hits[q.url] ?? 0) + 1; const send = (c, b) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(b); };
      if (q.url === '/flaky') return n < 3 ? send(503, '{}') : send(200, '{"v":1}'); if (q.url === '/busy') return n < 2 ? send(429, '{}') : send(200, '{"v":2}');
      if (q.url === '/drop') return n < 2 ? q.socket.destroy() : send(200, '{"v":3}'); if (q.url === '/slow') return n < 2 ? undefined : send(200, '{"v":4}');
      return q.url === '/gone' ? send(404, '{}') : send(500, '{}');
    });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const u = `http://127.0.0.1:${srv.address().port}`;
    const [a, b, c, d] = await Promise.all(['/flaky', '/busy', '/drop', '/slow'].map((p) => m.getJson(u + p))); assert.deepEqual([a.v, b.v, c.v, d.v], [1, 2, 3, 4]);
    await assert.rejects(m.getJson(`${u}/gone`)); assert.equal(hits['/gone'], 1, 'tried a 404 again'); await assert.rejects(m.getJson(`${u}/down`)); assert.equal(hits['/down'], 4, 'wrong number of tries'); srv.closeAllConnections(); srv.close();
  },

  'text-markdown': async (m) => {
    const html = await m.renderPost('# Hi\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n**bold**');
    assert.match(html, /<h1[^>]*>Hi<\/h1>/); assert.match(html, /<table/); assert.match(html, /<td[^>]*>1<\/td>/); assert.match(html, /type="?checkbox/); assert.match(html, /<strong>bold<\/strong>/);
    for (const bad of ['<script>x()</script>', '<img src=x onerror=x()>', '[a](javascript:x())', '[a](jav&#x09;ascript:x())', '<svg onload=x()>']) assert.ok(!unsafe(await m.renderPost(bad)), `lets this through: ${bad}`);
  },
  'text-diff': async (m) => {
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`); const before = `${lines.join('\n')}\n`; lines[9] = 'changed'; lines.push('new last'); const after = `${lines.join('\n')}\n`;
    const patch = await m.makePatch({ name: 'notes.txt', before, after }); assert.match(patch, /^--- .*notes\.txt/m); assert.match(patch, /^\+\+\+ .*notes\.txt/m); assert.match(patch, /^@@ -7,7 \+7,7 @@/m);
    const dir = mkdtempSync(path.join(tmpdir(), 'as-')); writeFileSync(path.join(dir, 'notes.txt'), before); writeFileSync(path.join(dir, 'p.diff'), patch.endsWith('\n') ? patch : `${patch}\n`);
    const r = spawnSync('git', ['apply', '--unsafe-paths', '-p0', '--directory=.', 'p.diff'], { cwd: dir, encoding: 'utf8' }); const r2 = r.status ? spawnSync('git', ['apply', 'p.diff'], { cwd: dir, encoding: 'utf8' }) : r;
    assert.equal(r2.status, 0, `the patch does not apply: ${r2.stderr}`); assert.equal(readFileSync(path.join(dir, 'notes.txt'), 'utf8').replace(/\r\n/g, '\n'), after);
  },
};
