import type { Field, Form } from '@1994/contract';

const YES: Record<string, readonly [yes: string, no: string]> = { pt: ['S', 'N'], es: ['S', 'N'], it: ['S', 'N'], en: ['Y', 'N'], fr: ['O', 'N'], de: ['J', 'N'], nl: ['J', 'N'], pl: ['T', 'N'], cs: ['A', 'N'] };
/** 'yes' or 'no' when the two choices of a box are those words in the old program's language. */
export function yesOrNo(choice: string, field: Field, form: Pick<Form, 'oldLanguage'>): 'yes' | 'no' | undefined {
  const pair = YES[form.oldLanguage.split('-')[0]!];
  const { choices } = field.box;
  if (!pair || choices?.length !== 2 || !pair.every((p) => choices.some((c) => c.toUpperCase()[0] === p))) return undefined;
  return choice.toUpperCase()[0] === pair[0] ? 'yes' : 'no';
}
