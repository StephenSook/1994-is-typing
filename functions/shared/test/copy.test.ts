import { expect, test } from 'vitest';
import { DamagedCopy, pack, unpack } from '../src/copy.ts';

const files = { 'B.DBF': new Uint8Array([10, 0, 255]), 'A.NTX': new Uint8Array([]), 'C.MEM': new Uint8Array([1]) };
const raw = (line: string, ...bytes: number[]) => new Uint8Array([...new TextEncoder().encode(line), ...bytes]);

test('a copy comes back as it was, in the order of the names', () => {
  const copy = unpack(pack(files));
  expect(copy.directory).toEqual([['A.NTX', 0], ['B.DBF', 3], ['C.MEM', 1]]);
  expect([...copy.bytes]).toEqual([10, 0, 255, 1]);
});

test('a cut, longer or strange copy is refused', () => {
  const whole = pack(files);
  for (const bad of [
    whole.subarray(0, whole.length - 1), new Uint8Array([...whole, 0]), new Uint8Array(), raw('[]\n'), raw('{}\n'), raw('x\n'),
    raw('[["B.DBF",1],["A.DBF",1]]\n', 1, 2), raw('[["A.DBF",1],["A.DBF",1]]\n', 1, 2), raw('[["a.dbf",1]]\n', 1), raw('[["../A",1]]\n', 1),
    raw('[["A.DBF",-1],["B.DBF",2]]\n', 1), raw('[["A.DBF",1.5]]\n', 1), raw('[["A.DBF",1,2]]\n', 1), raw('[["TOOLONGNAME.DBF",1]]\n', 1),
  ]) expect(() => unpack(bad)).toThrow(DamagedCopy);
});
