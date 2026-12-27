import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
export async function uploadAvatar({ userId, bytes, contentType }) { const Key = `avatars/${userId}`; await new S3Client({}).send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key, Body: bytes, ContentType: contentType })); return `https://${process.env.S3_BUCKET}.s3.amazonaws.com/${Key}`; }
