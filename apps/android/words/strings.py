"""Makes res/values*/strings.xml from the one word list of the web app, plus the few words in phone.json that only a phone needs.

    python3 apps/android/words/strings.py [--words apps/web/src/words] [--check]

Only words that the app names go in. A language that nobody has reviewed says so on the screen, as on the web.
"""
import json
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
RES = HERE.parent / 'app/src/main/res'
FOLDER = {'en': 'values', 'pt-BR': 'values-pt-rBR', 'he': 'values-iw'}
HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Made by apps/android/words/strings.py. Change the words there or in apps/web/src/words. -->\n<resources xmlns:tools="http://schemas.android.com/tools">\n'
WITH_ENGLISH = ('saved', 'refused', 'unsure')  # a draft must not be the only word for these


def words_of(path):
    text = path.read_text()
    start = text.index('words: {') + 7 if 'words: {' in text else text.index('en = {') + 5
    body = text[start:]
    body = body[:body.rindex('}', 0, body.rindex('satisfies')) + 1]
    if 'words: {' in text:  # the last brace closes the pack itself
        body = body[:body[:-1].rindex('}') + 1]
    body = re.sub(r'^(\s*)(\w+):', r'\1"\2":', body, flags=re.M)
    return json.loads(re.sub(r',(\s*})', r'\1', body))


def slots(source):
    seen = []
    for text in ([source] if isinstance(source, str) else source.values()):
        seen += [s for s in re.findall(r'\{(\w+)\}', text) if s not in seen]
    return seen


def android(text, names):
    text = text.replace('\\', '\\\\')
    if names:
        text = text.replace('%', '%%')
    for i, name in enumerate(names):
        text = text.replace('{%s}' % name, '%%%d$s' % (i + 1))
    assert not re.search(r'\{\w+\}', text), text
    return escape(text).replace("'", "\\'").replace('"', '\\"')


def used():
    source = ''.join(p.read_text() for p in sorted((HERE.parent / 'app/src/main').rglob('*')) if p.suffix in ('.kt', '.xml') and 'res/values' not in str(p))
    return set(re.findall(r'(?:R\.string\.|R\.plurals\.|@string/)(\w+)', source)) - {'app_name'}


def main(args):
    folder = Path(args[args.index('--words') + 1]) if '--words' in args else HERE.parents[2] / 'apps/web/src/words'
    if not (folder / 'en.ts').exists():
        sys.exit(f'no word list at {folder}')
    phone = json.loads((HERE / 'phone.json').read_text())
    packs = {'en': words_of(folder / 'en.ts')} | {p.stem: words_of(p) for p in sorted((folder / 'locales').glob('*.ts'))}
    assert len(packs) == 20 and set(packs) == set(phone), sorted(set(packs) ^ set(phone))
    for p in (folder / 'locales').glob('*.ts'):
        assert '\n  checked: null,' in p.read_text(), f'{p.stem} was reviewed. Teach this script to compare the marks, then take the draft line away.'
    names = used()
    english = packs['en'] | phone['en']
    assert not set(packs['en']) & set(phone['en']), 'a word is in both lists'
    assert not names - set(english), f'no such word: {sorted(names - set(english))}'
    stale = []
    for lang, words in packs.items():
        both = words | phone[lang]
        lines = ['    <string name="app_name" translatable="false">1994 Is Typing</string>\n'] if lang == 'en' else []
        for key in sorted(names):
            if key == 'draft' and lang == 'en':
                lines.append('    <string name="draft" />\n')
                continue
            order, value = slots(english[key]), both[key]
            if isinstance(value, str):
                if lang != 'en' and key in WITH_ENGLISH:
                    # The brackets belong to the English words, so they keep their places also when the line ends between them.
                    value += ' \u2068(%s)\u2069' % english[key]
                lines.append(f'    <string name="{key}">{android(value, order)}</string>\n')
            else:
                items = ''.join(f'        <item quantity="{q}">{android(v, order)}</item>\n' for q, v in value.items())
                # Some languages use one form for 21 and 101 too, and some have no number in it at all.
                lines.append(f'    <plurals name="{key}" tools:ignore="ImpliedQuantity,MissingQuantity">\n{items}    </plurals>\n')
        text = HEAD + ''.join(lines) + '</resources>\n'
        target = RES / FOLDER.get(lang, f'values-{lang}') / 'strings.xml'
        if '--check' in args:
            if not target.exists() or target.read_text() != text:
                stale.append(lang)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text)
    if stale:
        sys.exit(f'the strings of {stale} are not the ones of the word list')
    print(f'{len(packs)} languages, {len(names)} words')


main(sys.argv[1:])
