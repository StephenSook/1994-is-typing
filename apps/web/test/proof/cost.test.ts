import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { counted } from './checks';
import { calculator } from '../../src/proof/cost';
import { costHtml, proofHtml } from '../../src/proof/build';
import { readNumbers, REPO } from '../../src/proof/numbers';

const read = (name: string) => readFileSync(join(REPO, name), 'utf8');
const page = new DOMParser().parseFromString(proofHtml(), 'text/html');

it('the worked example quotes the test limit and the estimate, and recomputes the cost', () => {
  const section = page.querySelector('#example');
  expect(section).not.toBeNull();
  const source = read('docs/spikes/2b.md').split('\n');
  const [, cents, full] = /about ([\d.]+) cents an hour \(ESTIMATE\) at rest and up to ([\d.]+) at full load/.exec(source[58]!)!.map(Number) as [number, number, number];
  const sleep = Number(/adds up to ([\d.]+) cents/.exec(source[58]!)![1]);
  // AWS's list for x86 in Virginia: a processor second, a GB second, a GB written and a GB read.
  const hour = (cpu: number, gb: number) => 360000 * (cpu * 0.0000326557 + gb * 0.0000043235);
  expect([hour(0.25, 0.5).toFixed(1), hour(1, 2).toFixed(1), (200 * (0.0037977138 + 0.0015467699)).toFixed(2)]).toEqual([cents, full, sleep].map(String));
  const minutes = JSON.parse(read('spikes/2b/results/age-240.json')).age.asked_s / 60;
  expect(source[25]).toContain('limit of ' + minutes * 60 + ' s');
  const total = Number((cents * minutes / 60 + sleep).toFixed(2));
  const seconds = counted(readNumbers()).practice!.seconds!;
  const duration = seconds / 60;
  expect(readNumbers().example).toEqual({ minutes, cents, full, sleep, total, seconds, duration });
  expect(section!.textContent).toContain(seconds + ' seconds per record');
  expect(section!.textContent).toContain(duration + ' minutes x records per day');
  expect(section!.textContent).toContain(minutes + ' minutes');
  expect(section!.textContent).toContain(cents + ' cents');
  expect(section!.textContent).toContain('about ' + total + ' cents');
  expect(section!.textContent).toContain('No person has been timed');
  expect(section!.textContent).not.toMatch(/minutes saved|saves .*minutes/i);
  expect(section!.querySelector('iframe')?.getAttribute('src')).toBe('/proof/cost.html');
});

it('updates both costs and machine time, with no guessed volume or stale totals', () => {
  const doc = new DOMParser().parseFromString(costHtml(), 'text/html');
  calculator(doc);
  const input = (name: string) => doc.querySelector<HTMLInputElement>('#' + name)!;
  const set = (name: string, value: string) => {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const result = () => doc.querySelector('output')!.textContent;
  expect(input('records').value).toBe('');
  expect(input('records').labels![0]!.textContent).toContain('your number');
  expect(input('minutes').value).toBe('4');
  expect(input('rate').value).toBe('3.7');
  expect(result()).toContain('1.32 cents per shop');
  expect(result()).not.toContain('per record');
  set('sleeps', '2');
  expect(result()).toContain('2.39 cents per shop');
  set('sleeps', '0');
  set('minutes', '90');
  set('rate', '4');
  set('records', '12');
  expect(result()).toContain('6 cents per shop');
  expect(result()).toContain('0.5 cents per record');
  expect(result()).toContain('0.6 minutes');
  for (const bad of ['0', '-1', '1.5', '1e99', '']) {
    set('records', bad);
    expect(result()).not.toMatch(/per record|NaN|Infinity|0.6 minutes/);
  }
  set('records', '12');
  for (const bad of ['-1', '', '1e308']) {
    set('rate', bad);
    expect(result()).not.toMatch(/per shop|per record|NaN|Infinity/);
  }
  set('rate', '2');
  set('minutes', '1441');
  expect(result()).not.toContain('per shop');
});
