import { createHash, createHmac } from 'node:crypto';
import path from 'node:path';

const DEFAULT_EXPIRES_IN_SECONDS = 300;
const MIN_EXPIRES_IN_SECONDS = 1;
const MAX_EXPIRES_IN_SECONDS = 604800; // AWS SigV4 maximum (7 days)
const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';
const TERMINATOR = 'aws4_request';
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

/**
 * RFC 3986 percent-encoding required by AWS Signature Version 4.
 */
function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hmacSha256(key, data) {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function formatAmzDate(date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function validateKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0) {
    throw new TypeError('key must be a non-empty string');
  }
  if (key.includes('\0')) {
    throw new RangeError('key must not contain null bytes');
  }
  if (key.startsWith('/')) {
    throw new RangeError('key must not start with "/"');
  }
  if (key.includes('\\')) {
    throw new RangeError('key must not contain backslashes');
  }

  const segments = key.split('/');
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    throw new RangeError('key must not contain path traversal segments');
  }

  return key;
}

function validateExpiresIn(expiresInSeconds) {
  if (
    typeof expiresInSeconds !== 'number' ||
    !Number.isInteger(expiresInSeconds)
  ) {
    throw new TypeError('expiresInSeconds must be an integer');
  }
  if (
    expiresInSeconds < MIN_EXPIRES_IN_SECONDS ||
    expiresInSeconds > MAX_EXPIRES_IN_SECONDS
  ) {
    throw new RangeError(
      `expiresInSeconds must be between ${MIN_EXPIRES_IN_SECONDS} and ${MAX_EXPIRES_IN_SECONDS}`,
    );
  }
  return expiresInSeconds;
}

function readConfig() {
  const bucket = process.env.S3_BUCKET || process.env.AWS_S3_BUCKET;
  const region =
    process.env.AWS_REGION ||
    process.env.AWS_DEFAULT_REGION ||
    process.env.S3_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const sessionToken = process.env.AWS_SESSION_TOKEN;
  const endpoint = process.env.S3_ENDPOINT;
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === 'true';

  const missing = [];
  if (!bucket) missing.push('S3_BUCKET (or AWS_S3_BUCKET)');
  if (!region) missing.push('AWS_REGION (or AWS_DEFAULT_REGION / S3_REGION)');
  if (!accessKeyId) missing.push('AWS_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('AWS_SECRET_ACCESS_KEY');

  if (missing.length > 0) {
    throw new Error(
      `Missing required storage environment variable(s): ${missing.join(', ')}`,
    );
  }

  return {
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    sessionToken,
    endpoint,
    forcePathStyle,
  };
}

function buildTargetUrl({ bucket, region, endpoint, forcePathStyle, key }) {
  const encodedKeyPath = key.split('/').map(encodeRfc3986).join('/');

  if (!endpoint) {
    const hostname = `${bucket}.s3.${region}.amazonaws.com`;
    return {
      origin: `https://${hostname}`,
      hostHeader: hostname,
      canonicalUri: `/${encodedKeyPath}`,
    };
  }

  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error('S3_ENDPOINT must be a valid URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('S3_ENDPOINT must use http:// or https://');
  }

  const basePath = parsed.pathname.replace(/\/+$/, '');
  const encodedBasePath = basePath
    ? basePath
        .split('/')
        .map((seg) => (seg ? encodeRfc3986(seg) : ''))
        .join('/')
    : '';

  if (forcePathStyle) {
    return {
      origin: parsed.origin,
      hostHeader: parsed.host,
      canonicalUri: `${encodedBasePath}/${encodeRfc3986(bucket)}/${encodedKeyPath}`,
    };
  }

  const virtualHost = `${bucket}.${parsed.host}`;
  return {
    origin: `${parsed.protocol}//${virtualHost}`,
    hostHeader: virtualHost,
    canonicalUri: `${encodedBasePath}/${encodedKeyPath}`,
  };
}

function buildContentDisposition(key) {
  const rawName = path.posix.basename(key) || 'report';
  const asciiFallback = rawName
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_');
  const utf8Name = encodeRfc3986(rawName.replace(/[\r\n]/g, ''));

  if (asciiFallback === rawName) {
    return `attachment; filename="${asciiFallback}"`;
  }
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Name}`;
}

function deriveSigningKey(secretAccessKey, dateStamp, region) {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, SERVICE);
  return hmacSha256(kService, TERMINATOR);
}

/**
 * Generates a temporary S3-compatible presigned GET download URL using AWS Signature Version 4.
 *
 * @param {object} options
 * @param {string} options.key Object key within the configured bucket.
 * @param {number} [options.expiresInSeconds=300] Link lifetime in seconds (1 to 604800).
 * @returns {Promise<string>} Signed temporary download URL.
 */
export async function getDownloadLink({
  key,
  expiresInSeconds = DEFAULT_EXPIRES_IN_SECONDS,
} = {}) {
  const validKey = validateKey(key);
  const validExpiry = validateExpiresIn(expiresInSeconds);
  const config = readConfig();

  const { origin, hostHeader, canonicalUri } = buildTargetUrl({
    bucket: config.bucket,
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    key: validKey,
  });

  const amzDate = formatAmzDate(new Date());
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${config.region}/${SERVICE}/${TERMINATOR}`;

  const queryParams = {
    'X-Amz-Algorithm': ALGORITHM,
    'X-Amz-Credential': `${config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(validExpiry),
    'X-Amz-SignedHeaders': 'host',
    'response-content-disposition': buildContentDisposition(validKey),
  };

  if (config.sessionToken) {
    queryParams['X-Amz-Security-Token'] = config.sessionToken;
  }

  const canonicalQueryString = Object.entries(queryParams)
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)])
    .sort(([aKey, aVal], [bKey, bVal]) => {
      if (aKey < bKey) return -1;
      if (aKey > bKey) return 1;
      if (aVal < bVal) return -1;
      if (aVal > bVal) return 1;
      return 0;
    })
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonicalHeaders = `host:${hostHeader}\n`;
  const signedHeaders = 'host';

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    UNSIGNED_PAYLOAD,
  ].join('\n');

  const stringToSign = [
    ALGORITHM,
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = deriveSigningKey(
    config.secretAccessKey,
    dateStamp,
    config.region,
  );
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');

  return `${origin}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}
