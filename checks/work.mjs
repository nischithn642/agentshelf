// Checks for tasks from website, lead and ad work. Harder than the first 50, and each task is run several times.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makePicture, readPicture } from './pictures.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const squash = (s) => String(s).replace(/\s+/g, ' ').trim();

async function until(test, ms, message) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (test()) return;
  assert.fail(message);
}

/** Smallest box around every pixel that differs between two pictures of the same size, and how strong the difference gets. */
function changed(a, b) {
  const { width, height, data } = a.pixels;
  const box = { left: width, top: height, right: -1, bottom: -1, strongest: 0 };
  for (let i = 0; i < data.length; i += 4) {
    const light = (d) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const by = Math.abs(light(data) - light(b.pixels.data));
    if (by < 40) continue;
    const x = (i / 4) % width; const y = Math.floor(i / 4 / width);
    box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y); box.strongest = Math.max(box.strongest, by);
  }
  return box;
}

export default {
  'web-landing': async (m) => {
    const { load } = await import('cheerio');
    const page = {
      title: '2 & 3 BHK "Lake" homes <new>', description: "Quiet homes, 5 minutes from the metro. It's ready & open.", price: '₹85 lakh & up', phone: '+91 98450 12345',
      photos: [{ src: '/photos/lake.jpg', alt: 'The "Lake" tower & garden' }, { src: '/photos/hall.jpg', alt: 'Living room' }], url: 'https://homes.example/lake?plan=2&view=1',
    };
    const html = await m.renderPage(page);
    assert.match(html, /^\s*<!doctype html>/i, 'no doctype');
    const $ = load(html);
    const meta = (name) => $(`meta[name="${name}"], meta[property="${name}"]`).attr('content');
    assert.ok($('html').attr('lang'), 'no language on the page');
    assert.match(meta('viewport') ?? '', /width=device-width/, 'not set up for phones');
    assert.ok(squash($('title').text()).includes(page.title), 'the page title is wrong');
    assert.equal(meta('description'), page.description, 'the description for search engines is wrong');
    assert.equal($('h1').length, 1, 'needs exactly one main heading');
    const text = squash($('body').text());
    assert.ok(squash($('h1').text()).includes(page.title), 'the title does not show as written'); assert.ok(text.includes(page.price), 'the price does not show as written'); assert.ok(text.includes(page.description), 'the description does not show as written');
    for (const p of page.photos) assert.ok($('img').toArray().some((i) => $(i).attr('alt') === p.alt && $(i).attr('src')?.endsWith(p.src)), `no picture with the text "${p.alt}"`);
    assert.ok($('a[href^="tel:"]').toArray().some((a) => $(a).attr('href').replace(/\D/g, '') === '919845012345'), 'the phone number cannot be tapped');
    const form = $('form'); assert.equal(form.length, 1, 'needs one form'); assert.equal(form.attr('action'), '/leads'); assert.equal((form.attr('method') ?? '').toLowerCase(), 'post');
    for (const name of ['name', 'phone']) {
      const field = form.find(`[name="${name}"]`); assert.equal(field.length, 1, `no field called ${name}`);
      const label = field.attr('aria-label') || field.closest('label').text() || $('label').filter((_, l) => $(l).attr('for') && $(l).attr('for') === field.attr('id')).text();
      assert.ok(squash(label ?? ''), `the ${name} field has no label`);
    }
    assert.ok(form.find('button:not([type="button"]), input[type="submit"]').length, 'the form has no button');
    assert.equal(meta('og:title'), page.title, 'wrong title when the link is shared'); assert.equal(meta('og:description'), page.description, 'wrong description when the link is shared');
    assert.equal(meta('og:image'), 'https://homes.example/photos/lake.jpg', 'the shared picture needs its full address');
  },

  'web-source': async (m) => {
    const own = 'homes.example'; const at = (d, time = '10:00:00Z') => `2026-12-${d}T${time}`;
    const s = (visits) => m.getLeadSource(visits, own); const is = (source, medium, campaign = null) => ({ source, medium, campaign });
    const home = 'https://homes.example/';
    assert.deepEqual(s([{ url: `${home}?utm_source=Facebook&utm_medium=Paid&utm_campaign=Diwali+Offer`, referrer: 'https://l.facebook.com/', at: at('01') }]), { first: is('facebook', 'paid', 'Diwali Offer'), last: is('facebook', 'paid', 'Diwali Offer') });
    assert.deepEqual(s([{ url: `${home}?gclid=abc`, referrer: 'https://www.google.com/', at: at('01') }]).first, is('google', 'cpc'), 'gclid means a paid click');
    assert.deepEqual(s([{ url: home, referrer: 'https://www.google.co.in/', at: at('01') }]).first, is('google', 'organic'), 'google.co.in is Google search');
    assert.deepEqual(s([{ url: home, referrer: 'https://www.notgoogle.com/a', at: at('01') }]).first, is('notgoogle.com', 'referral'), 'notgoogle.com is not Google');
    assert.deepEqual(s([{ url: home, referrer: '', at: at('02') }, { url: home, at: at('01') }]), { first: is('direct', 'none'), last: is('direct', 'none') });
    assert.deepEqual(s([{ url: `${home}?utm_source=newsletter`, referrer: '', at: at('01') }]).last, is('newsletter', null));
    const journey = [ // not in order of time
      { url: home, referrer: '', at: at('09') },
      { url: `${home}price`, referrer: 'https://blog.homes.example/post', at: at('08') }, // our own site
      { url: home, referrer: 'https://myhomes.example/list', at: at('05') }, // someone else's site
      { url: home, referrer: 'https://www.bing.com/search?q=x', at: at('03', '01:00:00+05:30') }, // 2 December, 19:30 UTC
      { url: `${home}?utm_source=google&utm_medium=cpc&utm_campaign=brand`, referrer: '', at: at('02', '21:00:00Z') },
    ];
    const copy = structuredClone(journey);
    assert.deepEqual(s(journey), { first: is('bing', 'organic'), last: is('myhomes.example', 'referral') }); assert.deepEqual(journey, copy, 'changed the list it was given');
  },

  'web-links': async (m) => {
    const hits = {}; const shut = await freePort();
    const other = http.createServer((q, r) => { hits[`other${q.url}`] = (hits[`other${q.url}`] ?? 0) + 1; r.writeHead(q.url === '/gone' ? 410 : 200, { 'content-type': 'text/html' }); r.end('<a href="/never">x</a>'); });
    await new Promise((ok) => other.listen(0, '127.0.0.1', ok)); const o = `http://127.0.0.1:${other.address().port}`;
    const pages = {
      '/': `<a href="/about">a</a> <a href='/about#team'>b</a> <a href="docs/one.html?a=1&amp;b=2">c</a> <a href="/old">d</a> <a href="mailto:a@b.test">e</a> <a href="tel:+91">f</a> <a href="#top">g</a> <!-- <a href="/in-a-comment">h</a> -->`,
      '/about': `<a href="/">home</a> <a href="/missing">x</a> <img src="/pictures/none.png"> <a href="${o}/fine">y</a> <a href="${o}/gone">z</a> <a href="http://127.0.0.1:${shut}/down">w</a>`,
      '/docs/one.html?a=1&b=2': '<a href="two.html">two</a> <a href="../missing">x</a>', '/docs/two.html': '<a href="/head-refused">h</a>', '/head-refused': 'ok', '/new/': '<a href="lost.html">l</a>',
    };
    const site = http.createServer((q, r) => {
      hits[q.url] = (hits[q.url] ?? 0) + 1;
      if (q.url === '/old') { r.writeHead(301, { location: '/new/' }); return r.end(); }
      if (q.method === 'HEAD' && q.url === '/head-refused') { r.writeHead(405); return r.end(); }
      const body = pages[q.url]; r.writeHead(body === undefined ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(q.method === 'HEAD' ? undefined : body ?? 'none');
    });
    await new Promise((ok) => site.listen(0, '127.0.0.1', ok)); const u = `http://127.0.0.1:${site.address().port}`;
    const found = await m.findBrokenLinks(`${u}/`); site.close(); other.close(); site.closeAllConnections(); other.closeAllConnections();
    const got = Object.fromEntries(found.map((f) => [f.url, f]));
    assert.deepEqual(Object.keys(got).sort(), [`${u}/missing`, `${u}/pictures/none.png`, `${u}/new/lost.html`, `${o}/gone`, `http://127.0.0.1:${shut}/down`].sort(), 'wrong list of broken links');
    assert.equal(got[`${u}/missing`].status, 404); assert.equal(got[`${o}/gone`].status, 410); assert.equal(got[`http://127.0.0.1:${shut}/down`].status, null, 'no answer must give null');
    assert.deepEqual(got[`${u}/missing`].foundOn, [`${u}/about`, `${u}/docs/one.html?a=1&b=2`], 'wrong pages for a link that is on two pages');
    assert.equal(hits['other/never'], undefined, 'it opened links on another site'); assert.ok(hits['/about'] <= 2 && hits['/missing'] <= 2, 'it checked the same link again and again');
  },

  'lead-merge': async (m) => {
    const L = (id, name, phone, email, source, day) => ({ id, name, phone, email, source, createdAt: `2026-12-${day}T08:00:00.000Z` });
    const leads = [
      L('c', 'Asha Rao', '', 'ASHA@example.org', 'sheet', '05'), L('a', '', '+91 98450 12345', '', 'meta', '01'), L('b', 'Asha', '098450-12345', 'asha@example.org', 'website', '03'), // a and c meet only through b
      L('d', 'Ravi', '9198765432', null, 'meta', '02'), L('e', 'Ravi K', '+91 9198765432', '', 'meta', '04'), // a number that starts with 91 itself
      L('f', 'No phone', 'NA', '', 'sheet', '06'), L('g', 'Also none', 'NA', '', 'sheet', '07'), L('h', 'Short', '12345', undefined, 'sheet', '08'), L('i', 'Other', '0091 98450 99999', 'o@example.org', 'website', '09'),
    ];
    const copy = structuredClone(leads); const out = await m.mergeLeads(leads); assert.deepEqual(leads, copy, 'changed the list it was given');
    assert.deepEqual(out.map((p) => p.ids), [['a', 'b', 'c'], ['d', 'e'], ['f'], ['g'], ['h'], ['i']], 'wrong people were joined');
    assert.deepEqual({ ...out[0] }, { ids: ['a', 'b', 'c'], name: 'Asha', phone: '+919845012345', email: 'asha@example.org', sources: ['meta', 'website', 'sheet'], createdAt: '2026-12-01T08:00:00.000Z' });
    assert.equal(out[1].phone, '+919198765432', 'broke a number that starts with 91'); assert.deepEqual(out[1].sources, ['meta']); assert.equal(out[1].email, null);
    assert.equal(out[2].phone, null, '"NA" is not a phone number'); assert.equal(out[4].phone, null); assert.equal(out[5].phone, '+919845099999');
    const many = Array.from({ length: 20000 }, (_, i) => L(`n${i}`, 'x', String(9000000000 + (i % 10000)), '', 'meta', '01')); const began = Date.now();
    assert.equal((await m.mergeLeads(many)).length, 10000); assert.ok(Date.now() - began < 5000, 'too slow for 20,000 leads');
  },

  'lead-store': async (m) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'as-')); const file = path.join(dir, 'leads.db'); const worker = path.join(dir, 'worker.mjs');
    const first = await m.openLeadStore(file); await first.save({ phone: '+919845012345', name: "Asha O'Neil; DROP", source: 'meta' });
    // Three processes write at once. Each stops hard right after its last save, as in a crash.
    writeFileSync(worker, `const m = await import(${JSON.stringify(pathToFileURL(path.resolve('solution.mjs')).href)}); const [file, n] = process.argv.slice(2); const s = await m.openLeadStore(file);
for (let i = 0; i < 40; i++) { await s.save({ phone: '+9190000' + n + String(i).padStart(4, '0'), name: 'नाम ' + i, source: 'website' }); await s.save({ phone: '+919999999999', name: 'Shared', source: 'p' + n }); }
process.kill(process.pid, 'SIGKILL');`);
    const errors = await Promise.all(['1', '2', '3'].map((n) => new Promise((ok) => {
      const p = spawn(process.execPath, ['--no-warnings', worker, file, n], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('close', () => ok(err));
    })));
    assert.ok(!errors.some((e) => /Error/.test(e)), `a process failed while saving: ${errors.join(' ').match(/\w*Error[^\n]*/)?.[0]}`);
    await first.save({ phone: '+919845012345', name: 'Asha', source: 'website' });
    const all = [...await (await m.openLeadStore(file)).all()]; const by = Object.fromEntries(all.map((l) => [l.phone, { ...l }]));
    assert.equal(all.length, 122, `expected 122 leads, found ${all.length}`); assert.equal(by['+919999999999'].visits, 120, 'lost visits when several processes saved the same person');
    assert.deepEqual(by['+919845012345'], { phone: '+919845012345', name: 'Asha', source: 'website', visits: 2 }); assert.equal(all[0].phone, '+919845012345', 'must be oldest first'); assert.equal(by['+919000010007'].name, 'नाम 7');
  },

  'lead-whatsapp': async (m) => {
    const port = await freePort(); const got = []; const slow = [];
    const s = await m.start({ port, verifyToken: 'check-me', appSecret: 'app-secret', onMessage: (x) => {
      got.push({ ...x }); if (x.text === 'throws') throw new Error('no'); if (x.text === 'rejects') return Promise.reject(new Error('no')); if (x.text === 'slow') return wait(3000).then(() => slow.push(1)); return undefined;
    } });
    const u = `http://127.0.0.1:${port}/webhook`;
    const hello = await fetch(`${u}?hub.mode=subscribe&hub.verify_token=check-me&hub.challenge=1158201444`); assert.equal(hello.status, 200); assert.equal(await hello.text(), '1158201444', 'must send the challenge back');
    const refused = (r) => assert.ok([401, 403].includes(r.status), `must refuse with 401 or 403, got ${r.status}`);
    refused(await fetch(`${u}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`));
    const sign = (body, secret = 'app-secret') => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    const post = (body, signature = sign(body)) => fetch(u, { method: 'POST', body, headers: { 'content-type': 'application/json', ...(signature === null ? {} : { 'x-hub-signature-256': signature }) } });
    const msg = (id, text, from = '919845012345') => ({ from, id, timestamp: '1', type: 'text', text: { body: text } }); const change = (value) => ({ field: 'messages', value: { messaging_product: 'whatsapp', ...value } });
    const event = (...changes) => JSON.stringify({ object: 'whatsapp_business_account', entry: changes.map((c) => ({ id: '1', changes: [c] })) }, null, 1);
    const one = event(change({ messages: [msg('m1', 'नमस्ते, price? 🏠')] }));
    refused(await post(one, sign(one, 'other'))); refused(await post(one, null)); refused(await post(one, 'sha256=12')); assert.equal(got.length, 0, 'accepted a message with a wrong signature');
    assert.equal((await post(one)).status, 200); assert.equal((await post(one)).status, 200);
    await until(() => got.length > 0, 1500, 'the message did not arrive'); assert.deepEqual(got, [{ id: 'm1', from: '919845012345', text: 'नमस्ते, price? 🏠' }], 'wrong message, or the same message twice');
    const began = Date.now(); assert.equal((await post(event(change({ messages: [msg('m2', 'throws'), msg('m3', 'rejects')] }), change({ messages: [msg('m4', 'slow'), msg('m5', 'last', '911111111111')] })))).status, 200);
    assert.ok(Date.now() - began < 1500, 'answered too slowly'); await until(() => got.some((g) => g.id === 'm5'), 5000, 'an error in one message lost the others');
    assert.equal((await post(event(change({ statuses: [{ id: 'x', status: 'read' }] }), change({ messages: [{ from: '91', id: 'm6', type: 'image', image: { id: '1' } }] })))).status, 200);
    await post('{oops'); await wait(100); assert.equal((await post(event(change({ messages: [msg('m7', 'still here')] })))).status, 200, 'the server stopped');
    await until(() => got.some((g) => g.id === 'm7'), 5000, 'the server stopped passing on messages'); assert.deepEqual(got.map((g) => g.id).sort(), ['m1', 'm2', 'm3', 'm4', 'm5', 'm7']); await s.close();
  },

  'ads-sizes': async (m) => {
    const sizes = { square: [1080, 1080], story: [1080, 1920], wide: [1200, 628] }; const photo = makePicture('wide'); const words = 'Lake view homes & villas near the new airport, with a private garden for every';
    const [a, b, c] = [await m.makeAds({ photo, headline: `${words} family` }), await m.makeAds({ photo, headline: `${words} person` }), await m.makeAds({ photo, headline: 'Quiet rows below hills = plots with one old temple road, near a public school on river street' })];
    for (const [name, [width, height]] of Object.entries(sizes)) {
      const [A, B, C] = [a, b, c].map((x) => { assert.ok(x[name] instanceof Uint8Array, `${name} must be a Buffer`); return readPicture(Buffer.from(x[name])); });
      assert.deepEqual([A.width, A.height], [width, height], `${name} has the wrong size`); assert.match(A.format, /png|jpeg/);
      for (const [x, y] of [[3, 0.3], [width - 4, 0.3], [3, 0.6], [width - 4, 0.6]]) {
        const i = (Math.floor(y * height) * width + x) * 4; const [red, green] = A.pixels.data.subarray(i, i + 2); assert.ok(red > green, `${name}: the photo is stretched, or does not fill the picture`);
      }
      const end = changed(A, B); assert.ok(end.right >= 0, `${name}: the end of the headline is missing`);
      const all = changed(A, C); assert.ok(all.left >= 16 && all.right < width - 16 && all.top >= 16 && all.bottom < height - 16, `${name}: the headline touches the edge`);
      assert.ok(all.right - all.left > width * 0.5 && all.bottom - all.top > height * 0.06, `${name}: the headline is too small`); assert.ok(all.strongest > 110, `${name}: the headline is hard to read`);
      if (name === 'story') assert.ok(all.top >= 250 && all.bottom <= 1920 - 340, 'story: the headline is under the buttons of the app');
    }
  },

  'ads-report': async (m) => {
    const adsCsv = '\uFEFF"Reporting starts","Amount spent (INR)","Campaign name",Impressions\r\n2026-12-01,"1,23,456.50","Lake Homes, Phase 2","10,000"\r\n2026-12-02,543.5,"  lake homes, phase 2 ",900\r\n2026-12-01,1000,Villa,50\r\n2026-12-01,"2,000.10",Plots,10\r\n2026-12-02,0.20,Plots,1\r\n,"1,27,000.30",,"10,961"\r\n';
    const leadsCsv = 'Phone,Status,Campaign\n9845012345,Qualified,"LAKE HOMES, PHASE 2"\n9845012345,New,"Lake Homes, Phase 2"\n9845012346,New,"Lake Homes, Phase 2"\n9845012345,New,Villa\n9845012347,qualified,villa\n9845012348,Junk,Villa\n9845012349,New,Walk in\n\n';
    const rows = [...await m.makeReport({ adsCsv, leadsCsv })].map((r) => ({ ...r, spend: Math.round(r.spend * 100) / 100 }));
    assert.deepEqual(rows, [
      { campaign: 'Lake Homes, Phase 2', spend: 124000, leads: 2, qualified: 1, costPerLead: 62000, costPerQualified: 124000 }, { campaign: 'Plots', spend: 2000.3, leads: 0, qualified: 0, costPerLead: null, costPerQualified: null },
      { campaign: 'Villa', spend: 1000, leads: 3, qualified: 1, costPerLead: 333.33, costPerQualified: 1000 }, { campaign: 'Walk in', spend: 0, leads: 1, qualified: 0, costPerLead: 0, costPerQualified: null },
    ]);
  },
};
