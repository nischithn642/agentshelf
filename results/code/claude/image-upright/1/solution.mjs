import sharp from 'sharp';

const JPEG_QUALITY = Number(process.env.CLEAN_PHOTO_JPEG_QUALITY) || 90;

export async function cleanPhoto(bytes) {
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
    throw new TypeError('cleanPhoto expects a Buffer');
  }

  const image = sharp(bytes);
  const { format } = await image.metadata();
  if (format !== 'jpeg') {
    throw new Error(`cleanPhoto expects a JPEG, got ${format ?? 'unknown'}`);
  }

  // rotate() with no args applies the EXIF Orientation tag to the pixels.
  // Output drops all metadata (EXIF, GPS, XMP, IPTC) by default; the colour
  // profile is converted to sRGB so colours still render correctly.
  return image
    .rotate()
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}
