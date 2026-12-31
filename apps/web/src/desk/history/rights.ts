// Who sees which button. The table is the one in docs/plan/CONTRACT.md. The database refuses the rest whatever the page shows.
import type { Form, Role } from '@1994/contract';

export type Deed = 'undo' | 'restore' | 'download' | 'cut';

/** `own` = the entry was sent from here. Staff take back only their own. */
export function may(role: Role, deed: Deed, own = false): boolean {
  switch (deed) {
    case 'undo': return role !== 'staff' || own;
    case 'restore': return role !== 'staff';
    case 'download': return role === 'owner';
    case 'cut': return role === 'guest';
  }
}

/** Every shop that this page can open today is a guest shop. No answer of a server names another role yet. */
export const ROLE: Role = 'guest';

/** The boxes that this person may see, in the order of the form. */
export const boxesFor = (form: Pick<Form, 'fields'>, role: Role = ROLE) => form.fields.filter((f) => !f.hiddenFor.includes(role));
/** True for a box that the owner hides from this person. A shop's file can call it by its column. */
export const isHidden = (form: Pick<Form, 'fields'>, key: string, role: Role = ROLE) =>
  form.fields.some((f) => f.hiddenFor.includes(role) && (f.key === key || f.box.column === key));
