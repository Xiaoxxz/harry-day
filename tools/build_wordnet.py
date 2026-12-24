"""Build the bundled offline dictionary. Pass a directory containing the sources below.

Source files are fetched only by the person rebuilding this dataset. Runtime
lookups require no external requests. See www/data/wordnet/NOTICE.txt.
"""
from collections import defaultdict
from pathlib import Path
import csv
import gzip
import json
import re
import sys
import tarfile
import zipfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'www' / 'data' / 'wordnet'
SOURCES = {
    'oewn-plus.xml.gz': 'https://en-word.net/static/english-wordnet-2026-plus.xml.gz',
    'cow-1.1.tar.xz': 'https://github.com/bond-lab/cow/releases/download/v1.1/cow-1.1.tar.xz',
    'pwn30.zip': 'https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip',
    'ecdict.csv': 'https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv',
    'OEWN-LICENSE.md': 'https://raw.githubusercontent.com/globalwordnet/english-wordnet/main/LICENSE.md',
    'WNDB_License.txt': 'https://raw.githubusercontent.com/globalwordnet/english-wordnet/main/WNDB_License.txt',
}


def clean(w):
    return ' '.join(w.replace('’', "'").replace('‘', "'").lower().split())


def bucket(w):
    # Keep one small block in memory per recently consulted group of headwords.
    n = 0
    for ch in w:
        n = (n * 31 + ord(ch)) % 64
    return n


def unique(items):
    return list(dict.fromkeys(x for x in items if x))


def lexicon(stream, version):
    for _, node in ET.iterparse(stream):
        if node.tag in ('LexicalEntry', 'Synset'):
            yield node
            node.clear()
        elif node.tag == 'Lexicon' and node.get('version') != version:
            raise ValueError('Unexpected dictionary edition')


def chinese(src):
    # COW and OEWN offsets differ. Only an explicit shared concept id can link senses.
    lemmas = defaultdict(list)
    result = {}
    with tarfile.open(src / 'cow-1.1.tar.xz') as archive:
        license_text = archive.extractfile('cow/LICENSE').read().decode('utf-8')
        for node in lexicon(archive.extractfile('cow/cow-1.1.xml'), '1.1'):
            if node.tag == 'LexicalEntry':
                name = node.find('Lemma').get('writtenForm')
                for s in node.findall('Sense'):
                    if float(s.get('confidenceScore', '1')) >= 0.8:
                        lemmas[s.get('synset')].append(name)
            else:
                ili = node.get('ili', '')
                if not re.fullmatch('i[0-9]+', ili):
                    continue
                gloss = next((d.text for d in node.findall('Definition')
                              if d.get('language', 'cmn').startswith('cmn') and d.text), '')
                result[ili] = '、'.join(unique(lemmas[node.get('id')])[:3]) or gloss
    return result, license_text


def example_for(phrases, examples):
    for e in examples:
        text = ' ' + re.sub(r'[^\w\s-]', ' ', clean(e)) + ' '
        if any(' '+w+' ' in text for w in phrases):
            return e
    return ''


def usage(src):
    # Use only exactly matched sense keys. Counts order senses, never redefine them.
    counts = {}
    with zipfile.ZipFile(src/'pwn30.zip') as archive:
        license_text = archive.read('wordnet/LICENSE').decode('utf-8')
        for line in archive.read('wordnet/index.sense').decode('utf-8').splitlines():
            sense, _, _, n = line.split()
            if n != '0':
                counts['oewn-' + sense.replace('%', '__').replace(':', '.')] = int(n)
    return counts, license_text


