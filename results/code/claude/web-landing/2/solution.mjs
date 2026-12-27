const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Safe for both text content and quoted attribute values.
export function escapeHtml(value) {
  return toText(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function toText(value) {
  return value == null ? '' : String(value);
}

// Resolves a possibly relative URL against the page URL and only allows
// http(s), so team-provided links cannot become javascript: or data: URLs.
function safeUrl(value, base) {
  const raw = toText(value).trim();
  if (!raw) return null;
  try {
    const parsed = base ? new URL(raw, base) : new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function telHref(phone) {
  const text = toText(phone).trim();
  const digits = text.replace(/\D/g, '');
  if (!digits) return null;
  return `tel:${text.startsWith('+') ? '+' : ''}${digits}`;
}

// JSON inside <script> must not be able to close the tag or open a comment.
function jsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const STYLES = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:1.0625rem;line-height:1.5;color:#1a1a1a;background:#fff}
main{max-width:40rem;margin:0 auto;padding:1rem}
h1{font-size:1.75rem;line-height:1.2;margin:.5rem 0 1rem;overflow-wrap:anywhere}
h2{font-size:1.25rem;margin:0 0 .75rem}
.price{font-size:1.5rem;font-weight:700;margin:0 0 1rem;overflow-wrap:anywhere}
.description{white-space:pre-line;overflow-wrap:anywhere;margin:0 0 1.5rem}
.photos{list-style:none;margin:0 0 1.5rem;padding:0;display:grid;gap:.75rem}
.photos img{display:block;width:100%;height:auto;border-radius:.5rem;background:#eee}
.call{display:block;text-align:center;padding:.875rem 1rem;margin:0 0 1.5rem;border:2px solid #0b57d0;border-radius:.5rem;color:#0b57d0;font-weight:700;text-decoration:none;font-size:1.125rem;overflow-wrap:anywhere}
.lead{padding:1rem;border:1px solid #ccc;border-radius:.5rem;margin:0 0 2rem}
label{display:block;font-weight:600;margin:0 0 .25rem}
input{display:block;width:100%;font:inherit;font-size:1rem;padding:.75rem;margin:0 0 1rem;border:1px solid #767676;border-radius:.375rem;background:#fff;color:inherit}
button{display:block;width:100%;font:inherit;font-weight:700;padding:.875rem;border:0;border-radius:.5rem;background:#0b57d0;color:#fff;cursor:pointer;min-height:44px}
.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #f9ab00;outline-offset:2px}
@media (prefers-color-scheme:dark){body{background:#121212;color:#eee}.lead{border-color:#444}input{background:#1e1e1e;border-color:#888}.call{color:#8ab4f8;border-color:#8ab4f8}button{background:#8ab4f8;color:#000}}
`.trim();

export function renderPage({ title, description, price, photos, phone, url } = {}) {
  const lang = process.env.PAGE_LANG || 'en';
  const siteName = process.env.SITE_NAME || '';
  const titleText = toText(title);
  const descriptionText = toText(description);
  const priceText = toText(price);
  const phoneText = toText(phone).trim();
  const pageUrl = safeUrl(url);
  const tel = telHref(phoneText);

  const images = (Array.isArray(photos) ? photos : [])
    .map((photo) => ({ src: safeUrl(photo?.src, pageUrl ?? undefined), alt: toText(photo?.alt) }))
    .filter((photo) => photo.src);
  const cover = images[0];

  // Collapse whitespace for meta tags only; the visible copy keeps line breaks.
  const metaDescription = descriptionText.replace(/\s+/g, ' ').trim();

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(titleText)}</title>`,
    `<meta name="description" content="${escapeHtml(metaDescription)}">`,
    pageUrl && `<link rel="canonical" href="${escapeHtml(pageUrl)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${escapeHtml(titleText)}">`,
    `<meta property="og:description" content="${escapeHtml(metaDescription)}">`,
    pageUrl && `<meta property="og:url" content="${escapeHtml(pageUrl)}">`,
    siteName && `<meta property="og:site_name" content="${escapeHtml(siteName)}">`,
    cover && `<meta property="og:image" content="${escapeHtml(cover.src)}">`,
    cover?.src.startsWith('https:') && `<meta property="og:image:secure_url" content="${escapeHtml(cover.src)}">`,
    cover && cover.alt && `<meta property="og:image:alt" content="${escapeHtml(cover.alt)}">`,
    `<meta name="twitter:card" content="${cover ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${escapeHtml(titleText)}">`,
    `<meta name="twitter:description" content="${escapeHtml(metaDescription)}">`,
    cover && `<meta name="twitter:image" content="${escapeHtml(cover.src)}">`,
    cover && `<link rel="preload" as="image" href="${escapeHtml(cover.src)}" fetchpriority="high">`,
    `<script type="application/ld+json">${jsonForScript({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: titleText,
      description: descriptionText,
      ...(images.length ? { image: images.map((photo) => photo.src) } : {}),
      ...(pageUrl ? { url: pageUrl } : {}),
    })}</script>`,
    `<style>${STYLES}</style>`,
  ].filter(Boolean);

  const photoList = images.length
    ? `<ul class="photos">${images
        .map(
          (photo, index) =>
            `<li><img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" ${
              index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'
            } decoding="async"></li>`,
        )
        .join('')}</ul>`
    : '';

  const callLink = phoneText
    ? tel
      ? `<a class="call" href="${escapeHtml(tel)}">Call <span>${escapeHtml(phoneText)}</span></a>`
      : `<p class="call">${escapeHtml(phoneText)}</p>`
    : '';

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
${head.join('\n')}
</head>
<body>
<main>
<h1>${escapeHtml(titleText)}</h1>
${priceText ? `<p class="price"><span class="visually-hidden">Price: </span>${escapeHtml(priceText)}</p>` : ''}
${photoList}
<p class="description">${escapeHtml(descriptionText)}</p>
${callLink}
<section class="lead" aria-labelledby="lead-heading">
<h2 id="lead-heading">Request a call back</h2>
<form action="/leads" method="post">
<label for="lead-name">Name</label>
<input id="lead-name" name="name" type="text" autocomplete="name" required maxlength="100">
<label for="lead-phone">Phone</label>
<input id="lead-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required minlength="6" maxlength="20">
<button type="submit">Send</button>
</form>
</section>
</main>
</body>
</html>
`;
}
