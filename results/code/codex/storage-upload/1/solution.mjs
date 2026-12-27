import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import sharp from 'sharp';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 25_000_000;
const FORMATS = new Map([
  ['image/jpeg', 'jpeg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function storageConfig() {
  const bucket = requiredEnv('AVATAR_S3_BUCKET');
  const region = requiredEnv('AWS_REGION');
  const accessKeyId = requiredEnv('AWS_ACCESS_KEY_ID');
  const secretAccessKey = requiredEnv('AWS_SECRET_ACCESS_KEY');
  const publicBase = new URL(requiredEnv('AVATAR_PUBLIC_BASE_URL'));
  if (
    publicBase.protocol !== 'https:' || publicBase.username ||
    publicBase.password || publicBase.search || publicBase.hash
  ) {
    throw new Error('AVATAR_PUBLIC_BASE_URL must be an HTTPS URL without credentials, query, or fragment');
  }
  if (!publicBase.pathname.endsWith('/')) publicBase.pathname += '/';
  return {
    bucket,
    publicBase,
    clientConfig: {
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
        ...(process.env.AWS_SESSION_TOKEN
          ? { sessionToken: process.env.AWS_SESSION_TOKEN }
          : {}),
      },
      maxAttempts: 3,
    },
  };
}

export async function uploadAvatar({ userId, bytes, contentType } = {}) {
  if (typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
    throw new TypeError('userId must contain 1–128 letters, digits, underscores, or hyphens');
  }
  if (!Buffer.isBuffer(bytes)) throw new TypeError('bytes must be a Buffer');
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new RangeError('Avatar must contain between 1 byte and 10 MiB');
  }
  const format = typeof contentType === 'string'
    ? FORMATS.get(contentType.trim().toLowerCase())
    : undefined;
  if (!format) throw new TypeError('contentType must be image/jpeg, image/png, or image/webp');

  const config = storageConfig();
  const input = Buffer.from(bytes);
  let body;
  try {
    const pipeline = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
    const metadata = await pipeline.metadata();
    if (metadata.format !== format) {
      throw new Error('Image format does not match contentType');
    }
    if ((metadata.pages ?? 1) !== 1) throw new Error('Animated images are not supported');
    body = await pipeline
      .rotate()
      .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
      .webp({ quality: 85 })
      .timeout({ seconds: 10 })
      .toBuffer();
  } catch (cause) {
    throw new Error('Avatar must be a valid, non-animated JPEG, PNG, or WebP image of at most 25 megapixels', { cause });
  }

  const key = `avatars/${userId}/${randomUUID()}.webp`;
  const url = new URL(key, config.publicBase).href;
  const client = new S3Client(config.clientConfig);
  try {
    await client.send(new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentLength: body.length,
      ContentType: 'image/webp',
      ContentDisposition: 'inline',
      CacheControl: 'public, max-age=31536000, immutable',
      ServerSideEncryption: 'AES256',
    }), { abortSignal: AbortSignal.timeout(30_000) });
    return url;
  } finally {
    client.destroy();
  }
}
