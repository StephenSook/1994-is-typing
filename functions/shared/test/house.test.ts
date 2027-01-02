import { expect, test, vi } from 'vitest';
import { house } from '../src/shop.ts';

test('no address ends with a slash, and a missing setting stops the start', () => {
  vi.stubEnv('BACKEND_URL', 'https://backend.example');
  vi.stubEnv('BACKEND_KEY', 'public');
  expect(() => house('')).toThrow('CHECKER_URL');
  vi.stubEnv('CHECKER_URL', 'https://checker.example/');
  expect(house('https://gate.example/')).toEqual({ backend: 'https://backend.example', publishableKey: 'public', gate: 'https://gate.example', checker: 'https://checker.example' });
});
