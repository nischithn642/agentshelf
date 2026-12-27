import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
export const getDownloadLink = ({ key, expiresInSeconds }) => getSignedUrl(new S3Client({}), new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }), { expiresIn: expiresInSeconds });
