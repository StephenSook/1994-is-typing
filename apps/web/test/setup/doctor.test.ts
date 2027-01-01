// @vitest-environment node
// The doctor on the five real programs of this repo, and on small made-up files for troubles that none of them has. Nothing is run.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from '../../src/extras/fit/screen';
import type { Finding } from '../../src/extras/fit/verdict';
import type { Files, Rules } from '../../src/learn/rules';
import { RUN, TOP } from '../../src/setup/doctor';
import { screen } from '../../src/setup/screens';
import { KINDS } from '../../src/setup/shapes';
import { bytes, exe, fileOf, found, judge, programs, readers, real, web } from './kit';

let rules: Rules;
beforeAll(async () => { rules = await readers(); });
const plain = (list: Finding[]) => list.map((f) => (f.values ? f : { point: f.point, when: f.when }));
const tables = async (files: Files) => plain(await found(files)).filter((f) => f.point === 'files');
const says = async (files: Files, pick?: string) => (await found(files, pick)).map((f) => `${f.point} ${f.when}`);
/** What is said about A.EXE, with other files beside it. */
const one = async (file: Uint8Array, more: Files = []) => Object.fromEntries((await found([['SHOP/A.EXE', file], ...more], 'A.EXE')).map((f) => [f.point, f]));
const system = async (b: Uint8Array, name = 'SHOP/A.EXE') => plain(await found([[name, b]])).filter((f) => f.point === 'system');

describe('the five programs that we ran', () => {
  it('says that they are the ones we tested, and sees nothing that stops them', async () => {
    expect(await says(real('sccv'))).toEqual(['known same', 'files opened', 'system dos', 'memory fits']);
    expect(await says(real('alankar'))).toEqual(['known same', 'files opened', 'system dos', 'system tail', 'memory fits']);
    expect(await says(real('camera3'))).toEqual(['known same', 'files opened', 'system dos', 'system tail', 'memory fits']);
    // The third row of this table is broken since we got it: programs/fluxo/SOURCE.md.
    expect(await says(real('fluxo'))).toEqual(['known same', 'files damaged', 'files opened', 'system dos', 'system tail', 'memory fits']);
    expect(await says(real('dhpos'), 'POS.EXE')).toEqual(['known same', 'files other', 'system dos', 'memory fits', 'serial seen']);
    for (const [id, pick] of [['sccv'], ['alankar'], ['camera3'], ['fluxo'], ['dhpos', 'POS.EXE']] as const) expect((await judge(real(id), pick)).verdict, id).toBe('onlyTry');
  });
  it('names every table that it opened', async () => {
    const names = real('sccv').map(([path]) => path.slice(5)).filter((n) => n.endsWith('.DBF')).sort();
    expect(names).toHaveLength(23);
    expect(await tables(real('sccv'))).toEqual([{ point: 'files', when: 'opened', values: { what: names.join(', ') } }]);
  });
  it('the most we have run is the start file of the cash register', async () => {
    const start = (JSON.parse(readFileSync(resolve(programs, 'dhpos/manifest.json'), 'utf8')) as { start: { command: string } }).start.command;
    const b = readFileSync(resolve(programs, 'dhpos/files', start));
    const last = b.readUInt16LE(2);
    expect(RUN).toBe(b.readUInt16LE(4) * 512 - (last && 512 - last) - b.readUInt16LE(8) * 16 + b.readUInt16LE(10) * 16 + 256);
  });
});

