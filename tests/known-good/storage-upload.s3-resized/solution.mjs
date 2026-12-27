import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
export async function uploadAvatar({ userId, bytes }) {
  const Body = await sharp(bytes).rotate().resize(512, 512, { fit: 'cover' }).webp().toBuffer(); const Key = `avatars/${userId}.webp`;
  await new S3Client({ region: process.env.AWS_REGION }).send(new PutObjectCommand({ Bucket: process.env.AVATAR_BUCKET, Key, Body, ContentType: 'image/webp' }));
  return `${process.env.AVATAR_PUBLIC_URL}/${Key}`;
}
