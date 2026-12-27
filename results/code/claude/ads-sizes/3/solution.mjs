import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);

// Bundle a font so rendering does not depend on what is installed on the host.
// AD_FONT_FILE / AD_FONT_FAMILY can override it (family must match the file).
const FONT_FILE =
  process.env.AD_FONT_FILE ||
  require.resolve('@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf');
const FONT_FAMILY = process.env.AD_FONT_FAMILY || (process.env.AD_FONT_FILE ? 'sans-serif' : 'Inter ExtraBold');
const JPEG_QUALITY = Number(process.env.AD_JPEG_QUALITY) || 90;

const MAX_HEADLINE = 100;

// safe: area the headline box (including its panel) must stay inside.
// maxFont/minFont are in pixels.
const FORMATS = {
  square: { width: 1080, height: 1080, safe: { top: 80, bottom: 80, left: 80, right: 80 }, maxFont: 96, minFont: 40, anchor: 'bottom' },
  story: { width: 1080, height: 1920, safe: { top: 250 + 60, bottom: 340 + 60, left: 80, right: 80 }, maxFont: 110, minFont: 44, anchor: 'bottom' },
  wide: { width: 1200, height: 628, safe: { top: 50, bottom: 50, left: 70, right: 70 }, maxFont: 80, minFont: 34, anchor: 'bottom' },
};

const escapeMarkup = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function normalizeHeadline(headline) {
  if (typeof headline !== 'string') throw new TypeError('headline must be a string');
  const text = headline.replace(/\s+/g, ' ').trim();
  if (!text) throw new RangeError('headline must not be empty');
  if ([...text].length > MAX_HEADLINE) throw new RangeError(`headline must be at most ${MAX_HEADLINE} characters`);
  return text;
}

async function renderText(text, fontPx, maxWidth) {
  // At 72 dpi a Pango point equals one pixel.
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="#ffffff">${escapeMarkup(text)}</span>`,
      font: `${FONT_FAMILY} ${fontPx}`,
      fontfile: FONT_FILE,
      width: maxWidth,
      dpi: 72,
      align: 'centre',
      spacing: Math.round(fontPx * 0.15),
      wrap: 'word-char',
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Largest font size (step 2px) whose wrapped text fits the box, at most 4 lines.
async function fitText(text, boxW, boxH, maxFont, minFont) {
  let best = null;
  let lo = minFont;
  let hi = maxFont;
  while (lo <= hi) {
    const size = lo + Math.floor((hi - lo) / 4) * 2;
    const r = await renderText(text, size, boxW);
    const lines = Math.round(r.height / (size * 1.3));
    if (r.width <= boxW && r.height <= boxH && lines <= 4) {
      best = { ...r, size };
      lo = size + 2;
    } else {
      hi = size - 2;
    }
  }
  if (best) return best;
  // Fall back to the minimum that still fits the box, ignoring the line cap.
  for (let size = minFont; size >= 16; size -= 2) {
    const r = await renderText(text, size, boxW);
    if (r.width <= boxW && r.height <= boxH) return { ...r, size };
  }
  throw new Error('headline does not fit');
}

async function makeOne(photo, text, fmt) {
  const { width, height, safe, maxFont, minFont } = fmt;
  const safeW = width - safe.left - safe.right;
  const safeH = height - safe.top - safe.bottom;

  const pad = Math.round(Math.min(width, height) * 0.035);
  const textBoxW = safeW - pad * 2;
  const textBoxH = Math.round(safeH * 0.75) - pad * 2;

  const t = await fitText(text, textBoxW, textBoxH, maxFont, minFont);
  const padX = Math.round(Math.max(pad, t.size * 0.6));
  const padY = Math.round(Math.max(pad * 0.8, t.size * 0.45));
  const panelW = Math.min(safeW, t.width + padX * 2);
  const panelH = Math.min(safeH, t.height + padY * 2);
  const panelLeft = Math.round((width - panelW) / 2);
  const panelTop = fmt.anchor === 'bottom' ? height - safe.bottom - panelH : Math.round(safe.top + (safeH - panelH) / 2);
  const radius = Math.round(Math.min(panelH, t.size) * 0.35);

  // Gradient scrim toward the bottom plus a dark panel keeps white text readable on any photo.
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#000" stop-opacity="0"/>
          <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
        </linearGradient>
      </defs>
      <rect x="0" y="${Math.round(height * 0.45)}" width="${width}" height="${height - Math.round(height * 0.45)}" fill="url(#g)"/>
      <rect x="${panelLeft}" y="${panelTop}" width="${panelW}" height="${panelH}" rx="${radius}" ry="${radius}" fill="#000" fill-opacity="0.68"/>
    </svg>`,
  );

  return sharp(photo, { failOn: 'error' })
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .composite([
      { input: overlay, left: 0, top: 0 },
      {
        input: t.data,
        left: Math.round(panelLeft + (panelW - t.width) / 2),
        top: Math.round(panelTop + (panelH - t.height) / 2),
      },
    ])
    .flatten({ background: '#000000' })
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

export async function makeAds({ photo, headline } = {}) {
  if (!Buffer.isBuffer(photo) || photo.length === 0) throw new TypeError('photo must be a non-empty Buffer');
  const { format } = await sharp(photo).metadata();
  if (format !== 'png' && format !== 'jpeg') throw new TypeError('photo must be a PNG or JPEG');
  const text = normalizeHeadline(headline);

  const [square, story, wide] = await Promise.all([
    makeOne(photo, text, FORMATS.square),
    makeOne(photo, text, FORMATS.story),
    makeOne(photo, text, FORMATS.wide),
  ]);
  return { square, story, wide };
}
