import { describe, expect, it } from 'vitest';
import { LiveEvent } from '@1994/contract';
import { applyScreen, typedBytes, type ScreenEvent, type ScreenState } from '../../src/look/crt/state.ts';
import { realScreen, recorded } from './spleen-files.ts';

const full = () => LiveEvent.parse(recorded('screen-full')) as ScreenEvent;
const part = () => LiveEvent.parse(recorded('screen-part')) as ScreenEvent;

describe('the picture follows the machine', () => {
  it('a full picture, then a changed row', () => {
    const a = applyScreen(null, full()) as ScreenState;
    expect([a.rows, a.cols, a.cells.length, a.table]).toEqual([25, 80, 2000, 'cp860']);
    const b = applyScreen(a, part()) as ScreenState;
    expect(b.cells[6 * 80 + 17]).toBe('M'.charCodeAt(0));
    expect(b.cursor).toEqual([6, 19]);
    expect(a.cells[6 * 80 + 17]).toBe(32); // the old one is untouched
  });
  it('a change with nothing under it asks for a whole picture', () => {
    expect(applyScreen(null, part())).toBe('need_full_screen');
    const a = applyScreen(null, full()) as ScreenState;
    expect(applyScreen({ ...a, frame: 7 }, part())).toBe('need_full_screen');
  });
});

describe('one key click per real letter', () => {
  it('the 13 real frames of a typed name give its 13 letters', () => {
    const steps = ['form-open', ...Array.from({ length: 13 }, (_, i) => `name-key-${String(i + 1).padStart(2, '0')}`)].map(realScreen);
    const typed = steps.slice(1).flatMap((s, i) => typedBytes(steps[i]!, s));
    expect(String.fromCharCode(...typed)).toBe('SAMPLE, MARIA');
  });
  it('a new picture, a jump to the next box and a repeated picture give none', () => {
    expect(typedBytes(null, realScreen('main-menu'))).toEqual([]);
    expect(typedBytes(realScreen('main-menu'), realScreen('form-open'))).toEqual([]);
    expect(typedBytes(realScreen('name-key-13'), realScreen('box-name'))).toEqual([]);
    expect(typedBytes(realScreen('form-open'), realScreen('form-open'))).toEqual([]);
    expect(typedBytes(realScreen('question-correct'), realScreen('menu-again'))).toEqual([]);
  });
  it('the last letter of a full box counts, though the cursor is already in the next box', () => {
    const a = realScreen('form-open');
    const b = { ...a, cells: a.cells.slice(), cursor: [10, 22] as const };
    b.cells[9 * 80 + 22] = 0x58;
    expect(typedBytes(a, b)).toEqual([0x58]);
  });
});
