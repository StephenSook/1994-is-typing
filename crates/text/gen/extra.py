"""Named variants checked byte for byte against public DOSBox Staging 0.83.1
resources. dosbox_reference.py reads the original files for the outside list.
Confidence applies to these versions only. A program's own font still needs a test.
"""

# Verified against Mac iconv CP864 and DOSBox mapping-unicode.org/CP_864.TXT.
# Both use the Arabic percent sign even in the low half.
LOW = {("cp864", 0x25): "\u066a", ("cp864-dosbox", 0x25): "\u066a"}


def from_437(changes):
    row = list(bytes(range(128, 256)).decode("cp437"))
    for byte, letter in changes.items():
        row[byte - 128] = letter
    return row


# Verified against mapping/MAIN.TXT, page 667. Page 991 has a different currency sign.
MAZOVIA = from_437({
    0x86: "ą", 0x8D: "ć", 0x8F: "Ą", 0x90: "Ę", 0x91: "ę", 0x92: "ł",
    0x95: "Ć", 0x98: "Ś", 0x9C: "Ł", 0x9E: "ś", 0xA0: "Ź", 0xA1: "Ż",
    0xA3: "Ó", 0xA4: "ń", 0xA5: "Ń", 0xA6: "ź", 0xA7: "ż",
})

# Verified against mapping/MAIN.TXT, page 867 (also 895). Number 867 is ambiguous.
KAMENICKY = from_437({
    0x80: "Č", 0x83: "ď", 0x85: "Ď", 0x86: "Ť", 0x87: "č", 0x88: "ě",
    0x89: "Ě", 0x8A: "Ĺ", 0x8B: "Í", 0x8C: "ľ", 0x8D: "ĺ", 0x8F: "Á",
    0x91: "ž", 0x92: "Ž", 0x95: "Ó", 0x96: "ů", 0x97: "Ú", 0x98: "ý",
    0x9B: "Š", 0x9C: "Ľ", 0x9D: "Ý", 0x9E: "Ř", 0x9F: "ť", 0xA4: "ň",
    0xA5: "Ň", 0xA6: "Ů", 0xA7: "Ô", 0xA8: "š", 0xA9: "ř", 0xAA: "ŕ",
    0xAB: "Ŕ", 0xAD: "§",
})

# Verified against mapping/MAIN.TXT, page 3845.
CWI_2 = from_437({
    0x8D: "Í", 0x8F: "Á", 0x93: "ő", 0x95: "Ó",
    0x96: "ű", 0x97: "Ú", 0x98: "Ű", 0xA7: "Ő",
})

# Verified against mapping-wikipedia.org/CP_3021.TXT. Cyrillic occupies 0x80-0xbf.
MIK = from_437({
    0xC6: "╣", 0xC7: "║", 0xCF: "┐", 0xD0: "░", 0xD1: "▒", 0xD2: "▓",
    0xD3: "│", 0xD4: "┤", 0xD5: "№", 0xD6: "§", 0xD7: "╗", 0xD8: "╝",
})
MIK[:64] = [chr(c) for c in range(0x410, 0x450)]


def dosbox_arabic():
    # Verified against mapping/MAIN.TXT, page 864. This version fills five
    # gaps and uses isolated shadda. Keep standard cp864 available separately.
    changes = {0x9B: 0xFEF9, 0x9C: 0xFEFA, 0x9F: 0xFE73, 0xA6: 0xFE87, 0xA7: 0xFE88, 0xF1: 0xFE7C}
    row = [chr(changes[b]) if b in changes else bytes([b]).decode("cp864") for b in range(128, 255)]
    return row + [None]


TABLES = [
    ("mazovia", MAZOVIA),
    ("kamenicky", KAMENICKY),
    ("cwi-2", CWI_2),
    ("mik", MIK),
    ("cp864-dosbox", dosbox_arabic()),
]
