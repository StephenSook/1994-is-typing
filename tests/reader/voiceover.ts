// The real voice: VoiceOver, driven by Guidepup, and an ear that hears all of it.
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { VoiceOverPlaywright } from '@guidepup/playwright';
import type { Heard } from './rules.ts';
import type { Reader } from './reader.ts';

/**
 * Guidepup reads what was spoken only after a command of its own. A page also speaks by itself, when a state changes, so this
 * ear asks all the time. It asks with the same line of AppleScript as Guidepup, and it never starts VoiceOver: it only asks when that runs.
 * The limit: VoiceOver tells only its last words. The same words twice, with nothing between them, look like once.
 */
export const EAR = (ask = 'tell application "VoiceOver"\nwith transaction\nset said to content of last phrase\nend transaction\nend tell', running = 'application "VoiceOver" is running') => `
set lastWords to ""
set turns to 0
repeat
  try
    if ${running} then
      set said to missing value
      with timeout of 2 seconds
        ${ask}
      end timeout
      if said is not missing value then
        set turns to turns + 1
        if turns mod 10 is 1 then log "beat"
        if said is not lastWords then
          set lastWords to said
          log "said " & said
        end if
      end if
    end if
  end try
  delay 0.05
end repeat`;

export class Ear {
  readonly heard: Heard[] = [];
  /** Goes up while the ear gets answers. An ear that is gone hears no "Saved" either, and that must not look like a pass. */
  beats = 0;
  #child: ChildProcess;
  constructor(script = EAR()) {
    this.#child = spawn('/usr/bin/osascript', ['-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
    createInterface({ input: this.#child.stderr! }).on('line', (line) => {
      if (line === 'beat') this.beats++;
      else if (line.startsWith('said ')) this.heard.push({ at: Date.now(), words: line.slice(5) });
      // A phrase can have more than one line.
      else if (this.heard.length) this.heard.at(-1)!.words += ` ${line}`;
    });
  }
  stop() { this.#child.kill(); }
}

export function voiceOverReader(voice: VoiceOverPlaywright): Reader {
  const ear = new Ear();
  const quiet = { capture: false } as const;
  const { keyboardCommands: commands } = voice;
  return {
    voice: 'VoiceOver',
    heard: ear.heard,
    beats: () => ear.beats,
    begin: () => voice.navigateToWebContent(),
    nextHeading: () => voice.nextHeading(quiet),
    nextControl: () => voice.perform(commands.findNextControl, quiet),
    act: () => voice.act(quiet),
    type: (text) => voice.type(text, quiet),
    enter: () => voice.press('Enter', quiet),
    where: () => voice.perform(commands.describeItemWithKeyboardFocus, quiet),
    keyboardHere: () => voice.perform(commands.moveKeyboardFocusToCursor, quiet),
    stop: () => ear.stop(),
  };
}
