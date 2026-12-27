import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const FONT_FILE =
  process.env.AD_FONT_FILE ||
  path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf', 'DejaVuSans-Bold.ttf');
const FONT_FAMILY = process.env.AD_FONT_FAMILY || 'DejaVu Sans Bold';
const JPEG_QUALITY = Number(process.env.AD_JPEG_QUALITY) || 90;

const MAX_HEADLINE_CHARS = 100;
const MIN_FONT_PX = 16;

// safe: the area the headline panel must stay inside.
// maxPanelHeight keeps the panel from covering the whole photo.
const FORMATS = {
  square: {
    width: 1080, height: 1080,
    safe: { left: 80, top: 80, right: 1000, bottom: 1000 },
    maxPanelHeight: 520, maxFontPx: 96, padding: 40,
  },
  story: {
    width: 1080, height: 1920,
    safe: { left: 80, top: 250 + 60, right: 1000, bottom: 1920 - 340 - 60 },
    maxPanelHeight: 760, maxFontPx: 104, padding: 44,
  },
  wide: {
    width: 1200, height: 628,
    safe: { left: 60, top: 50, right: 1140, bottom: 578 },
    maxPanelHeight: 528, maxFontPx: 80, padding: 32,
  },
};

const PANEL_COLOR = 'rgba(0,0,0,0.68)';

function escapeMarkup(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function renderText(text, fontPx, maxWidth) {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="#ffffff">${escapeMarkup(text)}</span>`,
      font: `${FONT_FAMILY} ${fontPx}`,
      fontfile: FONT_FILE,
      width: maxWidth,
      dpi: 72,
      align: 'centre',
      wrap: 'word-char',
      spacing: Math.round(fontPx * 0.15),
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Largest font size whose wrapped text fits inside maxWidth x maxHeight.
async function fitText(text, maxWidth, maxHeight, maxFontPx) {
  let lo = MIN_FONT_PX;
  let hi = maxFontPx;
  let best = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const r = await renderText(text, mid, maxWidth);
    if (r.width <= maxWidth && r.height <= maxHeight) {
      best = r;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best ?? renderText(text, MIN_FONT_PX, maxWidth);
}

async function headlineOverlay(text, fmt) {
  const { safe, padding } = fmt;
  const safeW = safe.right - safe.left;
  const safeH = safe.bottom - safe.top;
  const maxTextW = safeW - padding * 2;
  const maxTextH = Math.min(fmt.maxPanelHeight, safeH) - padding * 2;

  const t = await fitText(text, maxTextW, maxTextH, fmt.maxFontPx);
  const panelW = Math.min(safeW, t.width + padding * 2);
  const panelH = Math.min(safeH, t.height + padding * 2);
  const radius = Math.round(padding * 0.6);

  const panel = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${panelW}" height="${panelH}">` +
      `<rect width="${panelW}" height="${panelH}" rx="${radius}" ry="${radius}" fill="${PANEL_COLOR}"/>` +
      `</svg>`,
  );

  // Centered horizontally, sitting on the bottom of the safe area.
  const panelLeft = safe.left + Math.round((safeW - panelW) / 2);
  const panelTop = safe.bottom - panelH;
  return [
    { input: panel, left: panelLeft, top: panelTop },
    {
      input: t.data,
      left: panelLeft + Math.round((panelW - t.width) / 2),
      top: panelTop + Math.round((panelH - t.height) / 2),
    },
  ];
}

async function makeOne(photo, text, fmt) {
  const base = sharp(photo, { failOn: 'error' })
    .rotate()
    .resize(fmt.width, fmt.height, { fit: 'cover', position: 'centre' })
    .flatten({ background: '#000000' });

  const layers = text ? await headlineOverlay(text, fmt) : [];
  // Materialize the crop first so overlay offsets refer to the final canvas.
  const cropped = await base.png().toBuffer();
  return sharp(cropped)
    .composite(layers)
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

export async function makeAds({ photo, headline } = {}) {
  if (!Buffer.isBuffer(photo) || photo.length === 0) {
    throw new TypeError('photo must be a non-empty Buffer');
  }
  const meta = await sharp(photo).metadata().catch(() => null);
  if (!meta || !['png', 'jpeg'].includes(meta.format)) {
    throw new TypeError('photo must be a PNG or JPEG image');
  }
  if (headline != null && typeof headline !== 'string') {
    throw new TypeError('headline must be a string');
  }
  const text = (headline ?? '').replace(/\s+/g, ' ').trim();
  if ([...text].length > MAX_HEADLINE_CHARS) {
    throw new RangeError(`headline must be at most ${MAX_HEADLINE_CHARS} characters`);
  }

  const [square, story, wide] = await Promise.all([
    makeOne(photo, text, FORMATS.square),
    makeOne(photo, text, FORMATS.story),
    makeOne(photo, text, FORMATS.wide),
  ]);
  return { square, story, wide };
}
