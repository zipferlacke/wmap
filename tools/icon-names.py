"""Alle Symbolnamen der Schrift „Material Symbols“ → appdata/icons.json (für die Suche in js/ui/icon-picker.js).

    pip install fonttools brotli && python3 tools/icon-names.py      nach einem Wechsel der Schriftdatei
"""
import json
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
font = TTFont(root / 'libs/wuefl-libs/css/fonts/google-icons-rounded.woff2')
char = {g: chr(c) for c, g in font.getBestCmap().items()}
names = set()
for lookup in font['GSUB'].table.LookupList.Lookup:
    for sub in lookup.SubTable:
        sub = getattr(sub, 'ExtSubTable', sub)
        for first, ligs in getattr(sub, 'ligatures', {}).items():
            for lig in ligs:
                name = ''.join(char.get(g, '?') for g in [first, *lig.Component])
                if '?' not in name and len(name) > 1:
                    names.add(name)
out = root / 'appdata/icons.json'
out.write_text(json.dumps(sorted(names), separators=(',', ':')) + '\n')
print(len(names), 'Symbole,', out.stat().st_size, 'Bytes')
