# One story, one answer

Every client reads these five files and has to give the answer that stands in them. They are plain JSON and say nothing about how a client is built. The words of `docs/plan/CONTRACT.md` decide what is right.

## receipts.json

May this device say Saved? A list of cases.

| Key | What it is |
|---|---|
| `sent` | What this device sent under the number of the job: `kind`, `values`, for a change the `row`, for an undo `undo`: the entry that the person took back (`targetJobId`) and the record that goes (`goneRowKey`), and for a restore `restore`: the revision that the person chose. `null`: another device sent it |
| `hiddenFor` | Boxes that the form keeps from a role in this case, like `{"city": ["guest"]}`. Such a box is never in `fields`. One case hides the `code`, the box of the key. `Form` refuses such a form, and a client that gets it all the same does not say Saved. Every other box is as in the form. The person who reads the receipt is a `guest` |
| `formWithout` | Boxes that the form of now does not have any more |
| `job` | The job as `read_job` gives it, with its receipt. `shopId` and `rightsVersion` are left out |
| `contract` | `refuses`: the job does not fit `JobInSnapshot`. Every other one does. A runner checks that, and then asks the client all the same |
| `headRev` | The newest book that this device was told about. It changes nothing about the answer |
| `saved` | The answer |
| `why` | The reason, for the person who reads a red test |

The device is in the cloud shop, the line is open and nothing is missing. The form is `programs/sccv/form.json`. Nobody is asked for its boxes `code` and `group`: the machine finds the `code`, and the database puts N into `group`, because the form says so. No client sends one of the two. So a receipt has the `code` without `asked`, and the `group` with N.

A `ReceiptView` names its place and not its shop. Another shop is in `answers.json` and in `stories.json`.

## programs.json

One complete request of each of our five programs, with the whole receipt that came of it. `program` is the folder in `programs/` with the form. `sent` is every box that a client sends, also the empty ones. The values come from real saves: `recorded/drafts.json` has the same ones, and a test of this package compares the two. Over the whole receipt the client says Saved. Then a runner takes away one box of the receipt after the other, and over none of those receipts it says Saved.

## answers.json

What does an answer of the database say about the entry that this device asked for? A list of cases. `sent` is the entry: `id`, `kind`, `shopId`, and `draftId` when it came from a draft. `answer` is what came back from `add_job` or `read_job`, and it is not always good. `gives` is one of `job`, `null` and `unclear`. For `job` there is the `id` under which the client keeps the entry from now on.

## previews.json

What does an answer of `preview_undo` say? A list of cases. `asked` is the call. `of` is the saved add that the person takes back: the `file` and the `changedRowKey` of its receipt. `program` is the folder in `programs/` with the form, and it is `sccv` when it is left out. A form without a box for the key has only the values to tell one record from another, so there `of` has the `fields` of the receipt too. `answer` is what came back, or `refused` with the `status` and the word in `details`.

| `gives` | Meaning |
|---|---|
| `making` | A machine makes the preview now. The client asks again |
| `preview` | The person sees what would go |
| `unclear` | The answer does not fit, or it names another file or another record than `of`. That is an error, and the person reads that it did not work |
| `cannot` | The person reads that this entry cannot be undone |
| `again` | The person reads that it did not work this time, and a new tap asks again. Never that the entry cannot be undone, and never nothing |
| `new_head` | The client asks again with the new head |
| `new_preview` | The client asks for a new preview |

## stories.json

What happens to one entry, step by step, and what the client says at the end. Three stories have more than one entry, and one has none.

It begins with a client that has a shop, `S`, opened by this device and not by an invitation. Its live line is open and no word has come on it. There is no entry. `id:J` stands for the number that the client gives the entry. Put the real number there, everywhere in the step, before you read it. `id:J2` to `id:J5` are the numbers of the next entries, and `id:asked` in an answer is the number that this question asks about. What has to be true at the end is asked about `id:J`, and about the whole client where the table says so.

`words` is what the person types, `send` is what has to go out. A runner checks that too.

