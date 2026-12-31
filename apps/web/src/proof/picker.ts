import { maxBytes, smaller, wrongFile } from './limits';

const unavailable = 'Could not compare these files. Please try again.';

export function picker(doc: Document, start: () => Worker) {
  const before = doc.querySelector<HTMLInputElement>('#before')!;
  const after = doc.querySelector<HTMLInputElement>('#after')!;
  const output = doc.querySelector('output')!;
  let active: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(message: string) {
    clearTimeout(timer);
    active?.terminate();
    active = undefined;
    output.textContent = message;
  }

  function run() {
    const a = before.files?.[0];
    const b = after.files?.[0];
    if ([a, b].some(f => f && f.size > maxBytes)) return stop(smaller);
    if (!a || !b) return stop('Choose the other file.');
    if (!a.size || !b.size) return stop(wrongFile);
    stop('Comparing files...');
    try {
      const worker = start();
      active = worker;
      const finish = (message: string) => { if (worker === active) stop(message); };
      timer = setTimeout(() => finish(unavailable), 15_000);
      worker.onmessage = ({ data }: MessageEvent<string>) => finish(data);
      worker.onerror = () => finish(unavailable);
      worker.postMessage([a, b]);
    } catch {
      stop(unavailable);
    }
  }

  before.addEventListener('change', run);
  after.addEventListener('change', run);
  doc.addEventListener('dragover', e => e.preventDefault());
  doc.addEventListener('drop', e => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (!files || files.length !== 2) return stop('Drop both DBF files together, before then after.');
    for (const [i, input] of [before, after].entries()) {
      const transfer = new DataTransfer();
      transfer.items.add(files[i]!);
      input.files = transfer.files;
    }
    run();
  });
  doc.querySelector('button')!.addEventListener('click', () => {
    before.value = after.value = '';
    stop('');
    before.focus();
  });
}
