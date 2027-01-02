import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';

/** The database said no, or did not answer. `status` is what HTTP says, `word` is ours, like `not_held`. */
export class Refused extends Error {
  constructor(readonly status: number, readonly word: string) {
    super(`the database refused: ${status} ${word}`);
  }
  /** Asking again can help. */
  get passing() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;
type Client = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; details?: unknown } | null; status?: number }> };

export function calls(client: Client): Call {
  return async (name, args) => {
    const { data, error, status } = await client.rpc(name, args);
    if (!error) return data;
    // Only our own words go on. The text of an unknown error can hold a value of a customer.
    const word = typeof error.details === 'string' && /^[a-z0-9_]{1,40}$/.test(error.details) ? error.details : 'refused';
    throw new Refused(status && status >= 400 ? status : 0, word);
  };
}

/** As `service_role`: the request is signed with the role of this Lambda. No key of the Data API exists for that. */
export const asService = (url: string) =>
  calls(createClient(url, { awsCredentialsProvider: fromNodeProviderChain() }) as unknown as Client);

/** What a signed-in visitor shows: the token, and the number that tells this page from the other ones of the same person. */
export interface Shown { bearer?: string; signIn?: string }

/** As a visitor, with the public key. The Gatekeeper passes on what the visitor showed and learns no more than they may. */
export const asVisitor = (url: string, publishableKey: string, { bearer, signIn }: Shown = {}) =>
  calls(createClient(url, publishableKey, { global: { headers: { ...(bearer && { Authorization: bearer }), ...(signIn && { 'x-sign-in': signIn }) } } }) as unknown as Client);
