import type { ProgramManifest } from '@1994/contract';
import { says, type Phone, type Status } from '../phone/says';
import type { Page } from '../phone/store';
import type { Checked } from '../phone/rules';
import type { Translate } from './format';

type Program = Pick<ProgramManifest, 'year' | 'yearProof'>;

function receipt(t: Translate, line: NonNullable<Status['line']>) {
  const text = t(line.key);
  if (line.key !== 'add' || line.added === undefined || line.unchanged === undefined) return text;
  return [text, t('added', { count: line.added }), t('unchanged', { count: line.unchanged })].join(' ');
}

export function phoneWords(t: Translate) {
  function problem(issue: Checked['problems'][number], label: string) {
    switch (issue.code) {
      case 'required': return t('required', { label });
      case 'letter': return t('letter', { letter: issue.letter });
      case 'length': return t('length', { limit: issue.limit });
      default: return t(issue.code);
    }
  }

  // Only says can match the job to a current receipt for this place.
  function status(page: Page, id: string, phone?: Phone, program?: Program): { title: string; line?: string } {
    const { key, line, waiting, position } = says(page, id, phone);
    switch (key) {
      case 'saved': return line ? { title: t(key), line: receipt(t, line) } : { title: t('refreshing') };
      case 'waiting_on_phone': return { title: t(key, { count: waiting }), line: t('sendLater') };
      case 'waiting': return { title: t(key), line: position === 1 ? t('next') : position ? t('queue', { count: position - 1 }) : undefined };
      case 'typing': return { title: program?.year && program.yearProof.trim() ? t('typingYear', { year: program.year }) : t(key) };
      case 'unsure': return { title: t(key), line: t('unsureHint') };
      case 'offline': return { title: t(key), line: t('offlineHint') };
      case 'practice': return { title: t(key), line: t('practiceHint') };
      default: return { title: t(key) };
    }
  }

  return { problem, status };
}
