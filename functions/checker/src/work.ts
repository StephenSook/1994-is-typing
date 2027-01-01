import { ReceiptDraft, ScreenEvidence } from '@1994/contract';
import type { Call } from '@1994/lambda/database';
import { DamagedCopy, objectOf } from '@1994/lambda/copy';
import { answer, json, Stop, type WebAnswer, type WebEvent } from '@1994/lambda/web';
import { z } from 'zod';
import { judge, type Held, type Rust, type Stored, type Verdict } from './judge.ts';

/** `null`: no such object. */
export type Read = (object: string, version: string | null) => Promise<Stored | null>;
export interface Tools { rust: Rust; call: Call; read: Read; key: () => Promise<string> }

const Day = z.string().regex(/^\d{8}$/);

/** What a machine sends after it has stored the frozen copy. The place of that copy follows from the shop and the hash. */
export const Ask = z.strictObject({
  shopId: z.uuid(),
  fence: z.int().min(1),
  secret: z.string().regex(/^[0-9a-f]{64}$/),
  jobId: z.uuid(),
  runner: z.int().min(1),
  attempt: z.int().min(1),
  draft: ReceiptDraft,
  /** A restore types nothing, so no screen was seen. */
  evidence: ScreenEvidence.nullable(),
  /** The day of the old computer when the typing began, and when the files were taken out. Its clock and not ours: it may stand in an old year. */
  machineDays: z.strictObject({ start: Day, end: Day }),
});

const MOST = 256 * 1024;

export async function work(event: WebEvent, { rust, call, read, key }: Tools): Promise<WebAnswer> {
  if (event.requestContext?.http?.method !== 'POST') throw new Stop(405, 'post_only');
  const asked = Ask.safeParse(json(event, MOST));
  if (!asked.success) throw new Stop(400, 'not_a_check');
  const { shopId, fence, secret, runner, jobId, attempt, draft, evidence, machineDays } = asked.data;
  const ours = { shop_id: shopId, fence, job_id: jobId, attempt, caller_key: await key() };

  // The database looks at the secret of the machine first. Without it nobody learns whether this job exists.
  const held = (await call('check_job', { ...ours, secret, runner })) as Held;
  const object = objectOf(shopId, draft.sha);
  const must = async (name: string, version: string | null) => {
    const found = await read(name, version);
    if (!found) throw Error('a stored revision is gone');
    return found;
  };
  const [parent, target, next] = await Promise.all([
    must(held.parentObject, held.parentObjectVersion),
    held.target ? must(held.target.object, held.target.objectVersion) : undefined,
    // Only this one comes from the machine. A damaged one is its fault, and a damaged head is ours.
    read(object, null).catch((e: unknown) => {
      if (e instanceof DamagedCopy) return e;
      throw e;
    }),
  ]);
  // The machine asks again after it has stored the copy. This is no verdict.
  if (!next) throw new Stop(409, 'no_copy');
  const verdict: Verdict = next instanceof DamagedCopy
    ? { ok: false, sha: draft.sha, object, reasons: [{ code: 'file', about: 'copy', why: next.message }] }
    : judge(rust, held, { parent, next, target }, draft, evidence, machineDays);

  const { ok } = (await call('write_check', { ...ours, verdict, machine_days: machineDays })) as { ok: boolean };
  // `publish` takes this receipt and no other one.
  return answer(200, verdict.ok && ok ? { ok, receipt: verdict.proof } : { ok: false, reasons: verdict.ok ? [] : verdict.reasons });
}
