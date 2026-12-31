import { createHmac } from 'node:crypto';

/** Who sits behind a socket. AWS only knows that the socket may come in, so the Gatekeeper signs this for the machine. */
export interface Ticket { session: string; role: 'owner' | 'staff' | 'guest'; sees: 'everything' | 'no_screen'; until: number }

const sum = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();

/** Each machine has a key of its own for this, made from ours. One that is taken over cannot let anybody into another shop. */
export const ticketKey = (ours: string, reservationId: string) => sum(ours, `ticket ${reservationId}`).toString('hex');

/** `<base64url of the JSON>.<hex of the HMAC over that text>`. `crates/runner` reads it. */
export function sign(key: string, ticket: Ticket): string {
  const body = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return `${body}.${sum(Buffer.from(key, 'hex'), body).toString('hex')}`;
}
