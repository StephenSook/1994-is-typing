# The wrapper, and why it exists

Written 2026-12-31 01:28 EST, before the seal was opened.

`learn4.py` talks to an emulator in a browser that loads its code from the internet. BEFORE.md says the sealed program runs only in our closed container. So we need something between them.

`wrapper/lib.py` takes the place of the old `lib.py`. `learn4.py`, `learn.py` and `find7.py` stay byte for byte as they were. `wrapper/run_wrapped.py` prints the hash of the script, tells it where the program is, and starts it. `run.py` starts the container: no network, no rights, the program folder read-only. The differences are listed at the top of `wrapper/lib.py`.

## Does it behave like the old one?

The same script, on the three programs it was made on, now with the clean books of this repo:

| Program | Old emulator, December 30 | This wrapper | Same boxes, in the same order? |
|---|---|---|---|
| S.C.C.V. | 4 of 5 copies said SAVED | 5 of 5 | Yes, and the first six numbers in the file are the same. It is slower here, so most copies started a second customer and saved that too |
| Camera 3 | 2 of 5, the endings "nothing" and "Y" | 2 of 5, the same two endings | Yes |
| Alankar | 0 of 5 | 0 of 5, stopped at the same first box | Yes |

So a failure on the sealed program is not the wrapper's work, unless that program reads the keyboard wires itself or draws its letters as a picture.

One setting was tried on S.C.C.V. first: 0.08 s for each look at the screen, 5 of 5, about 80 s a copy. Then 0.02 s for all three, also about 80 s for S.C.C.V. and 42 s for Camera 3. **0.02 s is fixed from here.** The logs are in `control/`.

By the strict rule in BEFORE.md ("exactly one new record") the five S.C.C.V. copies with two new customers do not score. We keep the rule as it is.
