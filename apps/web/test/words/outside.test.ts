import { expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkFile } from './outside';

it('checks rendered literals, including expressions and attributes', () => {
  const bad = `<div aria-label="Nombre" title={'Naam'}><b>اسم</b>
    <input placeholder={on ? "Имя" : t("name")} />
    <img alt="名" />{'Name'}{ok && "Nazwa"}{\`Hello \${who}\`}</div>`;
  expect(checkFile('x.tsx', bad)).toHaveLength(8);
  const good = `<div title={t('title')} aria-label={label} className="ignored">
    <img alt="" /><input placeholder={t("hint")} />{old.label} + {t("save")} 123
    {state === "ready" && t("next")}{/* comment */}</div>`;
  expect(checkFile('x.tsx', good)).toEqual([]);
  for (const name of ['view/draft.tsx', 'x.draft.tsx', 'words/x.tsx']) expect(checkFile(name, bad)).toEqual([]);
  expect(checkFile('x/notdraft.tsx', bad)).toHaveLength(8);
});

it('no_word_outside_the_list', () => {
  const root = resolve(import.meta.dirname, '../../src');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(path => path.endsWith('.tsx'))
    // The page of the proof is for reviewers. It is finished English HTML of its own, not a part of this page.
    .filter(path => !path.startsWith('proof/'));
  expect(files).toContain('main.tsx');
  expect(files.flatMap(path => checkFile(path, readFileSync(resolve(root, path), 'utf8')))).toEqual([]);
});
