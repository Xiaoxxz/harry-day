"""从 GitHub skywind3000/ECDICT 的 ecdict.csv（MIT）生成按需读取的英英释义和词形。"""
import csv
import gzip
import sys
from pathlib import Path

data = Path(__file__).resolve().parents[1] / 'www' / 'data'
words = {line.split('\t', 1)[0] for line in (data / 'dict.tsv').read_text('utf8').splitlines()}
labels = {'p':'过去式', 'd':'过去分词', 'i':'现在分词', '3':'第三人称', 'r':'比较级', 't':'最高级', 's':'复数'}
rows = {}
with open(sys.argv[1], encoding='utf8', newline='') as source:
    for row in csv.DictReader(source):
        word = row['word'].lower()
        if word not in words or (word in rows and row['word'] != word):
            continue
        forms = {}
        for pair in row['exchange'].split('/'):
            tag, _, value = pair.partition(':')
            if tag in labels and value:
                forms.setdefault(value, []).append(labels[tag])
        morphology = ' · '.join('/'.join(tags) + ' ' + x for x, tags in forms.items())
        english = row['definition'].replace('\\n', '\n').splitlines()
        chinese = row['translation'].replace('\\n', '\n').splitlines()
        full = '；'.join(t.strip() for t in chinese if t and not t.startswith('[网络]'))
        cells = [word, '  |  '.join(english)[:1800], morphology, full if len(full)>120 else '']
        rows[word] = '\t'.join(s.replace('\t', ' ').replace('\n', ' ') for s in cells).rstrip()
if len(rows)<len(words)*0.95:
    raise ValueError('ECDICT source incomplete')
out = '\n'.join(rows[k] for k in sorted(rows) if '\t' in rows[k])+'\n'
(data/'meanings.bin').write_bytes(gzip.compress(out.encode('utf8'), compresslevel=9, mtime=0))
print(out.count('\n'), 'entries with extra definitions or forms')
