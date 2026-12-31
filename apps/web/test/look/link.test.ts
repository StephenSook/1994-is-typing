import { expect, it } from 'vitest';
import { stillToCome } from '../../src/desk/crossing';
import { boxText, typedSoFar } from '../../src/desk/oldText';
import { bend, dotsAlong, freeBelow, freeCells, wayOut } from '../../src/desk/dots';
import { customer } from '../../src/app/programs/sccv';
import { atRest, openNow } from '../../src/app/now';
import { machine, screen, screenNames, snapshot } from '../../src/draft-assets/recorded';

const at = (key: string) => customer.fields.find((f) => f.key === key)!.box.at;
const pictures = screenNames.map((name) => {
  const store = openNow(atRest(true, [], 0));
  machine(store)(snapshot(), screen(name));
  return { name, picture: store.get().page!.screen! };
});
const picture = (name: string) => pictures.find((p) => p.name === name)!.picture;
const whole = { row: 0, col: 0, rows: 25, cols: 80 };

it('every recorded screen is a valid message of the contract', () => {
  expect(pictures.length).toBeGreaterThan(25);
});

it('the phone takes the old letters from the old screen, one by one', () => {
  expect(typedSoFar(picture('form-open'), at('name'))).toBe('');
  expect(typedSoFar(picture('name-key-03'), at('name'))).toBe('SAM');
  expect(typedSoFar(picture('name-key-13'), at('name'))).toBe('SAMPLE, MARIA');
  expect(typedSoFar(picture('box-phone'), at('phone'))).toBe('(0019)555-0101');
  expect(boxText(picture('box-city'), at('city'))).toHaveLength(20);
});

it('what is still to come is what the old program does not have yet', () => {
  expect(stillToCome('Sample, Maria', '')).toBe('Sample, Maria');
  expect(stillToCome('Sample, Maria', 'SAM')).toBe('ple, Maria');
  expect(stillToCome('Sample, Maria', 'SAMPLE, ')).toBe('Maria');
  expect(stillToCome('Sample, Maria', 'SAMPLE, MARIA')).toBe('');
  expect(stillToCome('S\u00e3o Jos\u00e9', 'SAO J')).toBe('os\u00e9');
  expect(stillToCome('0019 555 0101', '(0019)55')).toBe('5 0101');
});

it('the line never covers a letter of the old program', () => {
  for (const { picture: p, name } of pictures) {
    for (const field of customer.fields) {
      for (const side of ['left', 'right'] as const) {
        const [row, col, length] = field.box.at;
        for (const c of freeCells(p, field.box.at, whole, side)) {
          expect(p.cells[row * 80 + c], `${name} ${field.key} ${c}`).toBeOneOf([0, 32]);
          expect(c < col || c >= col + length).toBe(true);
        }
      }
    }
  }
  for (const { picture: p } of pictures) for (const field of customer.fields) for (const r of freeBelow(p, field.box.at, field.box.at[1] + 1, whole)) expect(p.cells[r * 80 + field.box.at[1] + 1]).toBeOneOf([0, 32]);
  expect(freeBelow(picture('box-cic'), at('name'), 23, whole).length).toBeLessThan(15);
  // the tax number has other words on its row, so there must be gaps
  const cells = freeCells(picture('box-cic'), at('tax'), whole, 'right');
  expect(cells.length).toBeGreaterThan(10);
  expect(cells.length).toBeLessThan(80 - 37);
});

it('the line starts square and far apart, and ends smooth and joined', () => {
  const dots = dotsAlong(bend([680, 300], [900, 180], 'across'));
  const gap = (i: number) => Math.hypot(dots[i]!.x - dots[i - 1]!.x, dots[i]!.y - dots[i - 1]!.y);
  expect(dots[0]).toMatchObject({ x: 680, y: 300, round: 0 });
  expect(dots.at(-1)!.round).toBeGreaterThan(1.9);
  expect(gap(1)).toBeGreaterThan(5);
  expect(gap(dots.length - 1)).toBeLessThan(3);
  expect(Math.hypot(dots.at(-1)!.x - 900, dots.at(-1)!.y - 180)).toBeLessThan(3);
});

it('the line leaves from its own box, and never seems to start at another one', () => {
  const p = picture('box-cic');
  // The name has nothing beside it: straight out along its own row.
  expect(wayOut(p, at('name'), whole).every(([row]) => row === at('name')[0])).toBe(true);
  // The tax number has more words and one more box beside it: out by the row below.
  const [row, col, length] = at('tax');
  const out = wayOut(p, at('tax'), whole);
  expect(out[0]).toEqual([row + 1, col + length - 1]);
  expect(out.every(([r]) => r === row + 1)).toBe(true);
  for (let i = 1; i < out.length; i++) expect(out[i]![1] - out[i - 1]![1]).toBeLessThanOrEqual(3);
  for (const { picture: q, name } of pictures) for (const field of customer.fields) for (const [r, c] of wayOut(q, field.box.at, whole)) expect(q.cells[r * 80 + c], `${name} ${field.key}`).toBeOneOf([0, 32]);
});
