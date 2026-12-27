import { Parser } from 'htmlparser2';

const CONCURRENCY = positiveInt(process.env.LINKCHECK_CONCURRENCY, 8);
const TIMEOUT_MS = positiveInt(process.env.LINKCHECK_TIMEOUT_MS, 15000);
const MAX_PAGES = positiveInt(process.env.LINKCHECK_MAX_PAGES, 10000);
const USER_AGENT = process.env.LINKCHECK_USER_AGENT || 'broken-link-checker/1.0';

const HTML_TYPES = ['text/html', 'application/xhtml+xml'];

function positiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function normalize(raw, base) {
  let url;
  try {
    url = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  return url.href;
}

function createLimiter(max) {
  let active = 0;
  const waiting = [];
  const next = () => {
    if (active >= max || waiting.length === 0) return;
    active++;
    const { fn, resolve, reject } = waiting.shift();
    fn().then(resolve, reject).finally(() => {
      active--;
      next();
    });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      waiting.push({ fn, resolve, reject });
      next();
    });
}

async function request(url, method) {
  return fetch(url, {
    method,
    redirect: 'follow',
    headers: { 'user-agent': USER_AGENT, accept: '*/*' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function discard(res) {
  res.body?.cancel().catch(() => {});
}

// HEAD is cheap, but many servers reject or mishandle it, so any failure is confirmed with GET.
async function checkUrl(url) {
  try {
    const res = await request(url, 'HEAD');
    discard(res);
    if (res.status < 400) return res.status;
  } catch {
    // fall through to GET
  }
  try {
    const res = await request(url, 'GET');
    discard(res);
    return res.status;
  } catch {
    return null;
  }
}

function extractLinks(html, pageUrl) {
  const raw = [];
  let base = pageUrl;
  const addSrcset = (value) => {
    for (const candidate of value.split(',')) {
      const src = candidate.trim().split(/\s+/)[0];
      if (src) raw.push(src);
    }
  };
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        switch (name) {
          case 'base':
            if (attrs.href) {
              try {
                base = new URL(attrs.href, pageUrl).href;
              } catch {}
            }
            break;
          case 'a':
          case 'area':
            if (attrs.href != null) raw.push(attrs.href);
            break;
          case 'img':
          case 'source':
            if (attrs.src) raw.push(attrs.src);
            if (attrs.srcset) addSrcset(attrs.srcset);
            break;
          case 'input':
            if (attrs.type?.toLowerCase() === 'image' && attrs.src) raw.push(attrs.src);
            break;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();
  const links = new Set();
  for (const value of raw) {
    if (!value.trim() || value.trim().startsWith('#')) continue;
    const url = normalize(value, base);
    if (url) links.add(url);
  }
  return links;
}

export async function findBrokenLinks(startUrl) {
  const start = normalize(startUrl);
  if (!start) throw new TypeError(`Invalid start URL: ${startUrl}`);
  const origin = new URL(start).origin;
  const isInternal = (url) => new URL(url).origin === origin;

  const limit = createLimiter(CONCURRENCY);
  const statuses = new Map(); // url -> Promise<status>
  const foundOn = new Map(); // url -> Set<page>
  const parsedPages = new Set();
  const tasks = [];
  let pageCount = 0;

  const fetchPage = async (url) => {
    let res;
    try {
      res = await request(url, 'GET');
    } catch {
      return null;
    }
    const finalUrl = normalize(res.url || url) ?? url;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const parse =
      res.status < 400 &&
      HTML_TYPES.includes(type) &&
      isInternal(finalUrl) &&
      !parsedPages.has(finalUrl) &&
      pageCount < MAX_PAGES;
    if (!parse) {
      discard(res);
      return res.status;
    }
    parsedPages.add(finalUrl);
    pageCount++;
    let html;
    try {
      html = await res.text();
    } catch {
      return res.status;
    }
    for (const link of extractLinks(html, finalUrl)) visit(link, finalUrl);
    return res.status;
  };

  const visit = (url, page) => {
    if (page) {
      if (!foundOn.has(url)) foundOn.set(url, new Set());
      foundOn.get(url).add(page);
    }
    if (statuses.has(url)) return;
    const task = isInternal(url) ? limit(() => fetchPage(url)) : limit(() => checkUrl(url));
    statuses.set(url, task);
    tasks.push(task);
  };

  visit(start, null);
  // Tasks keep discovering new links, so wait until no new tasks appear.
  for (let done = 0; done < tasks.length; ) {
    const batch = tasks.slice(done);
    await Promise.all(batch);
    done += batch.length;
  }

  const broken = [];
  for (const [url, task] of statuses) {
    const status = await task;
    if (status === null || status >= 400) {
      broken.push({ url, status, foundOn: [...(foundOn.get(url) ?? [])].sort() });
    }
  }
  return broken.sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
}
