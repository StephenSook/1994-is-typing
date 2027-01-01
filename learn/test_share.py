"""What may leave the shop. python3 learn/test_share.py

No name in these tests has a rule of its own. They are refused because the program does not say them.
"""
import copy, hashlib, io, json, pathlib, stat, sys, tempfile, unittest
from contextlib import redirect_stdout

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import results
import share
from learn import as_file, digest

PROGRAM = b"\x00\x01MZ\x90\x00Customer.....: \x00Town\x00TOW:: \x00Save it now\x00Customers\x00CUSTNAME\x00CLIENTS\x00\x02Oa\x00"
MAP = dict(formId="p-new-record", programId="p", boxes=[dict(key="customer", screen="main", column="CUSTNAME", letters="as_typed", readBack="trimmed")], file="CLIENTS.DBF",
           startKeys=[dict(press=dict(text="{start-1}")), dict(press=dict(key="Enter"), waitFor="Customers")], sideChanges=[dict(file="CLIENTS.DBF", kind="header", note="the date of the last change and the number of rows")],
           expectTitle=dict(row=1, col=1, text="Customers"), text=dict(storage=dict(table="cp437", proof="person")))
FORM = dict(id="p-new-record", programId="p", name="Customers", fields=[dict(key="customer", label="Customer", oldLabel="Customer", kind="text")])


class Share(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.top = pathlib.Path(t.name)
        self.private, self.to = self.top / "private", self.top / "out"
        self.private.mkdir()
        files = self.top / "programs/p/files"
        files.mkdir(parents=True)
        (files / "P.EXE").write_bytes(PROGRAM)
        # The book stands in the same folder, and it holds all the names. It is no proof.
        (files / "BOOK.DBF").write_bytes(b"\x00SILVA\x00ANASILVA\x00OakwoodLtd\x00Oak\x00Silva Ana\x00")
        self.manifest(dict(id="p", fixedFiles={"P.EXE": hashlib.sha256(PROGRAM).hexdigest()}, bookFiles={"BOOK.DBF": "x"}))

    def manifest(self, m):
        (self.top / "programs/p/manifest.json").write_text(json.dumps(m))

    def share(self, change=lambda f, m: None, published=True, after=lambda: None):
        built = dict(form=copy.deepcopy(FORM), map=copy.deepcopy(MAP))
        change(built["form"], built["map"])
        for n, b in built.items():
            (self.private / f"{n}.json").write_text(as_file(b), "utf8")
        (self.private / "report.json").write_text(json.dumps(dict(private="x", program="p", published=published, shas={n: digest(b) for n, b in built.items()})))
        after()
        old, sys.argv, said = sys.argv, ["share", str(self.private), "--to", str(self.to), "--programs", str(self.top / "programs")], io.StringIO()
        try:
            with redirect_stdout(said):
                share.main()
            return True, said.getvalue()
        except SystemExit as e:
            return False, said.getvalue() + str(e)
        finally:
            sys.argv = old

    def refused(self, change, name, place):
        ok, said = self.share(change)
        self.assertFalse(ok, name)
        self.assertIn(place, said)
        self.assertNotIn(name.lower(), said.lower(), "the field is named, not the word")
        self.assertFalse(self.to.exists(), "nothing goes out")

    def test_words_of_the_program_go_out_byte_for_byte(self):
        self.assertTrue(self.share()[0])
        for n in ("form", "map"):
            self.assertEqual((self.to / f"{n}.json").read_bytes(), (self.private / f"{n}.json").read_bytes())

    def test_names_of_customers(self):
        for file in ("SILVA.TXT", "ANASILVA.TXT"):
            self.refused(lambda f, m: m["sideChanges"].append(dict(file=file, kind="counter", note="the program fills this in itself")), file[:-4], "/map/sideChanges/1/file")
        for name in ("OakwoodLtd", "Oak", "Silva", "Silva Ana", "Ana Silva", "O'Brien", "OBrien", "\u0141ukasz", 'a"b\\c'):
            self.refused(lambda f, m: f["fields"][0].update(label=name), name, "/form/fields/0/label")
            self.refused(lambda f, m: m["startKeys"][1].update(waitFor=f"Customers {name}"), name, "/map/startKeys/1/waitFor")
            self.refused(lambda f, m: m.update(keyColumn=name), name, "/map/keyColumn")

    def test_a_surname_as_label_and_key(self):
        self.refused(lambda f, m: f["fields"][0].update(oldLabel="Silva", key="silva"), "silva", "/form/fields/0/key")

    def test_the_box_of_the_key_is_one_of_the_boxes(self):
        ok, said = self.share(lambda f, m: f.update(file="CLIENTS.DBF", rowKey=dict(box="customer", picked=False)))
        self.assertTrue(ok, said)

    def test_a_surname_as_the_box_of_the_key(self):
        self.refused(lambda f, m: f.update(file="CLIENTS.DBF", rowKey=dict(box="silva", picked=False)), "silva", "/form/rowKey/box")

    def test_a_piece_of_a_word_is_no_word(self):
        self.refused(lambda f, m: f.update(name="Custom"), "Custom\n", "/form/name")

    def test_a_short_text_counts_only_as_a_label(self):
        self.refused(lambda f, m: f["fields"][0].update(label="Oa"), "Oa\n", "/form/fields/0/label")
        self.assertTrue(self.share(lambda f, m: f["fields"][0].update(label="TOW"))[0])

    def test_a_property_that_is_not_known(self):
        self.refused(lambda f, m: m.update(more="Customers"), "Customers", "/map/more")

    def test_a_person_confirms_the_exact_text(self):
        change = lambda f, m: f["fields"][0].update(label="Client name")
        self.assertFalse(self.share(change)[0])
        ask = self.private / "confirm.json"
        self.assertEqual(stat.S_IMODE(ask.stat().st_mode), 0o600)
        said = json.loads(ask.read_text())
        self.assertEqual([(t["text"], t["ok"]) for t in said["texts"]], [("Client name", False)])
        self.assertFalse(self.share(change)[0], "nobody said yes yet")
        said["texts"][0]["ok"] = True
        ask.write_text(json.dumps(said))
        self.assertTrue(self.share(change)[0])
        self.assertFalse(self.share(lambda f, m: f["fields"][0].update(label="Client names"))[0], "another text means asking again")

    def test_results_name_only_the_kind_of_a_question(self):
        self.assertEqual([results.kind_of(x) for x in ("the box silva", "a question of the program", "Silva Ana")], ["a box", "a question", "something else"])

    def test_other_bytes_than_the_tested_ones(self):
        twice = lambda: (self.private / "form.json").write_text((self.private / "form.json").read_text().replace('"name": "Customers"', '"name": "Silva",\n "name": "Customers"'))
        self.assertFalse(self.share(after=twice)[0])
        self.assertFalse(self.share(after=lambda: (self.private / "map.json").write_text(as_file(dict(MAP, file="CUSTNAME.DBF"))))[0])
        self.assertFalse(self.share(published=False)[0])
        self.assertFalse(self.to.exists())

    def test_a_program_file_with_another_hash_proves_nothing(self):
        self.manifest(dict(id="p", fixedFiles={"P.EXE": "0" * 64}))
        self.assertFalse(self.share()[0])


if __name__ == "__main__":
    unittest.main()
