// @vitest-environment node
// The doctor on the five real programs of this repo, and on small made-up files for troubles that none of them has. Nothing is run.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from '../../src/extras/fit/screen';
import { read_book, default as startChecker } from '../../src/local/checker/web.js';
import { examine, open, RUN, screen, tables as sort, TOP, troubleWith } from '../../src/setup/doctor';
import { loadRules, type Files, type Rules } from '../../src/learn/rules';

const web = resolve(import.meta.dirname, '../..');
const programs = resolve(web, '../../programs');
let rules: Rules;
const compile = (pack: string) => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, pack)))));
beforeAll(async () => {
  rules = await loadRules(await compile('src/learn/rules/watch_bg.wasm.pack'));
  await startChecker({ module_or_path: await compile('src/local/checker/web_bg.wasm.pack') });
});
/** As the worker does it. */
const tables = (files: Files, by = rules) => sort(open(files, by), (one) => troubleWith(read_book, one));

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const real = (id: string): Files => ['files', 'book'].flatMap((part) => {
  const folder = resolve(programs, id, part);
  return existsSync(folder) ? readdirSync(folder).map((name): Files[number] => [`${id}/${name}`, new Uint8Array(readFileSync(resolve(folder, name)))]) : [];
});
const says = (files: Files) => Object.fromEntries([...tables(files), ...examine(files)].map((f) => [f.point, `${f.when} ${f.values?.what ?? ''}`.trim()]));

/** A program file with a true head. `needs` is what it asks for, in bytes. */
function exe({ needs = 100_000, body = '', next = '' } = {}): Uint8Array {
  const b = new Uint8Array(512 + body.length);
  const v = new DataView(b.buffer);
  b.set(bytes('MZ'));
  v.setUint16(4, 1, true);
  v.setUint16(8, 8, true);
  v.setUint16(10, Math.ceil((needs - 256 - (512 - 128)) / 16), true);
  if (next) { v.setUint16(24, 0x40, true); v.setUint32(60, 128, true); b.set(bytes(next), 128); }
  b.set(bytes(body), 512);
  return b;
}
const one = (file: Uint8Array, more: Files = []) => Object.fromEntries(examine([['SHOP/A.EXE', file], ...more]).map((f) => [f.point, f]));

describe('the five programs that we ran', () => {
  it('finds no trouble in the four from Clipper and FoxPro, for they have none', () => {
    expect(says(real('sccv'))).toEqual({ files: 'dbase', system: 'dos SCCV.EXE', memory: 'fits SCCV.EXE' });
    expect(says(real('alankar'))).toEqual({ files: 'dbase', system: 'dos ALANKAR.EXE', memory: 'fits ALANKAR.EXE' });
    expect(says(real('camera3'))).toEqual({ files: 'dbase', system: 'dos CAM3.EXE', memory: 'fits CAM3.EXE' });
    // The third row of this table is broken since we got it: programs/fluxo/SOURCE.md.
    expect(says(real('fluxo'))).toEqual({ files: 'damaged IMPRESS.DBF', system: 'dos FCAIXA.EXE', memory: 'fits FCAIXA.EXE' });
    expect(tables(real('fluxo'))).toEqual([{ point: 'files', when: 'damaged', values: { n: 6, of: 7, what: 'IMPRESS.DBF' } }]);
  });
  it('sees the serial port and the own files of the cash register', () => {
    expect(says(real('dhpos'))).toMatchObject({ files: 'other', system: 'dos POS.EXE', memory: 'fits POS.EXE', serial: expect.stringMatching(/^seen COM1 \(\w+\.EXE\)$/) as string });
  });
  it('the most we have run is the start file of the cash register', () => {
    const start = (JSON.parse(readFileSync(resolve(programs, 'dhpos/manifest.json'), 'utf8')) as { start: { command: string } }).start.command;
    const b = readFileSync(resolve(programs, 'dhpos/files', start));
    const last = b.readUInt16LE(2);
    expect(RUN).toBe(b.readUInt16LE(4) * 512 - (last && 512 - last) - b.readUInt16LE(8) * 16 + b.readUInt16LE(10) * 16 + 256);
  });
});

