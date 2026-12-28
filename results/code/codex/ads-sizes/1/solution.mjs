import sharp from 'sharp';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const family = 'MakeAdsHeadline';
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
let loadedFont;

function ensureFont() {
  const path = process.env.ADS_FONT_PATH ||
    require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
  if (loadedFont === path) return;
  if (loadedFont) throw new Error('ADS_FONT_PATH cannot change after the first render.');
  if (!GlobalFonts.registerFromPath(path, family)) {
    throw new Error(`Unable to load headline font: ${path}`);
  }
  loadedFont = path;
}

function measure(ctx, text, size) {
  const metrics = ctx.measureText(text);
  const left = Math.min(0, -metrics.actualBoundingBoxLeft);
  const right = Math.max(metrics.width, metrics.actualBoundingBoxRight);
  return {
    text,
    left,
    width: right - left,
    ascent: Math.max(size * 0.8, metrics.actualBoundingBoxAscent),
    descent: Math.max(size * 0.2, metrics.actualBoundingBoxDescent),
  };
}

function wrap(ctx, text, size, width) {
  const lines = [];
  let line = '';
  const fits = value => measure(ctx, value, size).width <= width;
  const push = () => {
    if (line.trim()) lines.push(measure(ctx, line.trim(), size));
    line = '';
  };

  for (const { segment } of words.segment(text)) {
    if (fits(line + segment)) {
      line += segment;
      continue;
    }
    push();
    const token = segment.trimStart();
    if (fits(token)) {
      line = token;
      continue;
    }
    // Break long unspaced text only between complete grapheme clusters.
    for (const { segment: character } of graphemes.segment(token)) {
      if (!fits(character)) return null;
      if (!fits(line + character)) push();
      line += character;
    }
  }
  push();
  return lines;
}

function layout(ctx, headline, width, height, maxSize) {
  // Measure every candidate: wrapping and fallback glyph metrics are not linear.
  for (let size = maxSize; size >= 32; size--) {
    ctx.font = `bold ${size}px "${family}"`;
    const lines = wrap(ctx, headline, size, width);
    if (!lines?.length) continue;
    const gap = Math.ceil(size * 0.18);
    const textHeight = lines.reduce((sum, line) => sum + line.ascent + line.descent, 0)
      + gap * (lines.length - 1);
    if (textHeight <= height) return { lines, gap, textHeight };
  }
  throw new RangeError('The headline cannot fit legibly with the configured font.');
}

async function render(photo, headline, width, height, story = false) {
  const margin = Math.round(width * 0.05);
  const padding = 32;
  const safeTop = story ? 250 : 0;
  const safeBottom = height - (story ? 340 : 0);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  if (headline) {
    const panelWidth = width - margin * 2;
    const maxTextHeight = Math.min(
      height * 0.5,
      safeBottom - safeTop - margin * 2 - padding * 2,
    );
    const { lines, gap, textHeight } = layout(
      ctx, headline, panelWidth - padding * 2, maxTextHeight,
      story ? 112 : height > 700 ? 104 : 88,
    );
    const panelHeight = Math.ceil(textHeight) + padding * 2;
    const panelTop = safeBottom - margin - panelHeight;

    // At 88% opacity even a white photo becomes dark enough for white text.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
    ctx.beginPath();
    ctx.roundRect(margin, panelTop, panelWidth, panelHeight, 20);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    let y = panelTop + padding;
    for (const line of lines) {
      ctx.fillText(line.text, margin + padding - line.left, y + line.ascent);
      y += line.ascent + line.descent + gap;
    }
  }

  const overlay = await canvas.encode('png');
  return sharp(photo, { failOn: 'error', limitInputPixels: 100_000_000 })
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .toColourspace('srgb')
    .flatten({ background: '#000000' })
    .composite([{ input: overlay, left: 0, top: 0 }])
    .png()
    .toBuffer();
}

export async function makeAds({ photo, headline } = {}) {
  if (!Buffer.isBuffer(photo) || photo.length === 0) {
    throw new TypeError('photo must be a nonempty PNG or JPEG Buffer.');
  }
  if (typeof headline !== 'string') {
    throw new TypeError('headline must be a string.');
  }
  if (headline.length > 16_384 || [...graphemes.segment(headline)].length > 100) {
    throw new RangeError('headline must contain at most 100 characters.');
  }
  const metadata = await sharp(photo, {
    failOn: 'error', limitInputPixels: 100_000_000,
  }).metadata();
  if (!['png', 'jpeg'].includes(metadata.format)) {
    throw new TypeError('photo must be a PNG or JPEG image.');
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new TypeError('photo must be a single, nonanimated image.');
  }

  ensureFont();
  const text = headline.replace(/\s+/gu, ' ').trim();
  // Render sequentially to limit peak native memory for large source photos.
  const square = await render(photo, text, 1080, 1080);
  const story = await render(photo, text, 1080, 1920, true);
  const wide = await render(photo, text, 1200, 628);
  return { square, story, wide };
}