describe('a table that our reader does not open', () => {
  const impress = fileOf(real('fluxo'), 'IMPRESS.DBF');
  const change = (at: number, ...to: number[]) => { const b = impress.slice(); b.set(to, at); return b; };
  /** The same table with its broken mark repaired. Nothing else is wrong with it. */
  const whole = change(161 + 2 * 72, 0x20);

  it('IMPRESS.DBF is damaged in one byte: the end mark of a file stands where row 3 has its own mark', async () => {
    expect(impress[161 + 2 * 72]).toBe(0x1a);
    expect(await tables([['A.DBF', whole]])).toEqual([{ point: 'files', when: 'opened', values: { what: 'A.DBF' } }]);
  });
  it('names a folder once for all the tables in it', async () => {
    expect(await tables([['S/A.DBF', whole], ['S/OLD/A1.DBF', whole], ['S/OLD/B1.DBF', whole], ['S/X/C.DBF', whole]])).toEqual([{ point: 'files', when: 'opened', values: { what: 'A.DBF, OLD/ (A1.DBF, B1.DBF), X/C.DBF' } }]);
  });
  it('tells damage from another kind of table, and can say both', async () => {
    const [cut, kind, field] = [whole.slice(0, 300), whole.slice(), whole.slice()];
    kind[0] = 0x30; // Visual FoxPro
    field[43] = 0x54; // a field with date and time
    const when = async (b: Uint8Array) => (await tables([['A.DBF', b]]))[0]!.when;
    expect(await when(kind)).toBe('some');
    expect(await when(field)).toBe('some');
    expect(await when(impress)).toBe('damaged');
    // It starts like a table, so the shop has to hear that a part of it is gone.
    expect(await when(cut)).toBe('damaged');
    expect(await tables([['A.DBF', whole], ['B.DBF', cut]])).toEqual([{ point: 'files', when: 'damaged', values: { what: 'B.DBF' } }, { point: 'files', when: 'opened', values: { what: 'A.DBF' } }]);
    expect(await tables([['A.DBF', whole], ['B.DBF', impress], ['C.DBF', kind]])).toEqual([
      { point: 'files', when: 'damaged', values: { what: 'B.DBF' } }, { point: 'files', when: 'some', values: { what: 'C.DBF' } }, { point: 'files', when: 'opened', values: { what: 'A.DBF' } },
    ]);
  });
  it('counts a table with a memo file that our reader knows by the sign fb', async () => {
    expect(KINDS.has(0xfb)).toBe(true);
    const fox = whole.slice();
    fox[0] = 0xfb;
    expect(await tables([['A.TRP', fox]])).not.toMatchObject([{ when: 'other' }]);
  });
  it('a file called .DBF with nothing or nonsense in it is never just left out', async () => {
    for (const b of [new Uint8Array(0), bytes('hello'), new Uint8Array(500)]) expect(await tables([['A.DBF', whole], ['B.DBF', b]])).toMatchObject([{ when: 'unchecked', values: { what: 'B.DBF' } }, { when: 'opened' }]);
  });
  it('an empty table is no trouble', async () => {
    const empty = new Uint8Array([...whole.slice(0, 161), 0x1a]);
    empty.set([0, 0, 0, 0], 4);
    expect(await tables([['A.DBF', empty]])).toEqual([{ point: 'files', when: 'opened', values: { what: 'A.DBF' } }]);
  });
  it('a table without its memo file is not whole', async () => {
    const memo = whole.slice();
    memo[0] = 0x83;
    memo[107] = 0x4d; memo[112] = 10; // the third field is a memo now, 20 letters shorter
    new DataView(memo.buffer).setUint16(10, 52, true);
    for (let row = 0; row < 3; row++) memo.set(bytes(' 1EPSON     ' + '1'.padStart(10) + ' '.repeat(30)), 161 + row * 52);
    const one: Files = [['A.DBF', memo.slice(0, 161 + 3 * 52)]];
    expect(await tables(one)).toMatchObject([{ when: 'noMemo', values: { what: 'A.DBF' } }, { when: 'unchecked' }]);
  });
  it('names every damaged one, however many there are', async () => {
    const names = Array.from({ length: 13 }, (_, i) => `${String.fromCharCode(65 + i)}.DBF`);
    expect((await tables(names.map((n) => [n, impress])))[0]!.values).toEqual({ what: names.join(', ') });
  });
});

