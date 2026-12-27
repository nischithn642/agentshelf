const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

// Resolves a possibly relative URL against the page URL and only allows http(s),
// so values like "javascript:..." never end up in an href or src.
export function safeUrl(value, base) {
  if (value == null || value === '') return '';
  try {
    const resolved = base ? new URL(String(value), base) : new URL(String(value));
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : '';
  } catch {
    return '';
  }
}

// Keeps a leading "+" and the digits so the tel: link dials correctly whatever
// formatting the team used ("+91 98765-43210", "(080) 1234 5678", ...).
export function telHref(phone) {
  const raw = String(phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return `tel:${raw.startsWith('+') ? '+' : ''}${digits}`;
}

// JSON inside <script> must not be able to close the tag or open a comment.
function jsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

const STYLES = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:1.0625rem;line-height:1.5;color:#1a1a1a;background:#fff}
main{max-width:40rem;margin:0 auto;padding:1rem}
h1{font-size:1.75rem;line-height:1.2;margin:.5rem 0 1rem}
h2{font-size:1.25rem;margin:0 0 .75rem}
h1,.desc,.price,.call a{white-space:pre-wrap;overflow-wrap:anywhere}
.price{font-size:1.5rem;font-weight:700;margin:0 0 1rem}
.photos{list-style:none;margin:0 0 1.5rem;padding:0;display:grid;gap:.75rem}
.photos img{display:block;width:100%;height:auto;border-radius:.5rem;background:#eee}
.call{margin:0 0 1.5rem}
.call a,button{display:block;width:100%;min-height:3rem;padding:.75rem 1rem;border-radius:.5rem;font:inherit;font-weight:700;text-align:center;text-decoration:none}
.call a{background:#fff;color:#0b5394;border:2px solid #0b5394}
form{padding:1rem;border:1px solid #ccc;border-radius:.5rem;margin:0 0 1.5rem}
label{display:block;font-weight:600;margin:0 0 .25rem}
input{display:block;width:100%;min-height:3rem;padding:.5rem .75rem;margin:0 0 1rem;font:inherit;font-size:max(1rem,16px);border:1px solid #767676;border-radius:.375rem}
button{border:0;background:#0b5394;color:#fff;cursor:pointer}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #f4b400;outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (prefers-color-scheme:dark){body{background:#121212;color:#eee}form{border-color:#444}.call a{background:transparent;color:#8ab4f8;border-color:#8ab4f8}input{background:#1e1e1e;color:#eee;border-color:#888}button{background:#8ab4f8;color:#121212}}
`.trim();

export function renderPage({ title, description, price, photos, phone, url } = {}) {
  const pageUrl = safeUrl(url);
  const titleText = String(title ?? '');
  const descText = String(description ?? '');
  const priceText = price == null ? '' : String(price);
  const phoneText = String(phone ?? '').trim();
  const phoneHref = telHref(phoneText);

  const images = (Array.isArray(photos) ? photos : [])
    .map((p) => ({ src: safeUrl(p?.src, pageUrl || undefined), alt: String(p?.alt ?? '') }))
    .filter((p) => p.src);
  const first = images[0];

  const t = escapeHtml(titleText);
  const d = escapeHtml(descText);

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${t}</title>`,
    `<meta name="description" content="${d}">`,
    '<meta name="robots" content="index, follow">',
    pageUrl && `<link rel="canonical" href="${escapeHtml(pageUrl)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    pageUrl && `<meta property="og:url" content="${escapeHtml(pageUrl)}">`,
    first && `<meta property="og:image" content="${escapeHtml(first.src)}">`,
    first && first.src.startsWith('https:') && `<meta property="og:image:secure_url" content="${escapeHtml(first.src)}">`,
    first && first.alt && `<meta property="og:image:alt" content="${escapeHtml(first.alt)}">`,
    `<meta name="twitter:card" content="${first ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${t}">`,
    `<meta name="twitter:description" content="${d}">`,
    first && `<meta name="twitter:image" content="${escapeHtml(first.src)}">`,
    `<style>${STYLES}</style>`,
    `<script type="application/ld+json">${jsonForScript({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: titleText,
      description: descText,
      ...(images.length && { image: images.map((p) => p.src) }),
      ...(pageUrl && { url: pageUrl }),
    })}</script>`,
  ].filter(Boolean);

  const photoList = images.length
    ? `<ul class="photos">${images
        .map(
          (p, i) =>
            `<li><img src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt)}" ${
              i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'
            } decoding="async"></li>`,
        )
        .join('')}</ul>`
    : '';

  const call =
    phoneText && phoneHref
      ? `<p class="call"><a href="${escapeHtml(phoneHref)}">Call ${escapeHtml(phoneText)}</a></p>`
      : '';

  const body = [
    '<main>',
    `<h1>${t}</h1>`,
    photoList,
    priceText && `<p class="price"><span class="sr-only">Price: </span>${escapeHtml(priceText)}</p>`,
    descText && `<p class="desc">${d}</p>`,
    call,
    '<section aria-labelledby="lead-heading">',
    '<form method="post" action="/leads">',
    '<h2 id="lead-heading">Request a call back</h2>',
    '<label for="lead-name">Name</label>',
    '<input id="lead-name" name="name" type="text" autocomplete="name" required maxlength="200">',
    '<label for="lead-phone">Phone</label>',
    '<input id="lead-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="30">',
    '<button type="submit">Send</button>',
    '</form>',
    '</section>',
    '</main>',
  ].filter(Boolean);

  return `<!doctype html>\n<html lang="${escapeHtml(process.env.PAGE_LANG || 'en')}">\n<head>\n${head.join(
    '\n',
  )}\n</head>\n<body>\n${body.join('\n')}\n</body>\n</html>\n`;
}
