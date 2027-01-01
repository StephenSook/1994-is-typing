# The page, heard with a screen reader

**VoiceOver said "Saved", and only after the file was checked.** Three of five walks are good. The other two each found a fault of the page. This is the run of January 1, 2027 (UTC), [run 53071898063](https://github.com/StephenSook/1994-is-typing/actions/runs/53071898063), macOS 26, WebKit 27.2.

| Walk | Result |
|---|---|
| One save | Good. All four boxes said their names, each state that stood for 1.5 seconds or longer was spoken once, and nobody said "Saved" while the check was held back |
| Every box | Good. All nine boxes said their names |
| The page of the proof | Good. Each heading was spoken in its place, with its level |
| Save with nothing in it | Fault: the keyboard goes to Name, but "Fill in Name" is not spoken. VoiceOver only offers a menu with more content |
| The old program says no | Fault: "The old program said no" is spoken, but not the reason |

Two more things are not right:

- A box that must be filled in is called "invalid data" before anybody typed in it.
- After Save the keyboard goes to the foot of the form, and VoiceOver sums up what is in it: "1994 is typing and 1 more item section footer". In one earlier run, [53070377708](https://github.com/StephenSook/1994-is-typing/actions/runs/53070377708), the words "1994 is typing" were missing from that sum. In a later one, [53084593388](https://github.com/StephenSook/1994-is-typing/actions/runs/53084593388), VoiceOver said "Waiting and 1 more item" in both walks that save. "Waiting" had been gone for a tenth of a second by then, and "1994 is typing" was never said, although it stood for more than 7 seconds. So this is a fault that comes and goes.

### What was spoken from the last Enter to the end

The walk "One save", with the second of each.

| Second | Who | Words |
|---:|---|---|
| 55.5 | person | Enter, which saves |
| 55.7 | page | 1 waiting on this phone |
| 55.7 | page | Sent, no answer yet |
| 55.8 | page | Waiting |
| 55.9 | page | 1994 is typing |
| 56.5 | VoiceOver | 1994 is typing and 1 more item section footer |
| 56.6 | VoiceOver | You are currently on a heading level 1. |
| 63.2 | page | Checking the file |
| 63.5 | VoiceOver | Checking the file |
| 64.1 | VoiceOver | Relató Manutencao de Clientes. CIC: - Participa de Consorcio: N |
| 69.7 | page | Saved |
| 70.1 | VoiceOver | Saved Found in the shop's file. 1 new row. 23 old rows the same. |
| 70.6 | VoiceOver | Relatório. Mensagens: |

### What the first runs taught the walk

- The letters that were typed did not come to the page at first. That was the walk, not the page. After a command such as "describe the item with the keyboard focus" VoiceOver kept all typed keys for itself, also six seconds later. Bringing the keyboard back to the box (VO-Command-F4) ends that.
- VoiceOver sometimes says "Last form element" or "Last heading" in the middle of a page and stays. The next try goes on.
- The first page took the example away after six seconds, while VoiceOver needs 8 to 12 seconds to come into the page. The walk works with that page, and also with one where the example stays until "Your turn" is pressed. The second way has only run with the stand-in, not with VoiceOver.

### What was spoken on the page of the proof

From the first run, [53059175253](https://github.com/StephenSook/1994-is-typing/actions/runs/53059175253).

| Second | VoiceOver |
|---:|---|
| 12.7 | link Skip to the results |
| 13.8 | heading level 1 Does it really work, and how do you know? |
| 14.8 | heading level 2 The form asks |
| 15.8 | heading level 2 The old program shows it, opened again |
| 16.8 | heading level 2 Its own file holds it |
| 17.8 | heading level 2 Does the right entry reach the file? |
| 18.8 | heading level 3 Is one entry the same on the form, on the old screen and in the file? |
| 19.8 | heading level 3 Does it work with more than one old program? |
| 20.9 | heading level 3 Does our file check notice when something else changed? |
| 21.9 | heading level 3 Does it type as well as a person at the old keyboard? |
| 23.0 | heading level 3 Does it work out a form that nobody mapped for it? |
| 24.0 | heading level 3 Does it work out a program that none of us had seen? |
| 25.1 | heading level 3 How did our first script do on a program it had not seen? |
| 26.0 | heading level 2 Is an entry lost when the power goes? |
| 27.0 | heading level 3 What if the machine dies in the middle of a save? |
| 28.0 | heading level 3 Can the order of steps itself lose an entry? |
| 29.0 | heading level 3 Does the same hold on AWS, with the real parts? |
| 30.0 | heading level 2 Does the old program run on AWS? |
| 31.0 | heading level 3 Does the machine come back on the same screen after it sleeps? |
| 32.0 | heading level 3 Can several machines run at the same time? |
| 32.9 | heading level 3 Does an entry go from a phone to the file through AWS? |
| 33.9 | heading level 3 What did a shop actually pay? |
| 34.9 | heading level 2 Can another shop see my customers? |
| 35.9 | heading level 3 What does the database answer to someone from another shop? |
| 36.8 | heading level 2 What if our backend is down? |
| 37.8 | heading level 3 Can a visitor still try the real program? |
| 38.8 | heading level 3 Does the file check give the same answer everywhere? |
| 39.8 | heading level 2 Can a phone read an old monitor? |
| 40.9 | heading level 3 Does the camera reader ever give a wrong letter? |
| 41.9 | heading level 3 Does it read a photo of a real monitor? |
| 42.9 | heading level 2 What does not work yet |
| 43.9 | Last heading heading level 2 What does not work yet |

## What runs

`.github/workflows/reader.yml` opens the page in WebKit on a Mac of GitHub, starts VoiceOver, and walks through it with real keys. [Guidepup](https://github.com/guidepup/guidepup) 0.41.1 (MIT) drives VoiceOver. The old computer is the stand-in server of `tests/e2e`, so this is about what is spoken. It does not show that a real program saved anything.

| Walk | What must be true |
|---|---|
| One save | Each box says its name, and says it first: a name that only comes in the error after it is a fault. Every state that stands for 1.5 seconds or longer is spoken once, in order. While the check is held back for 6 seconds nobody says "Saved". After it, the exact words of a save in a shop are spoken once. "Saved in this browser" is a fault |
| Every box | Each box behind "More" says its name too |
| Save with nothing in it | The keyboard goes to the box, and the reason is spoken |
| The old program says no | "The old program said no" is spoken, and so is the reason |
| The page of the proof | Each heading is spoken in its place, with its level |

## What it cannot tell

- VoiceOver tells other programs only its last words. The same words twice, with nothing between them, look like once.
- It is VoiceOver in WebKit on a Mac. An iPhone, TalkBack, NVDA and other languages are not in it.
- A test hears words. Whether the page is pleasant to use by ear, only a person can say.

## Try the script without a voice

```bash
pnpm --filter e2e run page
cd tests/reader && pnpm install --ignore-workspace && pnpm rehearse
```

A stand-in takes the place of the voice. It reads names and states out of the page, so it checks the script and proves nothing about speech. VoiceOver itself starts only on a runner of GitHub, never on your own Mac.