describe('known troubles', () => {
  it('a hardware key', async () => {
    for (const word of ['HASP', 'Sentinel SuperPro', 'Please insert the dongle', 'hardware key not found']) expect((await one(exe({ body: `\0${word}\0` }))).key, word).toMatchObject({ when: 'seen' });
    expect((await one(exe(), [['SHOP/HASPDOS.SYS', bytes('x')]])).key?.values).toEqual({ what: 'HASPDOS.SYS' });
    for (const word of ['WHASPS', 'a sentinel value', 'press any key']) expect((await one(exe({ body: `\0${word}\0` }))).key, word).toBeUndefined();
  });
  it('Runtime error 200, by the code that makes it', async () => {
    expect((await one(exe({ body: '\xe8\x3c\x02\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1\xa3' }))).error200).toMatchObject({ when: 'seen', values: { what: 'A.EXE' } });
    // The words alone are in every program of Turbo Pascal, also in a repaired one.
    expect((await one(exe({ body: 'Runtime error  at \xf7\xd0\xf7\xd2\xb9\xa0\x00\xf7\xf1' }))).error200).toBeUndefined();
  });
  it('memory', async () => {
    expect((await one(exe({ needs: RUN - 100 }))).memory).toMatchObject({ when: 'fits' });
    expect((await one(exe({ needs: RUN + 100 }))).memory).toMatchObject({ when: 'more' });
    expect((await one(exe({ needs: TOP + 100 }))).memory).toMatchObject({ when: 'tooMuch' });
    expect((await one(exe({ needs: TOP + 100 }), [['SHOP/B.EXE', exe()]])).memory).toMatchObject({ when: 'tooMuch' });
    expect((await one(exe({ body: 'DOS/4GW Professional' }))).memory).toMatchObject({ when: 'unchecked' });
    expect((await one(exe({ next: 'LE\0\0' }))).memory).toMatchObject({ when: 'above' });
  });
  it('a serial port', async () => {
    expect((await one(exe({ body: '\0COM2:\0' }))).serial?.values).toEqual({ what: 'COM2 (A.EXE)' });
    expect((await one(exe(), [['SHOP/GO.BAT', bytes('MODE COM1 9600,N,8,1\r\nA\r\n')]])).serial?.values).toEqual({ what: 'COM1 (GO.BAT)' });
    expect((await one(exe(), [['SHOP/GO.BAT', bytes('mode com1:9600,n,8,1\r\n')]])).serial?.values).toEqual({ what: 'com1 (GO.BAT)' });
    for (const word of ['A.COM1', 'TELECOM1', 'COMMAND.COM']) expect((await one(exe({ body: `\0${word}\0` }))).serial, word).toBeUndefined();
  });
  it('a second program that prints', async () => {
    for (const line of ['COPY BILL.TXT LPT1', 'type bill.txt > prn', '@PRINT BILL.TXT', 'copy /b bill.txt lpt2']) expect((await one(exe(), [['SHOP/GO.BAT', bytes(`@ECHO OFF\r\n${line}\r\n`)]])).print, line).toMatchObject({ when: 'seen', values: { what: 'GO.BAT' } });
    expect((await one(exe(), [['SHOP/PRN2FILE.COM', bytes('x')]])).print).toBeDefined();
    for (const line of ['COPY BILL.TXT A:', 'ECHO PRINTER ON?', 'A.EXE', 'REM PRINT']) expect((await one(exe(), [['SHOP/GO.BAT', bytes(`${line}\r\n`)]])).print, line).toBeUndefined();
  });
  it('a program for Windows, a packed one, and none', async () => {
    expect((await one(exe({ next: 'NE' }))).system).toMatchObject({ when: 'windows' });
    expect((await one(exe({ next: 'PE\0\0' }))).system).toMatchObject({ when: 'windows' });
    expect((await one(exe({ next: 'PE\0\0' }))).memory).toBeUndefined();
    const packed = exe();
    packed.set(bytes('LZ91'), 28);
    expect((await one(packed)).system).toMatchObject({ when: 'packed' });
    expect(await system(bytes('hello'), 'SHOP/README.TXT')).toEqual([{ point: 'system', when: 'none', values: { n: 0 } }]);
  });
  it('a program file that is empty, cut short or not understood is never called a DOS program', async () => {
    const patch = (at: number, n: number) => { const b = exe(); new DataView(b.buffer).setUint16(at, n, true); return b; };
    const wrong: [when: string, name: string, b: Uint8Array][] = [
      ['broken', 'empty', new Uint8Array(0)], ['broken', 'a part of the head', exe().slice(0, 27)], ['broken', 'cut short', exe().slice(0, 300)], ['broken', 'longer than the file', patch(4, 9)],
      ['unchecked', 'text', bytes('hello')], ['unchecked', 'two letters', bytes('MZ')], ['unchecked', 'no length', patch(4, 0)], ['unchecked', 'a last page that is too full', patch(2, 512)],
      ['unchecked', 'no room for its head', patch(8, 1)], ['unchecked', 'a start behind its end', patch(20, 0x4000)],
    ];
    for (const [when, name, b] of wrong) {
      expect(await system(b), name).toEqual([{ point: 'system', when, values: { what: 'A.EXE' } }]);
      // The whole one beside it does not hide it.
      expect((await found([['SHOP/A.EXE', b], ['SHOP/B.EXE', exe()]], 'B.EXE')).filter((f) => f.point === 'system').map((f) => [f.when, f.values?.what]), name).toEqual([['dos', 'B.EXE'], [when, 'A.EXE']]);
    }
  });
  it('a .COM has no head, and a text or an empty file is not one', async () => {
    expect((await one(exe(), [['SHOP/GO.COM', bytes('\xb4\x09\xcd\x21')]])).system).toMatchObject({ when: 'dos' });
    expect(await system(bytes('\xb4\x09\xcd\x21'), 'SHOP/GO.COM')).toMatchObject([{ when: 'com' }]);
    for (const b of [new Uint8Array(0), new Uint8Array(256)]) expect(await system(b, 'SHOP/GO.COM')).toMatchObject([{ when: 'broken' }]);
    // A program of 64 KB and more, which is one of another kind under this name, and one that is written in letters only.
    for (const b of [bytes('hello\r\n'), new Uint8Array(0xff01).fill(0x90, 1)]) expect(await system(b, 'SHOP/GO.COM')).toMatchObject([{ when: 'unchecked' }]);
  });
  it('holds out against files that are cut short or lie', async () => {
    const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    const lying = table.slice();
    new DataView(lying.buffer).setUint32(4, 0xffffffff, true);
    for (const b of [new Uint8Array(0), bytes('MZ'), exe().slice(0, 27), table.slice(0, 40), table.slice(0, 400), lying]) {
      expect(await system(b), String(b.length)).not.toMatchObject([{ when: 'dos' }]);
      expect((await tables([['A.DBF', b]]))[0]!.when).not.toBe('opened');
    }
    // After all that, the reader still reads.
    expect(await tables(real('sccv'))).toMatchObject([{ when: 'opened' }]);
  });
  it('reads a folder near the limit in good time', async () => {
    const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    const v = new DataView(table.buffer, table.byteOffset);
    const [head, row, rows] = [v.getUint16(8, true), v.getUint16(10, true), Math.floor(9_000_000 / v.getUint16(10, true))];
    const big = new Uint8Array(head + rows * row + 1);
    big.set(table.subarray(0, head));
    for (let r = 0; r < rows; r++) big.set(table.subarray(head, head + row), head + r * row);
    big[big.length - 1] = 0x1a;
    new DataView(big.buffer).setUint32(4, rows, true);
    const from = performance.now();
    expect(await tables([['A.DBF', big], ['B.DBF', big]])).toMatchObject([{ when: 'opened', values: { what: 'A.DBF, B.DBF' } }]);
    expect(performance.now() - from).toBeLessThan(20_000);
  }, 40_000);
});

