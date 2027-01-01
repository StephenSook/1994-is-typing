import { GetObjectCommand, PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Links } from './work.ts';

/** Long enough for one copy on a slow line. */
const expiresIn = 300;

export function linksOnAws(Bucket: string, config: S3ClientConfig = {}): Links {
  // Without this the address holds the checksum of an empty file, because there is no file yet, and AWS refuses every upload.
  const s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED', ...config });
  return {
    read: (Key, version) => getSignedUrl(s3, new GetObjectCommand({ Bucket, Key, ...(version && { VersionId: version }) }), { expiresIn }),
    async write(Key) {
      // The header is part of the signature. So nobody can leave it out and write over a copy that is there.
      const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, IfNoneMatch: '*' }), { expiresIn, unhoistableHeaders: new Set(['if-none-match']) });
      return { url, headers: { 'if-none-match': '*' } };
    },
  };
}
