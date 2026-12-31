// Reads docs/proof/numbers.json, the one place for every number on /proof.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JobState } from '@1994/contract';
import { z } from 'zod';

export const REPO = join(import.meta.dirname, '../../../..');

/** A line of a file in this repo, with the words that stand on it. */
const Says = z.strictObject({ file: z.string().min(1), line: z.number().int().positive(), text: z.string().min(4) });
/** The day a test ran: on a line of a file, or, when the file names no day, from the commit that wrote it down. */
const When = z.union([z.strictObject({ date: z.string(), ...Says.shape }), z.strictObject({ date: z.string(), commit: z.string().regex(/^[0-9a-f]{7,}$/), file: z.string() })]);
const Done = z.strictObject({
  id: z.string(), asked: z.string(), result: z.string().min(1), tries: z.string().min(1), ran: z.string().min(1), when: When,
  sources: z.array(Says).min(1), more: z.array(Says).optional(), counts: z.record(z.string(), z.number()), data: z.string().optional(),
  command: z.string().min(1), needs: z.string().min(1), not: z.string().min(1),
});
const Waiting = z.strictObject({ id: z.string(), asked: z.string(), result: z.null(), waits: z.string().min(1) });
const Program = z.strictObject({ id: z.string(), name: z.string(), shop: z.string(), country: z.string(), year: z.number(), boxes: z.number(), corrections: z.number(), maker: z.string(), home: z.url() });

const Said = z.strictObject({ text: z.string().min(4), source: Says });
/** A sentence of ours that said more than we knew. `before` stood in the file until that commit, `now` stands there since. */
const Corrected = z.strictObject({ about: z.string(), date: z.string(), commit: z.string().regex(/^[0-9a-f]{7,}$/), file: z.string(), before: z.string().min(12), now: z.string().min(12) });
const Trouble = z.strictObject({ name: z.string(), wrong: z.array(Said).min(1), untried: z.array(Said).min(1) });
/** What an answer leaves behind. `state` is there when the answer is one of the contract's own states. */
const Left = z.strictObject({ id: z.string(), what: z.string(), receipt: z.enum(['Yes', 'No', 'Both or none', 'Not run yet']), kept: z.string(), source: Says, state: JobState.optional() });

export const Numbers = z.strictObject({
  about: z.string(),
  fileMiB: z.number().positive(),
  fileCells: z.number().int().positive(),
  example: z.strictObject({ minutes: z.number(), cents: z.number(), full: z.number(), sleep: z.number(), total: z.number(), seconds: z.number(), duration: z.number() }),
  picture: z.strictObject({ file: z.string(), box: z.string(), screen: Says, bytes: Says, form: z.array(z.string()), licence: z.strictObject({ name: z.string(), url: z.url() }) }),
  groups: z.array(z.strictObject({ id: z.string(), heading: z.string(), entries: z.array(z.union([Done, Waiting])).min(1) })).min(1),
  programs: z.array(Program).length(4),
  limits: z.array(z.strictObject({ text: z.string(), source: Says })).min(1),
  corrected: z.array(Corrected).min(1),
  troubles: z.array(Trouble).min(1),
  receipts: z.array(Left).min(1),
  receiptRule: Says,
});
export type Numbers = z.infer<typeof Numbers>;
export type Done = z.infer<typeof Done>;
export type Says = z.infer<typeof Says>;

export const readNumbers = (): Numbers => Numbers.parse(JSON.parse(readFileSync(join(REPO, 'docs/proof/numbers.json'), 'utf8')));
