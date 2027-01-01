// The first page holds no proof of the year, only a note that there is one. So the proof itself is looked at here.
import { expect, it } from 'vitest';
import manifest from '../../../../programs/sccv/manifest.json';
import { sccv } from '../../src/app/programs/sccv';

it('the year of S.C.C.V. has a proof in its manifest, and the page shows that year', () => {
  expect(manifest.yearProof.trim().length).toBeGreaterThan(20);
  const { yearProof: _, ...shown } = sccv;
  expect(manifest).toMatchObject(shown);
  expect(shown.year).toBe(1994);
});