describe('a table that our reader does not open', () => {
  const impress = real('fluxo').find(([n]) => n.endsWith('IMPRESS.DBF'))![1];
  const change = (at: number, ...to: number[]) => { const b = impress.slice(); b.set(to, at); return b; };
  /** The same table with its broken mark repaired. Nothing else is wrong with it. */
  const whole = change(161 + 2 * 72, 0x20);

  it('IMPRESS.DBF is damaged in one byte: the end mark of a file stands where row 3 has its own mark', () => {
    expect(impress[161 + 2 * 72]).toBe(0x1a);
    expect(tables([['A.DBF', whole]])).toEqual([{ point: 'files', when: 'dbase', values: { n: 1 } }]);
  });
  it('tells damage from another kind of table, and can say both', () => {
    const [cut, kind, field] = [whole.slice(0, 300), whole.slice(), whole.slice()];
    kind[0] = 0x30; // Visual FoxPro
    field[43] = 0x54; // a field with date and time
    const when = (b: Uint8Array) => tables([['A.DBF', b]])[0]!.when;
    expect(when(kind)).toBe('some');
    expect(when(field)).toBe('some');
    expect(when(impress)).toBe('damaged');
    // A table that is cut short does not even look like one, so it is not counted.
    expect(when(cut)).toBe('other');
    expect(tables([['A.DBF', whole], ['B.DBF', impress], ['C.DBF', kind]])).toEqual([
      { point: 'files', when: 'damaged', values: { n: 1, of: 3, what: 'B.DBF' } }, { point: 'files', when: 'some', values: { n: 1, of: 3, what: 'C.DBF' } },
    ]);
  });
  it('an empty table is no trouble', () => {
    const empty = new Uint8Array([...whole.slice(0, 161), 0x1a]);
    empty.set([0, 0, 0, 0], 4);
    expect(tables([['A.DBF', empty]])).toEqual([{ point: 'files', when: 'dbase', values: { n: 1 } }]);
  });
  it('a table without its memo file is not whole', () => {
    const memo = whole.slice();
    memo[0] = 0x83;
    memo[107] = 0x4d; memo[112] = 10; // the third field is a memo now, 20 letters shorter
    new DataView(memo.buffer).setUint16(10, 52, true);
    for (let row = 0; row < 3; row++) memo.set(bytes(' 1EPSON     ' + '1'.padStart(10) + ' '.repeat(30)), 161 + row * 52);
    const one: Files = [['A.DBF', memo.slice(0, 161 + 3 * 52)]];
    let said = '';
    expect(troubleWith((meta, all) => (said = read_book(meta, all)), one)).toBe('damaged');
    expect(said).toContain('"code":"missing"');
  });
  it('names three at most', () => {
    expect(tables(['A', 'B', 'C', 'D'].map((n) => [`${n}.DBF`, impress]))[0]!.values).toEqual({ n: 0, of: 4, what: 'A.DBF, B.DBF, C.DBF, ...' });
  });
});

describe('known troubles', () => {
  it('a hardware key', () => {
    for (const word of ['HASP', 'Sentinel SuperPro', 'Please insert the dongle', 'hardware key not found']) expect(one(exe({ body: `\0${word}\0` })).key, word).toMatchObject({ when: 'seen' });
    expect(one(exe(), [['SHOP/HASPDOS.SYS', bytes('x')]]).key?.values).toEqual({ what: 'HASPDOS.SYS' });
    for (const word of ['WHASPS', 'a sentinel value', 'press any key']) expect(one(exe({ body: `\0${word}\0` })).key, word).toBeUndefined();
  });
  it('Runtime error 200, by the code that makes it', () => {
    expect(one(exe({ body: '\xe8\x3c\x02\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1\xa3' })).error200).toMatchObject({ when: 'seen', values: { what: 'A.EXE' } });
    // The words alone are in every program of Turbo Pascal, also in a repaired one.
    expect(one(exe({ body: 'Runtime error  at \xf7\xd0\xf7\xd2\xb9\xa0\x00\xf7\xf1' })).error200).toBeUndefined();
  });
  it('memory', () => {
    expect(one(exe({ needs: RUN - 100 })).memory).toMatchObject({ when: 'fits' });
    expect(one(exe({ needs: RUN + 100 })).memory).toMatchObject({ when: 'more' });
    expect(one(exe({ needs: TOP + 100 })).memory).toMatchObject({ when: 'tooMuch' });
    expect(one(exe({ needs: TOP + 100 }), [['SHOP/B.EXE', exe()]]).memory).toMatchObject({ when: 'more' });
    expect(one(exe({ body: 'DOS/4GW Professional' })).memory).toMatchObject({ when: 'above' });
    expect(one(exe({ next: 'LE\0\0' })).memory).toMatchObject({ when: 'above' });
  });
  it('a serial port', () => {
    expect(one(exe({ body: '\0COM2:\0' })).serial?.values).toEqual({ what: 'COM2 (A.EXE)' });
    expect(one(exe(), [['SHOP/GO.BAT', bytes('MODE COM1 9600,N,8,1\r\nA\r\n')]]).serial?.values).toEqual({ what: 'COM1 (GO.BAT)' });
    for (const word of ['A.COM1', 'TELECOM1', 'COMMAND.COM']) expect(one(exe({ body: `\0${word}\0` })).serial, word).toBeUndefined();
  });
  it('a second program that prints', () => {
    for (const line of ['COPY BILL.TXT LPT1', 'type bill.txt > prn', '@PRINT BILL.TXT', 'copy /b bill.txt lpt2']) expect(one(exe(), [['SHOP/GO.BAT', bytes(`@ECHO OFF\r\n${line}\r\n`)]]).print, line).toMatchObject({ when: 'seen', values: { what: 'GO.BAT' } });
    expect(one(exe(), [['SHOP/PRN2FILE.COM', bytes('x')]]).print).toBeDefined();
    for (const line of ['COPY BILL.TXT A:', 'ECHO PRINTER ON?', 'A.EXE', 'REM PRINT']) expect(one(exe(), [['SHOP/GO.BAT', bytes(`${line}\r\n`)]]).print, line).toBeUndefined();
  });
  it('a program for Windows, a packed one, and none', () => {
    expect(one(exe({ next: 'NE' })).system).toMatchObject({ when: 'windows' });
    expect(one(exe({ next: 'PE\0\0' })).system).toMatchObject({ when: 'windows' });
    expect(one(exe({ next: 'PE\0\0' })).memory).toBeUndefined();
    const packed = exe();
    packed.set(bytes('LZ91'), 28);
    expect(one(packed).system).toMatchObject({ when: 'packed' });
    expect(examine([['SHOP/README.TXT', bytes('hello')]])).toEqual([{ point: 'system', when: 'none', values: undefined }]);
  });
  it('holds out against files that are cut short or lie', () => {
    const table = real('sccv').find(([n]) => n.endsWith('CVBCLIEN.DBF'))![1];
    const lying = table.slice();
    new DataView(lying.buffer).setUint32(4, 0xffffffff, true);
    for (const b of [new Uint8Array(0), bytes('MZ'), exe().slice(0, 27), table.slice(0, 40), table.slice(0, 400), lying]) {
      expect(() => examine([['A.EXE', b]])).not.toThrow();
      expect(tables([['A.DBF', b]])[0]!.when).not.toBe('dbase');
    }
    // After all that, the reader still reads.
    expect(tables(real('sccv'))).toEqual([{ point: 'files', when: 'dbase', values: { n: 23 } }]);
  });
  it('reads a folder near the limit in good time', () => {
    const table = real('sccv').find(([n]) => n.endsWith('CVBCLIEN.DBF'))![1];
    const v = new DataView(table.buffer, table.byteOffset);
    const [head, row, rows] = [v.getUint16(8, true), v.getUint16(10, true), Math.floor(9_000_000 / v.getUint16(10, true))];
    const big = new Uint8Array(head + rows * row + 1);
    big.set(table.subarray(0, head));
    for (let r = 0; r < rows; r++) big.set(table.subarray(head, head + row), head + r * row);
    big[big.length - 1] = 0x1a;
    new DataView(big.buffer).setUint32(4, rows, true);
    const from = performance.now();
    expect(tables([['A.DBF', big], ['B.DBF', big]])).toMatchObject([{ when: 'dbase', values: { n: 2 } }]);
    expect(performance.now() - from).toBeLessThan(20_000);
  }, 40_000);
});

