import { parse } from 'parse5';

const LINK_TAGS = new Set(['a', 'area']);
const NON_TEXT_TAGS = new Set(['script', 'style', 'noscript', 'template']);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

function getAttr(node, name) {
  const attr = node.attrs?.find((a) => a.name === name);
  return attr ? attr.value : null;
}

function toUrl(href, base) {
  try {
    return new URL(href, base);
  } catch {
    return null;
  }
}

function collectText(node) {
  if (node.nodeName === '#text') return node.value;
  if (NON_TEXT_TAGS.has(node.nodeName) || !node.childNodes) return '';
  let text = '';
  for (const child of node.childNodes) text += collectText(child);
  return text;
}

function normalizeText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

// Elements in document order. Template contents are skipped: they are inert
// and not part of the rendered page.
function* walk(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* walk(child);
  }
}

export function extractLinks(html, baseUrl) {
  const document = parse(String(html ?? ''));

  // Per the HTML spec, the first <base> with an href sets the document base URL.
  let base = toUrl(baseUrl);
  for (const node of walk(document)) {
    if (node.nodeName === 'base') {
      const href = getAttr(node, 'href');
      if (href === null) continue;
      const resolved = toUrl(href, base ?? undefined);
      if (resolved) base = resolved;
      break;
    }
  }

  const links = [];
  for (const node of walk(document)) {
    if (!LINK_TAGS.has(node.nodeName)) continue;
    const href = getAttr(node, 'href');
    if (href === null) continue;

    const url = toUrl(href, base ?? undefined);
    if (!url || !ALLOWED_PROTOCOLS.has(url.protocol)) continue;

    const raw = node.nodeName === 'area' ? getAttr(node, 'alt') ?? '' : collectText(node);
    links.push({ text: normalizeText(raw), url: url.href });
  }
  return links;
}
