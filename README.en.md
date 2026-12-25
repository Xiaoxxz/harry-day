![harry day](docs/cover.png)

# harry day

A corgi, ten minutes and a little English. Built for Chinese-speaking learners on Windows and Android. The interface and vocabulary glosses are in Chinese.

- **Red, yellow, green.** Accumulate 10, 20 or 40 minutes across short sessions. Start with a few words, add dictation, then speak about a scene.
- **Your material.** Import your own vocabulary lists or extract words and sentences from worksheets, PDFs and screenshots. Review OCR results before saving. For PDF and image imports, practice uses offline dictionary entries, study glosses or your corrections. Open 浏览词表 → 待核对 to search the original text, confirm selected entries or edit one at a time. OCR can still mistake one English word for another. Check that the meaning fits the context.
- **Story dictation.** Pick up to 20 pages from a PDF storybook, check the English lines and work through them in reading order, five at a time. Your position and selected text can sync while the PDF stays on your device.
- **Practice estimates.** The calendar shows rough listening, speaking, reading and writing estimates from 28 days of first attempts, practice volume and time. Only spoken picture descriptions count toward the speaking estimate. Feedback uses the key points in the submitted transcript and does not assess pronunciation. First-try success without hints earns a separate practice point. Points never convert to IELTS bands.
- **Your scenes.** Explore illustrated rooms, practise a role or ask GPT for an original scene. Send [the skill](skills/harry-scene/SKILL.md) and a theme, save the resulting JSON, and import it under 场景. Try [Snow in the Courtyard](examples/palace-snow.json).
- **Local progress.** Optional private Wi-Fi pairing and JSON backups. Speech recognition and voice synthesis may use the system provider's online services. Practice estimates are informal, not official IELTS scores.

## Dictionary and corrections

Offline lookup includes [Open English Wordnet 2026+](https://en-word.net/downloads), [Chinese Open Wordnet 1.1](https://github.com/bond-lab/cow/releases/tag/v1.1) and ECDICT. The dictionary groups meanings, synonyms and available examples. Pronunciations include regional variants when provided. The Oxford core-word label comes from ECDICT. See [data credits and licenses](www/data/wordnet/NOTICE.txt).

Tap an underlined word or a crossed-out answer to compare meanings without leaving dictation. Open 单词 → 词典 to import licensed, unencrypted MDX 2.x text dictionaries (raw or zlib), TSV, TXT, CSV or JSON. The text format accepts a row such as `receptionist` followed by a tab and a definition. Imported dictionaries and error context stay on the device. Text uploads have a 32 MB limit per file. MDD media, LZO blocks and protected dictionaries are unsupported. English speech uses local voices by default. A preferred accent may use an online voice.

## Run on Windows

Use Python 3.11–3.12, Node.js 22+ and Microsoft Edge. From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm install --omit=dev
.\.venv\Scripts\pythonw.exe -X utf8 pc\serve.py
```

For tests, install dev dependencies with npm install, set PYTHON to the venv interpreter and run npm test. BROWSER may point to a Chromium executable.

For Android, open android/ in Android Studio with JDK 17, SDK 35 and Gradle 8.11.1. Build a debug APK or sign your own release. Keep signing keys private.

The desktop page listens on loopback port 8778. If you enable pairing, use only a trusted private network and restrict TCP 18778 to your local subnet. A QR invitation expires in five minutes. Treat it as a password. Both devices must be running the community edition. Do not share the data folder.

[中文说明](README.md) · [MIT](LICENSE) · [Third-party notices](NOTICE.md)
