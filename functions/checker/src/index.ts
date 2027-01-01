/**
 * The checker. It reads the frozen copy and its parent from the store itself, compares them with the request in the database,
 * and writes the verdict. It can read the store and write nothing there. Nobody else has the key for `write_check`.
 */
import { createRequire } from 'node:module';
import { GetObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3';
import { DamagedCopy, MOST_BYTES, unpack } from '@1994/lambda/copy';
import { asService } from '@1994/lambda/database';
import { secret, setting } from '@1994/lambda/secret';
import { guarded, type WebEvent } from '@1994/lambda/web';
import type { Rust } from './judge.ts';
import { work, type Read } from './work.ts';

const s3 = new S3Client();
const Bucket = setting('BOOKS');
// `web.js` and its .wasm lie beside this file in the package that goes to AWS.
const rust = createRequire(import.meta.url)('./web.js') as Rust;
const call = asService(setting('BACKEND_URL'));

const read: Read = async (Key, version) => {
  try {
    const found = await s3.send(new GetObjectCommand({ Bucket, Key, ...(version && { VersionId: version }) }));
    if ((found.ContentLength ?? 0) > MOST_BYTES + 64 * 1024) throw new DamagedCopy('too large');
    return { ...unpack(await found.Body!.transformToByteArray()), object: Key, version: found.VersionId ?? null };
  } catch (e) {
    if (e instanceof NoSuchKey) return null;
    throw e;
  }
};

export const handler = (event: WebEvent) => guarded(() => work(event, { rust, call, read, key: () => secret(setting('CHECKER_KEY')) }));