def compile_entries(src, translations, frequencies):
    entries = {}
    by_id, forms, pronunciations, groups = {}, defaultdict(list), defaultdict(dict), {}
    with gzip.open(src / 'oewn-plus.xml.gz') as stream:
        for node in lexicon(stream, '2026'):
            if node.tag == 'LexicalEntry':
                lemma = node.find('Lemma')
                name = lemma.get('writtenForm')
                w = clean(name)
                by_id[node.get('id')] = name
                for p in lemma.findall('Pronunciation'):
                    dialect = p.get('variety', 'ipa')
                    if dialect in ('GB', 'US', 'ipa') and p.text:
                        variants = pronunciations[w].setdefault(dialect, [])
                        if p.text not in variants:
                            variants.append(p.text)
                forms[w].extend(clean(f.get('writtenForm')) for f in node.findall('Form'))
                # Common words precede proper names with the same spelling.
                for s in node.findall('Sense'):
                    weight = (name != w, -frequencies.get(s.get('id'), 0))
                    entries.setdefault(w, []).append((weight, s.get('synset')))
            else:
                gloss = node.findtext('Definition')
                if not gloss:
                    continue
                synonyms = [by_id[i] for i in node.get('members', '').split() if i in by_id]
                examples = [x.text for x in node.findall('Example') if x.text and not x.attrib]
                groups[node.get('id')] = (node.get('partOfSpeech'), gloss,
                                          translations.get(node.get('ili'), ''), synonyms, examples)

    blocks = [{} for _ in range(64)]
    counts = dict(headwords=0, senses=0, translated=0, examples=0, pronunciation=0, bilingual=0)
    for w, ids in entries.items():
        phrases = {w, *forms[w]}
        if w.isalpha():
            phrases.update((w+'s', w+'es', w+'ed', w+'ing', w+'d'))
            if w.endswith('e'):
                phrases.add(w[:-1]+'ing')
            if w.endswith('y'):
                phrases.add(w[:-1]+'ies')
        senses = []
        for sid in unique(x[1] for x in sorted(ids, key=lambda x: x[0])):
            pos, definition, zh, other, examples = groups[sid]
            synonyms = unique(a for a in other if clean(a) != w)[:4]
            example = example_for(phrases, examples)
            item = [pos, definition, zh, synonyms, example]
            while not item[-1]:
                item.pop()
            senses.append(item)
            counts['translated'] += bool(zh)
            counts['examples'] += bool(example)
        if not senses:
            continue
        entry = {'s': senses}
        if pronunciations.get(w):
            entry['p'] = pronunciations[w]
            counts['pronunciation'] += 1
        blocks[bucket(w)][w] = entry
        counts['headwords'] += 1
        counts['senses'] += len(senses)
    for word, variants in forms.items():
        for variant in variants:
            if word in blocks[bucket(word)]:
                blocks[bucket(variant)].setdefault(variant, {'base': word})

    # Keep the original bilingual lookup and add translations for words outside
    # its exam/frequency subset. The Oxford flag is from ECDICT, not OUP text.
    existing = {line.split('\t', 1)[0] for line in (ROOT/'www/data/dict.tsv').read_text('utf8').splitlines()}
    with (src/'ecdict.csv').open(encoding='utf-8', newline='') as fp:
        for row in csv.DictReader(fp):
            w = clean(row['word'])
            item = blocks[bucket(w)].get(w)
            if not item or 'base' in item:
                continue
            if row['oxford'] == '1':
                item['core'] = True
            if w not in existing and ('z' not in item or w == row['word']):
                parts = row['translation'].replace('\\n', '\n').splitlines()
                zh = '；'.join(t.strip() for t in parts if t and not t.startswith('[网络]'))
                if zh:
                    item['z'] = zh[:450]
    counts['bilingual'] = sum(bool(v.get('z') or w in existing or any(len(s)>2 and s[2] for s in v['s']))
                              for b in blocks for w, v in b.items() if 's' in v)
    return blocks, counts


def main(src):
    translations, cow_license = chinese(src)
    frequencies, pwn_license = usage(src)
    blocks, counts = compile_entries(src, translations, frequencies)
    if counts['headwords'] < 140000 or counts['translated'] < 30000:
        raise ValueError(f'Incomplete source data: {counts}')
    OUT.mkdir(exist_ok=True)
    for i, block in enumerate(blocks):
        data = json.dumps(block, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
        with (OUT/f'{i:02}.bin').open('wb') as out:
            with gzip.GzipFile(filename='', fileobj=out, mode='wb', mtime=0) as compressed:
                compressed.write(data)
    (OUT/'catalog.json').write_bytes((json.dumps(counts, indent=2)+'\n').encode())
    intro = """harry day offline dictionary
Open English Wordnet 2026+ by the Open English Wordnet team, CC BY 4.0.
https://en-word.net/downloads
Based on Princeton WordNet. This work incorporates elements of the
Princeton University WordNet database. https://wordnet.princeton.edu/
Chinese Open Wordnet 1.1 by Wang, Bond and contributors.
https://github.com/bond-lab/cow/releases/tag/v1.1
ECDICT by skywind3000. https://github.com/skywind3000/ECDICT
Original data has been indexed by normalized headword, grouped by sense,
abridged for display and aligned via shared interlingual identifiers.
Chinese translations and core-word flags are supplements, not OUP definitions.
"""
    parts = [intro, (src/'WNDB_License.txt').read_text('utf8'), (src/'OEWN-LICENSE.md').read_text('utf8'),
             pwn_license, cow_license, (ROOT/'LICENSE-ECDICT').read_text('utf8')]
    text = '\n\n'.join('\n'.join(line.rstrip() for line in p.strip().splitlines()) for p in parts)
    (OUT/'NOTICE.txt').write_bytes((text+'\n').encode('utf-8'))
    print(counts)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print('Usage: python build_wordnet.py SOURCE_DIRECTORY')
        for name, url in SOURCES.items():
            print(name, url)
        raise SystemExit(2)
    main(Path(sys.argv[1]))
