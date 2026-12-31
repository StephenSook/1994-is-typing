# SCCV

`sccv.pack` holds SCCV.EXE as its makers published it, and a book of 22 invented customers that were typed in through the program itself. Nobody from the original files is in it. The four files the program needs only for its charts are left out.

- Licence: GPL-3.0, in `LICENSE.txt` beside this file
- Source and program: https://github.com/lcarlin/SCCV, folder `legacy`, commit `7f1c3b4315c5f87582260874bcd546c6d806df31`
- Form of the pack: gzip over one line of JSON (names, lengths, program or book), then the files one after another. Made by `spikes/js-dos/build.py book`
