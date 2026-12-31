"""print_after_save_does_not_crash, on four real programs. test_print.py <folder with the clean books> <helper folder> [out folder]

Each program prints the normal way, first without our helper and then with it. A pass needs three things:
the emulator still runs, the program itself still answers, and the text of the print is in our hands.
"""
import os, sys, time

sys.path[:0] = ["/s/2a", "/s/2h"]
import prints, shops
from old import Old
from paper import Paper, lines

BOOKS, HELPER = sys.argv[1:3]
OUT = sys.argv[3] if len(sys.argv) > 3 else None
BOOK = {"sccv": "sccv-1", "alankar": "alk-v", "camera3": "camera3-2"}  # the cash register comes from this repo
MUST = {  # words that only the real print holds
    "sccv": ["RELATORIO DE CLIENTES", "SAMPLE, ANITA ABACATE", "SAMPLE, VITOR VIDEIRAL"],
    "alankar": ["SAMPLE, ANIL MANGO", "(Rupees Two Hundred and Seventy Five  only)", "TOTAL AMOUNT"],
    "camera3": ["COMPROVANTE DE RETIRADA DE FITAS", "SAMPLE FILM ONE", "2.400,00"],
    "dhpos": ["SAMPLE TEA CUP", "1.50", "3.50"],
}
OWN_FILE = {"alankar": "TEMP.PRN", "dhpos": "WLSDFKJN.DRY"}  # way 1: the program leaves its print in a file by itself
failed = []


def run(program, helper):
    s = shops.PROGRAMS[program]
    p = Old(f"{BOOKS}/{BOOK[program]}" if program in BOOK else s["folder"], s["start"], s["letters"], s["conf"], helper=helper)
    paper = Paper(p) if helper else None
    words = getattr(prints, program)(p)
    raw = paper.wait(limit=12) if helper else b""
    time.sleep(1)
    said = [w for w in words if p.wait_for(w, 2)]
    own = OWN_FILE.get(program)
    kept = open(f"{p.work}/{own}", "rb").read() if own and os.path.exists(f"{p.work}/{own}") else b""
    alive = p.proc.poll() is None and not any("C:\\>" in row for row in p.text())
    before = p.text()
    p.press("Enter" if program == "alankar" else "Esc", wait=0.8)  # Alankar's message box takes only Enter
    answers = p.text() != before
    letters = p.letters
    p.stop()
    return alive, answers, said, raw, kept, letters


for program in sys.argv[4:] or ["sccv", "alankar", "camera3", "dhpos"]:
    for helper in (None, HELPER):
        if program == "dhpos" and helper:
            continue  # it prints to its own file, no helper is needed
        alive, answers, said, raw, kept, letters = run(program, helper)
        texts = {"its own file": kept, "our helper": raw}
        has = {where: all(w in "\n".join(lines(text, letters)) for w in MUST[program]) for where, text in texts.items() if text}
        way = "with our helper" if helper else "alone"
        good = alive and answers and (any(has.values()) if helper or program in OWN_FILE else True)
        print("PASS" if good else "FAIL", f"print_after_save_does_not_crash [{program}, {way}]: runs {alive}, answers keys {answers}, says {said}, text found {has or 'nowhere'}, bytes {[len(t) for t in texts.values()]}", flush=True)
        failed.extend([] if good else [program])
        if OUT and any(has.values()):
            open(f"{OUT}/{program}.prn", "wb").write(raw if has.get("our helper") else kept)
print("failed:", failed or "none")
