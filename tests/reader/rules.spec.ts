// Each rule is held against words that break it. A rule that cannot fail would call a silent page a good one.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { headings, holds, missing, nameless, savedAfter, states } from './rules.ts';
import { Ear, EAR } from './voiceover.ts';

const given = [{ at: 0, words: 'Waiting' }, { at: 100, words: '1994 is typing' }, { at: 5000, words: 'Checking the file' }, { at: 10000, words: 'Saved' }];
const heard = [{ at: 900, words: '1994 is typing' }, { at: 5400, words: 'Checking the file' }, { at: 10300, words: "Saved Found in the shop's file. 1 new row." }];

test('whole words only, and the marks of the direction do not count', () => {
  expect(holds('Surname edit text', 'Name')).toBe(false);
  expect(holds('Fill in \u2068Name\u2069.', 'fill in name')).toBe(true);
  expect(holds('Unsaved', 'Saved')).toBe(false);
});

test('a box says its name and that it is a box', () => {
  expect(nameless('Name', ['Name required edit text'])).toEqual([]);
  expect(nameless('Name', ['heading', 'required invalid data Name edit text'])).toEqual([]);
  expect(nameless('Name', [])).toEqual(['Name: nothing was spoken']);
  expect(nameless('Name', ['required edit text'])).toEqual(['Name: a box without a name']);
  expect(nameless('Name', ['Address edit text'])).toEqual(['Name: spoken as "Address"']);
  expect(nameless('Name', ['Name'])).toEqual(['Name: not spoken as a box, but as "Name"']);
});

test('states are spoken once, in order, and not too early', () => {
  // "Waiting" stood for a tenth of a second, so nobody has to hear it.
  expect(states(given, heard, 15000)).toEqual([]);
  expect(states(given, heard.slice(1), 15000)).toEqual(['"1994 is typing" was never spoken']);
  expect(states(given, [...heard, { at: 11000, words: 'Saved' }], 15000)).toEqual(['"Saved" was spoken 2 times']);
  expect(states(given, [heard[0]!, { at: 4000, words: 'Checking the file' }, heard[2]!], 15000)).toEqual(['"Checking the file" was spoken before the page had it']);
  expect(states(given.slice(1, 3), [{ at: 6000, words: 'Checking the file' }, { at: 7000, words: '1994 is typing' }], 15000)).toEqual(['"Checking the file" was spoken before "1994 is typing"']);
  expect(states([], heard, 15000)).toHaveLength(1);
});

test('Saved belongs after the receipt', () => {
  expect(savedAfter(10000, heard)).toEqual([]);
  expect(savedAfter(10400, heard)).toHaveLength(1);
  expect(savedAfter(0, heard.slice(0, 2))).toEqual(['"Saved" was never spoken']);
});

test('a state that is denied, doubled or in the wrong order inside one breath is a fault', () => {
  const last = (words: string) => [...heard.slice(0, 2), { at: 10300, words }];
  for (const denied of ['Not saved', 'Not saved. Try again.', 'It is not yet saved']) {
    expect(states(given, last(denied), 15000), denied).toEqual(['"Saved" was never spoken']);
    expect(savedAfter(10000, last(denied)), denied).toEqual([`spoken as something else: "${denied}"`, '"Saved" was never spoken']);
  }
  // The right word does not make the wrong one good.
  expect(savedAfter(10000, [...heard, { at: 12000, words: 'Not saved' }])).toEqual(['spoken as something else: "Not saved"']);
  for (const twice of ['Saved. Saved.', 'Saved Saved', "Saved. Found in the shop's file. Saved."]) {
    expect(states(given, last(twice), 15000), twice).toEqual(['"Saved" was spoken 2 times']);
    expect(savedAfter(10000, last(twice)), twice).toEqual(['"Saved" was spoken 2 times']);
  }
  const both = (words: string) => [heard[0]!, { at: 10300, words }];
  expect(states(given, both('Checking the file. Saved.'), 15000)).toEqual([]);
  expect(states(given, both('Saved. Checking the file.'), 15000)).toEqual(['"Saved" was spoken before "Checking the file"']);
  // "Waiting" is a state of its own, and not a part of "1 waiting on this phone".
  expect(states([{ at: 0, words: 'Waiting' }], [{ at: 100, words: '1 waiting on this phone' }, { at: 200, words: 'Waiting. You are next.' }], 9000)).toEqual([]);
});

test('words and headings that were not spoken are named', () => {
  expect(missing(['Saved', 'Fill in Name'], heard)).toEqual(['"Fill in Name" was never spoken']);
  const wanted = [{ level: 1, words: 'Does it work?' }, { level: 2, words: 'Results' }];
  const both = [{ at: 1, words: 'heading level 1 Does it work?' }, { at: 2, words: 'Results heading level 2' }];
  expect(headings(wanted, both)).toEqual([]);
  expect(headings(wanted, [...both].reverse())).toEqual(['heading level 2 "Results" was not spoken in its place']);
  expect(headings([{ level: 3, words: 'Results' }], both)).toHaveLength(1);
});

test('the ear hears each change once, long phrases whole, and shows that it lives', async () => {
  test.skip(process.platform !== 'darwin', 'the ear is AppleScript');
  // A file stands in for VoiceOver, so nothing speaks.
  const file = join(mkdtempSync(join(tmpdir(), 'ear-')), 'last-phrase');
  const say = (words: string) => { writeFileSync(file, words); };
  say('first');
  const ear = new Ear(EAR(`set said to (read POSIX file "${file}" as «class utf8»)`, 'true'));
  const words = () => ear.heard.map((one) => one.words);
  try {
    await expect.poll(words).toEqual(['first']);
    say('Endereço\nedit text');
    await expect.poll(words).toEqual(['first', 'Endereço edit text']);
    say('first');
    await expect.poll(words).toEqual(['first', 'Endereço edit text', 'first']);
    const beats = ear.beats;
    await expect.poll(() => ear.beats).toBeGreaterThan(beats);
    expect(words()).toHaveLength(3);
  } finally { ear.stop(); }
});
