# Two reads of the same book

Run from the repository root with Python 3.11 or later and stable Rust.

```sh
python3 tests/second-reader/compare.py
SEED=31 FILES=250 python3 tests/second-reader/compare.py --strict
python3 -B -m unittest discover -s tests/second-reader
```

The default run compares 20,000 distinct generated tables, the sample tables and
the reduced cases. It prints all difference counts. Exit 0 means every difference
fit a decision below. **Use --strict to fail on any difference.** The current Rust
reader fails that check. A new discrepancy, a wrong Python accept or reject,
missing output or a failed Rust process fails either run.

The sample scan pairs DBF and TRP tables with DBT or FPT files. It includes the
register TBL. It uses the map's storage alphabet and row key. For other tables
it uses the first field as the key. Only Rust gets the manifest's register layout.
Python unpacks the published offsets independently. One Rust process reads a
line with the alphabet, two byte counts, memo extension and table description
as JSON, then that many table and memo bytes. Each reply is one JSON line.

Each live slot gives its physical number, key and all decoded fields. A deleted
row or free slot gives null. Both refusals count as agreement on whether the
table can be read. Their reasons can differ. In particular, a cut dBASE IV
memo fails at the version check in Rust. That tells us nothing about its length
check. In the samples both readers reject fluxo/IMPRESS.DBF. Byte 305 is
0x1A where a live or deleted marker must go.

## Decisions on the differences

The names below match the counters and the files in `small/`. These files
preserve the smallest cases for each cause. The test rebuilds them and checks
every byte. The generator also tests the two empty tables with a row present.

| Case | Decision and evidence |
| --- | --- |
| fpt-header | Python is right. Rust accepts bytes inside the header as a memo at [reader.rs line 174](../../crates/dbf/src/reader.rs#L174). [FoxPro](https://www.vfphelp.com/help/html/74f53aef-fd56-4f1a-a413-4f045922db21.htm) reserves the first 512 bytes. The short FPT has an empty block at offset 8. Generated full headers contain a block with text X. |
| memo-version | Python is right to refuse a memo descriptor in a 0x03 table. [The version table](https://www.dbf2002.com/dbf-file-format.html) says 0x03 has no memo. [Rust](../../crates/dbf/src/reader.rs#L42) accepts M based on width alone. |
| iv | Rust lacks dBASE IV 0x8B support at [line 10](../../crates/dbf/src/reader.rs#L10). Python reads the [IV DBT layout](https://old-file-viewer.bobpritchett.com/docs/dbase-xbase-format) and compares the decoded value to the generated text. This is a coverage gap. Rust refuses the table. |
| date, logical, numeric, float | Python rejects impossible dates, invalid logical flags and letters in numbers. [Rust](../../crates/dbf/src/reader.rs#L117) returns the text. The [field rules](https://old-file-viewer.bobpritchett.com/docs/dbase-xbase-format) support rejecting these as typed values. Refusing the whole table is a test policy. |
| stars | Python treats overflow as unreadable. [Rust](../../crates/dbf/src/reader.rs#L117) returns the stars. The [dBASE handbook, REPLACE](https://www.terrellamedia.com/wp-content/uploads/2022/01/dBASE-Language-Handbook-by-David-M-Kalman-Final.pdf#page=344) describes this overflow marker. It does not give the original amount. |
| yes | Both represent true. Python normalizes Y to T. Rust preserves Y. The [logical field description](https://old-file-viewer.bobpritchett.com/docs/dbase-xbase-format) permits both letters. |
| heading | Rust makes the better choice for the form. Slots 553 and 765 contain NUL in TAX. Python preserves the control character. [Rust](../../crates/fixed/src/reader.rs#L110) omits the field. NUL is outside the [map's tax choices](../../programs/dhpos/map.json). The test checks all other values. The smallest register still needs 2,000 slots. |

## Limits and controls

The [DBF description](https://www.promotic.eu/en/pmdoc/Subsystems/Db/dBase/DbfFormat.htm)
and [xBase notes](https://old-file-viewer.bobpritchett.com/docs/dbase-xbase-format)
give the descriptors, Clipper wide fields and memo rules. The register follows
the [published table](../../programs/_tools/dhpos_layout.py), [file size](../../programs/dhpos/SOURCE.md)
and [typed examples](../../docs/spikes/2a.md). The Python reader uses only the
standard library. It covers the DOS field types here. It does not certify every
dialect, index, deleted payload or raw byte. A read alone cannot prove a phone save.

Both controls below must exit 1. The test first checks the same book without a
fault. Each control makes just one side decode byte 0x84 with CP437 instead of
CP860. The Rust control changes the request to the real reader. Neither edits
production code.

```sh
python3 -B tests/second-reader/test_compare.py python
python3 -B tests/second-reader/test_compare.py rust
```
