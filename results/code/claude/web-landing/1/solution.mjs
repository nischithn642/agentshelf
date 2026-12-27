const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function text(value) {
  return value == null ? '' : String(value);
}

// Safe for both element content and quoted attribute values.
function escapeHtml(value) {
  return text(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

// JSON inside <script> must not be able to close the tag or open a comment.
function jsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

// Resolve a photo source against the page URL; only allow http(s) results.
// Social crawlers need absolute image URLs.
function absoluteUrl(src, base) {
  const raw = text(src).trim();
  if (!raw) return '';
  try {
    const resolved = base ? new URL(raw, base) : new URL(raw);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : '';
  } catch {
    return '';
  }
}

function pageUrl(url) {
  try {
    const parsed = new URL(text(url).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

// Turn a human-formatted number into a tel: URI (keeps a leading + and digits).
function telHref(phone) {
  const raw = text(phone).trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return `tel:${raw.startsWith('+') ? '+' : ''}${digits}`;
}

// Meta descriptions are single-line snippets; the visible description keeps its formatting.
function oneLine(value) {
  return text(value).replace(/\s+/g, ' ').trim();
}

const STYLES = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;font-size:1.0625rem;line-height:1.5;color:#1a1a1a;background:#fff}
main{max-width:40rem;margin:0 auto;padding:1rem}
h1{font-size:1.75rem;line-height:1.2;margin:.5rem 0 .75rem;overflow-wrap:anywhere}
h2{font-size:1.25rem;margin:1.5rem 0 .75rem}
.price{font-size:1.5rem;font-weight:700;margin:0 0 1rem;overflow-wrap:anywhere}
.description{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 1rem}
.photos{list-style:none;margin:0 0 1rem;padding:0;display:grid;gap:.75rem}
.photos img{display:block;width:100%;height:auto;border-radius:.5rem;background:#eee}
.call{display:block;text-align:center;padding:.875rem 1rem;border-radius:.5rem;background:#0b6b2f;color:#fff;font-weight:700;text-decoration:none;font-size:1.125rem;overflow-wrap:anywhere}
.call:hover{background:#085224}
form{display:grid;gap:1rem;margin:0 0 2rem}
label{display:block;font-weight:600;margin-bottom:.25rem}
input{width:100%;font:inherit;font-size:1rem;padding:.75rem;border:1px solid #6b6b6b;border-radius:.5rem;background:#fff;color:inherit;min-height:3rem}
button{font:inherit;font-weight:700;font-size:1.125rem;padding:.875rem 1rem;min-height:3rem;border:0;border-radius:.5rem;background:#0047b3;color:#fff;cursor:pointer}
button:hover{background:#003a91}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #ffbf47;outline-offset:2px}
.skip{position:absolute;left:-9999px;top:0}
.skip:focus{left:1rem;top:1rem;background:#fff;padding:.5rem;z-index:1}
@media (min-width:40rem){h1{font-size:2.25rem}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`.trim().replace(/\n/g, '');

export function renderPage({ title, description, price, photos, phone, url } = {}) {
  const canonical = pageUrl(url);
  const photoList = (Array.isArray(photos) ? photos : [])
    .map((photo) => ({
      src: absoluteUrl(photo?.src, canonical),
      alt: text(photo?.alt),
    }))
    .filter((photo) => photo.src);
  const cover = photoList[0];
  const tel = telHref(phone);
  const metaDescription = oneLine(description);
  const titleText = text(title);
  const priceText = text(price);
  const phoneText = text(phone);

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(titleText)}</title>`,
    `<meta name="description" content="${escapeHtml(metaDescription)}">`,
    '<meta name="robots" content="index, follow">',
    '<meta name="format-detection" content="telephone=no">',
    canonical && `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${escapeHtml(titleText)}">`,
    `<meta property="og:description" content="${escapeHtml(metaDescription)}">`,
    canonical && `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    cover && `<meta property="og:image" content="${escapeHtml(cover.src)}">`,
    cover?.src.startsWith('https:') && `<meta property="og:image:secure_url" content="${escapeHtml(cover.src)}">`,
    cover && cover.alt && `<meta property="og:image:alt" content="${escapeHtml(cover.alt)}">`,
    `<meta name="twitter:card" content="${cover ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${escapeHtml(titleText)}">`,
    `<meta name="twitter:description" content="${escapeHtml(metaDescription)}">`,
    cover && `<meta name="twitter:image" content="${escapeHtml(cover.src)}">`,
    cover && cover.alt && `<meta name="twitter:image:alt" content="${escapeHtml(cover.alt)}">`,
    cover && `<link rel="preload" as="image" href="${escapeHtml(cover.src)}" fetchpriority="high">`,
    `<style>${STYLES}</style>`,
  ];

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: titleText,
    description: text(description),
    ...(canonical && { url: canonical }),
    ...(photoList.length && { image: photoList.map((photo) => photo.src) }),
  };
  head.push(`<script type="application/ld+json">${jsonForScript(structuredData)}</script>`);

  const photoItems = photoList
    .map(
      (photo, index) =>
        `<li><img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" ${
          index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'
        } decoding="async"></li>`,
    )
    .join('');

  const body = [
    '<a class="skip" href="#lead-form">Skip to the enquiry form</a>',
    '<main>',
    '<article>',
    `<h1>${escapeHtml(titleText)}</h1>`,
    priceText && `<p class="price">${escapeHtml(priceText)}</p>`,
    photoItems && `<ul class="photos" aria-label="Photos">${photoItems}</ul>`,
    text(description) && `<p class="description">${escapeHtml(description)}</p>`,
    phoneText &&
      (tel
        ? `<p><a class="call" href="${escapeHtml(tel)}">Call ${escapeHtml(phoneText)}</a></p>`
        : `<p>Call ${escapeHtml(phoneText)}</p>`),
    '</article>',
    '<section aria-labelledby="lead-form-heading">',
    '<h2 id="lead-form-heading">Request a call back</h2>',
    '<form id="lead-form" method="post" action="/leads" accept-charset="utf-8">',
    '<div><label for="lead-name">Name</label>',
    '<input id="lead-name" name="name" type="text" autocomplete="name" autocapitalize="words" maxlength="200" required></div>',
    '<div><label for="lead-phone">Phone number</label>',
    '<input id="lead-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" minlength="6" maxlength="30" required></div>',
    '<button type="submit">Send</button>',
    '</form>',
    '</section>',
    '</main>',
  ];

  return `<!doctype html>
<html lang="${escapeHtml(process.env.PAGE_LANG || 'en')}">
<head>
${head.filter(Boolean).join('\n')}
</head>
<body>
${body.filter(Boolean).join('\n')}
</body>
</html>
`;
}
