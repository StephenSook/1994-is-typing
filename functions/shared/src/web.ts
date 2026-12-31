import { Refused } from './database.ts';

/** What a Lambda gets through its own address, as far as we read it. */
export interface WebEvent {
  rawPath?: string;
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: { domainName?: string; http?: { method?: string; sourceIp?: string } };
}
export interface WebAnswer { statusCode: number; headers: Record<string, string>; body: string }

/** Ends a request with this status. The word is for a program, not for a person. */
export class Stop extends Error {
  constructor(readonly status: number, readonly word: string) {
    super(`${status} ${word}`);
  }
}

export function answer(statusCode: number, body: unknown): WebAnswer {
  return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) };
}

export function json(event: WebEvent, most: number): unknown {
  const text = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : (event.body ?? '');
  if (Buffer.byteLength(text) > most) throw new Stop(413, 'too_long');
  try {
    return JSON.parse(text);
  } catch {
    throw new Stop(400, 'not_json');
  }
}

/** Every handler goes through here, so no error text and no value of a customer leaves the Lambda or reaches its log. */
export async function guarded(work: () => Promise<WebAnswer>): Promise<WebAnswer> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Stop) return answer(e.status, { error: e.word });
    // 0 means that the database did not answer at all.
    if (e instanceof Refused) return answer(e.status || 503, { error: e.word });
    console.error('failed:', e instanceof Error ? e.name : 'unknown');
    return answer(500, { error: 'failed' });
  }
}
