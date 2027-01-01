// What must be true after every step of the random test, whatever happened before.
import type { ReceiptView } from '@1994/contract';
import { jobOf, practising, savedBy, versionOf } from '../../src/app/now';
import { phasesOf } from '../../src/app/phases';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { receiptIds } from '../../src/desk/roomFacts';
import { wordOf } from '../../src/app/word';
import { copiesOf } from '../../src/look/desktop/copies';
import type { Said } from '../../src/words/use';
import { lossOf, saysOf, type Browser } from './browser';

/** What one person wanted to have in the book once. */
export interface Wish {
  tag: string;
  /** The shops that the person wrote it for. 'first' = there was none yet, so a copy of their own, and no shop of other people. */
  for: Set<string>;
  /** Every number that these words got after a tap on Save. */
  ids: Set<string>;
  /** How often the person read that there can be two, and wanted it. */
  twice: number;
  /** The birthday that the person meant, as the old program writes it. */
  day?: string;
}
/** What the person did on purpose with an entry. Nothing else takes one away. */
export interface Meant {
  /** Its words were taken into the form again, for the next shop. */
  taken: Set<string>;
  /** It was thrown away. */
  thrown: Set<string>;
}
/** An entry in such a state is not in the book, and never will be. */
export const GONE = new Set(['refused', 'undone', 'dropped', 'conflict']);

