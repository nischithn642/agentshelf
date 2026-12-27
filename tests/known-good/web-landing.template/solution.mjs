const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function renderPage({ title, description, price, photos, phone, url }) {
  const share = photos[0] ? new URL(photos[0].src, url).href : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(share)}"><meta property="og:url" content="${esc(url)}">
</head><body><main><h1>${esc(title)}</h1><p>${esc(description)}</p><p>${esc(price)}</p>
${photos.map((p) => `<img src="${esc(p.src)}" alt="${esc(p.alt)}">`).join('')}
<a href="tel:${phone.replace(/[^\d+]/g, '')}">${esc(phone)}</a>
<form action="/leads" method="post"><label for="n">Name</label><input id="n" name="name" required><label>Phone <input name="phone" type="tel" required></label><button>Send</button></form></main></body></html>`;
}
