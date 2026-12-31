import { describe, expect, it } from 'vitest';
import { columnsThatFit, follow } from '../../src/look/crt/follow.ts';
import { letterTable } from '../../src/look/crt/letters.ts';
import { realScreen } from './spleen-files.ts';

const table = letterTable('cp860');
const phone = { cols: 44, rows: 13 };
const seen = (corner: { col: number; row: number }, step: string) => {
  const s = realScreen(step);
  return Array.from({ length: phone.rows }, (_, y) => [...s.cells.subarray((corner.row + y) * 80 + corner.col, (corner.row + y) * 80 + corner.col + phone.cols)].map((b) => table.letters[b]).join(''));
};

describe('narrow phones', () => {
  it('shows whole columns only: 44 at 390 wide, 41 at 360', () => {
    expect(columnsThatFit(390 - 32, 8)).toBe(44);
    expect(columnsThatFit(360 - 32, 8)).toBe(41);
    expect(columnsThatFit(5000, 8)).toBe(80);
  });
  it('moves so that the box and its label are in view, with the frame line before them', () => {
    const at = follow(realScreen('form-open'), table, phone, { col: 0, row: 0 }, { row: 9, col: 22, length: 35 });
    expect(at.col).toBe(9);
    expect(seen(at, 'form-open').some((r) => r.startsWith('│Nome......:'))).toBe(true);
  });
  it('the first time, the whole form below the box is in view', () => {
    const at = follow(realScreen('form-open'), table, phone, null, { row: 9, col: 22, length: 35 });
    expect(at).toEqual({ col: 9, row: 5 });
    const rows = seen(at, 'form-open');
    expect(rows[1]).toContain('Manutencao');
    expect(rows.at(-1)).toContain('Nascimento:');
  });
  it('does not move from box to box of the same form', () => {
    let at = follow(realScreen('form-open'), table, phone, { col: 0, row: 0 }, { row: 9, col: 22, length: 35 });
    const first = at.col;
    for (const row of [10, 11, 12, 13, 14]) {
      at = follow(realScreen('box-city'), table, phone, at, { row, col: 22, length: 20 });
      expect(at.col).toBe(first);
      expect(row - at.row).toBeGreaterThanOrEqual(1);
      expect(row - at.row).toBeLessThanOrEqual(phone.rows - 2);
    }
  });
  it('the letter being typed is never out of view, in a box wider than the phone', () => {
    const s = realScreen('form-open');
    let at = { col: 0, row: 0 };
    for (let col = 22; col < 67; col++) {
      at = follow({ ...s, cursor: [10, col] }, table, phone, at, { row: 10, col: 22, length: 45 });
      expect(col - at.col).toBeGreaterThanOrEqual(0);
      expect(col - at.col).toBeLessThan(phone.cols);
    }
    expect(at.col).toBeGreaterThan(9);
  });
  it('with no box it follows the cursor, here to the question at the bottom', () => {
    const at = follow(realScreen('question-correct'), table, phone, { col: 9, row: 3 }, null);
    expect(seen(at, 'question-correct').some((r) => r.includes('corretos  (S/N)?'))).toBe(true);
  });
  it('never leaves the screen, and a view as big as the screen stays still', () => {
    for (const cursor of [[0, 0], [24, 79], [99, 99]] as const) {
      const at = follow({ ...realScreen('form-open'), cursor }, table, phone, { col: 20, row: 5 }, null);
      expect(at.col).toBeGreaterThanOrEqual(0);
      expect(at.col + phone.cols).toBeLessThanOrEqual(80);
      expect(at.row).toBeGreaterThanOrEqual(0);
      expect(at.row + phone.rows).toBeLessThanOrEqual(25);
    }
    expect(follow(realScreen('question-correct'), table, { cols: 80, rows: 25 }, { col: 0, row: 0 }, null)).toEqual({ col: 0, row: 0 });
  });
});
