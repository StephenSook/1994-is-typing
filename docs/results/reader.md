# The page, heard with a screen reader

**One of five walks came to its end.** The first run with a real VoiceOver was on January 1, 2027 (UTC), [run 53059175253](https://github.com/StephenSook/1994-is-typing/actions/runs/53059175253), macOS 26, WebKit 27.2.

| Walk | First run |
|---|---|
| The page of the proof | Good. Each heading was spoken in its place, with its level |
| One save | Not reached |
| Every box | Not reached, but the boxes that were passed said their names |
| Save with nothing in it | Not reached |
| The old program says no | Not reached |

So nobody has heard "Saved" yet. The four walks looked for the button "Your turn", and it was no longer there. The example goes away by itself six seconds after it is saved, and VoiceOver, driven by Guidepup, needed 8 to 12 seconds to come into the page. A person may be faster, but the keys of VoiceOver did not stop that clock. The walk now waits for the empty form. That has not run on GitHub yet.

One thing in the spoken words is not right: a box that must be filled in is called "invalid data" before anybody typed in it.

### What was spoken on the way to the form

These are the words of the walk "Save with nothing in it", with the second of each.

| Second | VoiceOver |
|---:|---|
| 18.6 | banner |
| 19.7 | heading level 1 1994 Is Typing |
| 20.7 | heading level 2 New customer |
| 21.7 | Use an example button |
| 22.7 | Name required invalid data edit text |
| 24.1 | Address edit text |
| 25.2 | Postcode required invalid data edit text |
| 26.4 | State required invalid data edit text |
| 27.5 | More collapsed button |
| 28.4 | Save button |
| 29.5 | Shop cat button |

### What was spoken on the page of the proof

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
| One save | Each box says its name. Every state that stands for 1.5 seconds or longer is spoken once, in order. While the check is held back for 6 seconds nobody says "Saved". After it, "Saved" is spoken |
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
