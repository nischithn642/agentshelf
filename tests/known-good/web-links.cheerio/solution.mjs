import { load } from 'cheerio';
export async function findBrokenLinks(startUrl) {
  const start = new URL(startUrl); start.hash = '';
  const foundOn = new Map([[start.href, new Set()]]); const todo = [start.href]; const broken = [];
  while (todo.length) {
    const url = todo.shift(); let r;
    try { r = await fetch(url, { signal: AbortSignal.timeout(8000) }); } catch { broken.push({ url, status: null }); continue; }
    if (r.status >= 400) { broken.push({ url, status: r.status }); await r.body?.cancel(); continue; }
    if (new URL(url).origin !== start.origin || new URL(r.url).origin !== start.origin || !/html/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); continue; }
    const $ = load(await r.text());
    for (const e of $('a[href], img[src]').toArray()) {
      let link; try { link = new URL($(e).attr('href') ?? $(e).attr('src'), r.url); } catch { continue; }
      if (!/^https?:$/.test(link.protocol)) continue;
      link.hash = ''; if (!foundOn.has(link.href)) { foundOn.set(link.href, new Set()); todo.push(link.href); }
      foundOn.get(link.href).add(url);
    }
  }
  return broken.map((b) => ({ ...b, foundOn: [...foundOn.get(b.url)].sort() }));
}
