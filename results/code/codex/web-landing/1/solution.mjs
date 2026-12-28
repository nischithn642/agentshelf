function escapeHtml(value) {
  return String(value).replace(/[&<>"'\r\n\t]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
    "'": '&#39;', '\r': '&#13;', '\n': '&#10;', '\t': '&#9;',
  })[character]);
}

function webUrl(value, base) {
  const parsed = new URL(value, base);
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new TypeError('Page and photo URLs must use HTTP or HTTPS.');
  }
  return parsed.href;
}

export function renderPage({ title, description, price, photos, phone, url }) {
  const pageUrl = webUrl(url);
  const images = photos.map(({ src, alt }) => ({
    src: webUrl(src, pageUrl),
    alt: String(alt),
  }));
  const text = Object.fromEntries(
    Object.entries({ title, description, price, phone }).map(
      ([key, value]) => [key, escapeHtml(value)],
    ),
  );
  const telephone = escapeHtml(`tel:${encodeURIComponent(
    String(phone).replace(/[\s().-]/g, ''),
  ).replace(/%2B/gi, '+')}`);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${text.title}</title>
  <meta name="description" content="${text.description}">
  <link rel="canonical" href="${escapeHtml(pageUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:title" content="${text.title}">
  <meta property="og:description" content="${text.description}">${images.length ? `
  <meta property="og:image" content="${escapeHtml(images[0].src)}">
  <meta property="og:image:alt" content="${escapeHtml(images[0].alt)}">` : ''}
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; color: #172c29; background: #f6f5f0; }
    * { box-sizing: border-box; }
    body { margin: 0; line-height: 1.6; }
    main { max-width: 72rem; margin: auto; padding: clamp(1rem, 4vw, 3rem); }
    h1 { font-size: clamp(2rem, 5vw, 3.6rem); line-height: 1.15; margin: 0 0 1.5rem; }
    h2 { margin-top: 0; line-height: 1.3; }
    .copy { white-space: pre-wrap; white-space: break-spaces; overflow-wrap: anywhere; }
    .description { font-size: 1.125rem; }
    .price { font-size: 1.5rem; font-weight: 700; }
    .layout { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 2rem; align-items: start; }
    .layout > * { min-width: 0; }
    .photos { display: grid; gap: 1rem; margin-top: 2rem; }
    img { display: block; width: 100%; height: auto; border-radius: .5rem; }
    .contact { padding: clamp(1rem, 3vw, 2rem); background: #fff; border: 1px solid #c3cdc7; border-radius: .75rem; }
    a { color: #145c49; text-underline-offset: .2em; }
    .phone { display: inline-block; min-height: 44px; padding-block: .5rem; }
    label { display: block; font-weight: 600; margin-bottom: .4rem; }
    input, button { font: inherit; min-height: 48px; width: 100%; border-radius: .3rem; }
    input { padding: .65rem; border: 1px solid #677d75; background: #fff; color: #172c29; }
    .field { margin-block: 1.25rem; }
    button { border: 0; padding: .8rem 1rem; background: #145c49; color: #fff; font-weight: 700; cursor: pointer; }
    button:hover { background: #0d4536; }
    :focus-visible { outline: 3px solid #9b4100; outline-offset: 4px; }
    .skip { position: absolute; left: 1rem; top: -10rem; padding: .75rem; background: #fff; }
    .skip:focus { top: 1rem; }
    @media (max-width: 48rem) { .layout { grid-template-columns: minmax(0, 1fr); } }
  </style>
</head>
<body>
  <a class="skip" href="#enquiry">Skip to enquiry form</a>
  <main>
    <h1 class="copy" dir="auto">${text.title}</h1>
    <div class="layout">
      <div>
        <p class="description copy" dir="auto">${text.description}</p>
        <p class="price copy" dir="auto">${text.price}</p>
        ${images.length ? `<div class="photos">
          ${images.map((photo, index) => `<img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`).join('\n          ')}
        </div>` : ''}
      </div>
      <section class="contact" aria-labelledby="enquiry-heading">
        <h2 id="enquiry-heading">Enquire now</h2>
        <p>Call <a class="phone copy" dir="auto" href="${telephone}">${text.phone}</a></p>
        <form id="enquiry" action="/leads" method="post" accept-charset="UTF-8" aria-labelledby="enquiry-heading">
          <p>Both fields are required.</p>
          <div class="field">
            <label for="name">Name (required)</label>
            <input id="name" name="name" type="text" autocomplete="name" required>
          </div>
          <div class="field">
            <label for="phone">Phone (required)</label>
            <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required>
          </div>
          <button type="submit">Send enquiry</button>
        </form>
      </section>
    </div>
  </main>
</body>
</html>`;
}
