"""Put the note on a recorded flow and write it as an example file. write_flow.py <output of record_flow.py> <example file>"""
import json, sys

run = json.load(open(sys.argv[1], encoding="utf8"))
saved = run["events"][-1]["receipt"]
note = [
    "One whole real save: S.C.C.V. (1994) takes one invented customer, typed by its map in DOSBox Staging 0.83.1 on a Mac, December 31, 2026.",
    f"Measured in that run: every screen (letters, colours, cursor), the order and time of the boxes, the bytes that changed in {' and '.join(run['changed'])}, the row counts, "
    f"each shown value (read from the screen after the customer was opened again) and each found value (read from the file). The save took {saved['ms'] / 1000:.1f} s from the first key to the receipt.",
    "Put together by programs/_tools/record_flow.py: the ids, fence, seq, revision numbers, eventNo, the device name, and the choice between a whole screen and changed lines (whole when more than half the lines are new).",
    "found has no printed marks. The file itself holds phone, rg and cic with their marks, like (0019)555-0199. code has no asked, because a phone does not send the customer number. In this run the script that made the recording gave the typist 23.",
    "ms: milliseconds since the first event, one for each entry of value. A pause of 30 ms between letters was chosen, so a page can show them one by one.",
    "No record event is here: its hash is made by the database, and this run had none.",
]
events = ",\n    ".join(json.dumps(e, ensure_ascii=False, separators=(", ", ": ")) for e in run["events"])
with open(sys.argv[2], "w", encoding="utf8") as f:
    f.write('{\n  "schema": "LiveEvent[]",\n  "note": ' + json.dumps(note, ensure_ascii=False, indent=4).replace("\n]", "\n  ]") + f',\n  "ms": {json.dumps(run["ms"])},\n  "value": [\n    {events}\n  ]\n}}\n')
print(len(run["events"]), "events written")
