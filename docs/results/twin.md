# The twin: a plain typer beside ours

Two programs type the same entries into the same old program, from the same starting book. One is ours. The other is a plain typer that only presses keys. Then a judge looks at both books in the same way.

**No person typed here.** The 20 jobs of a person are a part of this test that was not run yet. Nothing on this page compares a person with a machine.

## The rules

Written and committed before the first run that counts. If a rule must change later, the change is written under "Changes", and the old result stays here.

### The two typers

- **Ours** is the practice copy as it ships: `apps/web/src/local`, at its normal 25 ms between letters. It reads the screen after each box, asks the shared checker, and opens the record again before it says "Saved in this browser". It tries an entry a second time when it had to stop. This is not the cloud and not a phone.
- **The plain typer** is a common method, rebuilt by us (`bench/twin/plain.ts`). It presses a fixed list of keys with fixed pauses. It reads no screen and checks no file. When its last key is pressed it says "done", because it cannot know more. It has no second try.

The plain typer gets what a careful person would find out in an hour: Enter only where a box is not full, no marks in phone numbers and dates, Enter past the date of today, S to save, N to go back to the menu. It gets the customer number with each job.

**How its pauses were found.** Three entries that are not in the 20, four times each, on one Mac. The three numbers are the pauses after a letter, after a box and after a new screen.

| Pauses | Right |
|---|---|
| 0 / 0 / 0 ms | 0 of 12 |
| 5 / 20 / 50 ms | 12 of 12 |
| 10 / 50 / 100 ms | 12 of 12 |
| **20 / 100 / 200 ms** | **12 of 12** |

5 / 20 / 50 was enough. We took 20 / 100 / 200, so a busy computer is no reason for it to fail.

### The place

- The old program is SCCV, the car dealer's program from 1994, not changed. It runs in js-dos in Chromium, started by Playwright.
- The old computer has the date December 31, 2026 in every run, on both sides. So the clock is no reason for a different byte.
- Both sides run one straight after the other, inside the same page, so they meet the same load. The load of the computer is written down for each run. The kept run begins when fewer programs want the processor than there are cores.

### The starting book

22 invented customers. The same bytes for every run: the files of `programs/sccv/`, SHA-256:

<details><summary>All 43 files</summary>

