"""由 ECDICT 的 ecdict.csv（https://github.com/skywind3000/ECDICT，MIT）生成 www/data/dict.tsv。
用法：python build_dict.py ecdict.csv [输出文件]
每行：词 音标 中文 标签 词频排名 原形；标签 z中考 g高考 4四级 6六级 k考研 t托福 r GRE i雅思"""
import csv, os, sys
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'www', 'data', 'dict.tsv')
TAG = dict(zk='z', gk='g', cet4='4', cet6='6', ky='k', toefl='t', gre='r', ielts='i')
rows = {}
for x in csv.DictReader(open(sys.argv[1], encoding='utf8', newline='')):
    w, bnc, frq = x['word'], int(x['bnc'] or 0), int(x['frq'] or 0)
    if not (x['tag'] or bnc or frq) or not x['translation'] or not w[0].isalpha():
        continue
    k = w.lower()
    if k in rows and w != k:                    # 专名与普通词同形时留普通词
        continue
    lemma = ''.join(p[2:].lower() for p in x['exchange'].split('/') if p.startswith('0:'))
    zh = '；'.join(s.strip() for s in x['translation'].replace('\\n', '\n').split('\n') if s.strip() and not s.startswith('[网络]'))[:120]
    ph = x['phonetic']
    for a, b in (('ә', 'ə'), ("'", 'ˈ'), ('.', 'ˌ'), (':', 'ː'), ('ɒː', 'ɔː')):
        ph = ph.replace(a, b)
    rank = min([r for r in (bnc, frq) if r] or [0])
    rows[k] = '\t'.join([k, ph, zh.replace('\t', ' '), ''.join(TAG[t] for t in x['tag'].split()), str(rank or ''), lemma])
with open(out, 'w', encoding='utf8', newline='\n') as f:
    f.write('\n'.join(rows[k] for k in sorted(rows, key=lambda s: s.encode('utf8'))) + '\n')
print(len(rows), '条')
