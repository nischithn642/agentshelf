import { parse } from 'parse5';

function httpUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function setting(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 2_147_483_647) {
    throw new RangeError(`${name} must be a positive integer below 2147483648`);
  }
  return value;
}

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function srcsetUrls(input) {
  const urls = [];
  let position = 0;
  while (position < input.length) {
    while (/[\s,]/.test(input[position] ?? '') && position < input.length) position++;
    const start = position;
    while (position < input.length && !/\s/.test(input[position])) position++;
    const candidate = input.slice(start, position);
    if (!candidate) break;
    urls.push(candidate.replace(/,+$/, ''));
    if (candidate.endsWith(',')) continue;
    let parentheses = 0;
    while (position < input.length) {
      const char = input[position++];
      if (char === '(') parentheses++;
      if (char === ')') parentheses = Math.max(0, parentheses - 1);
      if (char === ',' && parentheses === 0) break;
    }
  }
  return urls;
}

export async function findBrokenLinks(startUrl) {
  const start = httpUrl(startUrl);
  if (!start) throw new TypeError('startUrl must be an absolute HTTP or HTTPS URL');
  const origin = new URL(start).origin;
  const timeout = setting('BROKEN_LINKS_TIMEOUT_MS', 15000);
  const concurrency = setting('BROKEN_LINKS_CONCURRENCY', 6);
  const requests = new Map();
  const addresses = new Map();
  const parsedPages = new Set();
  const pending = [];

  function enqueue(url, foundOn, page = false) {
    let entry = addresses.get(url);
    if (!entry) {
      entry = { url, foundOn: new Set(), page, status: undefined, result: null };
      addresses.set(url, entry);
      pending.push(entry);
    } else if (page && !entry.page) {
      entry.page = true;
      pending.push(entry);
    }
    if (foundOn) entry.foundOn.add(foundOn);
  }

  function request(url) {
    if (!requests.has(url)) {
      requests.set(url, (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        let response;
        try {
          response = await fetch(url, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
          });
          const status = response.status;
          const location = response.headers.get('location');
          const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          const html = status < 400 && ![301, 302, 303, 307, 308].includes(status)
            && new URL(url).origin === origin
            && (type === 'text/html' || type === 'application/xhtml+xml' || type === '')
            ? await response.text() : null;
          return { url, status, location, html };
        } catch {
          return { url, status: null, html: null };
        } finally {
          if (response?.body && !response.bodyUsed) {
            await response.body.cancel().catch(() => {});
          }
          clearTimeout(timer);
        }
      })());
    }
    return requests.get(url);
  }

  async function resolve(url) {
    const seen = new Set();
    while (!seen.has(url) && seen.size <= 20) {
      seen.add(url);
      const result = await request(url);
      if (![301, 302, 303, 307, 308].includes(result.status) || !result.location) return result;
      url = httpUrl(result.location, url);
      if (!url) break;
    }
    return { url, status: null, html: null };
  }

  function discover(result) {
    if (result.html === null || new URL(result.url).origin !== origin || parsedPages.has(result.url)) return;
    parsedPages.add(result.url);
    const nodes = [...elements(parse(result.html))];
    let base = result.url;
    for (const node of nodes) {
      const href = node.attrs.find(attr => attr.name === 'href');
      if (node.tagName === 'base' && href) {
        base = httpUrl(href.value, result.url) ?? result.url;
        break;
      }
    }
    const add = (value, page = false) => {
      const url = httpUrl(value, base);
      if (url) enqueue(url, result.url, page && new URL(url).origin === origin);
    };
    for (const node of nodes) {
      const attrs = Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value]));
      if (node.tagName !== 'base' && attrs.href !== undefined) {
        add(attrs.href, node.tagName === 'a' || node.tagName === 'area');
      }
      if (attrs.src !== undefined) add(attrs.src, node.tagName === 'iframe' || node.tagName === 'frame');
      if (attrs.poster !== undefined) add(attrs.poster);
      if (attrs['xlink:href'] !== undefined) add(attrs['xlink:href']);
      for (const attribute of ['srcset', 'imagesrcset']) {
        for (const url of srcsetUrls(attrs[attribute] ?? '')) add(url);
      }
    }
  }

  enqueue(start, null, true);
  while (pending.length) {
    const batch = pending.splice(0, concurrency);
    await Promise.all(batch.map(async entry => {
      entry.result ??= await resolve(entry.url);
      entry.status = entry.result.status;
      if (entry.page) discover(entry.result);
    }));
  }

  return [...addresses.values()]
    .filter(entry => entry.status === null || entry.status >= 400)
    .map(entry => ({ url: entry.url, status: entry.status, foundOn: [...entry.foundOn].sort() }))
    .sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
}
