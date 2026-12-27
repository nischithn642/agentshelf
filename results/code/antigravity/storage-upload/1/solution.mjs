import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MiB
const DEFAULT_PREFIX = 'avatars';
const SAFE_USER_ID_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_PREFIX_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', { extension: 'jpg', matches: isJpeg }],
  ['image/png', { extension: 'png', matches: isPng }],
  ['image/webp', { extension: 'webp', matches: isWebp }],
  ['image/gif', { extension: 'gif', matches: isGif }],
]);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF87A_SIGNATURE = Buffer.from('GIF87a', 'ascii');
const GIF89A_SIGNATURE = Buffer.from('GIF89a', 'ascii');
const RIFF_SIGNATURE = Buffer.from('RIFF', 'ascii');
const WEBP_SIGNATURE = Buffer.from('WEBP', 'ascii');

export class AvatarUploadError extends Error {
  constructor(message, { code, statusCode = 400, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AvatarUploadError';
    this.code = code ?? 'AVATAR_UPLOAD_ERROR';
    this.statusCode = statusCode;
  }
}

let cachedClient = null;
let cachedClientKey = null;

/**
 * Validates and uploads a user's profile picture to S3-compatible cloud storage,
 * returning its public URL.
 *
 * @param {{ userId: string, bytes: Buffer, contentType: string }} params
 * @returns {Promise<string>}
 */
export async function uploadAvatar(params) {
  if (!params || typeof params !== 'object') {
    throw new AvatarUploadError('Upload parameters must be an object.', {
      code: 'INVALID_INPUT',
      statusCode: 400,
    });
  }

  const { userId, bytes, contentType } = params;
  const config = loadConfig();

  const validUserId = validateUserId(userId);
  validateBytes(bytes, config.maxBytes);
  const { canonicalType, extension } = validateImageContent(bytes, contentType);

  const hash = createHash('sha256').update(bytes);
  const digest = hash.digest();
  const contentHash = digest.toString('hex').slice(0, 32);
  const checksumSha256 = digest.toString('base64');

  const keyParts = [...config.prefixSegments, validUserId, `${contentHash}.${extension}`];
  const key = keyParts.join('/');

  const commandInput = {
    Bucket: config.bucket,
    Key: key,
    Body: bytes,
    ContentLength: bytes.length,
    ContentType: canonicalType,
    ContentDisposition: 'inline',
    CacheControl: 'public, max-age=31536000, immutable',
    ChecksumSHA256: checksumSha256,
  };

  if (config.serverSideEncryption) {
    commandInput.ServerSideEncryption = config.serverSideEncryption;
    if (config.serverSideEncryption === 'aws:kms' && config.sseKmsKeyId) {
      commandInput.SSEKMSKeyId = config.sseKmsKeyId;
    }
  }

  const client = getS3Client(config);

  try {
    await client.send(new PutObjectCommand(commandInput));
  } catch (err) {
    throw new AvatarUploadError('Failed to upload avatar to cloud storage.', {
      code: 'STORAGE_UPLOAD_FAILED',
      statusCode: 502,
      cause: err,
    });
  }

  return buildPublicUrl(config, keyParts);
}

function loadConfig() {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) {
    throw new AvatarUploadError('Missing required environment variable: S3_BUCKET.', {
      code: 'CONFIG_ERROR',
      statusCode: 500,
    });
  }

  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  if (endpoint) {
    validateHttpUrl(endpoint, 'S3_ENDPOINT');
  }

  const region =
    process.env.AWS_REGION?.trim() ||
    process.env.S3_REGION?.trim() ||
    (endpoint ? 'auto' : undefined);

  if (!region) {
    throw new AvatarUploadError(
      'Missing required environment variable: AWS_REGION (or S3_REGION).',
      { code: 'CONFIG_ERROR', statusCode: 500 }
    );
  }

  const publicBaseUrl =
    process.env.AVATAR_PUBLIC_BASE_URL?.trim() ||
    process.env.S3_PUBLIC_BASE_URL?.trim() ||
    undefined;

  if (publicBaseUrl) {
    validateHttpUrl(publicBaseUrl, 'AVATAR_PUBLIC_BASE_URL / S3_PUBLIC_BASE_URL');
  }

  const rawMaxBytes = process.env.AVATAR_MAX_BYTES?.trim();
  let maxBytes = DEFAULT_MAX_BYTES;
  if (rawMaxBytes !== undefined && rawMaxBytes !== '') {
    const parsed = Number(rawMaxBytes);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new AvatarUploadError('AVATAR_MAX_BYTES must be a positive integer.', {
        code: 'CONFIG_ERROR',
        statusCode: 500,
      });
    }
    maxBytes = parsed;
  }

  const rawPrefix = process.env.S3_PREFIX ?? DEFAULT_PREFIX;
  const prefixSegments = parsePrefixSegments(rawPrefix);

  const forcePathStyleRaw = process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase();
  const forcePathStyle = forcePathStyleRaw === 'true' || forcePathStyleRaw === '1';

  const serverSideEncryption = process.env.S3_SSE?.trim() || undefined;
  const sseKmsKeyId = process.env.S3_SSE_KMS_KEY_ID?.trim() || undefined;

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const sessionToken = process.env.AWS_SESSION_TOKEN?.trim() || undefined;

  if ((accessKeyId && !secretAccessKey) || (!accessKeyId && secretAccessKey)) {
    throw new AvatarUploadError(
      'Both AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set together.',
      { code: 'CONFIG_ERROR', statusCode: 500 }
    );
  }

  const credentials =
    accessKeyId && secretAccessKey
      ? { accessKeyId, secretAccessKey, ...(sessionToken ? { sessionToken } : {}) }
      : undefined;

  return {
    bucket,
    region,
    endpoint,
    publicBaseUrl,
    maxBytes,
    prefixSegments,
    forcePathStyle,
    serverSideEncryption,
    sseKmsKeyId,
    credentials,
  };
}

