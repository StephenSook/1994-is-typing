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

it('finds the four programs', () => expect(programs.sort()).toEqual(['alankar', 'camera3', 'dhpos', 'sccv']));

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

  it('every_named_file_is_here', () => {
    const { fixedFiles, bookFiles } = read(id, 'manifest.json');
    for (const f of Object.keys(fixedFiles)) expect(existsSync(join(root, id, 'files', f)), f).toBe(true);
    const have = readdirSync(join(root, id, 'book'));
    for (const f of have) expect(bookFiles, f).toContain(f);
  });
});