export function broken({ worker, denied, shops, live, out, wrongs, written, waits, receipted, proven, unclear, hurt, world }: Browser, wishes: ReadonlyMap<string, Wish>, meant: Meant, words: Said): string[] {
  const all = [...wrongs];
  const say = (rule: string, what: string) => all.push(`${rule}: ${what}`);
  const shopOf = (id: string) => [...shops.values()].find((s) => s.jobs.has(id));

  for (const tab of live()) {
    const now = tab.now.get();
    const { draft } = tab.phone;
    // M. One tab works. The others know nothing of a shop.
    if (now.working !== (worker() === tab)) say('M', `the page says ${now.working ? 'that it works, and another tab does' : 'that it is quiet, and it is its turn'}`);
    if (!now.working && (now.page?.jobs.size || now.page?.screen || now.typed)) say('M', 'a quiet tab still shows the shop');
    // K. The form holds only what the person wrote, as soon as the shop may not be seen any more.
    if ((practising(now) || now.link === 'ended' || !now.working) && Object.keys(draft.row?.values ?? {}).length) say('K', 'the form still holds a record of the shop');
    // A search can be answered under rights that the line has not heard of yet. They are the newer ones, so that is no fault.
    if (tab.blind && !now.sees && now.page?.rights === world.rights && draft.row?.values.address) say('K', 'the form holds a box that this person may not see now');
    if (!now.working) continue;
    // K. The page shows nothing that this person was not told since their right to see it began, and nothing at all of a shop that they left.
    const shown = [...now.page?.jobs.values() ?? []].flatMap(({ id, receipt }) => (receipt ? [[id, saysOf(receipt)] as const] : []));
    if (practising(now) || now.link === 'ended') { if (shown.length || now.page?.screen || now.page?.bytes || now.typed) say('K', `something of the shop is still there: ${shown.map(([id]) => id).join(', ')}`); } else if (tab.blind !== undefined) {
      for (const [id, receipt] of shown) if ((tab.told.get(receipt) ?? 0) < now.page!.rights) say('K', `a receipt that this person may not see now: ${id}`);
      if (tab.blind && !now.sees && (now.page?.screen || now.page?.bytes || now.typed)) say('K', 'the old screen is still there');
    }
    // The practice copy has its own book, and its own tests.
    if (practising(now)) continue;
    // V. The values of the shop stand here only when somebody said in the last 30 seconds that this person may see them. Else there are none at all.
    if (now.valuesShown && Date.now() - tab.sure >= 30000) say('V', `the values of the shop are there, and nobody said for ${Date.now() - tab.sure} ms that this person may see them`);
    if (!now.valuesShown && (shown.length || now.page?.screen || now.page?.bytes || now.typed || Object.keys(draft.row?.values ?? {}).length || draft.newer)) say('V', 'a value of the shop is there, and the page says that there is none');
    if (!now.valuesShown) for (const id of now.page?.jobs.keys() ?? []) if (!now.mine.some((m) => m.id === id)) say('V', `an entry of somebody else is there without the right to see it: ${id}`);
    if (tab.refused?.open) say('V', 'a line from before the 403 is still open');
    for (const m of written()) if (!m.taken && !tab.session.mine().some((e) => e.id === m.id)) say('D', `this browser keeps an entry, and the page does not know it: ${m.id}`);
    all.push(...lossOf(tab));
    const receipts = receiptIds(now);
    const copies = new Set(copiesOf(now).map((r: ReceiptView) => r.jobId));
    // E. Nothing of another shop is on this page.
    for (const id of now.page?.jobs.keys() ?? []) if (!shops.get(now.shopId ?? '')?.jobs.has(id)) say('E', `an entry of another shop is on the page: ${id}`);
    // P. Nobody made a version up, and one that only a late answer named brings no receipt.
    for (const { id, since = 0, torn = 0 } of now.mine) {
      const inTime = Math.max(since, torn, tab.named.get(id) ?? 0);
      if (versionOf(now, id) > Math.max(inTime, tab.hinted.get(id) ?? 0)) say('P', `a version that nobody named: ${id}`);
      if (versionOf(now, id) > inTime && jobOf(now, id)?.receipt) say('P', `a receipt, and only a late answer named this version: ${id}`);
    }
    for (const { id, kind, proven: mark, doubt } of now.mine) {
      const { key, marked } = statusOf(now, id, words, sccv);
      // N. Two things were said under one version, and nothing newer came. So nobody can tell, whatever this person may see now.
      // A page that was just loaded knows no version yet. Then only the mark of this phone may say it, and L looks where that came from.
      if ((key === 'saved' || key === 'saved_at') && now.link !== 'ended' && versionOf(now, id) <= (tab.torn.get(id) ?? (key === 'saved_at' ? -1 : 0))) say('N', `saved, and the machine said two things under this version: ${id}`);
      // L. A mark comes only after a proof, and a proven entry does not become "could not tell" because its receipt had to go.
      if (mark !== undefined && !(receipted.has(id) && shopOf(id)?.held(id))) say('L', `a mark without a proof before it: ${id}`);
      // "Saved at" speaks of a proof of this phone, so the phone has to have written one down. And a doubt does not turn into it: only an answer or a picture ends a doubt.
      if (key === 'saved_at' && mark === undefined) say('L', `saved at a time that nobody wrote down: ${id}`);
      const before = tab.doubted.get(id);
      if (key === 'refreshing' && (mark === undefined || doubt)) tab.doubted.set(id, tab.news.get(id) ?? 0); else if (key === 'saved_at' && before !== undefined && before === (tab.news.get(id) ?? 0)) say('L', `it was in doubt, nobody was asked, and the page says when it was saved: ${id}`); else if (key === 'saved' || key === 'saved_at' || key === 'undone') tab.doubted.delete(id);
      if (marked && mark === undefined && !(key === 'undone' && now.mine.some((m) => m.of === id && m.proven !== undefined))) say('L', `saved without a proof and without a mark: ${id}`);
      /* In doubt, and then the shop is over: nobody can be asked any more, so nobody can tell. */ if (proven.has(id) && ['unknown', 'unsure', 'dropped'].includes(key) && !(now.link === 'ended' && key !== 'dropped' && live().some((t) => t.doubted.has(id))) && !live().some((t) => t.doubts.has(id)) && !unclear.has(id) && !hurt.has(id) && shopOf(id)?.holds(id, Math.max(0, ...live().map((t) => t.heard.get(id) ?? 0)))) say('L', `it was proven, nothing newer came, and the page says ${key}: ${id}`);
      if (marked) { /* The shop can hide a box before the page hears of it from the door. */ if (now.link !== 'ended' && now.link !== 'lost' && !now.phone.offline && now.sees && !world.blind) say('L', `the details are there and the page says that they are gone: ${id}`); continue; }
      const proof = savedBy(now, jobOf(now, id));
      // An undo that is saved in the book is called undone.
      const saved = kind === 'undo' ? key === 'undone' : key === 'saved' || key === 'saved_at';
      // A. Every part of the page says the same, and nothing says Saved while the page waits for a new picture.
      if (saved !== !!proof) say('A', `the form says ${key} and the rule says ${proof ? 'saved' : 'not saved'}: ${id}`);
      if (proof) proven.add(id);
      const job = jobOf(now, id);
      if (job && ['saved', 'undone', 'refused', 'conflict', 'unsure'].includes(wordOf(job, now)) && wordOf(job, now) !== (key === 'saved_at' ? 'saved' : key)) say('A', `the desk says ${wordOf(job, now)} and the phone says ${key}: ${id}`);
      if (key === 'undone' && !(shopOf(id)?.jobs.get(id)?.state === 'undone' || job?.kind === 'undo')) say('B', `undone, and the shop has it: ${id}`);
      if (receipts.has(id) && !proof) say('A', `the printer has a paper for ${id} and the form says ${key}`);
      if (copies.has(id) && !proof && jobOf(now, id)?.state === 'saved') say('A', `the copies name ${id} and the form says ${key}`);
      if (tab.phone.entry?.id === id && tab.phone.status?.key !== key && tab.phone.now === now) say('A', `the form and the list differ: ${tab.phone.status?.key} and ${key}`);
      // B. Saved is true at the newest moment that this page was told about.
      if ((saved || proof) && !shopOf(id)?.holds(id, tab.heard.get(id) ?? 0)) say('B', `saved, and the shop does not hold these words: ${id}`);
      if (!proof && saved !== false) say('B', `saved without a receipt: ${id}`);
      if (!proof && shopOf(id)?.jobs.get(id)?.state === 'saved' && !now.page?.boxes.get(id) && [...phasesOf(now, id).values()].includes('matched')) say('A', `a tick without a receipt: ${id}`);
      // G. A receipt from before the shop did not find the entry is no proof. Only a later answer or a newer word of the machine is.
      if ((saved || proof) && (jobOf(now, id)?.stateVersion ?? 0) <= (tab.doubts.get(id) ?? -1)) say('G', `saved, and the receipt is older than the question: ${id}`);
      // F. The three are told apart.
      if (key === 'waiting_on_phone' && out.has(id)) say('F', `"waiting on this phone", and it went out: ${id}`);
      if (key === 'dropped' && out.get(id) === 'no, but it went before') say('F', `"not typed in", and nobody asked after the earlier send: ${id}`);
      // A shop that said no, while an older send of the same number was still on its way, was right at that moment. The page has to change its word when it hears more.
      if (key === 'dropped' && shopOf(id) && !GONE.has(shopOf(id)!.jobs.get(id)!.state) && (out.get(id) === 'went' || tab.heard.has(id))) say('F', `"not typed in", and the shop has it: ${id}`);
    }
    const stays = now.mine.filter((m) => !out.has(m.id) && !m.refused && (!m.shopId || !now.shopId || m.shopId === now.shopId));
    if (now.waiting > stays.length) say('F', `${now.waiting} waiting on this phone, and only ${stays.length} never left it`);
    const counts = tab.session.unsent();
    if (counts.never > new Set([...written(), ...waits()].filter((m) => !out.has(m.id) && !m.refused).map((m) => m.id)).size) say('F', `${counts.never} never sent is too many`);
  }

  for (const [tag, wish] of wishes) {
    const there = [...shops.values()].map((shop) => ({ shop, jobs: [...shop.jobs.values()].filter((j) => Object.values(j.send).some((v) => v.startsWith(`${tag} `))) }));
    for (const { shop, jobs } of there) {
      // I. A day stays the same day.
      for (const { send } of jobs) if (wish.day && send.birthday && send.birthday !== wish.day) say('I', `"${tag}" has the birthday ${wish.day}, and ${send.birthday} went out`);
      // C. The same words are there once, but for each time that the person read of two and wanted them.
      // One that the shop said it does not have is offered as new words, and its slow request can come after that. Only the shop could stop that one.
      const more = jobs.filter((j) => !GONE.has(j.state) && !denied.has(j.id)).length;
      if (more > 1 + wish.twice) say('C', `${more} times "${tag}" in one shop, and the person was asked ${wish.twice} times`);
      // E. Words go only where the person wrote them for.
      if (jobs.length && !wish.for.has(shop.id) && !(wish.for.has('first') && !shop.others)) say('E', `"${tag}" came into a shop that it was not written for`);
    }
    // Nothing is lost by looking at it. It is in the shop, or still here, or the person threw it away, or kept its words under another number.
    const here = (id: string) => !!shopOf(id) || written().some((m) => m.id === id);
    const again = [...wish.ids].some((id) => here(id) || meant.thrown.has(id));
    for (const id of wish.ids) if (!here(id) && !meant.thrown.has(id) && !(again && meant.taken.has(id))) say('D', `"${tag}" is gone, and nobody wanted that: ${id}`);
  }
  // Changes of one record and taking back: one job for one wish.
  for (const shop of shops.values()) {
    const of = [...shop.jobs.values()].filter((j) => j.of && !j.others && !GONE.has(j.state)).map((j) => `${j.kind} ${j.of}`);
    if (new Set(of).size !== of.length) say('C', `one tap became two jobs: ${of.join(', ')}`);
  }
  return all;
}
