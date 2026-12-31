# The page, heard with a screen reader

**Not run yet.** No screen reader has read this page in a test of ours. The spoken words will stand here after the first real run, good or bad.

## What will run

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