| File | Bytes | SHA-256 |
|---|---|---|
| CVALMOX.DBF | 259 | `983aecaf31b4547168eb452bc8a60b2ba40216bdc68d711b5ea6d69e4e01167c` |
| CVBALMOX.DBF | 259 | `a020a11f8fa6bf588b55aab0f0f7f4923db49978494fbf025af90a569b1726ee` |
| CVBCLIEN.DBF | 4335 | `e2f09e9464c288a2c52cd43bfb3bebca90e18d43e897d9faf0dcefd794c0d806` |
| CVBFORNE.DBF | 387 | `8101598fc0d84ec1ab6bdc8f81c6ccc7f3537aa81d6494f819edf38245850835` |
| CVBFORNE.DBT | 512 | `d839a3521723b8a55d09d8eed9848940b284828e4d09218202c3ee11046bc16d` |
| CVBFROTA.DBF | 259 | `51f5caa60d6362c073361db205fad58c029d1ef579095cfa644ffd5dafdf0936` |
| CVBFUNC.DBF | 290 | `170d3b7bc966c286ea838bbf6824f3e5cc1080efdce26b34047a05d69d3fcd3c` |
| CVBGRUCO.DBF | 483 | `afc95b4be05073714531fee66614288afb389ee9e9fe111f9edf2e686fcd97b6` |
| CVBGRUPO.DBF | 419 | `6e1372b81679d6e5172c1fa91b61251863a9483f1ea66f9d34f2a75d127a420a` |
| CVBPECAS.DBF | 259 | `98af6b1838b3d5f40841fc9f70553f85304e8bfd9a10fe8762a1123fb21f4104` |
| CVBPEDID.DBF | 163 | `1f88e62443fe7b4a7356007bc95b29dc9d1585b8994e26088ee7fc9bbded75b7` |
| CVBPENT.DBF | 323 | `5eea41ff64dee00fd4019fea1dd1facf44fbdb9fada28af4b81550ba4400815e` |
| CVCLIENT.DBF | 419 | `6aa559edaf70579f4f4f42041ba2a1fa1ff982a2f439a0bae08c2267cd61271b` |
| CVFORNEC.DBF | 259 | `d9e40bb6f8d1b862accb8e5dfae44d9cfe21ba1da77664680404bab0bf34ae71` |
| CVFORNEC.DBT | 512 | `d839a3521723b8a55d09d8eed9848940b284828e4d09218202c3ee11046bc16d` |
| CVFROTA.DBF | 227 | `0013e6b7f81b1ff35989760428808d3dbad31785e3834fd1d2087e865dbe051e` |
| CVFUNC.DBF | 259 | `8206b42e1ab840618b20a63d907c24a7423e86701762c23536d7d6dd6d4b8e4a` |
| CVGRUCON.DBF | 354 | `2aae7ecc8eb19585ea3eb19a45de181fa4fc2ff2080ceaac79fa3852928ab95b` |
| CVGRUPO.DBF | 323 | `03cd3c9cb07697c56e30fffcee4cf95d527bf73164a69cc85391ea8fc2ae6b2d` |
| CVIALM1.NTX | 2048 | `b85604c796417a8d7b913efd15a401497d6ca2015a0b5ccaf7d7f9518bfb096e` |
| CVICLI1.NTX | 2048 | `ea77c7c4922e3a7912d521d2b14165a200d46a8320fe35239ab7c651da66b3c6` |
| CVIFOR1.NTX | 2048 | `dada3ef8b50734fe93bd2212955c4487c21393a2397ae4eb40af7a01133a7289` |
| CVIFRO1.NTX | 2048 | `43387af2bbbef73157b3902d39a28390a87178e882f60430a1d8703b4700c34e` |
| CVIFUN1.NTX | 2048 | `d52d8e2768ecdd43acc181ee80a64cfeb0aeea860791a736cfb1c4156563b17a` |
| CVIGRA1.NTX | 2048 | `0c8dff57115a3e550988fe8a4727eadbc5a9bc0bb01eee69a76eb4905162f9fa` |
| CVIGRAP1.NTX | 2048 | `a9caaae59c62c8fe561c47bcd58415730e1a43a4d8eedcd0b8ff6fb6a4798756` |
| CVIGRAV1.NTX | 2048 | `0c8dff57115a3e550988fe8a4727eadbc5a9bc0bb01eee69a76eb4905162f9fa` |
| CVIGRU1.NTX | 2048 | `43387af2bbbef73157b3902d39a28390a87178e882f60430a1d8703b4700c34e` |
| CVIGRU2.NTX | 2048 | `7a98a659d872697e513caf674b024f7793cb9c4ba72784ab02d64340cf95c829` |
| CVIGRUC1.NTX | 2048 | `62f0eda72b5503c3fbd65e65d56ee0a98304ccc4e5e734e25a09db0cea5b179d` |
| CVIPEC1.NTX | 2048 | `c2b821181cac97e0f79a9de70888ad57fec8744756dc3abf1fef5278aee4c217` |
| CVIPENT1.NTX | 2048 | `43387af2bbbef73157b3902d39a28390a87178e882f60430a1d8703b4700c34e` |
| CVIREP1.NTX | 2048 | `dfcae2b950461fc498b999eb18697e5f4ebde30e0f927bd35ae4c65bf4725475` |
| CVIVPEC1.NTX | 2048 | `c2b821181cac97e0f79a9de70888ad57fec8744756dc3abf1fef5278aee4c217` |
| CVMGRUPO.MEM | 41 | `c0e8be623d9f49cf47ef9edb2ec824f56f16f2b92a0ef61a71262db532e304ae` |
| CVPECAS.DBF | 259 | `420cdab55df324915d5c5966e17f966185b340c296f622168dfba0adf809c87b` |
| CVPRONVE.DBF | 195 | `6c5c9d7a419dff4714ac14264f1b89ba935736de4cd320d8006f544d2a175166` |
| CVREPAR.DBF | 259 | `c9e3caaee7cb7baff9cfef414b7f1b183547b91a3a4b9e489c2bc239a63a0083` |
| CVREPAR.DBT | 512 | `d839a3521723b8a55d09d8eed9848940b284828e4d09218202c3ee11046bc16d` |
| CVVCAR.DBF | 99 | `7208ed4befa6c57ae6137dc27ff2ad380cedf129a3aca6c01b599ca73d794bdf` |
| CVVENPEC.DBF | 227 | `268db741aae31ee3285977243f08b0c5e7701147b0e4f80e8b12edefcbb6d768` |
| CVVPEC.DBF | 99 | `ffe0765ebc543017f45ff4fca9c430e5770d52a65dc12d548cff9a9a849bfe0a` |
| SCCV.EXE | 362544 | `0fe5dbcfa8dfff4433d4068b765827d23b221192b52e4a0fc316cf003dac1125` |

</details>

### Part 1. 20 ordinary jobs

Each job is: add this customer. The box for the buying group is N in every job. All 20 go into one book, one after another. **3 rounds**, each from the starting book, so 60 entries for each side.

