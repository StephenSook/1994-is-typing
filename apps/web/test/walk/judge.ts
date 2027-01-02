// The judge of the walks. It knows only what reached the page (the log) and docs/plan/CONTRACT.md, and the truth of the shop.
import type { Birth, Log, Shop, Wild } from './world';

const S = 1000;
type Said = { key: string; at?: number };
/** When each thing of rules 3, 4 and 5 happened to this entry. weak: a line that ended, a picture, higher rights. They take plain Saved away and leave the one with its time. */
export function history(log: readonly Log[], id: string) {
  const ops = new Map<string, number>();
  let [version, rights, offline] = [0, 0, -Infinity];
  const strong: number[] = [];
  const weak: number[] = [];
  let proofs: { asked: number; i: number; state: string; version: number }[] = [];
  const asks = new Map<number, number>();
  let confirmed = -Infinity;
  let refusedAt = -1;
  let shop = '';
  /** Shops that are over. What comes of them late is for nobody. */
  const past = new Set<string>();
  let openLine: number | undefined;
  /** Lines whose first picture came too late, or that said nothing for 25 seconds. Rules 12 and 16: such a line is given up, so the page heard nothing of what came after. */
  const over = new Set<number>();
  const spoke = new Map<number, number>();
  /** When the shop said that it has no such entry. What was asked or sent before that says nothing about it: rule 18. */
  let none = -1;
  /** Each word that named it, and the place where the page asked or sent for that. A line message has its own place. */
  const heard: { i: number; from: number }[] = [];
  /** In a walk the time goes on in steps, so the page hears an answer together with what came right after it, and then the answer is late. */
  const alone = (i: number) => !log.slice(i + 1).some((x) => x.at <= log[i]!.at + 250 && ['msg', 'end', 'no'].includes(x.t));
  log.forEach((l, i) => {
    if (l.t === 'ask') asks.set(l.n, i);
    if (l.t === 'end') { weak.push(i); if (openLine === l.line) openLine = undefined; }
    if (l.t === 'reload') { rights = 0; confirmed = -Infinity; weak.push(i); openLine = undefined; }
    if (l.t === 'offline') offline = i;
    if (l.t === 'no' && (l.status === 403) && ['read_job', 'find_records', 'door'].includes(l.name)) { refusedAt = i; confirmed = -Infinity; }
    const one = (job: Wild, own = -1) => {
      if (job.id === id) heard.push({ i, from: l.t === 'answer' ? asks.get(l.n)! : (l as Wild).sent ?? i });
      if (job.id === id && job.stateVersion > version) { version = job.stateVersion; if (own < 0) strong.push(i); }
      if (job.state === 'saved' && (job.kind === 'undo' || job.kind === 'restore') && job.stateVersion > (ops.get(job.id) ?? 0)) {
        ops.set(job.id, job.stateVersion);
        const target = job.targetJobId ?? job.receipt?.targetJobId;
        if (job.id !== id && (job.kind === 'restore' || !target || target === id)) strong.push(i);
      }
    };
    const higher = (r: number) => { if (r > rights) { if (rights) { weak.push(i); confirmed = -Infinity; refusedAt = i; } rights = r; } };
    // Another shop has other rights.
    const of = l.t === 'msg' ? l.e.shopId : l.t === 'answer' ? l.job.shopId : undefined;
    if (of && past.has(of)) return;
    if (of && of !== shop) { past.add(shop); shop = of; rights = 0; confirmed = -Infinity; }
    if (l.t === 'msg' && l.e.t === 'snapshot' && openLine !== l.line && l.at - (l.born ?? l.at) >= 8.5 * S) over.add(l.line);
    if (l.t === 'msg' && l.line && l.at - (spoke.get(l.line) ?? l.at) >= 25 * S) { over.add(l.line); weak.push(i); if (openLine === l.line) openLine = undefined; }
    if (l.t === 'msg') spoke.set(l.line, l.at);
    if (l.t === 'msg' && !over.has(l.line)) {
      if (l.gap) strong.push(i);
      if (l.e.t === 'snapshot') { higher(l.e.rightsVersion); weak.push(i); for (const j of l.e.jobs) one(j); openLine = l.line; }
      if (l.e.t === 'job') { if (l.e.id !== id || (l.sent ?? i) > none) one(l.e); else heard.push({ i, from: l.sent! }); if (l.e.rightsVersion) higher(l.e.rightsVersion); }
      if (l.line && openLine === l.line) confirmed = Math.max(confirmed, l.at);
    }
    // Rule 18: the shop does not have it, in time and with nothing in between. So its versions and its proofs are over, and the next job begins at 1.
    if (l.t === 'none' && l.id === id && l.at - l.asked < 25 * S && alone(i) && ![...strong, ...weak].some((s) => s > asks.get(l.n)!)) { version = 0; proofs = []; none = i; }
    if (l.t === 'answer') {
      const job = l.job;
      const inTime = l.at - l.asked < 25 * S;
      const q = asks.get(l.n)!;
      const known = version;
      const same = !rights || job.rightsVersion === rights;
      higher(job.rightsVersion);
      if (inTime && same && q > refusedAt) confirmed = Math.max(confirmed, l.asked);
      const proves = job.id === id && inTime && same && job.stateVersion >= known;
      if (job.id === id && q < none) { heard.push({ i, from: q }); return; }
      one(job, proves ? 1 : -1);
      if (proves) proofs.push({ asked: q, i, state: job.state, version: job.stateVersion });
    }
  });
  return { heard, version, strong, weak, proofs, offline, confirmed, openLine, log };
}
/** What is wrong with this word? Nothing when it stands on a proof that counts. */
export function wrong(log: readonly Log[], id: string, said: Said): string | undefined {
  const plain = said.key === 'saved' || said.key === 'undone';
  if (!plain && said.key !== 'saved_at' && said.key !== 'undone_at') return;
  const h = history(log, id);
  // An own undo that is saved is called Undone too.
  const fits = (state: string) => (said.key.startsWith('saved') ? state === 'saved' : state === 'undone' || state === 'saved' && log.some((l) => l.t === 'answer' && l.id === id && l.job.kind === 'undo'));
  const holds = h.proofs.filter((p) => fits(p.state) && p.version === h.version && !h.strong.some((s) => s > p.asked && s !== p.i && !(s < p.asked)));
  if (!holds.length) return `${said.key} without a proof`;
  if (plain) {
    if (h.openLine === undefined) return `${said.key} without a line`;
    const spoke = [...log].reverse().find((l) => l.t === 'msg' && l.line === h.openLine)!.at;
    if (Date.now() - spoke > 25500) return `${said.key} on a line that said nothing for more than 25 seconds`;
    if (!holds.some((p) => !h.weak.some((x) => x > p.asked))) return `${said.key}, and a line or a picture came after its question`;
    if (!holds.some((p) => p.asked > h.offline)) return `${said.key}, and the network was gone after its question`;
  }
  if (!plain && said.at !== undefined && !holds.some((p) => (log[p.asked] as { at: number }).at === said.at)) return `${said.key} with a time that no proof has`;
}
/** Rule 18: once the page heard that the shop has an entry, or had it, only a yes sends it again. `yeses` = the places in the log where a person gave one. */
export function unasked(log: readonly Log[], born: Birth, yeses: readonly number[]): boolean {
  const { heard } = history(log, born.id);
  const yes = yeses.filter((y) => y <= born.sent).at(-1) ?? -1;
  const knew = heard.some((h) => h.i < yes);
  // What left before the word came is not to be stopped any more. What was asked before the yes tells that person nothing new.
  return heard.some((h) => h.i < born.sent && log[h.i]!.at < born.at - 250 && h.i >= yes && !(knew && h.from < yes));
}
/** More than one job for the same words, or a receipt or a reason of another entry. */
export function doubles(shop: Shop, names: readonly string[]): string[] {
  return names.filter((n) => [...shop.jobs.values()].filter((j) => j.kind === 'add' && j.values.name === n).length > 1).map((n) => `${n} is in the shop twice`);
}
