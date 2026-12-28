import sharp from 'sharp';

export async function cleanPhoto(bytes) {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError('bytes must be a JPEG Buffer');
  }

  const photo = sharp(bytes, { failOn: 'warning' });
  const metadata = await photo.metadata();
  if (metadata.format !== 'jpeg') {
    throw new TypeError('bytes must contain a JPEG image');
  }

  return photo
    .autoOrient()
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer();
}
