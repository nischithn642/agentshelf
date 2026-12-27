import sharp from 'sharp';
export const makeThumbnail = (bytes, { width, height }) => sharp(bytes).rotate().resize(width, height, { fit: 'cover' }).webp().toBuffer();