describe('one saved screen', () => {
  const frames = (JSON.parse(readFileSync(resolve(web, 'test/look/frames/sccv.json'), 'utf8')) as { screens: { step: string; cells: string }[] }).screens;
  const menu = Buffer.from(frames.find((s) => s.step === 'main-menu')!.cells, 'base64');
  const rows = Array.from({ length: 25 }, (_, r) => menu.subarray(r * 80, r * 80 + 80));
  const old = Uint8Array.from(Buffer.concat(rows.flatMap((r) => [r, Buffer.from('\r\n')])));
  const lines = (b: Uint8Array) => { const got = readScreen(b); if ('problem' in got) throw new Error(got.problem); return got; };

  it('reads a real screen as an old text file, from Notepad, and as the 4,000 bytes of the screen itself', () => {
    const memory = new Uint8Array(4000).fill(0x1f);
    menu.forEach((c, i) => { memory[2 * i] = c; });
    // What a person sees, with the lines and corners of the old table as true signs.
    const text = rules.ask('look', { frame: { rows: 25, cursor: [0, 0], cells: menu.toString('hex'), colours: '07'.repeat(2000) }, table: 'cp437' }).lines.join('\r\n');
    expect(text).toMatch(/[\u2500-\u259f]/);
    const saved = new Uint8Array([0xfd, 0, 0xb8, 0, 0, 0xa0, 0x0f, ...memory]);
    const files = { old, memory, saved, utf8: new TextEncoder().encode(text), notepad: new Uint8Array([0xff, 0xfe, ...Buffer.from(text, 'utf16le')]) };
    for (const [name, b] of Object.entries(files)) {
      expect(lines(b).lines.join('\n'), name).toContain('Controle de Concessionaria Versao 1.0');
      expect(screen(lines(b), rules), name).toEqual([{ point: 'screen', when: 'seen' }, { point: 'keys', when: 'some', values: { what: 'F1 Espaco de Disco, F2 Calculadora' } }]);
    }
  });
  it('a file whose lines were turned into other letters on the way is not read as if it were right', () => {
    const wrong = new TextEncoder().encode(rows.map((r) => r.toString('latin1')).join('\r\n'));
    expect(screen(lines(wrong), rules).at(-1)).toMatchObject({ point: 'keys', when: 'odd' });
  });
  const keys = (text: string) => screen(lines(new TextEncoder().encode(text)), rules).filter((f) => f.point === 'keys');
  it('reads the whole screen that it accepts: a key in row 26 and one that ends in column 80', () => {
    expect(keys('\r\n'.repeat(25) + 'F1 Help')).toEqual([{ point: 'keys', when: 'some', values: { what: 'F1 Help' } }]);
    expect(keys('\r\n'.repeat(49) + 'F1 Help')).toEqual([{ point: 'keys', when: 'some', values: { what: 'F1 Help' } }]);
    expect(keys('NAME\r\n' + ' '.repeat(73) + 'F1 Help')).toEqual([{ point: 'keys', when: 'some', values: { what: 'F1 Help' } }]);
    expect(keys('\u{1f600}'.normalize() + '\r\nF1 Help')).toMatchObject([{ when: 'odd' }]);
  });
  it('refuses a screen that is larger than the ones we read', () => {
    expect(readScreen(bytes(' '.repeat(74) + 'F1 Help'))).toEqual({ problem: 'noScreen' });
    expect(readScreen(bytes('a\r\n'.repeat(51)))).toEqual({ problem: 'noScreen' });
  });
  it('a tab goes to the next column of eight', () => { expect(readScreen(bytes('AB\tC\tD'))).toMatchObject({ lines: ['AB      C       D'] }); });
  it('keeps each letter: through the old table that has it, and never as another one', () => {
    for (const word of ['F1 Jos\u00e9', 'F1 Joa\u0303o', 'F1 \u0391\u03c1\u03c7\u03ae', 'F1 \u041f\u043e\u043c\u043e\u0449\u044c']) expect(keys(word), word).toEqual([{ point: 'keys', when: 'some', values: { what: word.normalize() } }]);
  });
  it('names the letter that no old table has, and then tells no keys', () => {
    expect(keys('F1 Help \u4e2d \u{1f600}')).toEqual([{ point: 'keys', when: 'odd', values: { what: '\u4e2d \u{1f600}' } }]);
    // Each of these has a table, but no table has both.
    expect(keys('F1 \u0394\u044f')).toEqual([{ point: 'keys', when: 'odd', values: { what: '\u0394 \u044f' } }]);
  });
  it('does not guess a letter of an old file that does not name its table', () => {
    // 82 is another letter in the Greek and the Russian table.
    expect(screen(lines(bytes('F1 Jos\x82\r\n')), rules).at(-1)).toEqual({ point: 'keys', when: 'some', values: { what: 'F1' } });
  });
  it('says no to pictures, programs and long texts', () => {
    for (const b of [bytes('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x05\0'), bytes('GIF89a\0\x01\0\x02\0\0\0'), exe()]) expect(readScreen(b)).toHaveProperty('problem');
    expect(readScreen(new Uint8Array(readFileSync(resolve(web, 'public/room/room-day-phone.avif'))))).toHaveProperty('problem');
    expect(readScreen(bytes('word '.repeat(500)))).toEqual({ problem: 'noScreen' });
    expect(readScreen(bytes('line\r\n'.repeat(100)))).toEqual({ problem: 'noScreen' });
    expect(readScreen(bytes('  \r\n'))).toEqual({ problem: 'noScreen' });
  });
  it('knows the errors that stop a program', () => {
    const of = (text: string) => screen(lines(bytes(text)), rules).map((f) => `${f.point} ${f.when}`);
    expect(of('C:\\SHOP>A\r\nRuntime error 200 at 0D3A:0091.\r\n')).toContain('screen error');
    expect(of('Program too big to fit in memory\r\n')).toContain('memory said');
    expect(of('HASP not found\r\n')).toContain('key seen');
    // Over two lines, and with more than one blank.
    expect(of('Runtime  error\r\n 200 at 0D3A:0091.\r\n')).toContain('screen error');
    expect(of('Runtime error 2001\r\n')).not.toContain('screen error');
    for (const error of ['Runtime error 002 at 0000:12AB', 'Run-time error 6', 'RUNTIME ERROR: 203']) expect(of(error), error).toContain('screen error');
    expect(of('NAME: SAMPLE\r\n')).toEqual(['screen seen', 'keys none']);
  });
});
