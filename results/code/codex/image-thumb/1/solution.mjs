import sharp from 'sharp';

export async function makeThumbnail(bytes, { width, height }) {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError('bytes must be a Buffer');
  }
  if (bytes.length === 0) {
    throw new RangeError('bytes must not be empty');
  }
  if (!Number.isSafeInteger(width) || width <= 0 ||
      !Number.isSafeInteger(height) || height <= 0) {
    throw new RangeError('width and height must be positive safe integers');
  }

  return sharp(bytes)
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .webp()
    .toBuffer();
}
