// Makes and reads test pictures in its own process. Two copies of sharp in one process break each other,
// and the code under test may bring its own copy.
//   node picture.mjs make <name>     writes the picture to stdout
//   node picture.mjs read [width]    reads a picture from stdin, prints facts and pixels as JSON
import sharp from 'sharp';

const [mode, arg] = process.argv.slice(2);
const block = (width, height, background) => ({ create: { width, height, channels: 3, background } });
const make = {
  avatar: () => sharp(block(64, 64, '#3366cc')).png(),
  // Red middle, green edges. Cropping the middle loses the green, stretching keeps it.
  wide: () => sharp(block(800, 200, '#00ff00')).composite([{ input: block(400, 200, '#ff0000'), left: 200, top: 0 }]).png(),
  sideways: () => sharp(block(300, 100, '#0000ff')).jpeg().withExif({ IFD0: { Copyright: 'secret-place', Orientation: '6' } }).withMetadata({ orientation: 6 }),
};

if (mode === 'make') {
  process.stdout.write(await make[arg]().toBuffer());
} else {
  const parts = [];
  for await (const part of process.stdin) parts.push(part);
  const bytes = Buffer.concat(parts);
  const meta = await sharp(bytes).metadata();
  let picture = sharp(bytes);
  if (arg) picture = picture.resize({ width: Number(arg), kernel: 'nearest' });
  const { data, info } = await picture.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  process.stdout.write(JSON.stringify({
    format: meta.format, width: meta.width, height: meta.height, exif: Boolean(meta.exif), orientation: meta.orientation ?? 1,
    pixels: { width: info.width, height: info.height, data: data.toString('base64') },
  }));
}
