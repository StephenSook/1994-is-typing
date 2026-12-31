"""Pack the shipped Spleen 8x16 BDF as little-endian code point, then 16 rows."""
import gzip
import re
from pathlib import Path

here = Path(__file__).resolve().parent
font = here.parents[1] / "apps/web/src/look/fonts/spleen/spleen-8x16.bdf.gz"
with gzip.open(font, "rt") as source:
    glyphs = re.findall(r"ENCODING (\d+)\n.*?BBX 8 16 0 -4\nBITMAP\n((?:[0-9a-fA-F]{2}\n){16})ENDCHAR", source.read(), re.S)
assert len(glyphs) == 1018
packed = b"".join(int(code).to_bytes(4, "little") + bytes.fromhex(rows) for code, rows in glyphs)
(here / "spleen.dat").write_bytes(packed)
