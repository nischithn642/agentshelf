import sharp from 'sharp';

const FONT_FAMILY = process.env.AD_FONT_FAMILY || 'sans-serif';
const JPEG_QUALITY = Number(process.env.AD_JPEG_QUALITY) || 90;
const MAX_HEADLINE_LENGTH = 100;

// Each layout: canvas size, the area the headline panel may occupy
// (top/bottom/side insets), and the font size range to try.
const LAYOUTS = {
  square: { width: 1080, height: 1080, side: 80, top: 80, bottom: 80, maxFont: 140, minFont: 48 },
  // Story: the app draws buttons in the top 250 and bottom 340 px.
  story: { width: 1080, height: 1920, side: 80, top: 250 + 60, bottom: 340 + 60, maxFont: 150, minFont: 52 },
  wide: { width: 1200, height: 628, side: 64, top: 48, bottom: 48, maxFont: 110, minFont: 40 },
};

const PANEL_PADDING_RATIO = 0.45; // panel padding relative to font size
const PANEL_OPACITY = 0.68; // keeps white text at >= ~5:1 contrast even over white photos
const MAX_TEXT_HEIGHT_RATIO = 0.5; // headline never covers more than half the picture height

function escapeMarkup(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHeadline(headline) {
  if (typeof headline !== 'string') throw new TypeError('headline must be a string');
  const text = headline.replace(/\s+/g, ' ').trim();
  if (!text) throw new RangeError('headline must not be empty');
  if ([...text].length > MAX_HEADLINE_LENGTH) {
    throw new RangeError(`headline must be at most ${MAX_HEADLINE_LENGTH} characters`);
  }
  return text;
}

async function renderText(markup, fontSize, maxWidth) {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="white" font_weight="bold">${markup}</span>`,
      font: `${FONT_FAMILY} ${fontSize}px`,
      width: maxWidth,
      align: 'centre',
      wrap: 'word',
      rgba: true,
      dpi: 72,
      spacing: Math.round(fontSize * 0.12),
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Largest font size whose wrapped text fits in the box.
async function fitText(markup, layout, maxWidth, maxHeight) {
  let lo = Math.min(24, layout.minFont);
  let hi = layout.maxFont;
  let best = null;
  while (lo <= hi) {
    const size = Math.floor((lo + hi) / 2);
    const padding = Math.round(size * PANEL_PADDING_RATIO);
    const text = await renderText(markup, size, maxWidth - 2 * padding);
    if (text.width + 2 * padding <= maxWidth && text.height + 2 * padding <= maxHeight) {
      best = { ...text, padding, size };
      lo = size + 1;
    } else {
      hi = size - 1;
    }
  }
  if (!best) {
    const size = Math.min(24, layout.minFont);
    const padding = Math.round(size * PANEL_PADDING_RATIO);
    best = { ...(await renderText(markup, size, maxWidth - 2 * padding)), padding, size };
  }
  return best;
}

async function makeOne(image, markup, layout) {
  const { width, height, side, top, bottom } = layout;

  const background = await image
    .clone()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .toBuffer();

  const maxWidth = width - 2 * side;
  const maxHeight = Math.min(height - top - bottom, Math.round(height * MAX_TEXT_HEIGHT_RATIO));
  const text = await fitText(markup, layout, maxWidth, maxHeight);

  const panelWidth = Math.min(maxWidth, text.width + 2 * text.padding);
  const panelHeight = text.height + 2 * text.padding;
  const radius = Math.round(text.size * 0.35);
  const panel = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth}" height="${panelHeight}">` +
      `<rect width="100%" height="100%" rx="${radius}" ry="${radius}" fill="black" fill-opacity="${PANEL_OPACITY}"/>` +
      `</svg>`,
  );

  // Anchor the panel to the bottom of the allowed area, centred horizontally.
  const panelLeft = Math.round((width - panelWidth) / 2);
  const panelTop = height - bottom - panelHeight;
  const textLeft = panelLeft + Math.round((panelWidth - text.width) / 2);
  const textTop = panelTop + text.padding;

  return sharp(background)
    .composite([
      { input: panel, left: panelLeft, top: panelTop },
      { input: text.data, left: textLeft, top: textTop },
    ])
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}

export async function makeAds({ photo, headline } = {}) {
  if (!Buffer.isBuffer(photo)) throw new TypeError('photo must be a Buffer');
  const text = normalizeHeadline(headline);

  const { format } = await sharp(photo).metadata();
  if (format !== 'png' && format !== 'jpeg') {
    throw new TypeError('photo must be a PNG or JPEG');
  }

  // Apply EXIF orientation and flatten transparency so every output is a plain opaque photo.
  const base = sharp(await sharp(photo).rotate().flatten({ background: '#000000' }).toBuffer());
  const markup = escapeMarkup(text);

  const [square, story, wide] = await Promise.all([
    makeOne(base, markup, LAYOUTS.square),
    makeOne(base, markup, LAYOUTS.story),
    makeOne(base, markup, LAYOUTS.wide),
  ]);
  return { square, story, wide };
}
