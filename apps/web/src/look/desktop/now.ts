import type { Form } from '@1994/contract';
import type { LineJob, MachineNow } from '../../desk/types';

/** One plain sentence on what the old computer does now. Only from what is known. */
export function whatNow(machine: MachineNow, jobs: readonly LineJob[], form: Form, boxKey: string | undefined): string {
  if (machine.power === 'stopped' || machine.power === 'stop_asked') return 'The power is off.';
  if (machine.power === 'starting') return 'The old computer is starting.';
  const field = form.fields.find((f) => f.key === boxKey);
  const active = jobs.find((j) => j.state === 'typing' || j.state === 'checking');
  if (field) return `Typing into ${field.oldLabel}.`;
  if (active?.state === 'typing') return 'Typing.';
  if (active) return 'Reading the file to see if it is there.';
  const waiting = jobs.filter((j) => j.state === 'waiting').length;
  return waiting ? `${waiting} ${waiting === 1 ? 'entry waits' : 'entries wait'}.` : 'Nothing to type.';
}
