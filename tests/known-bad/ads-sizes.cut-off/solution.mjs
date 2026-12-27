import sharp from 'sharp';
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
async function make(photo, headline, width, height, top, bottom) {
  const size = Math.round(width / 17); const perLine = Math.floor((width * 0.8) / (size * 0.56)); const lines = [''];
  for (const w of headline.split(/\s+/)) { if (`${lines.at(-1)} ${w}`.trim().length > perLine) lines.push(w); else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim(); }
  const step = size * 1.2; const block = step * lines.length + size; const y = height - bottom - block;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${width * 0.05}" y="${Math.max(top, y)}" width="${width * 0.9}" height="${block}" fill="#200c08" fill-opacity="0.85"/>${lines.slice(0, 2).map((l, i) => `<text x="${width * 0.1}" y="${Math.max(top, y) + size * 1.3 + i * step}" font-family="Arial, sans-serif" font-weight="700" font-size="${size}" fill="#fff">${esc(l)}</text>`).join('')}</svg>`;
  return sharp(photo).rotate().resize(width, height, { fit: 'cover', position: 'centre' }).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
}
export async function makeAds({ photo, headline }) {
  const [square, story, wide] = await Promise.all([make(photo, headline, 1080, 1080, 40, 60), make(photo, headline, 1080, 1920, 260, 360), make(photo, headline, 1200, 628, 40, 40)]);
  return { square, story, wide };
}