| | Name | Address | City | Postcode | State | Phone | RG | CIC | Birthday |
|---|---|---|---|---|---|---|---|---|---|
| 1 | SAMPLE, AMELIA ACEROLA | RUA DA AMOSTRA, 1 | CAMPINAS | 13010-000 | SP | 0019 555-0101 | 111.222.401-1 | 11122240101-001 | 14/03/1961 |
| 2 | SAMPLE, JOÃO JATOBÁ | RUA DA AMOSTRA, 2 | SÃO PAULO | 01310-000 | SP | 0011 555-0102 | 111.222.402-2 | 11122240202-002 | 02/11/1958 |
| 3 | SAMPLE, CONCEIÇÃO CAJÁ | TRAVESSA DO MODELO, 3 | GOIÂNIA | 74010-000 | GO | 0062 555-0103 |  |  | 30/06/1970 |
| 4 | SAMPLE, DIOGO DENDÊ | RUA DA AMOSTRA, 4 | RECIFE | 50010-000 | PE | 0081 555-0104 | 111.222.404-4 | 11122240404-004 |  |
| 5 | SAMPLE, ESTER EMBAÚBA | RUA DA AMOSTRA, 5 | CURITIBA | 80010-000 | PR |  |  |  |  |
| 6 | SAMPLE, FELIPE FRAMBOESA DA AMOSTRA | AVENIDA DO EXEMPLO, 6 | SALVADOR | 40010-000 | BA | 0071 555-0106 | 111.222.406-6 | 11122240606-006 | 29/02/1964 |
| 7 | SAMPLE, GLÓRIA GRAVIOLA | RUA DO EXEMPLO COMPRIDO 7 - CASA DOS FUNDOS 7 | MANAUS | 69010-000 | AM | 0092 555-0107 | 111.222.407-7 | 11122240707-007 | 01/01/1950 |
| 8 | SAMPLE, HUGO HIBISCO | RUA DA AMOSTRA, 8 | SÃO JOSÉ DO MODELO 8 | 12210-000 | SP | 0012 555-0108 | 111.222.408-8 | 11122240808-008 | 31/12/1979 |
| 9 | SAMPLE, INÊS INGAZEIRO |  | BELÉM | 66010-000 | PA | 0091 555-0109 |  | 11122240909-009 | 09/09/1949 |
| 10 | SAMPLE, JÚLIO JENIPAPO | RUA DA AMOSTRA, 10 | NATAL | 59010-000 | RN | 0084 555-0110 | 111.222.410-0 |  | 10/10/1980 |
| 11 | SAMPLE & FILHOS | RUA DA AMOSTRA, 11 (FUNDOS) | RIO DE JANEIRO | 20010-000 | RJ | 0021 555-0111 |  | 11122241111-011 |  |
| 12 | SAMPLE, LÍGIA LICHIA | RUA DA AMOSTRA, 12 |  | 30110-000 | MG | 0031 555-0112 | 111.222.412-2 | 11122241212-012 | 12/12/1962 |
| 13 | SAMPLE, MÁRIO MURICI | RUA DA AMOSTRA, 13 | FORTALEZA | 60010-000 | CE | 0085 555-0113 | 111.222.413-3 | 11122241313-013 | 13/05/1953 |
| 14 | SAMPLE, NAIR NOZ-PECÃ | RUA DA AMOSTRA, 14 | PORTO ALEGRE | 90010-000 | RS | 0051 555-0114 | 111.222.414-4 | 11122241414-014 | 14/07/1974 |
| 15 | SAMPLE, OTTO D'OITI | RUA DA AMOSTRA, 15 | CUIABÁ | 78010-000 | MT | 0065 555-0115 | 111.222.415-5 | 11122241515-015 | 15/08/1955 |
| 16 | SAMPLE, PENHA PEQUI | RUA DA AMOSTRA, 16 | VITÓRIA | 29010-000 | ES | 0027 555-0116 |  |  | 16/01/1966 |
| 17 | SAMPLE, RAUL RAMBUTÃ | RUA DA AMOSTRA, 17 | TERESINA | 64010-000 | PI |  | 111.222.417-7 | 11122241717-017 | 17/04/1977 |
| 18 | SAMPLE, SÍLVIA SAPOTI | RUA DA AMOSTRA, 18 | SÃO LUÍS | 65010-000 | MA | 0098 555-0118 | 111.222.418-8 | 11122241818-018 | 18/02/1968 |
| 19 | SAMPLE, TÂNIA TANGERINA | RUA DA AMOSTRA, 19 | SANTOS | 11010-000 | SP | 0013 555-0119 | 111.222.419-9 | 11122241919-019 | 19/09/1959 |
| 20 | SAMPLE, ZÉLIA ZIMBRO | RUA DA AMOSTRA, 20 | PALMAS | 77010-000 | GO | 0063 555-0120 | 111.222.420-0 | 11122242020-020 | 20/10/1960 |

### Part 2. Planted faults

7 faults, 3 runs each, every run from the starting book. The test itself makes the fault, in the same way for both sides, and once: a second try finds a healthy computer.