describe('one saved screen', () => {
  const frames = (JSON.parse(readFileSync(resolve(web, 'test/look/frames/sccv.json'), 'utf8')) as { screens: { step: string; cells: string }[] }).screens;
  const menu = Buffer.from(frames.find((s) => s.step === 'main-menu')!.cells, 'base64');
  const rows = Array.from({ length: 25 }, (_, r) => menu.subarray(r * 80, r * 80 + 80));
  const old = Uint8Array.from(Buffer.concat(rows.flatMap((r) => [r, Buffer.from('\r\n')])));
  const lines = (b: Uint8Array) => { const got = readScreen(b); if ('problem' in got) throw new Error(got.problem); return got.lines; };

  it('reads a real screen as an old text file, from Notepad, and as the 4,000 bytes of the screen itself', () => {
    const memory = new Uint8Array(4000).fill(0x1f);
    menu.forEach((c, i) => { memory[2 * i] = c; });
    const text = rows.map((r) => r.toString('latin1')).join('\r\n');
    const saved = new Uint8Array([0xfd, 0, 0xb8, 0, 0, 0xa0, 0x0f, ...memory]);
    const files = { old, memory, saved, utf8: new TextEncoder().encode(text), notepad: new Uint8Array([0xff, 0xfe, ...Buffer.from(text, 'utf16le')]) };
    for (const [name, b] of Object.entries(files)) {
      expect(lines(b).join('\n'), name).toContain('Controle de Concessionaria Versao 1.0');
      expect(screen(lines(b), rules), name).toEqual([{ point: 'screen', when: 'letters' }, { point: 'keys', when: 'some', values: { what: 'F1 Espaco de Disco, F2 Calculadora' } }]);
    }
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
    expect(of('C:\\SHOP>A\r\nRuntime error 200 at 0D3A:0091.\r\n')).toContain('error200 said');
    expect(of('Program too big to fit in memory\r\n')).toContain('memory said');
    expect(of('HASP not found\r\n')).toContain('key seen');
    expect(of('Runtime error 2001\r\n')).not.toContain('error200 said');
    expect(of('NAME: SAMPLE\r\n')).toEqual(['screen letters', 'keys none']);
  });
});
