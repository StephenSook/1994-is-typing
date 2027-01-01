// Each rule is held against words that break it. A rule that cannot fail would call a silent page a good one.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { headings, holds, missing, nameless, savedAfter, states, went } from './rules.ts';
import { Ear, EAR } from './voiceover.ts';

const given = [{ at: 0, words: 'Waiting' }, { at: 100, words: '1994 is typing' }, { at: 5000, words: 'Checking the file' }, { at: 10000, words: 'Saved' }];
/** What VoiceOver really said after the save. */
const shop = "Saved Found in the shop's file. 1 new row. 23 old rows the same.";
const heard = [{ at: 900, words: '1994 is typing' }, { at: 5400, words: 'Checking the file' }, { at: 10300, words: shop }];

test('whole words only, and the marks of the direction do not count', () => {
  expect(holds('Surname edit text', 'Name')).toBe(false);
  expect(holds('Fill in \u2068Name\u2069.', 'fill in name')).toBe(true);
  expect(holds('Unsaved', 'Saved')).toBe(false);
  expect(holds('Name edit text', '')).toBe(false);
});

test('a box says its name and that it is a box', () => {
  expect(nameless('Name', ['Name required edit text'])).toEqual([]);
  expect(nameless('Name', ['heading', 'required invalid data Name edit text'])).toEqual([]);
  expect(nameless('Name', [])).toEqual(['Name: nothing was spoken']);
  expect(nameless('Name', ['required edit text'])).toEqual(['Name: a box without a name']);
  expect(nameless('Name', ['Address edit text'])).toEqual(['Name: spoken as "Address"']);
  expect(nameless('Name', ['Name'])).toEqual(['Name: not spoken as a box, but as "Name"']);
  // All this VoiceOver really said.
  for (const [label, words] of [['Name', 'Name required invalid data edit text has keyboard focus'], ['Postcode', 'Last form element Postcode required invalid data edit text'], ['Birthday', 'Birthday 12/31/1994 edit text'], ['ID card', 'ID card edit text']] as const) expect(nameless(label, [words]), words).toEqual([]);
});

test('a name in the error is not the name of the box', () => {
  for (const words of ['required edit text. Fill in Name', 'required invalid data edit text Name', 'required, edit text, Fill in Name.']) expect(nameless('Name', [words]), words).toEqual(['Name: a box without a name']);
  expect(nameless('Name', ['Fill in Name. required edit text'])).toEqual(['Name: spoken as "Fill in Name"']);
  for (const empty of ['', ' ', '\u2068\u2069']) expect(nameless(empty, ['required, edit text'])).toEqual(['the page has a box without a label']);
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

test('the save in the shop belongs after the receipt', () => {
  expect(savedAfter(10000, heard)).toEqual([]);
  expect(savedAfter(10400, heard)).toEqual([`spoken before the receipt: "${shop}"`]);
  expect(savedAfter(0, heard.slice(0, 2))).toEqual(['the save in the shop was never spoken']);
});

test('a save that only the browser has is not a save in the shop', () => {
  for (const other of ['Saved in this browser. Practice copy. No shop has it.', 'Saved in this browser', 'Saved', "Saved Found in the shop's file.", shop.replace('1 new row', '0 new rows'), shop.replace('1 new row', '2 new rows'), `${shop} Practice copy.`]) {
    expect(savedAfter(10000, [...heard.slice(0, 2), { at: 10300, words: other }]), other).toEqual([`not the words of a save in a shop: "${other}"`, 'the save in the shop was never spoken']);
  }
  // Before the receipt it is wrong in any words.
  expect(savedAfter(10000, [{ at: 9000, words: 'Saved' }, heard[2]!])).toHaveLength(2);
});

test('the page has to go the way that the test expects', () => {
  const way = ['1994 is typing', 'Checking the file', 'Saved'];
  expect(went(way, given)).toEqual([]);
  expect(went(way, [...given.slice(0, 3), { at: 10000, words: 'Saved in this browser' }])).toHaveLength(1);
  expect(went(way, given.slice(0, 3))).toHaveLength(1);
  expect(went(way, [given[2]!, given[1]!, given[3]!])).toHaveLength(1);
  expect(went(way, [...given, { at: 12000, words: 'Could not tell' }])).toHaveLength(1);
  expect(went(way, [])).toHaveLength(1);
  expect(went(way, [{ at: 0, words: '1 waiting on this phone' }, { at: 1, words: 'Sent, no answer yet' }, ...given])).toEqual([]);
  // A wrong word is wrong also when it stands for a tenth of a second and the right end follows, and a passing state has its place before the typing.
  for (const words of ['Saved in this browser', 'Could not tell', 'Waiting', '1994 is typing']) expect(went(way, [...given.slice(0, 2), { at: 4900, words }, ...given.slice(2)]), words).toHaveLength(1);
  expect(went(way, [{ at: 0, words: 'Saved in this browser' }, ...given])).toHaveLength(1);
});

test('a state that is denied, doubled or in the wrong order inside one breath is a fault', () => {
  const last = (words: string) => [...heard.slice(0, 2), { at: 10300, words }];
  for (const denied of ['Not saved', 'Not saved. Try again.', 'It is not yet saved']) {
    expect(states(given, last(denied), 15000), denied).toEqual([`"Saved" was spoken as something else: "${denied}"`, '"Saved" was never spoken']);
    expect(savedAfter(10000, last(denied)), denied).toHaveLength(2);
  }
  // The right word does not make the wrong one good.
  expect(states(given, [...heard, { at: 12000, words: 'Not saved' }], 15000)).toEqual(['"Saved" was spoken as something else: "Not saved"']);
  expect(savedAfter(10000, [...heard, { at: 12000, words: 'Not saved' }])).toEqual(['not the words of a save in a shop: "Not saved"']);
  for (const twice of ['Saved. Saved.', 'Saved Saved', 'Saved, saved', `${shop} Saved.`]) {
    expect(states(given, last(twice), 15000), twice).toEqual(['"Saved" was spoken 2 times']);
    expect(savedAfter(10000, last(twice)), twice).toHaveLength(2);
  }
  expect(savedAfter(10000, [...heard, heard[2]!])).toEqual(['the save in the shop was spoken 2 times']);
  const checking = [{ at: 0, words: 'Checking the file' }];
  for (const twice of ['Checking the file, Checking the file', 'Checking the file; checking the file.', 'Checking the file. Checking the file']) expect(states(checking, [{ at: 400, words: twice }], 9000), twice).toEqual(['"Checking the file" was spoken 2 times']);
  expect(states(checking, [{ at: 400, words: 'Checking the file and checking the file' }], 9000)).toHaveLength(1);
  const both = (words: string) => [heard[0]!, { at: 10300, words }];
  expect(states(given, both('Checking the file. Saved.'), 15000)).toEqual([]);
  expect(states(given, both('Saved. Checking the file.'), 15000)).toEqual(['"Saved" was spoken before "Checking the file"']);
  // "Waiting" is a state of its own, and not a part of "1 waiting on this phone".
  const waiting = [{ at: 100, words: '1 waiting on this phone' }, { at: 200, words: 'Waiting. You are next.' }];
  expect(states([{ at: 0, words: '1 waiting on this phone' }, { at: 150, words: 'Waiting' }], waiting, 9000)).toEqual([]);
  // But only when the page really had that other state.
  expect(states([{ at: 150, words: 'Waiting' }], waiting, 9000)).toEqual(['"Waiting" was spoken as something else: "1 waiting on this phone"']);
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
