"""What each manifest.json says about its program, and three things run_map.py and letters.py measured."""

MACHINE = {"machine": "svga_s3"}
CONF = {"cpu_cycles": "20000", "startup_verbosity": "quiet", "nosound": "on"}


def start(command, country, keyboard, **conf):
    return {"command": command, "dosCountry": country, "keyboard": keyboard, **MACHINE, "conf": {**CONF, **conf}}


FACTS = {
    "sccv": {
        "id": "sccv", "version": 1, "name": "S.C.C.V.", "maker": "Wilson, Everton, Luiz and Oswaldo, published by Luiz Carlin", "year": 1994,
        "yearProof": "README.md of its repo: \"originalmente em CA-Clipper Summer '87 / DOS (1994)\". 34 of its source files carry a date in 1994 at the top, such as 20/05/94 in CVMTCLI.PRG",
        "country": "BR", "language": "pt", "licence": "GPL-3.0", "source": "https://github.com/lcarlin/SCCV/tree/7f1c3b4315c5f87582260874bcd546c6d806df31/legacy",
        "mayShare": True, "mayHost": True, "mayFilm": True, "start": start("set CLIPPER=F40;SCCV.EXE", 55, "po 860"), "typing": "scan_code",
        "originalSha": "ec64d0f1e1ba6b332beb5b2d8911f1acd0fbd76d96161d57d98cf3a93f78be09",
    },
    "alankar": {
        "id": "alankar", "version": 1, "name": "Alankar Travels", "maker": "T.N.C. Venkata Rangan", "year": 1995,
        "yearProof": "MAIN.PRG line 108 in its repo, shown when the program ends: \"(c) 1995, T.N.C.Venkata Rangan.\"",
        "country": "IN", "language": "en", "licence": "MIT", "source": "https://github.com/venkatarangan/alankar/tree/57929a57a8bfb776d28bad8cfb59bacf8a81f981",
        "mayShare": True, "mayHost": True, "mayFilm": True, "start": start("set CLIPPER=F40;ALANKAR.EXE", 91, "us 437"), "typing": "scan_code",
        "originalSha": "4918f3ec0a09d59264cadc084a0ebb14a5e17ea0e7be9fe6816448acc4d503c4",
    },
    "camera3": {
        "id": "camera3", "version": 1, "name": "Camera 3", "maker": "Marcelo Lv Cabral", "year": 1992, "yearProof": "the top of its own first screen: \"Vers\u00e3o 1.1 1992\"",
        "country": "BR", "language": "pt", "licence": "MIT", "source": "https://github.com/lvcabral/CAMERA3/tree/5a2e2a90075f7f7306ff1819395f8650e31be0c8",
        "mayShare": True, "mayHost": True, "mayFilm": True, "start": start("set CLIPPER=F40;CAM3.EXE", 55, "po 860"), "typing": "scan_code",
        "originalSha": "29f1b5e56312046a54eaa18cef778dc76988d684bd07e8452e887dad1f1b60f5",
    },
    "dhpos": {
        "id": "dhpos", "version": 1, "name": "DH Cash Register", "maker": "Dale Harris", "year": 2001,
        "yearProof": "https://keyhut.com/why.htm: version 1.0, June 2001. Our copy is the later version 7.1J of 2011, as its own first screen says",
        "country": "US", "language": "en", "licence": "free, may not be sold (PERMISSION.md)", "source": "http://keyhut.com/pos.zip",
        "mayShare": True, "mayHost": True, "mayFilm": True, "start": start("POS.EXE", 1, "us 437"), "typing": "scan_code",
        "originalSha": "acc44ffdf9edcff6dff0c0efa1d8970081f026dda749f6ca036be3a9209c5a4a",
    },
    "fluxo": {
        "id": "fluxo", "version": 1, "name": "Fluxo de Caixa", "maker": "Joacir, with parts by Laercio and Lurdinha", "year": 1999,
        "yearProof": "README.md of its repo: \"em meados de 1999\". Its source files carry the dates 02/03/99 (ABRE.PRG), 04/03/99 (CADHIS.PRG) and 16/03/99 (FTECLAF2.PRG). The .EXE itself has no date",
        "country": "BR", "language": "pt", "licence": "Apache-2.0", "source": "https://github.com/joacir/fluxo-caixa-clipper/tree/9d8bb98616cae70bcfe52441fdb9ce927132cf17",
        "mayShare": True, "mayHost": True, "mayFilm": True, "start": start("set CLIPPER=F40;FCAIXA.EXE", 55, "br 850"), "typing": "scan_code",
        "originalSha": "07a3b0aa1402a7fb5cdd2d10a1331f7f3dcc4ebab810e431a62dbc31fdd5de24",
    },
}

# The folders that a program makes by itself, one level deep. The machine is to carry these and refuse every other one.
# The cash register makes FORKED with its first sale (docs/spikes/eac.md). None of our recorded runs of the other four has one.
BOOK_FOLDERS = {"sccv": [], "alankar": [], "camera3": [], "dhpos": ["FORKED"], "fluxo": []}

_EXTRA = "\u00c7\u00fc\u00e9\u00e2\u00e3\u00e0\u00c1\u00e7\u00ea\u00ca\u00e8\u00cd\u00d4\u00ec\u00c3\u00c2\u00c9\u00c0\u00c8\u00f4\u00f5\u00f2\u00da\u00f9\u00cc\u00d5\u00dc\u00a2\u00a3\u00d9\u00d3\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00d2\u00bd\u00bc\u00a1\u00ab\u00bb"
_ASCII = "".join(map(chr, range(32, 127)))
_WEST = "\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00bd\u00bc\u00a1\u00ab\u00bb"
_CAPITALS_850 = "\u00c1\u00c0\u00c2\u00c3\u00c4\u00c5\u00c9\u00c8\u00ca\u00cb\u00cd\u00cc\u00ce\u00cf\u00d3\u00d2\u00d4\u00d5\u00d6\u00da\u00d9\u00db\u00dc\u00c7\u00d1\u00dd\u00a3\u00aa\u00ba\u00bf\u00bd\u00bc\u00a1\u00ab\u00bb"
# Letters that went through the key, the screen and the file unchanged (letters.py). Drawing marks passed too and are left out.
PROVEN = {
    "sccv": "".join(c for c in _ASCII + _EXTRA if c.upper() == c),  # it turns a to z into capitals, and leaves small letters with accents small
    "alankar": _ASCII + _WEST,
    "camera3": "".join(c for c in _ASCII + _EXTRA if c not in "'^`~"),  # it keeps these four back and puts them on the next letter
    "dhpos": _ASCII + _WEST,
    "fluxo": "".join(c for c in _ASCII if c.upper() == c) + _CAPITALS_850,  # like S.C.C.V. All 197 other bytes passed
}
TITLE_COLUMN = {"sccv": 25, "alankar": 60, "camera3": 27, "dhpos": 1, "fluxo": 51}
PRINTS = {
    "sccv": "eeb6d9bf836b2255437ea270556c378d89d400a2d3e830644a8bac717a0a5b2e",
    "alankar": "53dc03051068a211fbd63514ea02979538362f6abd65a587deebc1e008262980",
    "camera3": "98120dc7b3927341b50da6b5f67131d17f1843abebba137cedecb07eb2cdabbc",
    "dhpos": "5bc99677580542661be6a9d214a73e2a4484ce91cc7b65894543673994baf490",
    "fluxo": "fa6586854358878b0a6a234430e75c51e35f580766875b1877dac666a74e1152",
}
