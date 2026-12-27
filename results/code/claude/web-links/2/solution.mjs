import { Parser } from 'htmlparser2';

const CONCURRENCY = positiveInt(process.env.LINK_CHECK_CONCURRENCY, 8);
const TIMEOUT_MS = positiveInt(process.env.LINK_CHECK_TIMEOUT_MS, 15000);
const USER_AGENT = process.env.LINK_CHECK_USER_AGENT || 'broken-link-checker/1.0';

function positiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function createLimiter(max) {
  let active = 0;
  const waiting = [];
  const next = () => {
    if (active >= max || waiting.length === 0) return;
    active++;
    const { fn, resolve, reject } = waiting.shift();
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
      waiting.push({ fn, resolve, reject });
      next();
    });
}

// Returns an absolute http(s) URL without the fragment, or null if not checkable.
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
  const urls = [];
  const s = String(value);
  let i = 0;
  while (i < s.length) {
    while (i < s.length && (s[i] === ',' || /\s/.test(s[i]))) i++;
    if (i >= s.length) break;
    let start = i;
    while (i < s.length && !/\s/.test(s[i])) i++;
    let candidate = s.slice(start, i);
    const endsWithComma = /,+$/.test(candidate);
    candidate = candidate.replace(/,+$/, '');
    if (candidate) urls.push(candidate);
    if (endsWithComma) continue;
    // Skip descriptors up to the next comma, respecting parentheses.
    let depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '(') depth++;
      else if (c === ')') depth = Math.max(0, depth - 1);
      else if (c === ',' && depth === 0) break;
      i++;
    }
  }
  return urls;
}

function extractLinks(html, pageUrl) {
  const raw = [];
  let base = null;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        switch (name) {
          case 'base':
            if (base === null && attrs.href) base = attrs.href;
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
            if ((attrs.type || '').toLowerCase() === 'image' && attrs.src != null) raw.push(attrs.src);
            break;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();

  let baseUrl = pageUrl;
  if (base !== null) {
    try {
      baseUrl = new URL(base.trim(), pageUrl).href;
    } catch {
      // Invalid <base>; fall back to the page URL.
    }
  }
  const links = new Set();
  for (const r of raw) {
    const url = normalize(r, baseUrl);
    if (url) links.add(url);
  }
  return links;
}

function isHtml(response) {
  const type = (response.headers.get('content-type') || '').toLowerCase();
  return type.includes('text/html') || type.includes('application/xhtml+xml');
}

async function discard(response) {
  try {
    await response.body?.cancel();
  } catch {
    // Ignore.
  }
}

async function request(url, method) {
  return fetch(url, {
    method,
    redirect: 'follow',
    headers: {
      'user-agent': USER_AGENT,
      accept: method === 'GET' ? 'text/html,application/xhtml+xml,*/*;q=0.8' : '*/*',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function findBrokenLinks(startUrl) {
  const start = normalize(startUrl);
  if (!start) throw new TypeError(`Invalid start URL: ${startUrl}`);
  const origin = new URL(start).origin;
  const limit = createLimiter(CONCURRENCY);

  const statuses = new Map(); // url -> status (number | null)
  const foundOn = new Map(); // url -> Set of page URLs
  const scheduled = new Set(); // urls already queued for checking
  const parsedPages = new Set(); // final page URLs already parsed
  const tasks = [];

  const isInternal = (url) => new URL(url).origin === origin;

  // Internal addresses: GET, and parse the body if it is an HTML page on this site.
  const checkInternal = async (url) => {
    let status = null;
    let page = null;
    await limit(async () => {
      let response;
      try {
        response = await request(url, 'GET');
      } catch {
        return;
      }
      status = response.status;
      const finalUrl = normalize(response.url) || url;
      if (response.ok && isHtml(response) && isInternal(finalUrl) && !parsedPages.has(finalUrl)) {
        parsedPages.add(finalUrl);
        try {
          page = { url: finalUrl, html: await response.text() };
        } catch {
          status = null;
        }
      } else {
        await discard(response);
      }
    });
    statuses.set(url, status);
    if (page) {
      let links;
      try {
        links = extractLinks(page.html, page.url);
      } catch {
        links = new Set();
      }
      for (const link of links) schedule(link, page.url);
    }
  };

  // External addresses: HEAD first, fall back to GET when HEAD is refused or fails.
  const checkExternal = async (url) => {
    const status = await limit(async () => {
      try {
        const response = await request(url, 'HEAD');
        await discard(response);
        if (response.status < 400) return response.status;
      } catch {
        // Fall through to GET.
      }
      try {
        const response = await request(url, 'GET');
        await discard(response);
        return response.status;
      } catch {
        return null;
      }
    });
    statuses.set(url, status);
  };

  const schedule = (url, page) => {
    if (page) {
      if (!foundOn.has(url)) foundOn.set(url, new Set());
      foundOn.get(url).add(page);
    }
    if (scheduled.has(url)) return;
    scheduled.add(url);
    tasks.push(isInternal(url) ? checkInternal(url) : checkExternal(url));
  };

  schedule(start, null);
  for (let i = 0; i < tasks.length; i++) await tasks[i];

  const broken = [];
  for (const [url, status] of statuses) {
    if (status === null || status >= 400) {
      broken.push({ url, status, foundOn: [...(foundOn.get(url) || [])].sort() });
    }
  }
  broken.sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  return broken;
}
