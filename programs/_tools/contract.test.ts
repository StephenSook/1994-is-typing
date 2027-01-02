// Are the files of each program what the contract asks for? Run from the top of the repo:
//   pnpm exec vitest run programs/_tools/contract.test.ts
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMAS, type SchemaName } from '../../packages/contract/src/index.ts';

const root = join(import.meta.dirname, '..');
const programs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name);
const read = (id: string, file: string) => JSON.parse(readFileSync(join(root, id, file), 'utf8'));
const files: [string, SchemaName][] = [['manifest.json', 'ProgramManifest'], ['form.json', 'Form'], ['map.json', 'FormMap']];

it('finds the five programs', () => expect(programs.sort()).toEqual(['alankar', 'camera3', 'dhpos', 'fluxo', 'sccv']));

describe.each(programs)('%s', (id) => {
  it.each(files)('%s is a good %s', (file, schema) => {
    const value = read(id, file);
    const r = SCHEMAS[schema].safeParse(value);
    expect(r.error?.issues ?? []).toEqual([]);
    expect(r.data).toEqual(value); // nothing was dropped or filled in
  });

  it('form_map_and_manifest_belong_together', () => {
    const [manifest, form, map] = files.map(([f]) => read(id, f));
    expect(manifest.id).toBe(id);
    expect(map.formId).toBe(form.id);
    const fields = form.fields.map((f: { key: string }) => f.key).sort();
    expect(map.boxes.map((b: { key: string }) => b.key).sort()).toEqual(fields);
    const table = manifest.tables.find((t: { file: string }) => t.file === map.file);
    expect(table?.keyColumn).toBe(map.keyColumn);
    expect(manifest.bookFiles).toContain(map.file);
    for (const s of map.sideChanges) expect(manifest.bookFiles).toContain(s.file);
  });

  it('a_box_says_capitals_where_the_program_makes_them', () => {
    const tried = Object.entries(JSON.parse(readFileSync(join(root, '../spikes/eac/boxes.json'), 'utf8'))[id] as Record<string, { letters: Record<string, string> }>);
    expect(tried.length).toBeGreaterThan(0);
    for (const file of ['form.json', 'map.json']) {
      const boxes: { key: string; letters: string }[] = file === 'map.json' ? read(id, file).boxes : read(id, file).fields.map((f: { box: unknown }) => f.box);
      for (const [key, { letters }] of tried) {
        const becomes = [...'abcdefghijklmnopqrstuvwxyz'].map((c) => letters[c]).join('');
        expect(boxes.find((b) => b.key === key)?.letters, `${file} ${key}`).toBe(becomes === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' ? 'capitals' : 'as_typed');
      }
    }
  });

  it('every_named_file_is_here', () => {
    const { fixedFiles, bookFiles } = read(id, 'manifest.json');
    for (const f of Object.keys(fixedFiles)) expect(existsSync(join(root, id, 'files', f)), f).toBe(true);
    const have = readdirSync(join(root, id, 'book'));
    for (const f of have) expect(bookFiles, f).toContain(f);
  });

  it('the_manifest_names_each_folder_of_the_list_of_files', () => {
    const inFolders = read(id, 'files.json').map((f: { file: string }) => f.file.split('/')).filter((path: string[]) => path.length > 1);
    expect(read(id, 'manifest.json').bookFolders).toEqual([...new Set(inFolders.map(([folder]: string[]) => folder))]);
    for (const path of inFolders) expect(path, 'one level deep').toHaveLength(2);
  });
});

describe('the recorded save of S.C.C.V.', () => {
  const flow = JSON.parse(readFileSync(join(root, '../packages/contract/recorded/flows/sccv-add-customer.json'), 'utf8'));
  type Line = { row: number; cells: string; colours: string };
  const events: { t: string; seq: number; [k: string]: unknown }[] = flow.value;

  it('every_event_is_a_live_event', () => {
    for (const e of events) expect(SCHEMAS.LiveEvent.safeParse(e).error?.issues ?? [], `seq ${e.seq}`).toEqual([]);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(flow.ms).toHaveLength(events.length);
    expect(flow.ms).toEqual([...flow.ms].sort((a: number, b: number) => a - b));
  });

  it('starts_with_what_every_connection_gets', () => expect(events.slice(0, 3).map((e) => e.t)).toEqual(['snapshot', 'screen', 'keyboard']));

  it('the_job_goes_from_waiting_to_saved', () => {
    expect(events.filter((e) => e.t === 'job').map((e) => e.state)).toEqual(['waiting', 'typing', 'checking', 'saved']);
    const keys = read('sccv', 'map.json').boxes.map((b: { key: string }) => b.key);
    for (const phase of ['started', 'matched']) expect(events.filter((e) => e.t === 'box' && e.phase === phase).map((e) => e.key)).toEqual(keys);
    expect(events.at(-1)).toMatchObject({ t: 'job', state: 'saved' });
  });

  it('parts_build_the_screens_that_the_receipt_speaks_of', () => {
    let cells = Buffer.alloc(2000);
    let frame = 0;
    let name = '';
    for (const e of events.filter((x) => x.t === 'screen')) {
      if (e.full) cells = Buffer.from(e.cells as string, 'base64');
      else {
        expect(e.baseFrame).toBe(frame);
        for (const l of e.changed as Line[]) Buffer.from(l.cells, 'base64').copy(cells, l.row * 80);
      }
      frame = e.frame as number;
      name = cells.toString('latin1', 9 * 80 + 22, 9 * 80 + 57).trim() || name;
      if (name === 'SAMPLE, MARIA MACIEIRA') return;
    }
    throw new Error(`the name was never whole on the screen, last ${name}`);
  });

  it('the_receipt_is_true_to_the_file', () => {
    const { receipt } = events.at(-1) as unknown as { receipt: { file: string; rowsBefore: number; rowsAfter: number; fields: Record<string, string>[] } };
    expect(receipt.rowsAfter).toBe(receipt.rowsBefore + 1);
    const typed = events.filter((e) => e.t === 'bytes' && e.file === receipt.file).map((e) => Buffer.from(e.hex as string, 'hex').toString('latin1')).join('');
    const bare = typed.replace(/[-.()]/g, '');
    // Nobody sends the number of a new customer. The screen and the file have to say the same one.
    expect(receipt.fields.filter((f) => f.asked === undefined).map((f) => f.key)).toEqual(['code']);
    for (const f of receipt.fields) {
      const word = f.asked ?? f.shown!;
      expect(f.found, f.key).toBe(word);
      if (f.key !== 'birthday') expect(bare, f.key).toContain(word.replace(/[-.()]/g, ''));
    }
    expect(typed).toContain('19620605');
  });
});
