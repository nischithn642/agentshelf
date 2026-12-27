import sharp from 'sharp';
export const cleanPhoto = (bytes) => sharp(bytes).rotate().jpeg({ quality: 90 }).toBuffer();