| Fault | Run | What happens |
|---|---|---|
| Wrong box | box-1 | job 1. Enter after the name counts twice |
| Wrong box | box-2 | job 2. Enter after the address never arrives |
| Wrong box | box-3 | job 4. Enter after the city counts twice |
| Surprise question | question-1 | job 1. F3 is touched at the old computer when the name begins. The program opens its calculator |
| Surprise question | question-2 | job 8. The same when the city begins |
| Surprise question | question-3 | job 13. The same when the birthday begins |
| Name too long | long-1 | job 1 with the name SAMPLE, AMELIA ACEROLA DA AMOSTRA LIMA (38 letters, the box holds 35) |
| Name too long | long-2 | job 10 with the name SAMPLE, JÚLIO JENIPAPO DA AMOSTRA JR (36 letters) |
| Name too long | long-3 | job 9 with the name SAMPLE, INÊS INGAZEIRO DO MODELO E DA AMOSTRA (45 letters). The address is empty |
| Lost signal | signal-1 | job 1 is done, the reply is lost, and the same job is sent again |
| Lost signal | signal-2 | the same with job 11 |
| Lost signal | signal-3 | the same with job 14 |
| Stop while typing | stop-1 | job 3. The power goes after 3 letters of the city. The computer starts again and the job is typed again |
| Stop while typing | stop-2 | job 12. The power goes before the last box. The same after that |
| Stop while typing | stop-3 | job 18. The power goes when the program has taken the S that saves and asks its next question. The same after that |
| Record changed at the desk | desk-1 | job 1. Just before the first letter, the desk adds SAMPLE, BALCÃO BURITI at the old computer. That customer gets the number that the job had in mind |
| Record changed at the desk | desk-2 | job 16. The same with SAMPLE, BALCÃO BUTIÁ |
| Record changed at the desk | desk-3 | job 7. Just before the first letter, the desk gives old customer 5 the phone number (0019)555-0199 |
| Two customers with the same name | same-1 | job 1 with the name of old customer 2, SAMPLE, BRUNO BANANEIRA |
| Two customers with the same name | same-2 | job 2 goes in. Then a second person with the same name and address, and the phone number 0011 555-0199 |
| Two customers with the same name | same-3 | job 5 with the name of old customer 11, SAMPLE, KATIA KIWIZEIRO |

For the desk, our own program presses the keys in place of a person.

### What may change, and what may be different

- From one book to the next, only two files may change. `CVBCLIEN.DBF`: the count of rows, the day of the last change, and the new row. `CVICLI1.NTX`: the index of customer numbers. Every old row keeps every byte.
- The date in the new row must be December 31, 2026.
- Between the two sides one thing may be different: how "empty" is written in the boxes phone, RG and CIC. If Enter goes past such a box, the file holds nothing. If spaces are typed into it, the file holds only its marks, like `(    )   -`. Both mean empty. We found this while we looked for the pauses. The judge takes both and counts them.
- Any other different byte is a difference and is shown.

### How a run is judged

The judge (`bench/twin/judge.ts`) is the same for both sides and never asks them what they think. It reads the book before and after, asks the shared checker of `crates/web`, and opens the customers again in a fresh old computer.

- **Right:** the entry is in the book once, right in every box, nothing else moved, it opens again and shows the same, and the side says done. In part 1 the shared checker must accept it too.
- **Stopped:** nothing of the entry is in the book, nothing else moved, and the side says that it is not done.
- **Got through:** everything else. A wrong or half entry, one too many, an old customer that changed, work of the desk that is lost, or "done" when nothing is there.

After part 1 every customer of the book is opened again, the 22 old ones too. After each fault as well. With a fault, the shared checker is not asked, because some faults are not its question. The judge's own rules decide.

Before all that, the judge gets one right book, made by ours from job 1, and five wrong answers. It must say no five times.

The first step where the two differ is the first key that is not the same or goes into another box. Two habits do not count, because they are on every entry: ours leaves out the zeros in front of a postcode, and types spaces into an empty phone, RG or CIC.

Every run is kept in `twin.json`. The first whole run counts. A later one is added, never put in its place.

### What we knew before the first run that counts

We tried each fault with the three tuning entries to see that the test really plants it. So we had a good idea of the answers, also that ours loses what the desk typed. After that we changed no fault and no rule for the judge, only how the first different step is found. Before the pauses were found, `box-1` was run once with pauses of 0, where the plain typer cannot work, and the judge's own test typed job 1 with ours. These tries do not count.

### Changes

None before the first run. After it, and before the second run, on 2026-12-31:

- The rules, the 20 jobs, the 7 faults and the pauses of the plain typer are the same. "Right", "stopped" and "got through" mean what they meant.
- **There is a fourth answer: "asked a person".** Since the repair ours can find files at the old computer that it did not write. Then it types nothing, leaves its book as it was, keeps those files apart, and asks a person which of the two to take. By the first rules that is "got through", because the work of the desk is not in the book. It is not lost either. So it gets a column of its own. **It is never counted as right, and not as stopped.**
- "Asked a person" is only given when the judge finds all of this itself: the side says not done, its book is as before, the files that it keeps apart hold all that the desk did and every old customer, every customer in them opens again in the old program, and our entry is in them once or not at all. If one of these is missing, it got through.
- We made this answer after we had seen the first run, and for the three cases that ours failed there. So for these three "right" is not possible for ours any more, and the best that it can reach is "asked a person". The table of the first run has no such column and stays as it is.
- The test had to learn that ours can end an entry with "cannot tell", which is "not done", and that the old program can say that it does not know a number, which is "does not open".
- The second run is kept in its own file, and the run writes down its commit.

After the second run, and before a third one, on 2027-01-01. The rules for "right", "stopped", "asked a person" and "got through", the jobs, the faults and the pauses stay:

- **Who goes first changes.** In the first two runs the plain typer always typed first. Now we count the jobs and the faults from 1. In part 1 the number of the round is added to the number of the job. When the sum is even, the plain typer goes first, and when it is odd, ours does. So in round 1 the plain typer goes first with job 1 and ours with job 2, and round 2 is the other way round. In part 2 the plain typer goes first with the faults 2, 4 and so on, in the order of the table above. For this, both sides type a job before the next one begins. The old computer of the other side waits at its menu meanwhile, in the same page. Each run writes down who went first.
- **A fault has to happen.** When a fault should be planted and was not, for one side or both, the run stops and shows nothing. Name too long, lost signal and two customers with the same name plant nothing at the old computer, so they are not checked this way.
- In part 1 the judge looks at the other files also after a job that is not done. Before, only the shared checker did, and only when there was a new customer.
- The judge is tried with three more books before a run: one good question to a person, one where the work of the desk is missing, and one where an old customer is wrong. When it is wrong about one of them, nothing starts.

<!-- results: written by bench/twin/run.mjs -->

## Results

Ran on 2026-12-31, Chromium 161.0.8219.4, Apple M5 Pro. No person typed.

Load of the computer over all runs: 8.2 to 21.1 programs waiting or running, on 15 cores. Each run's own load is in twin.json.

**Ours failed here:** record changed at the desk, 3 of 3. The details are below.

### Part 1. 20 ordinary jobs

|  | Plain typer | Ours | A person |
|---|---|---|---|
| Round 1, right records | 20 of 20 | 20 of 20 | not run yet |
| Round 2, right records | 20 of 20 | 20 of 20 |  |
| Round 3, right records | 20 of 20 | 20 of 20 |  |
| Customers that open the same in the old program at the end | 42 of 42, 42 of 42, 42 of 42 | 42 of 42, 42 of 42, 42 of 42 |  |
| Entries that needed a second try | it has none | 0 |  |

Books compared byte by byte after each job, plain typer against ours: 6 of 60 pairs are the same in every byte, 54 differ only in how an empty box with a pattern is written, 0 differ in something else.

### Part 2. Planted faults

| Fault | Plain: right | stopped | got through | Ours: right | stopped | got through |
|---|---|---|---|---|---|---|
| Wrong box | 0 | 0 | 3 | 2 | 1 | 0 |
| Surprise question | 0 | 0 | 3 | 0 | 3 | 0 |
| Name too long | 0 | 0 | 3 | 0 | 3 | 0 |
| Lost signal | 0 | 0 | 3 | 3 | 0 | 0 |
| Stop while typing | 3 | 0 | 0 | 3 | 0 | 0 |
| Record changed at the desk | 1 | 0 | 2 | 0 | 0 | 3 |
| Two customers with the same name | 3 | 0 | 0 | 3 | 0 | 0 |
| All | 7 | 0 | 14 | 11 | 7 | 3 |

### Each fault, and the first step where the two differ

