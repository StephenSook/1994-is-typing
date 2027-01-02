import { fromText } from '@1994/contract';
import { wroteAt } from './serverTime';

/** No answer that we ask for comes near this. A larger one is not read, so it cannot fill the memory of a phone. */
export const MOST = 1024 * 1024;

/**
 * The same answer when it is small enough and written as the contract says. Of any other one only a broken beginning is left, so it counts like an
 * answer that was cut off on the way: nobody knows what it said.
 */
export async function limited(response: Response): Promise<Response> {
  const { body, status, statusText, headers } = response;
  wroteAt(headers.get('Date'));
  if (!body) return response;
  const cut = () => new Response('{', { status, statusText, headers });
  if (Number(headers.get('Content-Length')) > MOST) { void body.cancel().catch(() => undefined); return cut(); }
  const reader = body.getReader();
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MOST) { void reader.cancel().catch(() => undefined); return cut(); }
    pieces.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) { all.set(piece, at); at += piece.length; }
  try { if (size && response.ok) fromText(new TextDecoder().decode(all)); } catch { return cut(); }
  return new Response(all, { status, statusText, headers });
}
