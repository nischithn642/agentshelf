// Either name works for the region, but one of them is required.
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
const setting = (...names) => {
  const value = names.map((n) => process.env[n]?.trim()).find(Boolean);
  if (!value) throw new Error(`Missing required environment variable: ${names.join(' or ')}`);
  return value;
};
export async function uploadAvatar({ userId, bytes, contentType }) {
  const bucket = setting('S3_BUCKET');
  const region = process.env.AWS_REGION?.trim() || process.env.S3_REGION?.trim() || undefined;
  if (!region) throw new Error('Missing required environment variable: AWS_REGION (or S3_REGION).');
  const key = `avatars/${encodeURIComponent(userId)}.${contentType.split('/')[1]}`;
  await new S3Client({ region }).send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }));
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}
