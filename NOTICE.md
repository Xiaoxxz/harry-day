# Third-party notices

- www/data/dict.tsv, www/data/meanings.bin and www/data/phrases.bin are derived from [ECDICT](https://github.com/skywind3000/ECDICT). [MIT license](LICENSE-ECDICT). Rebuild with python tools/build_dict.py ecdict.csv and python tools/build_meanings.py ecdict.csv. Generate the optional offline phrase index with python tools/build_phrases.py ecdict.csv after building dict.tsv. The hand-written study glosses in www/data/study.tsv are separate from ECDICT.
- [PDF.js](https://github.com/mozilla/pdf.js) includes [Apache 2.0](www/lib/LICENSE-pdfjs), [CMaps](www/lib/cmaps/LICENSE), and font licenses in [standard_fonts](www/lib/standard_fonts).
- [fflate](https://github.com/101arrowz/fflate) is distributed under [MIT](www/lib/LICENSE-fflate).
- Third-party libraries installed by npm, pip and Gradle retain their licenses. Reading references are included with each entry in www/readings.js. The original illustrations, exercises and generated mascot are independent of any show or exam provider. No screen captures, scripts, third-party logos, course books or personal study records are included.

## Bundled dictionaries

- [Open English Wordnet 2026+](https://en-word.net/downloads) by the Open English Wordnet team, CC BY 4.0, derived from [Princeton WordNet](https://wordnet.princeton.edu/). The original sense ordering also uses matching tag counts from the [Princeton WordNet 3.0 index](https://github.com/nltk/nltk_data/tree/gh-pages/packages/corpora).
- [Chinese Open Wordnet 1.1](https://github.com/bond-lab/cow/releases/tag/v1.1) by Shan Wang, Francis Bond and contributors, distributed under its WordNet-style license. Only senses with a shared interlingual identifier are paired.
- [ECDICT](https://github.com/skywind3000/ECDICT) provides extra Chinese glosses and its Oxford core vocabulary flag. Oxford dictionary content is not bundled.
- The data in `www/data/wordnet/` has been normalized, grouped, selected and compressed for offline lookup. [Attributions, copyright and license texts](www/data/wordnet/NOTICE.txt) are included in the app. Running `python tools/build_wordnet.py` prints source URLs and filenames. Save those sources in a separate directory and pass that directory as the script's argument to rebuild.
