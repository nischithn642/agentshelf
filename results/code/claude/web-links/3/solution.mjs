import { Parser } from 'htmlparser2';

const config = {
  timeoutMs: positiveInt(process.env.LINK_CHECKER_TIMEOUT_MS, 15000),
  concurrency: positiveInt(process.env.LINK_CHECKER_CONCURRENCY, 8),
  maxPages: positiveInt(process.env.LINK_CHECKER_MAX_PAGES, 10000),
  userAgent: process.env.LINK_CHECKER_USER_AGENT || 'broken-link-checker/1.0',
};

function positiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Resolve `raw` against `base`, drop the fragment; null for non-http(s) or invalid URLs. */
function normalize(raw, base) {
  if (raw == null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  let url;
  try {
    url = new URL(trimmed, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  return url.href;
}

function parseSrcset(value) {
  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .filter(Boolean);
}

/** Extract link and image references from an HTML document. */
function extractRefs(html, pageUrl) {
  const raw = [];
  let base = pageUrl;
  let baseSeen = false;

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        switch (name) {
          case 'base':
            if (!baseSeen && attrs.href != null) {
              baseSeen = true;
              try {
                base = new URL(attrs.href.trim(), pageUrl).href;
              } catch {
                /* ignore invalid base */
              }
            }
            break;
          case 'a':
          case 'area':
            if (attrs.href != null) raw.push(attrs.href);
            break;
          case 'img':
            if (attrs.src != null) raw.push(attrs.src);
            if (attrs.srcset) raw.push(...parseSrcset(attrs.srcset));
            break;
          case 'source':
            if (attrs.src != null) raw.push(attrs.src);
            if (attrs.srcset) raw.push(...parseSrcset(attrs.srcset));
            break;
          case 'input':
            if (attrs.type?.toLowerCase() === 'image' && attrs.src != null) raw.push(attrs.src);
            break;
          case 'link':
            if (attrs.href != null && /\b(icon|apple-touch-icon)\b/i.test(attrs.rel ?? '')) {
              raw.push(attrs.href);
            }
            break;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();

  // <base> applies to the whole document, so resolve after parsing.
  const refs = new Set();
  for (const r of raw) {
    const url = normalize(r, base);
    if (url) refs.add(url);
  }
  return refs;
}

function createLimiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || queue.length === 0) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active--;
        next();
      });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

async function request(url, method) {
  const res = await fetch(url, {
    method,
    redirect: 'follow',
    signal: AbortSignal.timeout(config.timeoutMs),
    headers: {
      'user-agent': config.userAgent,
      accept: method === 'GET' ? 'text/html,application/xhtml+xml,*/*;q=0.8' : '*/*',
    },
  });
  return res;
}

async function discard(res) {
  try {
    await res.body?.cancel();
  } catch {
    /* ignore */
  }
}

function isHtml(res) {
  const type = res.headers.get('content-type') ?? '';
  return /\btext\/html\b|\bapplication\/xhtml\+xml\b/i.test(type);
}

export async function findBrokenLinks(startUrl) {
  const start = normalize(startUrl);
  if (!start) throw new TypeError(`Invalid start URL: ${startUrl}`);
  const origin = new URL(start).origin;
  const isInternal = (url) => new URL(url).origin === origin;

  const limit = createLimiter(config.concurrency);
  const statuses = new Map(); // url -> Promise<number|null>
  const foundOn = new Map(); // url -> Set<page url>
  const parsedPages = new Set(); // final page URLs whose HTML was already parsed
  const pending = new Set();
  let pageCount = 0;

  const track = (promise) => {
    pending.add(promise);
    promise.finally(() => pending.delete(promise));
    return promise;
  };

  // Lightweight check (HEAD, falling back to GET when HEAD is refused or fails).
  const checkResource = (url) =>
    limit(async () => {
      try {
        const res = await request(url, 'HEAD');
        await discard(res);
        if (res.status < 400) return res.status;
      } catch {
        /* fall through to GET */
      }
      try {
        const res = await request(url, 'GET');
        await discard(res);
        return res.status;
      } catch {
        return null;
      }
    });

  // Internal page: GET, and crawl it if it is HTML on our site.
  const crawlPage = (url) =>
    limit(async () => {
      let res;
      try {
        res = await request(url, 'GET');
      } catch {
        return { status: null };
      }
      const finalUrl = normalize(res.url || url) ?? url;
      if (
        res.status >= 400 ||
        !isHtml(res) ||
        !isInternal(finalUrl) ||
        parsedPages.has(finalUrl) ||
        pageCount >= config.maxPages
      ) {
        await discard(res);
        return { status: res.status };
      }
      parsedPages.add(finalUrl);
      pageCount++;
      let html;
      try {
        html = await res.text();
      } catch {
        return { status: null };
      }
      return { status: res.status, html, finalUrl };
    }).then(({ status, html, finalUrl }) => {
      if (html != null) {
        for (const ref of extractRefs(html, finalUrl)) visit(ref, finalUrl);
      }
      return status;
    });

  function visit(url, page) {
    if (page != null) {
      let pages = foundOn.get(url);
      if (!pages) foundOn.set(url, (pages = new Set()));
      pages.add(page);
    }
    if (statuses.has(url)) return;
    const promise = isInternal(url) ? crawlPage(url) : checkResource(url);
    statuses.set(url, promise);
    track(promise);
  }

  visit(start, null);
  while (pending.size > 0) {
    await Promise.allSettled([...pending]);
  }

  const broken = [];
  for (const [url, promise] of statuses) {
    const status = await promise;
    if (status === null || status >= 400) {
      broken.push({ url, status, foundOn: [...(foundOn.get(url) ?? [])].sort() });
    }
  }
  broken.sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  return broken;
}
