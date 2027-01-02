import type { ProgramManifest } from '@1994/contract';
import { says, type Phone, type Status } from '../phone/says';
import type { Page } from '../phone/store';
import type { Checked } from '../phone/rules';
import type { Translate } from './format';

type Program = Pick<ProgramManifest, 'name' | 'year' | 'yearProof'>;
type Boxed = { label: string; box: { mask?: string } };

/** The old program goes by its year, but only when its own files prove that year. */
export const nameOf = ({ name, year, yearProof }: Program) => (year && yearProof.trim() ? String(year) : name);

/** Why the browser could not keep an entry. It was typed, and the program is fine, so "we stopped trying" would be wrong. */
const ASIDE: Partial<Record<string, 'practiceNoRoom' | 'practiceClosed'>> = { storage_full: 'practiceNoRoom', storage_closed: 'practiceClosed' };

/** All of them say Saved in one way or another, and a copy that was put back is not that: docs/plan/CONTRACT.md. */
const SAVED: ReadonlySet<string> = new Set(['saved', 'saved_at', 'practice', 'saved_in_browser']);

/** The pattern of an old box as an example: 0 for a number, A for a letter. */
const pattern = (mask = '') => mask.replaceAll('9', '0');

export function phoneWords(t: Translate) {
  function savedLine(line: NonNullable<Status['line']>) {
    const { key, added, unchanged, restricted, byNumber } = line;
    return [t(key), ...(added === undefined || unchanged === undefined ? [] : [t('added', { count: added }), t('unchanged', { count: unchanged })]), restricted && t('partHidden'), byNumber && t('byNumber')].filter(Boolean).join(' ');
  }

  function problem(issue: Checked['problems'][number], { label, box }: Boxed, program: Program) {
    const old = nameOf(program);
    switch (issue.code) {
      case 'required': return t('required', { label });
      case 'letter': return t('letter', { program: old, letter: issue.letter });
      case 'length': return t('length', { program: old, over: issue.bytes - issue.limit, limit: issue.limit });
      case 'mask': return t('mask', { pattern: pattern(box.mask) });
      default: return t(issue.code);
    }
  }

  // Only says can match the job to a current receipt for this place.
  function status(page: Page, id: string, phone?: Phone, program?: Program): Status & { title: string; more?: string } {
    const said = says(page, id, phone);
    const { key, line, waiting, position } = said;
    const words = (title: string, more?: string) => ({ ...said, title, more });
    if (SAVED.has(key) && page.jobs.get(id)?.kind === 'restore') return words(t('restore'));
    switch (key) {
      case 'saved': return words(t(key), line && savedLine(line));
      case 'waiting_on_phone': return words(t(key, { count: waiting }), said.offline ? t('sendLater') : undefined);
      case 'waiting': return words(t(key), position === 1 ? t('next') : position ? t('queue', { count: position - 1 }) : undefined);
      case 'typing': return words(program?.year && program.yearProof.trim() ? t('typingYear', { year: program.year }) : t(key), t('putDown'));
      case 'unsure': return words(t(key), t('unsureHint'));
      case 'conflict': return words(t(key), t('conflictHint'));
      case 'set_aside': return words(t(key), t(ASIDE[page.jobs.get(id)?.reason ?? ''] ?? 'setAsideHint'));
      case 'dropped': return words(t(key), t('droppedHint'));
      case 'offline': return words(t(key), t('offlineHint'));
      case 'practice': return words(t(key), t('practiceHint'));
      case 'saved_in_browser': return words(t(key), [t('practiceReceipt'), line?.byNumber && t('byNumber')].filter(Boolean).join(' '));
      case 'machine_starting': case 'machine_wait': return words(t(key), t('safe'));
      case 'database_asleep': return words(t(key), t('moment'));
      case 'power_cut': return words(t(key), t('checkingEntry'));
      case 'line_paused': case 'keyboard_taken': return words(t(key), t('waits'));
      // With its time it is the same sentence. The page puts the time beside it: statusOf.
      case 'undone_at': return words(t('undone'));
      case 'saved_at': return words(t('saved'), line && savedLine(line));
      default: return words(t(key));
    }
  }

  return { problem, status };
}