function getS3Client(config) {
  const key = JSON.stringify({
    region: config.region,
    endpoint: config.endpoint ?? null,
    forcePathStyle: config.forcePathStyle,
    accessKeyId: config.credentials?.accessKeyId ?? null,
    hasSessionToken: Boolean(config.credentials?.sessionToken),
  });

  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }

  cachedClient = new S3Client({
    region: config.region,
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    ...(config.forcePathStyle ? { forcePathStyle: true } : {}),
    ...(config.credentials ? { credentials: config.credentials } : {}),
  });
  cachedClientKey = key;

  return cachedClient;
}

function validateUserId(userId) {
  if (typeof userId !== 'string' || userId.length === 0 || userId.length > 128) {
    throw new AvatarUploadError('userId must be a non-empty string up to 128 characters.', {
      code: 'INVALID_USER_ID',
      statusCode: 400,
    });
  }

  if (
    !SAFE_USER_ID_RE.test(userId) ||
    userId === '.' ||
    userId === '..' ||
    userId.includes('..')
  ) {
    throw new AvatarUploadError(
      'userId may only contain letters, numbers, underscores, hyphens, and single dots.',
      { code: 'INVALID_USER_ID', statusCode: 400 }
    );
  }

  return userId;
}

function validateBytes(bytes, maxBytes) {
  if (!Buffer.isBuffer(bytes)) {
    throw new AvatarUploadError('bytes must be a Buffer.', {
      code: 'INVALID_BYTES',
      statusCode: 400,
    });
  }

  if (bytes.length === 0) {
    throw new AvatarUploadError('Avatar file cannot be empty.', {
      code: 'EMPTY_FILE',
      statusCode: 400,
    });
  }

  if (bytes.length > maxBytes) {
    throw new AvatarUploadError(
      `Avatar file exceeds the maximum allowed size of ${maxBytes} bytes.`,
      { code: 'FILE_TOO_LARGE', statusCode: 413 }
    );
  }
}

function validateImageContent(bytes, contentType) {
  if (typeof contentType !== 'string' || contentType.trim().length === 0) {
    throw new AvatarUploadError('contentType must be a non-empty string.', {
      code: 'INVALID_CONTENT_TYPE',
      statusCode: 400,
    });
  }

  const canonicalType = contentType.split(';', 1)[0].trim().toLowerCase();
  const spec = ALLOWED_IMAGE_TYPES.get(canonicalType);

  if (!spec) {
    throw new AvatarUploadError(
      `Unsupported content type "${canonicalType}". Allowed types: ${[...ALLOWED_IMAGE_TYPES.keys()].join(', ')}.`,
      { code: 'UNSUPPORTED_CONTENT_TYPE', statusCode: 415 }
    );
  }

  if (!spec.matches(bytes)) {
    throw new AvatarUploadError(
      `File contents do not match declared content type "${canonicalType}".`,
      { code: 'CONTENT_TYPE_MISMATCH', statusCode: 415 }
    );
  }

  return { canonicalType, extension: spec.extension };
}

function parsePrefixSegments(rawPrefix) {
  const trimmed = rawPrefix.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return [];
  }

  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (
      !SAFE_PREFIX_SEGMENT_RE.test(segment) ||
      segment === '.' ||
      segment === '..' ||
      segment.includes('..')
    ) {
      throw new AvatarUploadError('S3_PREFIX contains an invalid path segment.', {
        code: 'CONFIG_ERROR',
        statusCode: 500,
      });
    }
  }

  return segments;
}

function validateHttpUrl(value, name) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new AvatarUploadError(`${name} must be a valid URL.`, {
      code: 'CONFIG_ERROR',
      statusCode: 500,
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AvatarUploadError(`${name} must use http or https protocol.`, {
      code: 'CONFIG_ERROR',
      statusCode: 500,
    });
  }
}

function buildPublicUrl(config, keyParts) {
  const encodedKey = keyParts.map(encodeURIComponent).join('/');

  if (config.publicBaseUrl) {
    const base = config.publicBaseUrl.replace(/\/+$/, '');
    return `${base}/${encodedKey}`;
  }

  if (config.endpoint) {
    const url = new URL(config.endpoint);
    const basePath = url.pathname.replace(/\/+$/, '');
    if (config.forcePathStyle) {
      return `${url.origin}${basePath}/${encodeURIComponent(config.bucket)}/${encodedKey}`;
    }
    return `${url.protocol}//${config.bucket}.${url.host}${basePath}/${encodedKey}`;
  }

  return `https://${config.bucket}.s3.${config.region}.amazonaws.com/${encodedKey}`;
}

function isJpeg(buf) {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isPng(buf) {
  return buf.length >= PNG_SIGNATURE.length && buf.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

function isGif(buf) {
  if (buf.length < 6) {
    return false;
  }
  const header = buf.subarray(0, 6);
  return header.equals(GIF87A_SIGNATURE) || header.equals(GIF89A_SIGNATURE);
}

function isWebp(buf) {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).equals(RIFF_SIGNATURE) &&
    buf.subarray(8, 12).equals(WEBP_SIGNATURE)
  );
}