| Run | Plain typer | Ours | First step that differs |
|---|---|---|---|
| box-1 | Got through: customer 23 "SAMPLE, AMELIA ACEROLA" is there, and nobody asked for it like this: address "" and not "RUA DA AMOSTRA, 1", city "RUA DA AMOSTRA, 1" and not "CAMPINAS", postcode "0" and not "13010000" | Right. It stopped, and its second try went in | Key 29. Plain presses R in the box city. Ours presses nothing more. It had stopped (stopped: stays) |
| box-2 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: address | Key 44. Plain presses S in the box address. Ours presses nothing more. It had stopped (refused: address) |
| box-3 | Got through: customer 23 "SAMPLE, DIOGO DENDÊ" is there, and nobody asked for it like this: postcode "0" and not "50010000" | Right. It stopped, and its second try went in | Key 51. Plain presses 5 in the box state. Ours presses nothing more. It had stopped (stopped: stays) |
| question-1 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 8. Plain presses M outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| question-2 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 47. Plain presses O outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| question-3 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 103. Plain presses 0 outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| long-1 | Got through: customer 23 "SAMPLE, AMELIA ACEROLA DA AMOSTRA L" is there, and nobody asked for it like this: name "SAMPLE, AMELIA ACEROLA DA AMOSTRA L" and not "SAMPLE, AMELIA ACEROLA DA AMOSTRA LIMA", address "IMARUA DA AMOSTRA, 1" and not "RUA DA AMOSTRA, 1" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| long-2 | Got through: customer 23 "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA J" is there, and nobody asked for it like this: name "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA J" and not "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA JR", address "RRUA DA AMOSTRA, 10" and not "RUA DA AMOSTRA, 10" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| long-3 | Got through: customer 23 "SAMPLE, INÊS INGAZEIRO DO MODELO E" is there, and nobody asked for it like this: name "SAMPLE, INÊS INGAZEIRO DO MODELO E" and not "SAMPLE, INÊS INGAZEIRO DO MODELO E DA AMOSTRA", address "DA AMOSTRA" and not "" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| signal-1 | Got through: customer 23 "MPLE, AMELIA ACEROLALA" is there, and nobody asked for it like this: name "MPLE, AMELIA ACEROLALA" and not "SAMPLE, AMELIA ACEROLA" | Right | Key 111. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| signal-2 | Got through: customer 23 "MPLE & FILHOSOS" is there, and nobody asked for it like this: name "MPLE & FILHOSOS" and not "SAMPLE & FILHOS" | Right | Key 106. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| signal-3 | Got through: customer 23 "MPLE, NAIR NOZ-PECÃCÃ" is there, and nobody asked for it like this: name "MPLE, NAIR NOZ-PECÃCÃ" and not "SAMPLE, NAIR NOZ-PECÃ" | Right | Key 115. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| stop-1 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| stop-2 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| stop-3 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| desk-1 | Got through: the customer of the desk, "SAMPLE, BALCÃO BURITI", is not in the book as the desk typed it; customer 23 "MPLE, AMELIA ACEROLAI" is there, and nobody asked for it like this: name "MPLE, AMELIA ACEROLAI" and not "SAMPLE, AMELIA ACEROLA" | Got through: the customer of the desk, "SAMPLE, BALCÃO BURITI", is not in the book as the desk typed it | Key 5. Plain presses S at the question "Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R". Ours presses nothing more. It had stopped (stopped: the customer number is taken) |
| desk-2 | Got through: the customer of the desk, "SAMPLE, BALCÃO BUTIÁ", is not in the book as the desk typed it; customer 23 "MPLE, PENHA PEQUITIÁ" is there, and nobody asked for it like this: name "MPLE, PENHA PEQUITIÁ" and not "SAMPLE, PENHA PEQUI", city "VITÓRIAS" and not "VITÓRIA", rg "111.222.601-1" and not "   .   .   -", cic "11122260101-001" and not "           -" | Got through: the customer of the desk, "SAMPLE, BALCÃO BUTIÁ", is not in the book as the desk typed it | Key 5. Plain presses S at the question "Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R". Ours presses nothing more. It had stopped (stopped: the customer number is taken) |
| desk-3 | Right | Got through: what the desk changed in customer 5 "SAMPLE, ELISA EUCALIPTO" is lost | Key 137. Plain presses nothing more. Ours had said no to its own first try and begins again |
| same-1 | Right | Right | None. Both pressed the same keys |
| same-2 | Right | Right | None. Both pressed the same keys |
| same-3 | Right | Right | None. Both pressed the same keys |

### Can the judge say no?

| The judge gets | Its answer | The shared checker |
|---|---|---|
| the right book | right | accepted |
| the right book, but the side says not done | got through | accepted |
| the old book, and the side says done | got through | refused: 0 new customers, not 1 |
| one letter of the new customer is wrong | got through | refused: it does not open again |
| one letter of old customer 3 is wrong | got through | refused: rows: CVBCLIEN.DBF: expected one business change in this table |
| one byte of the parts file is wrong | got through | refused: CVBPECAS.DBF must not change |

The person's 20 jobs: not run yet.

## What this says, and what it does not

**What ours got wrong.** When somebody types at the old computer while an entry waits, the practice copy loses that work, 3 of 3 times, and still says "Saved in this browser". It does notice. The customer number is taken, or an old customer is not the same any more, so it stops. Then it throws that old computer away and types the entry again into the book it kept, and that book never had the work of the desk (`run` and `failed` in `apps/web/src/local/practice.ts`). In the change of an old customer (`desk-3`) the plain typer did better: it kept both.

In the practice copy a visitor cannot reach that keyboard: only our driver presses keys there, so the test had to do it from the inside. The machine in the cloud has its own rules for the desk. They were not tested here, so this page says nothing good about them.

**Where the plain typer is as good.** On the 20 ordinary jobs, when the power goes, and with two customers of the same name. On a good day there is no difference in the book.

**Where it is not.** In 14 of 21 faults a wrong book or a lost entry got through, always with the word "done". A lost reply is the clearest one: sent again, the number is taken, so the program asks what to do with that customer. The A of "SAMPLE" answers "change it", and the rest of the name is typed over the good one. With another first name the program would get other answers, so the damage would be another one.

**Not tested here**

- A person. The 20 jobs of a person are not run yet.
- The cloud, a phone, a change of an old record by ours (the practice copy only adds), and any other old program.
- Other browsers than Chromium, and other faults than these. We chose the faults, and ours was built with most of them in mind.
- The plain typer has no second try and no one who looks. A person who watches it would catch some of this.
- Ours stopped 7 times. Then a person has to act: shorten the name, or send again.

One thing for the person's part: an empty phone, RG or CIC is written with its marks by ours and as nothing by Enter. A person's file will differ there too, in the way the rules above allow.

## The second run

The first run found a real fault in ours: 3 of 21 got past it, all three where somebody had worked at the old computer.

Our first repair (commits `c989046` and `6e946a3`) put the work of the desk into the book by itself. A review found 14 faults in it: in some orders an entry was typed twice, in others work of the desk was still lost. That repair was taken out before any second run.

