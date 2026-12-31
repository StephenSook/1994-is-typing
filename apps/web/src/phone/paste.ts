import type { Field, Form } from '@1994/contract';
import { check, type Reader } from './rules';

type Suggestion = { value: string; confidence: 'sure' | 'unsure' | 'missing' };

function target(fields: Field[], part: string) {
  const label = /^([^:]+):\s*(.+)$/.exec(part);
  if (label) {
    const name = label[1]!.trim().toLowerCase();
    return fields.filter(f => [f.label, f.oldLabel, f.key].some(s => s.toLowerCase() === name));
  }
  const choices = fields.filter(f => f.box.choices?.includes(part));
  if (choices.length) return choices;
  if (/^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(part)) return fields.filter(f => f.kind === 'date');
  if (/^[\d ()-]+$/.test(part) && part.replace(/\D/g, '').length >= 7) {
    return fields.filter(f => f.key === 'phone' || (f.box.mask?.match(/9/g)?.length ?? 0) >= 7);
  }
  if (/^-?\d+([.,]\d+)?$/.test(part)) return fields.filter(f => f.kind === 'number');
  if (/^\d+\s+\p{L}/u.test(part)) return fields.filter(f => f.key === 'address');
  if (/^[\p{L} '-]+$/u.test(part)) return fields.filter(f => f.key === 'name');
  return [];
}

// Pass only fields visible to this reader. A guess never approves a value.
export function paste(form: Form, message: string, reader?: Reader) {
  const boxes = new Map<string, Suggestion>();
  const unused: string[] = [];
  for (const piece of message.split(/[\n;]|(?<!\d),|,(?!\d{1,2}\s*(?:$|[,;\n]))/)) {
    const part = piece.trim();
    if (!part) continue;
    const candidates = target(form.fields, part);
    const match = candidates.find(f => !boxes.has(f.key));
    const fallback = form.fields.find(f => f.kind === 'text' && !f.box.mask && !boxes.has(f.key));
    const field = match ?? (part.includes(':') || /\d/.test(part) && candidates.length ? undefined : fallback);
    if (!field) {
      unused.push(part);
      continue;
    }
    let value = part.replace(/^[^:]+:\s*/, '');
    if (field.box.mask && !/[AX]/.test(field.box.mask) && /^[\d ()-]+$/.test(value)) {
      value = value.replace(/\D/g, '');
      if (!value) {
        unused.push(part);
        continue;
      }
    }
    const sure = match && candidates.length === 1 && !check(field, form.text, value, reader).problems.length;
    boxes.set(field.key, { value, confidence: sure ? 'sure' : 'unsure' });
  }
  for (const f of form.fields) {
    if (f.box.required && !boxes.has(f.key)) boxes.set(f.key, { value: '', confidence: 'missing' });
  }
  return { boxes: Object.fromEntries(boxes), unused };
}
