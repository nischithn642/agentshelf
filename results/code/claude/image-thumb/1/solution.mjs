import sharp from 'sharp';

const MAX_DIMENSION = 4096;
const MAX_INPUT_PIXELS = Number(process.env.THUMBNAIL_MAX_INPUT_PIXELS) || 100_000_000;
const QUALITY = Number(process.env.THUMBNAIL_WEBP_QUALITY) || 80;

function checkDimension(name, value) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_DIMENSION) {
    throw new RangeError(`${name} must be an integer between 1 and ${MAX_DIMENSION}`);
  }
}

export async function makeThumbnail(bytes, { width, height } = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new TypeError('bytes must be a non-empty Buffer');
  }
  checkDimension('width', width);
  checkDimension('height', height);

  return sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
    .rotate() // honor EXIF orientation before cropping
    .resize(width, height, {
      fit: 'cover',
      position: sharp.strategy.attention,
      withoutEnlargement: false,
    })
    .webp({ quality: QUALITY })
    .toBuffer();
}
