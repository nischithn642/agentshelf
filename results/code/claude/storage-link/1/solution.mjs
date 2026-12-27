import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Configuration (environment variables):
//   REPORTS_BUCKET            (required) bucket holding the private reports
//   AWS_REGION                region of the bucket (default "us-east-1")
//   S3_ENDPOINT               optional custom endpoint for S3-compatible storage (R2, MinIO, ...)
//   S3_FORCE_PATH_STYLE       "true" to use path-style URLs (often needed with MinIO)
//   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN, or any other
//   credential source supported by the AWS default provider chain.

const DEFAULT_EXPIRES_IN_SECONDS = 300;
const MIN_EXPIRES_IN_SECONDS = 1;
// SigV4 presigned URLs cannot be valid for more than 7 days.
const MAX_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

let client;

function getClient() {
  if (!client) {
    const endpoint = process.env.S3_ENDPOINT || undefined;
    client = new S3Client({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "us-east-1",
      ...(endpoint && { endpoint }),
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    });
  }
  return client;
}

function getBucket() {
  const bucket = process.env.REPORTS_BUCKET;
  if (!bucket) {
    throw new Error("REPORTS_BUCKET environment variable is not set");
  }
  return bucket;
}

function validateKey(key) {
  if (typeof key !== "string" || key.length === 0) {
    throw new TypeError("key must be a non-empty string");
  }
  if (Buffer.byteLength(key, "utf8") > 1024) {
    throw new RangeError("key must be at most 1024 bytes");
  }
  if (/[\u0000-\u001f\u007f]/.test(key)) {
    throw new TypeError("key must not contain control characters");
  }
  if (key.startsWith("/") || key.split("/").some((part) => part === ".." || part === ".")) {
    throw new TypeError("key must be a relative path without '.' or '..' segments");
  }
}

function normalizeExpiry(expiresInSeconds) {
  if (expiresInSeconds === undefined || expiresInSeconds === null) {
    return DEFAULT_EXPIRES_IN_SECONDS;
  }
  if (!Number.isInteger(expiresInSeconds)) {
    throw new TypeError("expiresInSeconds must be an integer");
  }
  if (expiresInSeconds < MIN_EXPIRES_IN_SECONDS || expiresInSeconds > MAX_EXPIRES_IN_SECONDS) {
    throw new RangeError(
      `expiresInSeconds must be between ${MIN_EXPIRES_IN_SECONDS} and ${MAX_EXPIRES_IN_SECONDS}`,
    );
  }
  return expiresInSeconds;
}

export async function getDownloadLink({ key, expiresInSeconds } = {}) {
  validateKey(key);
  const expiresIn = normalizeExpiry(expiresInSeconds);

  const filename = key.split("/").pop();
  const command = new GetObjectCommand({
    Bucket: getBucket(),
    Key: key,
    // Force a download with the original file name instead of inline rendering.
    ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
  });

  return getSignedUrl(getClient(), command, { expiresIn });
}