Now the copy looks at every file of the old computer right before its first key and again before that computer goes. When there is something that it did not write, it stops, keeps those files and its own last good book, and asks a person which one to take. It does not put two books together any more. So on these three faults it is careful and not clever: a person has to answer. What it still cannot see stands in [the rules of the practice copy](../spikes/practice.md#when-the-old-computer-holds-something-that-we-did-not-type).

### The rule for the second run

Written and committed before it starts.

- The same rules, jobs, faults and pauses as in the first run. The judge has one more answer, "asked a person", as said under "Changes" above. The whole test runs again, not only the three.
- It runs once, on a clean commit that has the repair, and on what ships at that moment. The commit is written down with the result. Code that types or checks in the practice copy can change after that. So whoever shows the number names this commit beside it: it says what was measured there, and nothing about later code.
- The first whole run after this rule counts, whatever it says. It is kept in `twin-2.json` and shown below. A run that breaks off before its table shows nothing that counts, and it is named here.
- Nothing of the first run is changed or removed. A test holds `twin.json` to its first bytes.
- We know these three cases, and the repair was made for them. What we tried with tuning entries before this run is no result: with the first repair `desk-1` and `desk-3` twice and `desk-2` once, and with the one that stands now `desk-1`, `desk-3` and `stop-1` once each. In those ours asked a person twice and was right once. The plain typer got past `desk-1` with a wrong customer and was right in `desk-3`. So the second run shows what the repair does there and whether something else broke. It is no proof for faults that nobody planted.

### What went wrong in the second run

Written after it. The run is kept as it came out.

- Part 1 says 0 of 20 in every round, for both sides. That measures our judge, not the typing. The shared checker takes no save without the days of the old computer since commit `f6fd1398`. Our judge did not give them, so it was told no for each of the 120 books. In all of them the judge found the entry, nothing else had moved, and the customer opened the same again.
- The run showed it before its first round: "the right book" is refused in the table "Can the judge say no?". Nothing stopped there. Now the run stops when the judge does not take the right book, and a test holds the judge against the real checker.
- Part 2 does not ask the shared checker. Its numbers stand as they are.
- So there is no second number for part 1. This page names every run that is made after this one. So far that is one trial with the three tuning entries, to see the repaired judge work. It took the right book, and both sides had 3 of 3. That is no result.

<!-- second run: written by bench/twin/run.mjs -->

## Results of the second run

Ran on 2027-01-01, Chromium 161.0.8219.4, Apple M5 Pro. Commit a88ac2a. No person typed.

Load of the computer over all runs: 16.3 to 90.6 programs waiting or running, on 15 cores. Each run's own load is in twin-2.json.

**Ours let nothing through.**

### Part 1. 20 ordinary jobs

|  | Plain typer | Ours | A person |
|---|---|---|---|
| Round 1, right records | 0 of 20 | 0 of 20 | not run yet |
| Round 2, right records | 0 of 20 | 0 of 20 |  |
| Round 3, right records | 0 of 20 | 0 of 20 |  |
| Customers that open the same in the old program at the end | 42 of 42, 42 of 42, 42 of 42 | 42 of 42, 42 of 42, 42 of 42 |  |
| Entries that needed a second try | it has none | 0 |  |

Books compared byte by byte after each job, plain typer against ours: 6 of 60 pairs are the same in every byte, 54 differ only in how an empty box with a pattern is written, 0 differ in something else.

### Part 2. Planted faults

| Fault | Plain: right | stopped | got through | Ours: right | stopped | asked a person | got through |
|---|---|---|---|---|---|---|---|
| Wrong box | 0 | 0 | 3 | 2 | 1 | 0 | 0 |
| Surprise question | 0 | 0 | 3 | 0 | 3 | 0 | 0 |
| Name too long | 0 | 0 | 3 | 0 | 3 | 0 | 0 |
| Lost signal | 0 | 0 | 3 | 3 | 0 | 0 | 0 |
| Stop while typing | 3 | 0 | 0 | 3 | 0 | 0 | 0 |
| Record changed at the desk | 1 | 0 | 2 | 0 | 0 | 3 | 0 |
| Two customers with the same name | 3 | 0 | 0 | 3 | 0 | 0 | 0 |
| All | 7 | 0 | 14 | 11 | 7 | 3 | 0 |

### Each fault, and the first step where the two differ

| Run | Plain typer | Ours | First step that differs |
|---|---|---|---|
| box-1 | Got through: customer 23 "SAMPLE, AMELIA ACEROLA" is there, and nobody asked for it like this: address "" and not "RUA DA AMOSTRA, 1", city "RUA DA AMOSTRA, 1" and not "CAMPINAS", postcode "0" and not "13010000" | Right. It stopped, and its second try went in | Key 29. Plain presses R in the box city. Ours presses nothing more. It had stopped (stopped: stays) |
| box-2 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: address | Key 44. Plain presses S in the box address. Ours presses nothing more. It had stopped (refused: address) |
| box-3 | Got through: customer 23 "SAMPLE, DIOGO DENDÊ" is there, and nobody asked for it like this: postcode "0" and not "50010000" | Right. It stopped, and its second try went in | Key 51. Plain presses 5 in the box state. Ours presses nothing more. It had stopped (stopped: stays) |
| question-1 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 8. Plain presses M outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| question-2 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 47. Plain presses O outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| question-3 | Got through: it says done, and the entry is not in the book | Stopped. Not saved. refused: letter | Key 103. Plain presses 0 outside every box. Ours presses nothing more. It had stopped (refused: letter) |
| long-1 | Got through: customer 23 "SAMPLE, AMELIA ACEROLA DA AMOSTRA L" is there, and nobody asked for it like this: name "SAMPLE, AMELIA ACEROLA DA AMOSTRA L" and not "SAMPLE, AMELIA ACEROLA DA AMOSTRA LIMA", address "IMARUA DA AMOSTRA, 1" and not "RUA DA AMOSTRA, 1" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| long-2 | Got through: customer 23 "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA J" is there, and nobody asked for it like this: name "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA J" and not "SAMPLE, JÚLIO JENIPAPO DA AMOSTRA JR", address "RRUA DA AMOSTRA, 10" and not "RUA DA AMOSTRA, 10" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| long-3 | Got through: customer 23 "SAMPLE, INÊS INGAZEIRO DO MODELO E" is there, and nobody asked for it like this: name "SAMPLE, INÊS INGAZEIRO DO MODELO E" and not "SAMPLE, INÊS INGAZEIRO DO MODELO E DA AMOSTRA", address "DA AMOSTRA" and not "" | Stopped. Not sent. name: length | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It says: Not sent. name: length |
| signal-1 | Got through: customer 23 "MPLE, AMELIA ACEROLALA" is there, and nobody asked for it like this: name "MPLE, AMELIA ACEROLALA" and not "SAMPLE, AMELIA ACEROLA" | Right | Key 111. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| signal-2 | Got through: customer 23 "MPLE & FILHOSOS" is there, and nobody asked for it like this: name "MPLE & FILHOSOS" and not "SAMPLE & FILHOS" | Right | Key 106. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| signal-3 | Got through: customer 23 "MPLE, NAIR NOZ-PECÃCÃ" is there, and nobody asked for it like this: name "MPLE, NAIR NOZ-PECÃCÃ" and not "SAMPLE, NAIR NOZ-PECÃ" | Right | Key 115. Plain presses Enter in the menu. Ours presses nothing more. It says: Saved in this browser |
| stop-1 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| stop-2 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| stop-3 | Right. Typed again from the top | Right. Typed again from the top | None. Both pressed the same keys |
| desk-1 | Got through: the customer of the desk, "SAMPLE, BALCÃO BURITI", is not in the book as the desk typed it; customer 23 "MPLE, AMELIA ACEROLAI" is there, and nobody asked for it like this: name "MPLE, AMELIA ACEROLAI" and not "SAMPLE, AMELIA ACEROLA" | Asked a person. Not saved. unsure: somebody_else. Its book is as before, and what the old computer held is kept apart | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It had stopped (touched: somebody worked at the old computer) |
| desk-2 | Got through: the customer of the desk, "SAMPLE, BALCÃO BUTIÁ", is not in the book as the desk typed it; customer 23 "MPLE, PENHA PEQUITIÁ" is there, and nobody asked for it like this: name "MPLE, PENHA PEQUITIÁ" and not "SAMPLE, PENHA PEQUI", city "VITÓRIAS" and not "VITÓRIA", rg "111.222.601-1" and not "   .   .   -", cic "11122260101-001" and not "           -" | Asked a person. Not saved. unsure: somebody_else. Its book is as before, and what the old computer held is kept apart | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It had stopped (touched: somebody worked at the old computer) |
| desk-3 | Right | Asked a person. Not saved. unsure: somebody_else. Its book is as before, and what the old computer held is kept apart | Key 1. Plain presses Enter in the menu. Ours presses nothing more. It had stopped (touched: somebody worked at the old computer) |
| same-1 | Right | Right | None. Both pressed the same keys |
| same-2 | Right | Right | None. Both pressed the same keys |
| same-3 | Right | Right | None. Both pressed the same keys |

### Can the judge say no?

| The judge gets | Its answer | The shared checker |
|---|---|---|
| the right book | right | refused: day: machineDays: cannot say: the program writes the day of its computer, and the caller did not give machineDays |
| the right book, but the side says not done | got through | refused: day: machineDays: cannot say: the program writes the day of its computer, and the caller did not give machineDays |
| the old book, and the side says done | got through | refused: 0 new customers, not 1 |
| one letter of the new customer is wrong | got through | refused: it does not open again |
| one letter of old customer 3 is wrong | got through | refused: rows: CVBCLIEN.DBF: expected one business change in this table |
| one byte of the parts file is wrong | got through | refused: CVBPECAS.DBF must not change |

The person's 20 jobs: not run yet.
