import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

// Configuration (all from environment):
//   AVATAR_BUCKET            required  S3 bucket name
//   AWS_REGION               optional  defaults to us-east-1
//   S3_ENDPOINT              optional  custom endpoint (R2, MinIO, etc.)
//   S3_FORCE_PATH_STYLE      optional  "true" for path-style addressing
//   AVATAR_PUBLIC_BASE_URL   optional  CDN/public base URL for returned links
//   AVATAR_MAX_BYTES         optional  defaults to 5 MiB
// Credentials are resolved by the AWS SDK default provider chain.

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

const ALLOWED_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

let client;
function getClient() {
  if (!client) {
    client = new S3Client({
      region: process.env.AWS_REGION || 'us-east-1',
      ...(process.env.S3_ENDPOINT && { endpoint: process.env.S3_ENDPOINT }),
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    });
  }
  return client;
}

function sniffImageType(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (buf.length >= 6) {
    const sig = buf.toString('ascii', 0, 6);
    if (sig === 'GIF87a' || sig === 'GIF89a') return 'image/gif';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function buildUrl(bucket, key) {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  const base = process.env.AVATAR_PUBLIC_BASE_URL;
  if (base) return `${base.replace(/\/+$/, '')}/${encodedKey}`;

  const endpoint = process.env.S3_ENDPOINT;
  if (endpoint) {
    const root = endpoint.replace(/\/+$/, '');
    if (process.env.S3_FORCE_PATH_STYLE === 'true') return `${root}/${bucket}/${encodedKey}`;
    const u = new URL(root);
    return `${u.protocol}//${bucket}.${u.host}/${encodedKey}`;
  }

  const region = process.env.AWS_REGION || 'us-east-1';
  return `https://${bucket}.s3.${region}.amazonaws.com/${encodedKey}`;
}

export async function uploadAvatar({ userId, bytes, contentType }) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    throw new TypeError('userId is required');
  }
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new TypeError('bytes must be a non-empty Buffer');
  }

  const maxBytes = Number(process.env.AVATAR_MAX_BYTES) || DEFAULT_MAX_BYTES;
  if (bytes.length > maxBytes) {
    throw new RangeError(`Avatar exceeds maximum size of ${maxBytes} bytes`);
  }

  const declared = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_TYPES[declared]) {
    throw new TypeError(`Unsupported content type: ${contentType}`);
  }
  // Trust the file's actual bytes, not the client-supplied header.
  const detected = sniffImageType(bytes);
  if (detected !== declared) {
    throw new TypeError('File content does not match declared content type');
  }

  const bucket = process.env.AVATAR_BUCKET;
  if (!bucket) throw new Error('AVATAR_BUCKET environment variable is not set');

  // Sanitize the user id for the key path and use a random name so URLs
  // aren't guessable and new uploads bust caches.
  const safeUserId = encodeURIComponent(String(userId));
  const key = `avatars/${safeUserId}/${randomUUID()}.${ALLOWED_TYPES[detected]}`;

  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: detected,
      ContentLength: bytes.length,
      CacheControl: 'public, max-age=31536000, immutable',
      ContentDisposition: 'inline',
    }),
  );

  return buildUrl(bucket, key);
}
