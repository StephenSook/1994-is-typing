# The emulator we use, and what its licence asks

- **DOSBox Staging 0.83.1**, not changed: https://github.com/dosbox-staging/dosbox-staging/tree/v0.83.1
- **Licence:** GPL, version 2 or later: https://github.com/dosbox-staging/dosbox-staging/blob/v0.83.1/LICENSE
- **Where it runs:** on our own machines. People see its screen and never get the emulator itself. The GPL asks nothing of us for that.
- **If we ever give somebody the image** (a public registry, a download), we give them the GPL program. Then the licence text must go with it, and the source of exactly this version, or a written offer of it. The link above is enough only while it works, so keep a copy of the source archive beside the image.
- **`prncatch.asm`** is ours and has the licence of this repo. It runs inside DOS beside the emulator and is no part of it.
- The emulator's archive is checked by its SHA-256 at every build. The `Dockerfile` has the number.
