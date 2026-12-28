import { parse } from 'parse5';

function* walk(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    yield node;
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
}

function attribute(node, name) {
  return node.attrs?.find((attr) => attr.name === name)?.value;
}

function linkText(node) {
  const parts = [];
  for (const descendant of walk(node)) {
    if (descendant.nodeName === '#text') parts.push(descendant.value);
  }
  return parts.join('').replace(/\s+/gu, ' ').trim();
}

export function extractLinks(html, baseUrl) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const documentUrl = new URL(baseUrl);
  const document = parse(html);
  let effectiveBase = documentUrl;

  for (const node of walk(document)) {
    if (node.tagName !== 'base') continue;
    const href = attribute(node, 'href');
    if (href === undefined) continue;
    try {
      const candidate = new URL(href, documentUrl);
      if (candidate.protocol !== 'data:' && candidate.protocol !== 'javascript:') {
        effectiveBase = candidate;
      }
    } catch {
      // An invalid first base element leaves the document URL as the base.
    }
    break;
  }

  const links = [];
  for (const node of walk(document)) {
    if (node.tagName !== 'a' && node.tagName !== 'area') continue;
    const href = attribute(node, 'href');
    if (href === undefined) continue;

    let url;
    try {
      url = new URL(href, effectiveBase);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const text = node.tagName === 'area'
      ? (attribute(node, 'alt') ?? '').replace(/\s+/gu, ' ').trim()
      : linkText(node);
    links.push({ text, url: url.href });
  }
  return links;
}
