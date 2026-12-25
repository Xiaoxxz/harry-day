"""Build the offline phrase list from the MIT-licensed ECDICT CSV.

Run after build_dict.py. No book, OCR or user dictionary data is used.
"""
import csv
import gzip
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'www' / 'data'


def build(source):
    words = {r.split('\t', 1)[0] for r in (DATA / 'dict.tsv').read_text('utf-8').splitlines()}
    phrase = re.compile(r"[a-z]+(?:[ -][a-z]+){1,4}")
    rows = {}
    with Path(source).open(encoding='utf-8-sig', newline='') as f:
        for record in csv.DictReader(f):
            w = record['word']
            if w in words or len(w) > 48 or not phrase.fullmatch(w):
                continue
            if not all(token in words for token in re.split('[ -]', w)):
                continue
            # Keep general bilingual glosses. Avoid scraped web definitions and specialist abbreviations.
            senses = []
            for part in record['translation'].replace('\\n', '\n').splitlines():
                zh = ' '.join(part.split())
                if (not zh or zh.startswith('[') or len(zh) > 100 or
                        not re.search(r'[\u3400-\u9fff]', zh) or 'http' in zh):
                    continue
                senses.append(zh)
            if senses:
                rows[w] = '；'.join(senses[:2])
    if len(rows) < 30000:
        raise ValueError('Check the input ECDICT file and data/dict.tsv')
    text = ''.join(f'{w}\t{rows[w]}\n' for w in sorted(rows))
    (DATA / 'phrases.bin').write_bytes(gzip.compress(text.encode('utf-8'), mtime=0))
    print(len(rows), 'phrases')


if __name__ == '__main__':
    build(sys.argv[1])