| Step | What happens |
|---|---|
| `save` | The person types `words` and taps Save. With `entry: 2` it is the second entry, and the person opens an empty form first |
| `list` | The person looks at the list of last entries, and all of them can be seen. A runner checks that |
| `undo` | The person takes `id:J` back, and `hears` is what the shop answers to the first call for that |
| `send` | The client sends the entry, and `hears` is what comes back. Let the time go on until it sends. A client that does not send fails here |
| `read` | The client asks what became of the number, and `hears` is what comes back. Let the time go on until it asks. A question that waits already, such as the one after a `send`, gets this answer too. The same answer stands for more such questions until the next `send`, `read_starts`, `snapshot`, `event` or `noise`. After that a question waits for a `read` of its own, and at the end of a story it can still be waiting |
| `read_starts` | The client asks what became of the number, and the answer is still on its way. That is the oldest question that no step has answered yet. Let the time go on until it asks. The client has at most one question about an entry on its way. So a second one starts only when the first has its answer or when its time is over, and then a story has a `wait` of more than 25 seconds before it. The runner never asks in the place of the client |
| `read_ends` | The answer to the oldest question on its way comes now, and `hears` is what comes back. It is the answer to that question alone. `question: 2` is the answer to the second oldest one. A question whose time is over stays on its way for the story |
| `send_starts`, `send_ends` | The same two halves for the entry that goes out: it goes, and the answer is still on its way, and then `hears` is what comes back |
| `snapshot`, `event` | The machine says this on the live line. A number that is left out in `seq` is a message that was lost. A `snapshot` that names no `rightsVersion` has 1. A job in it can have a body or a receipt that the contract refuses. A runner sends it all the same. `shop: other` is a word about a shop that this device is not in |
| `form` | The shop changes its form: from now on it keeps these boxes from a role, as in `receipts.json`. The next `snapshot` brings the newer rights |
| `line` in a `snapshot` or an `event` | The number of the live line that brings it, 1 is the first one of the story. Without it that is the newest one. The step waits until the client has opened that line. An older line that the client has given up can still bring something |
| `here` | The machine answers the `here` of the client, with its `seq` and its `line` like an `event` |
| `find_starts`, `find_ends` | The person looks for a record. The question goes out, and then `hears` is what comes back: `records`, a list of `RecordRow`, or a `refused` as below |
| `breaks` | The newest live line ends. The client opens a new one by itself |
| `noise` | The machine sends `text` on the live line, and nobody can read it. It has no `seq` |
| `wait` | `seconds` go by, and nothing else happens. A question or a send of the client in that time stays on its way until the story says more |
| `shop_ends` | The door says that the shop is over, and its time is up |
| `join` | The person follows an invitation to the shop of somebody else |
| `close`, `open` | The app is closed at this moment, and opened again. A new live line has no word on it yet |
| `offline`, `online` | The device loses its network, and has it again |
| `look` | The person opens the entry in the list of last entries |
| `back` | The person goes back from the entry to the form |
| `take` | The person takes the words of the entry into the form again, the way the client offers it. If that opens the next shop, it opens |
| `clear` | The person empties each box of the form |
| `type` | The person types `words` into the form, those of the step or else those of the story |
| `try_again` | The person taps the button that asks about the entry again, or sends it again. Two in a row are two taps before anything was heard |

`hears.answer` is one of these:

- `none`: the line broke. Nobody knows whether the shop has it.
- `unclear`: an answer came, and it says nothing about the entry.
- `refused`: a no, with `code` and `status`, and `details` where the database names the reason.
- `null`: the shop has no such number. Only for a `read`.
- `job`: the job as it is. A runner adds the `shopId` of the shop that was asked and `rightsVersion: 1`, if the story does not name them.

What has to be true at the end. A key that is not there is not asked, and `leftOut` gives the reason.

| Key | What it is |
|---|---|
| `say` | The one word about the entry, in every place that says one: the form, the list, a history, a lock screen |
| `counts` | The entries that no shop said yes to, apart: `never` went out, `unknown` went out and nobody can say, `refused` by the shop. They are what a person reads before everything is deleted |
| `asks` | The words are in the form again and the person taps Save. True: the client says first that they may be in already. If they are not in the form yet, the runner takes them there as in `take` |
| `sends` | How often these words went out in the whole story |
| `lines` | How often the client opened a live line in the whole story, the first one too |
| `questions` | How often the client asked about a number in the whole story, also the question after a `send` |
| `atOnce` | The most questions that the whole client had on their way at one time |
| `at` | For `saved_at` and `undone_at`: the time on the screen is the one when this question went out. 1 is the first question of the story |
| `values` | True when the client may show what the shop gave, such as a receipt, a record or the old screen. False when all of it is hidden. A runner lets the receipt stand with `saved_at` while this is true |
| `records` | How many records the last search shows. 0 when its answer was thrown away |
| `tryAgain` | True when the entry says that the shop does not answer, with "Try again" |
| `form` | The words that stand in the form |

`say` is one of these. Each client has its own words for them.

| `say` | Meaning |
|---|---|
| `waiting_here` | It never left this device |
| `sent_no_answer` | It went out, no answer came, and the client goes on asking by itself |
| `in_line`, `typing`, `checking` | The states `waiting`, `typing` and `checking` of the job. `checking`, "checking the file", is also what stands there when the shop says saved or undone and the client has no proof yet |
| `saved` | Saved, with the proof, and nothing disturbed it since then |
| `saved_at`, `undone_at` | The same with the time of the proof, because nobody can tell what came after it |
| `checking_again` | Saved or Undone stood there, and it was taken away |
| `refused` | The old program said no |
| `dropped` | Not typed in: the shop said no, or the shop ended before it went out |
| `unsure` | Nobody can tell: the machine could not, or nobody is there to ask any more |
| `set_aside` | The state of the job |
| `undone` | Taken back, with the proof |

## Rules for a runner

- Count the cases. A file with fewer cases than you had is an error, so the number stands in your runner.
- A step, an answer, a key or a `say` that you do not know is an error.
- No case is left out in silence. `notWithout` names something that a client may not have, with the reason. A client that does not have it prints the name of the story and the reason. Today there is one: `old_shops`, a client that keeps the entries of a shop that it left. The page in the browser does. The iPhone and the Android app do not.
- The times are those of `clocks.json` in this package. A test of each client compares its own with that file. A story keeps at least one second away from each of them. In a story the machine answers a `here` only with the step `here`, so a longer `wait` ends the line.
- A new case needs no new code. A new step needs a line in this table first.
