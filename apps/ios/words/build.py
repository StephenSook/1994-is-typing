#!/usr/bin/env python3
"""Makes the String Catalogs and Words.swift from the web's one list of words.

  python3 apps/ios/words/build.py [--from <folder of apps/web/src/words>] [--check]

--check changes nothing and fails when a file is not what the list says."""
import json, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import app  # noqa: E402

IOS = HERE.parent
KIT = IOS / "Kit/Sources/Kit"
args = sys.argv[1:]
WEB = pathlib.Path(args[args.index("--from") + 1]) if "--from" in args else IOS.parent / "web/src/words"
# Slots that hold a number. A year is a name here, so it is never written as 1,994.
NUMBERS = {"count", "over", "limit", "shown", "total", "found"}
# With a draft, the English word stands behind these three, because they must never be misread.
DOUBLE = ("saved", "refused", "unsure")

FROM_ANDROID = ("battery",)

STRING = r'"((?:[^"\\]|\\.)*)"'


def read(path):
    """One language file: key: "text", or key: { one: "text", other: "text" }."""
    text = path.read_text(encoding="utf-8")
    body = text[text.index("{", text.index("export const en")) if path.name == "en.ts" else text.index("words: {") + 8:]
    out = {}
    for m in re.finditer(rf"^\s*(\w+): (?:{STRING}|\{{(.*?)\}}),?$", body, re.M | re.S):
        key, single, plural = m.groups()
        if single is not None:
            out.setdefault(key, json.loads(f'"{single}"'))
        elif plural and re.search(r"\bother:", plural):
            out[key] = {k: json.loads(f'"{v}"') for k, v in re.findall(rf"(\w+): {STRING}", plural)}
    checked = re.search(r"^\s*checked: null", text, re.M) is None
    return out, checked


def slots(text):
    text = text["other"] if isinstance(text, dict) else text
    return list(dict.fromkeys(re.findall(r"\{(\w+)\}", text)))


def kind(slot):
    return "lld" if slot in NUMBERS else "@"


def convert(text, order):
    if set(re.findall(r"\{(\w+)\}", text)) - set(order):
        raise SystemExit(f"a slot that English does not have: {text}")
    text = text.replace("%", "%%") if order else text
    return re.sub(r"\{(\w+)\}", lambda m: f"%{order.index(m[1]) + 1}${kind(m[1])}", text)


def unit(value, order, draft):
    state = "needs_review" if draft else "translated"
    if isinstance(value, dict):
        return {"variations": {"plural": {k: {"stringUnit": {"state": state, "value": convert(v, order)}} for k, v in value.items()}}}
    return {"stringUnit": {"state": state, "value": convert(value, order)}}


def main():
    english, _ = read(WEB / "en.ts")
    if len(english) < 200:
        raise SystemExit(f"read only {len(english)} words from {WEB / 'en.ts'}")
    extra = app.words()
    # Words that only a phone needs and that the Android app has already. They have one home, its list.
    phone = json.loads((IOS.parent / "android/words/phone.json").read_text(encoding="utf-8"))
    for lang in app.LANGS:
        extra[lang].update({key: phone[lang][key] for key in FROM_ANDROID})
    twice = set(english) & set(extra["en"])
    if twice:
        raise SystemExit(f"these are in the web's list now, take them out of words/app.py: {sorted(twice)}")
    langs = {"en": (english, True)}
    for lang in app.LANGS[1:]:
        langs[lang] = read(WEB / f"locales/{lang}.ts")
        missing = set(english) - set(langs[lang][0])
        if missing:
            print(f"note: {lang} has no {', '.join(sorted(missing)[:6])} ({len(missing)} in all), English is shown")

    source = {**english, **extra["en"]}
    camera = source.pop("cameraReason")
    strings, swift = {}, []
    for key, text in sorted(source.items()):
        order = slots(text)
        name = " ".join([key, *(f"%{kind(s)}" for s in order)])
        local = {}
        for lang, (words, checked) in langs.items():
            value = words.get(key) or extra[lang].get(key)
            if value is None:
                continue
            draft = not checked or key in extra["en"] and lang != "en"
            if draft and key in DOUBLE:
                # The brackets belong to the English words, so they keep their places also when the line ends between them.
                value = f"{value} \u2068({text})\u2069"
            local[lang] = unit(value, order, draft)
        strings[name] = {"extractionState": "manual", "localizations": local}
        note = text["other"] if isinstance(text, dict) else text
        swift.append(f"  /// {note}")
        if order:
            params = ", ".join(f"{s}: {'Int' if s in NUMBERS else 'String'}" for s in order)
            # A name can run the other way than the sentence around it, so it stands apart.
            slot_text = " ".join("\\(" + (s if s in NUMBERS else f"apart({s})") + ")" for s in order)
            swift.append(f"  public static func {key}({params}) -> String {{ String(localized: \"{key} {slot_text}\", table: \"Words\", bundle: .module) }}")
        else:
            esc = f"`{key}`" if key in ("import",) else key
            swift.append(f"  public static var {esc}: String {{ String(localized: \"{key}\", table: \"Words\", bundle: .module) }}")

    def catalog(entries):
        return json.dumps({"sourceLanguage": "en", "strings": entries, "version": "1.0"}, ensure_ascii=False, indent=1, sort_keys=True) + "\n"

    info = {"NSCameraUsageDescription": {"extractionState": "manual", "localizations": {l: unit(extra[l]["cameraReason"] if l != "en" else camera, [], l != "en") for l in app.LANGS}}}
    files = {
        KIT / "Resources/Words.xcstrings": catalog(strings),
        IOS / "App/Resources/InfoPlist.xcstrings": catalog(info),
        KIT / "Words/Words.swift": "// Made by apps/ios/words/build.py from the web's list. Do not change it by hand.\nimport Foundation\n\npublic enum Words {\n"
        + "\n".join(swift) + "\n\n  private static func apart(_ text: String) -> String { \"\\u{2068}\\(text)\\u{2069}\" }\n}\n",
    }
    old = [p for p, text in files.items() if not p.exists() or p.read_text(encoding="utf-8") != text]
    if "--check" in args:
        if old:
            raise SystemExit("not what the list says, run words/build.py: " + ", ".join(p.name for p in old))
        print(f"words: {len(strings)} words in {len(langs)} languages, up to date")
        return
    for p in old:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(files[p], encoding="utf-8")
    print(f"words: {len(strings)} words in {len(langs)} languages, {len(old)} files written")


main()
