/* 单词书与题目的解析：文件 → 词条 / 正文 / 句子。不碰界面和进度。电脑版与手机版共用。
   依赖：全局 pdfjsLib、fflate；文字识别由 Parse.ocr 注入（canvas → [[x0,y0,x1,y1,文字]]）。 */
(function (root) {
'use strict';
const C = '\\u3400-\\u9fff', hasZh = s => /[\u3400-\u9fff]/.test(s), hasEn = s => /[A-Za-z]{2}/.test(s);
const IMG = /\.(png|jpe?g|bmp|webp)$/i;
const dict = new Map(); let ranks = null;

function loadDict(text) {
  for (const ln of text.split('\n')) {
    const a = ln.split('\t'); if (a.length < 6) continue;
    dict.set(a[0], { w: a[0], p: a[1].replace(/\^/g,'ɡ'), zh: a[2], tag: a[3], rank: +a[4] || 99999, lemma: a[5] });
  }
  // 两个字母以内的词条多是缩写，只放真正的小词，免得把长词切碎
  const small = new Set('a i am an as at be by do go he if in is it me my no of on or so to up us we'.split(' '));
  ranks = new Map();
  for (const d of dict.values()) if (d.rank < 60000 && /^[a-z]+$/.test(d.w) && (d.w.length > 2 || small.has(d.w))) ranks.set(d.w, d.rank);
}
const look = w => dict.get(String(w).toLowerCase());

/* ---------- 识别结果里粘连的英文按词频切开 ---------- */
// 词典只列原形，复数按原形降一档算
const rankOf = w => { const r = ranks.get(w); if (r !== undefined || w.length < 5 || !w.endsWith('s')) return r; const b = ranks.get(w.slice(0, -1)) ?? (w.endsWith('ies') ? ranks.get(w.slice(0,-3)+'y') : undefined); return b === undefined ? b : b * 2 + 200; };
function unglue(tok) {
  const low = tok.toLowerCase(), n = low.length;
  if (n < 5 || dict.has(low)) return tok;
  // 规则变形（词典未单列的复数、过去式）不切
  if ((/s$/.test(low) && dict.has(low.slice(0, -1))) || (/ed$/.test(low) && (dict.has(low.slice(0, -1)) || dict.has(low.slice(0, -2)))) || (/ing$/.test(low) && (dict.has(low.slice(0, -3)) || dict.has(low.slice(0, -3) + 'e')))) return tok;
  const best = [0], back = [0];
  for (let i = 1; i <= n; i++) {
    best[i] = 1e9;
    for (let j = Math.max(0, i - 18); j < i; j++) {
      const r = rankOf(low.slice(j, i));
      const c = best[j] + (r !== undefined ? Math.log((r + 30) * 12) : 14 + 4 * (i - j));
      if (c < best[i]) { best[i] = c; back[i] = j; }
    }
  }
  const cut = []; for (let i = n; i > 0; i = back[i]) cut.unshift(tok.slice(back[i], i));
  const known = cut.reduce((s, p) => s + (rankOf(p.toLowerCase()) !== undefined ? p.length : 0), 0);
  return known >= 0.8 * n ? cut.join(' ') : tok;
}
const unglueText = s => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([,;:.!?])(?=[A-Za-z])/g, '$1 ')
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-zA-Z]{3,})/g, '$1 $2').replace(/[A-Za-z]{5,}/g, unglue);

/* ---------- 一行文字 → 词条 ---------- */
const P = '(?:vt|vi|adj|adv|prep|conj|pron|num|int|aux|phr|abbr|ad|n|v|a)';
const POS_END = new RegExp('(?:(?:(?<=\\s)|^)' + P + '\\.?\\s*[&/,;、]\\s*)*(?:(?<=[\\s&/,;])|^)(?:' + P + '\\.|adj|adv|vt|vi|prep|conj|pron)\\s*$', 'i');
const POS_ONLY = new RegExp('^[\\s&/,;.]*(?:' + P + '\\.?[\\s&/,;]*)+$', 'i');
const PHON = new RegExp('\\[[^\\]' + C + ']{1,40}\\]|/[^/' + C + ']*[əɪʊʌɔæɑɒɜθðʃʒŋːˈˌ][^/' + C + ']*/');
const HEAD = new Set(['english', 'word', 'words', 'word list', 'wordlist', 'vocabulary', 'chinese', 'meaning', 'tips', 'topsage.com']);

// 在拆词前排除网址、出版信息及目录。旧词书也用同一组规则，原始数据保留。
const WEB = /(?:\b(?:https?|www)\s*[:.]|[a-z0-9-]\s*\.\s*(?:com|org|net|cn|edu|gov|html?|pdf)\b|[\w.-]+@[\w.-]+\.[a-z]+|forum[-\d]+|topsage)/i;
const META = /(?:出版社|出版有限公司|编著|附赠光盘|更新版|第\s*\d+\s*版|下载地址|版权所有|大家论坛|^\s*(?:tips?\s*[:：]|isbn\b|copyright\b)|\b(?:university|machine|publishing|academic)\s+press\b|[.·…]{5,})/i;
const SHORT = /^(?:uk|us|it|tv|cd|pc|id|cv|hr|pr|ad|pm|am|ai|eu|un|ok|hi|go|up|no|so|we|me|my|or|do|at|be|to|on|in|by|an|of|as|he|is|if|ox|ma|ba|dr|mr|ms|ex|vs)$/i;
// 书前编目常把作者、主题和分类号标成 II. ①…②… III. ①… IV. H…。
// 编号本身可能命中词典。先看版面和编目特征，再做英汉配对。
const CATALOG = /图书在版编目|中国版本图书馆|C[I1l]P[)）]?数据(?:核字)?|标准书号|ISBN(?:-1[03])?[-:：]?\d{3}|印张[·•]?\d+千字/i;
const INDEX_ROW = /(?:[②-⑳][\u3400-\u9fff]{1,5}[.。、．]*[Ⅰ-ⅫIVX]{1,5}[.。、．]*(?:[①-⑳]|$)|(?:^|[^A-Za-z])(?:Ⅳ|IV)[.．、:]?[A-Z]\d{2,})/i;
// 一整行的中英文署名，以及旧版本已经拆成词条的姓名。
const CREDIT_LINE = /(?:[\u3400-\u9fff]{1,4}[、，,]){2,}[A-Za-z][A-Za-z.'-]+[、，,][\u3400-\u9fff]|[\u3400-\u9fff][、，,][A-Za-z][A-Za-z.'-]+(?:[、，,][\u3400-\u9fff]{1,4}){2,}/;
const PERSON = /(?:男|女)子?名|人名|姓氏/;
function creditPair(e) {
  const zh=String(e.zh||'').replace(/\s+/g,'');
  if(!/^[\u3400-\u9fff]{1,4}(?:[、，,][\u3400-\u9fff]{1,4})+$/.test(zh)) return false;
  const meaning=look(e.w)?.zh||'';
  return PERSON.test(meaning) || (/^[A-Z][a-z]+$/.test(e.w) &&
    ![...zh].some(c=>hasZh(c) && meaning.includes(c)));
}
function scannedBook(b,list) {
  if(b.scan || /\.(?:pdf|png|jpe?g|bmp|webp)(?:\||$)/i.test(b.src||'')) return true;
  if(b.scan===false) return false;
  // 旧同步包没有文件名、来源标志，使用出版痕迹来识别。
  return list.some(e=>e.scan || /topsage|machine press/i.test(e.w) ||
    (!e.verified && (creditPair(e) && PERSON.test(look(e.w)?.zh||'') || publicationEntry(e.w,String(e.zh||''),false))));
}

// 扫描只提供候选拼写。可练习条目从本地词典重新构造，不继承识别出的释义、音标、近义词或例句。
const studyTerms = new Map(), phrases = new Map();
function loadGlosses(target, text) {
  target.clear();
  for(const line of text.split(/\r?\n/)) {
    const [w,zh]=line.split('\t');
    if(w && zh) target.set(w,zh);
  }
}
const loadStudyTerms = text => loadGlosses(studyTerms,text);
const loadPhrases = text => loadGlosses(phrases,text);
const normalizedTerm = w => String(w).trim().toLowerCase().replace(/\s+/g,' ');
const studyTerm = w => studyTerms.get(normalizedTerm(w));
const phraseGloss = w => phrases.get(normalizedTerm(w));
function studyEntry(e, scan=false) {
  if(e.verified) return e;
  scan=scan || !!e.scan;
  if(suspect(e,scan)) return null;
  if(!scan) return e;
  const w=e.w.trim(), exact=look(w), d=exact?.zh ? exact : baseWord(w);
  const zh=studyTerm(w)||phraseGloss(w)||d?.zh;
  if(!zh || !hasZh(zh)) return null;
  const p=exact?.p ? '/'+exact.p+'/' : '';
  return {w,zh,p,syn:'',s:'',scan:true};
}
const rejectLine = line => {
  const compact = line.replace(/\s+/g,'');
  return WEB.test(line) || META.test(line) || CREDIT_LINE.test(compact) || CATALOG.test(compact) || INDEX_ROW.test(compact);
};
function publicationPage(boxes) {
  const text = boxes.map(b=>b[4]).join('').replace(/\s+/g,'');
  const publisher = /出版社|出版有限公司|(?:MACHINE|UNIVERSITY|ACADEMIC)PRESS/i.test(text);
  const title = publisher && /编著|主编|附赠光盘|第\d+版|版权/.test(text);
  const imprint = CATALOG.test(text) && (publisher || /核字|责任编辑|图书在版编目|C[I1l]P[)）]?数据/i.test(text));
  if (!title && !imprint) return false;
  // 保留合并扫描时另一页的词条，交给逐行规则处理。
  return !boxes.some(b=>!rejectLine(b[4]) && /^[\s\d.、)）]*[A-Za-z]{2,}[^。！？\n]{0,42}[\u3400-\u9fff]/.test(b[4]));
}
function publicationEntry(w, meaning, scan) {
  const zh = meaning.replace(/\s+/g,'');
  if (CATALOG.test(zh) || INDEX_ROW.test(w) || INDEX_ROW.test(zh)) return true;
  if (scan && /[”」』]$/.test(zh) && /[，。！？]/.test(zh) && zh.length>=16) return true;
  // 单独的卷页编号、OCR 拆开的作者序号。旧词书可能没有 scan 标志。
  if (!/^[IVXivxⅠ-Ⅻⅰ-ⅻ.．\s]+$/.test(w)) return false;
  const marker = w.normalize('NFKC').replace(/[.．\s]/g,'').toUpperCase();
  if (!/^[IVX]{2,7}$/.test(marker)) return false;
  if (/[\u3400-\u9fff][.、．]?[②-⑳]/.test(zh) || /(?:[一—–-][\u3400-\u9fff]{1,8}){2}|自学参考资料/.test(zh)) return true;
  return scan && (!zh || zh === (look(w)?.zh || '').replace(/\s+/g,''));
}
function suspect(e, scan = false) {
  const w = String(e.w || '').trim(), meaning = String(e.zh || '');
  if (e.verified) return false;
  if (!w || rejectLine(w) || publicationEntry(w,meaning,scan) || META.test(meaning) || WEB.test(e.syn || '') ||
      /^(?:com|www|http[s]?|html?|e-?mail\s*:|telts|ielts|mp|ie|cn|org|net|pdf|tips?)$/i.test(w) ||
      /^(?:机(?:[经超].?汇?|.汇|避)?|注释|大家网|词汇|基础版|提高版|进阶版)$/.test(meaning) ||
      /[<>{}\[\]@_\\=]|[a-z]\d+[a-z]|\.[a-z]{3}/i.test(w)) return true;
  if (creditPair(e) && (scan || PERSON.test(look(w)?.zh||''))) return true;
  if (!scan) return false;
  if (PERSON.test(look(w)?.zh||'') && !studyTerm(w)) return true;
  if (studyTerm(w) || phraseGloss(w)) return false;
  if (w.length < 3 && !SHORT.test(w) || /\s[a-z]\s/.test(w.replace(/ a /g,' '))) return true;
  if (/[^\x00-\x7f]/.test(w.replace(/[’‘–—…]/g,'')) || /\b(?:adi|adv|adj|vt|vi|prep|pron)$/i.test(w)) return true;
  const tokens = w.toLowerCase().split(/[\s/()-]+/).filter(Boolean);
  return !look(w) && tokens.some(t => /^[a-z]+$/.test(t) && !['a','i','sb','sth'].includes(t) &&
    (t.length < 3 ? !SHORT.test(t) : !baseWord(t) && !/^[A-Z]{2,5}$/.test(w)));
}
function baseWord(word) {
  const w = String(word).toLowerCase().replace(/’/g,"'"), d = look(w);
  if (d) return look(d.lemma) || d;
  const forms = [];
  if (/ies$|ied$/.test(w)) forms.push(w.slice(0,-3)+'y');
  if (/(?:ing|ed)$/.test(w)) {
    const stem = w.replace(/(?:ing|ed)$/, '');
    forms.push(stem+'e',stem);
    if (/(.)\1$/.test(stem)) forms.push(stem.slice(0,-1));
  }
  if (/s$/.test(w)) forms.push(w.slice(0,-1));
  if (/es$/.test(w)) forms.push(w.slice(0,-2));
  if (/'s$/.test(w)) forms.push(w.slice(0,-2));
  return forms.map(look).find(Boolean);
}

function tidy(en) {
  en = en.replace(/^\s*(?:\d+|[A-Z])\s*[).、．]\s*/, '').replace(/[’‘]/g, "'").replace(/^[^A-Za-z]+|[^A-Za-z)]+$/g, '');
  if ((en.match(/\(/g) || []).length !== (en.match(/\)/g) || []).length) en = en.replace(/[()]/g, '');
  return en.replace(/\s+/g, ' ').trim();
}
function okWord(en) {
  if (rejectLine(en) || en.length < 2 || en.length > 48 || en.split(' ').length > 6 || HEAD.has(en.toLowerCase())) return false;
  if (/https?|www\.|[=<>_@]/.test(en)) return false;
  const d = look(en); return !(d && d.rank < 120 && !en.includes(' '));
}
function entry(w, zh, pos, p, syn) {
  zh = hasZh(zh || '') ? zh.replace(/\s+/g, '').replace(/^[，,;；:：。.、\-–—*)）]+|[，,;；:：。.、\-–—*(（]+$/g, '') : '';
  const d = look(w); pos = (pos || '').trim();
  if (!zh && !d) zh = baseWord(w)?.zh || "";
  if (!zh && d) { zh = d.zh; pos = ''; }
  if (!p && d && d.p) p = '/' + d.p + '/';
  return { w, zh: (pos ? pos + ' ' : '') + zh, p: p || '', syn: syn || '', s: '' };
}
function splitEn(en) {
  const halves = en.split(/\s*[–—=]\s*|\s+-+\s+/).filter(h => h.trim());
  if (halves.length === 2) {
    const left = halves[0].split(/[,，;；/]/).map(tidy).filter(Boolean).join(', ');
    const right = halves[1].split(/[,，;；]/).map(tidy).filter(okWord);
    if (left && right.length) return right.map(r => [r, left]);
  }
  const parts = en.split(/[,，;；/／]/).map(tidy).filter(Boolean);
  if (parts.length > 1 && parts.every(p => p.split(' ').length <= 2))
    return parts.filter(okWord).map(p => [p, parts.filter(q => q !== p).join(', ')]);
  const one = tidy(en); return okWord(one) ? [[one, '']] : [];
}
function fromLine(line) {
  if (rejectLine(line)) return [];
  line = line.replace(/\u3000/g, ' ').replace(/([A-Za-z)…])\s*(?:一|һ)\s*(?=[A-Za-z])/g, '$1 – ')
    .replace(/[（(]\s*Q[^）)]*[）)]?/g, ' ').replace(new RegExp('([A-Za-z\\s])[（(][^（()）]*[' + C + '][^（()）]*[）)]', 'g'), '$1 ');
  let phon = ''; const m = PHON.exec(line); if (m) { phon = m[0]; line = line.replace(phon, ' '); }
  const zhFirst = new RegExp('^[^A-Za-z' + C + ']*[' + C + ']').test(line);      // “入口 entrance / access”
  // 括号内的注意事项或同义词属于中文释义，不能在第一个英文字母前断开。
  const runs = line.match(new RegExp('[' + C + '](?:[（(](?:注意|[=＝])[^()（）\\n]{1,48}[）)]|[^A-Za-z\\n])*|[^' + C + '\\n]+', 'g')) || [], out = [];
  runs.forEach((r, i) => {
    if (hasZh(r[0]) || !(hasEn(r) || POS_ONLY.test(r))) return;
    let zh = runs[i + 1] || '';
    if (POS_ONLY.test(r)) { if (out.length && zh) out[out.length - 1].zh += '；' + r.trim() + zh.trim(); return; }
    const pos = POS_END.exec(r), en = pos ? r.slice(0, pos.index) : r;
    if (zhFirst) zh = i ? runs[i - 1] : '';
    for (const [w, syn] of splitEn(en)) out.push(entry(w, zh, pos ? pos[0] : '', phon, syn));
  });
  return out;
}
/* 表格一行 → 词条 */
function fromRow(cells) {
  if (rejectLine(cells.join(' '))) return [];
  cells = cells.map(c => String(c === null || c === undefined ? '' : c).replace(/\s+/g, ' ').trim()).filter(Boolean);
  let word = '', zh = '', phon = '', pos = ''; const extra = [];
  for (const c of cells) {
    const m = PHON.exec(c);
    if (/^[\d.\s]+$/.test(c)) continue;
    if (!phon && m && m[0] === c) phon = c;
    else if (!pos && word && POS_ONLY.test(c)) pos = c;
    else if (hasZh(c)) { if (word) { if (!zh) zh = c; } else { const g = fromLine(c); if (g.length) return g; } }
    else if (hasEn(c)) { if (word) extra.push(c); else word = c; }
  }
  if (!word) return [];
  const m = PHON.exec(word); if (m) { phon = phon || m[0]; word = word.replace(m[0], ' '); }
  const syn = extra.join(', ').slice(0, 160);
  return splitEn(word.replace(/\*+$/, '')).map(([w, s]) => entry(w, zh, pos, phon, s || syn));
}
function fromLines(lines) {
  const out = []; let title = '';
  for (let ln of lines) {
    ln = ln.trim(); if (!ln || /\.{6,}/.test(ln) || ln[0] === '#') continue;
    if (hasZh(ln) && !hasEn(ln)) { title = ln.length <= 10 ? ln : ''; continue; }
    out.push(...fromLine(!hasZh(ln) && title && /[/／,，]/.test(ln) ? title + ' ' + ln : ln)); title = '';
  }
  return out;
}

/* ---------- 带坐标的文字块（PDF、图片识别）---------- */
function rowsOf(boxes) {
  const rows = [];
  for (const b of boxes.slice().sort((a, b) => a[1] + a[3] - b[1] - b[3])) {
    const mid = (b[1] + b[3]) / 2, h = b[3] - b[1], r = rows[rows.length - 1];
    if (r && Math.abs(r.mid - mid) < 0.45 * h) r.b.push(b); else rows.push({ mid, b: [b] });
  }
  return rows.map(r => r.b.sort((a, b) => a[0] - b[0]));
}
/* 图片词表：同一行里英中相邻；整行只有英文时到正下方找中文 */
function wordsFromBoxes(boxes, keepReview=false) {
  if (publicationPage(boxes)) return [];
  const out = [], used = new Set();
  const clean = boxes.filter(b => !rejectLine(b[4]) &&
    !/^(?:机(?:[经超].?汇?|..汇|避)?|注释|复数|大家网|.*场景词汇|.*听力词汇|.*重要词汇|.*主题词汇)$/.test(b[4].trim()));
  const rows = rowsOf(clean);
  // 识别器常把音标当作拉丁字母。先移除音标区，再切分词性和粘连的英文。
  // 部分识别框把左侧的“机经词汇”标记粘到英文前面。仅在后面另有中文释义时剥离。
  const normal = t => t.trim().replace(/^机[\u3400-\u9fff]{0,3}(?=[A-Za-z].*[\u3400-\u9fff])/, '').replace(/[\[【][^\]】\u3400-\u9fff]{1,60}[\]】]?/g,' ')
    .replace(/\badi\./gi,'adj.').replace(/^(?:复数|过去式)\s*/,'')
    .replace(/^([A-Z]{2,5})[（(]([a-zA-Z ]+)[）)]/,'$2 ')
    .replace(/[A-Za-z]{5,}/g, unglue);
  function extract(t) {
    t = normal(t);
    if (!hasEn(t) || /^[\u3400-\u9fff][^a-zA-Z]{5,}/.test(t) ||
        /[，。]$/.test(t) && t.length > 35 || /[（(][a-z]+[）)]/.test(t) && /^[^a-zA-Z]/.test(t)) return;
    for (const e of fromLine(t)) {
      if (suspect(e,true) && (!keepReview || suspect(e) || !e.zh)) continue;
      const d = look(e.w);
      if (d && d.p) e.p = '/' + d.p + '/';
      if (d && /^num\. /.test(d.zh) && /^[一二三四五六七八九十百千万零=]+$/.test(e.zh)) e.zh=d.zh.split(/[,;；]/)[0];
      out.push(e);
    }
  }
  for (const row of rows) {
    // 双栏里的“英文 + 中文”常已完整落在同一框，避免借用侧栏标题或另一列的释义。
    for (let i=0; i<row.length; i++) {
      const b = row[i], text = b[4].trim();
      if (used.has(b) || !hasEn(text)) continue;
      if (hasZh(text)) { extract(text); continue; }
      const h = Math.max(1,b[3]-b[1]);
      const chinese = c => c && !used.has(c) && hasZh(c[4]) && !hasEn(c[4]);
      let next = row[i+1];
      if (next && /^(?:\[.*\]|(?:adj|adv|[nv])\.)$/.test(next[4].trim())) next=row[i+2];
      const leftFirst = chinese(row[0]) && row.filter(x=>hasEn(x[4])).length>1;
      let pair = leftFirst && chinese(row[i-1]) ? row[i-1] : chinese(next) && next[0]-b[2]<10*h ? next : null;
      if (!pair && chinese(row[i-1]) && b[0]-row[i-1][2]<5*h) pair=row[i-1];
      if (!pair) {
        for (const c of clean) if (chinese(c) && c[1] > b[1]+h*.55 && c[1]-b[1]<2.2*h &&
          Math.min(b[2],c[2])>Math.max(b[0],c[0]) && (!pair || c[1]<pair[1])) pair=c;
      }
      if (pair) used.add(pair);
      extract(text+' '+(pair ? pair[4] : ''));
    }
  }
  return out;
}
/* PDF 表格：有表格线时按格子归拢文字（一个词条的释义常折成几行） */
function gridRows(boxes, lines) {
  const uniq = (v, t) => v.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > t);
  const inside = (v, x) => { for (let i = v.length - 1; i >= 0; i--) if (x >= v[i]) return i; return -1; };
  const merged = [];                             // 逐段拼成整条横线
  for (const l of lines.filter(l => l[2] - l[0] > 8 && l[3] - l[1] < 3).sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const m = merged.find(m => Math.abs(m[1] - l[1]) < 2 && l[0] <= m[2] + 4 && l[2] >= m[0] - 4);
    if (m) { m[0] = Math.min(m[0], l[0]); m[2] = Math.max(m[2], l[2]); } else merged.push([l[0], l[1], l[2]]);
  }
  const wide = merged.filter(m => m[2] - m[0] > 200);
  if (wide.length < 4) return null;
  const ys = uniq(wide.map(m => m[1]), 5), x0 = Math.min(...wide.map(m => m[0])), x1 = Math.max(...wide.map(m => m[2]));
  const vert = lines.filter(l => l[2] - l[0] < 3 && l[3] - l[1] > 6 && l[0] > x0 - 3 && l[0] < x1 + 3);
  const cnt = {}; vert.forEach(l => { const k = Math.round(l[0] / 4); cnt[k] = (cnt[k] || 0) + (l[3] - l[1]); });
  const xs = uniq(Object.keys(cnt).filter(k => cnt[k] > 0.35 * (ys[ys.length - 1] - ys[0])).map(k => k * 4), 9);
  if (xs.length < 3) return null;
  const table = {}, rest = [];
  for (const b of boxes) {
    const cy = (b[1] + b[3]) / 2, r = inside(ys, cy), c = inside(xs, b[0] + 4);
    if (r < 0 || r >= ys.length - 1 || c < 0) { rest.push(b); continue; }
    const row = table[r] = table[r] || []; (row[c] = row[c] || []).push(b);
  }
  return { rest, rows: Object.keys(table).map(r => Array.from(table[r], c => c ? boxLines(c).join(' ') : '')) };
}
function boxLines(boxes) {
  return rowsOf(boxes).map(r => r.reduce((s, b, i) => s + (i && b[0] - r[i - 1][2] > 0.18 * (b[3] - b[1]) && !/\s$/.test(s) ? ' ' : '') + b[4], ''));
}
function ocrLines(boxes) {                        // 题目图片：双栏先左后右
  if (!boxes.length) return [];
  const x0 = Math.min(...boxes.map(b => b[0])), x1 = Math.max(...boxes.map(b => b[2])), w = x1 - x0, mid = x0 + w / 2;
  const cross = boxes.filter(b => b[0] < mid - 0.05 * w && b[2] > mid + 0.05 * w);
  let parts = [boxes];
  if (boxes.length > 20 && cross.length < 0.15 * boxes.length) parts = [boxes.filter(b => b[0] < mid - 0.05 * w), boxes.filter(b => b[0] >= mid - 0.05 * w)];
  return [].concat(...parts.map(p => rowsOf(p).map(r => unglueText(r.map(b => b[4]).join(' ')))));
}

/* ---------- 文件 → 逐页内容 ---------- */
function decode(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { return new TextDecoder('gb18030').decode(u8); }
}
function csvRows(text, sep) {
  const rows = [[]]; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && !cur) q = true;
    else if (c === sep) { rows[rows.length - 1].push(cur); cur = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cur.replace(/\r$/, '')); cur = ''; rows.push([]); }
    else cur += c;
  }
  rows[rows.length - 1].push(cur); return rows;
}
const xml = u8 => new DOMParser().parseFromString(decode(u8), 'application/xml');
const tags = (n, t) => Array.from(n.getElementsByTagName(t));
const wText = n => tags(n, '*').map(x => x.nodeName === 'w:t' ? x.textContent : x.nodeName === 'w:tab' ? '\t' : x.nodeName === 'w:br' ? '\n' : '').join('');

async function toCanvas(blob) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('图片打不开')); i.src = URL.createObjectURL(blob); });
  const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src); return c;
}
/* 词表、题目和故事共用同一页的文字层与扫描识别。 */
async function openPdf(data) {
  const task = pdfjsLib.getDocument({ data, cMapUrl: API.base + 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: API.base + 'lib/standard_fonts/', isEvalSupported: false });
  try { return await task.promise; }
  catch (e) { await task.destroy(); throw e; }
}
async function pdfPage(doc, i, story = false) {
  const p = await doc.getPage(i);
  try {
    const vp = p.getViewport({ scale: 1 }), tc = await p.getTextContent();
    const boxes = tc.items.filter(t => t.str && t.str.trim()).map(t => {
      const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]), h = Math.hypot(t.transform[2], t.transform[3]) || t.height || 10;
      return [x, y - h, x + t.width, y, t.str];
    });
    // 绘本可能整页只有一句话。只要有英文就优先保留原文。
    if (story ? boxes.some(b => /[a-z]/i.test(b[4])) : boxes.reduce((s,b) => s+b[4].length,0) >= 40)
      return ['boxes', {boxes, lines: story ? [] : await ruleLines(p, vp)}];
    const v = p.getViewport({ scale: Math.min(150/72, 1900/Math.max(vp.width,vp.height)) }), c = document.createElement('canvas');
    c.width = v.width; c.height = v.height;
    try {
      await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;
      return ['ocr', await API.ocr(c)];
    } finally { c.width = 0; }
  } finally { p.cleanup(); }
}
async function storyPage(doc, i) {
  const [kind, data] = await pdfPage(doc, i, true);
  return (kind === 'ocr' ? ocrLines(data) : boxLines(data.boxes)).join('\n');
}
function storySentences(text) {
  const clean = text.normalize('NFKC').replace(/[“”"]/g,'').replace(/[‘’]/g,"'")
    .replace(/^\s*(?:\d+|page\s+\d+|chapter\s+[\w-]+(?:\s*[:–—-].*)?)\s*$/gim,'')
    .replace(/([a-z])-\s*\n\s*([a-z])/gi,'$1$2')
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|St)\./gi,'$1\u0001')
    .replace(/[\u3400-\u9fff，。！？]+/g,'\n').trim().replace(/\s+/g,' ');
  const out=[], seen=new Set();
  for (const part of clean.match(/[^.!?]+[.!?]+/g) || []) {
    const s = part.trim().replace(/^['\s–—-]+/,'').replace(/\u0001/g,'.');
    const words = s.match(/[a-z]+(?:'[a-z]+)*/gi) || [];
    if (!/^[A-Z]/.test(s) || words.length < 2 || words.length > 45 || /[_…]|\.\.\.|https?:/i.test(s)) continue;
    const key = s.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(s); }
  }
  return out;
}
/* 逐页回调 on(页号, 总页数, 类型, 内容)；类型 rows / text / boxes / ocr */
async function eachPage(name, u8, on) {
  const ext = (/\.[^.]+$/.exec(name.toLowerCase()) || [''])[0];
  if (['.txt', '.md'].includes(ext)) return on(1, 1, 'text', decode(u8));
  if (['.csv', '.tsv'].includes(ext)) return on(1, 1, 'rows', csvRows(decode(u8), ext === '.tsv' ? '\t' : ','));
  if (IMG.test(name)) return on(1, 1, 'ocr', await API.ocr(await toCanvas(new Blob([u8]))));
  if (ext === '.xlsx') {
    const z = fflate.unzipSync(u8), ss = z['xl/sharedStrings.xml'] ? tags(xml(z['xl/sharedStrings.xml']), 'si').map(s => tags(s, 't').map(t => t.textContent).join('')) : [];
    const rows = [];
    for (const f of Object.keys(z).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort())
      for (const r of tags(xml(z[f]), 'row')) rows.push(tags(r, 'c').map(c => { const v = tags(c, 'v')[0]; return c.getAttribute('t') === 's' && v ? ss[+v.textContent] : v ? v.textContent : tags(c, 't').map(t => t.textContent).join(''); }));
    return on(1, 1, 'rows', rows);
  }
  if (ext === '.docx') {
    const z = fflate.unzipSync(u8), d = xml(z['word/document.xml']);
    const inTbl = n => { while ((n = n.parentNode)) if (n.nodeName === 'w:tbl') return true; return false; };
    const rows = tags(d, 'w:tr').map(r => tags(r, 'w:tc').map(wText)), text = tags(d, 'w:p').filter(p => !inTbl(p)).map(wText).join('\n');
    let pics = [];
    if (text.length < 200 && rows.length < 3)       // 整份都是截图的文档
      pics = Object.keys(z).filter(f => f.startsWith('word/media/') && IMG.test(f)).sort((a, b) => (+(/\d+/.exec(a) || [0])[0]) - (+(/\d+/.exec(b) || [0])[0]));
    const n = pics.length + 1; await on(1, n, 'rows', rows); await on(1, n, 'text', text);
    for (let i = 0; i < pics.length; i++) await on(i + 2, n, 'ocr', await API.ocr(await toCanvas(new Blob([z[pics[i]]]))));
    return;
  }
  if (ext === '.pdf') {
    const doc = await openPdf(u8.slice());
    try {
      for (let i=1; i<=doc.numPages; i++) await on(i, doc.numPages, ...await pdfPage(doc, i));
    } finally { await doc.destroy(); }
    return;
  }
  if (ext === '.doc') throw new Error('旧版 .doc 读不了，请先用 Word 另存为 .docx');
  throw new Error('不支持 ' + (ext || '无后缀') + ' 文件');
}
/* 页面里的表格线（细长矩形与直线） */
async function ruleLines(p, vp) {
  const { fnArray, argsArray } = await p.getOperatorList(), O = pdfjsLib.OPS, out = [];
  let m = [1, 0, 0, 1, 0, 0]; const st = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const add = (x0, y0, x1, y1) => {
    const t = (x, y) => vp.convertToViewportPoint(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    const a = t(x0, y0), b = t(x1, y1), r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const w = r[2] - r[0], h = r[3] - r[1];
    if (Math.min(w, h) < 3) out.push(r);
    else out.push([r[0], r[1], r[2], r[1]], [r[0], r[3], r[2], r[3]], [r[0], r[1], r[0], r[3]], [r[2], r[1], r[2], r[3]]);
  };
  fnArray.forEach((f, i) => {
    const a = argsArray[i];
    if (f === O.save) st.push(m); else if (f === O.restore) m = st.pop() || m; else if (f === O.transform) m = mul(m, a);
    else if (f === O.constructPath) {
      if (fnArray[i + 1] === O.clip || fnArray[i + 1] === O.eoClip || fnArray[i + 1] === O.endPath) return;
      let k = 0, cx = 0, cy = 0; const v = a[1];
      for (const op of a[0]) {
        if (op === O.rectangle) { add(v[k], v[k + 1], v[k] + v[k + 2], v[k + 1] + v[k + 3]); k += 4; }
        else if (op === O.moveTo) { cx = v[k++]; cy = v[k++]; }
        else if (op === O.lineTo) { const x = v[k++], y = v[k++]; if (Math.abs(x - cx) < 2 || Math.abs(y - cy) < 2) add(cx, cy, x, y); cx = x; cy = y; }
        else if (op === O.curveTo) k += 6; else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
      }
    }
  });
  return out;
}

async function readBook(name, u8, step) {
  const all = [];
  await eachPage(name, u8, async (i, n, kind, x) => {
    if (step) await step(i, n);
    if (kind === 'rows') x.forEach(r => all.push(...fromRow(r)));
    else if (kind === 'text') all.push(...fromLines(x.split('\n')));
    else if (kind === 'ocr') for(const e of wordsFromBoxes(x,true)) all.push({...e,scan:true});
    else {
      if (publicationPage(x.boxes)) return;
      const g = gridRows(x.boxes, x.lines);
      if (g) g.rows.forEach(r => all.push(...fromRow(r)));
      if (!g) all.push(...fromLines(boxLines(x.boxes)));
    }
  });
  if (/\.pdf$/i.test(name) || IMG.test(name)) for(const e of all) e.scan=true;
  return dedupe(all);
}
function dedupe(all) {
  const seen = new Map();
  for (const e of all) {
    const k = e.w.toLowerCase(), o = seen.get(k);
    if (!o || (!o.verified && (e.verified || (o.scan && suspect(o,true) && !suspect(e,true))))) seen.set(k, e);
    else if (!o.zh && !o.verified && !suspect(e,!!e.scan)) o.zh=e.zh;
  }
  return Array.from(seen.values());
}
async function readText(name, u8, step) {
  const parts = [];
  await eachPage(name, u8, async (i, n, kind, x) => {
    if (step) await step(i, n);
    parts.push(kind === 'rows' ? x.map(r => r.join(' ')).join('\n') : kind === 'text' ? x : (kind === 'ocr' ? ocrLines(x) : boxLines(x.boxes)).join('\n'));
  });
  return parts.join('\n\n');
}

/* ---------- 题目 → 句子与生词 ---------- */
function sentences(text) {
  const t = text.replace(new RegExp('[' + C + '，。；：、（）“”]+', 'g'), '\n').replace(/([A-Za-z])-\n([a-z])/g, '$1$2').replace(/([a-z,;])[ \t]*\n[ \t]*(?=[a-zA-Z])/g, '$1 ');
  const out = [], seen = new Set();
  for (let s of t.split(/(?<=[.!?])["'”’]?\s+|\n+/)) {
    s = s.replace(/\s+/g, ' ').trim().replace(/^(?:[A-Z]\s+(?=[A-Z][a-z])|\d+[.)]?\s+)/, '');
    const n = s.split(' ').length;
    if (n >= 6 && n <= 22 && /^[A-Z][A-Za-z' ]/.test(s) && /[.!?]$/.test(s) && !/\.\.\.|[_…]/.test(s) && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s); }
  }
  return out;
}
function examWords(text) {
  const flat = text.split('\n').map(l => META.test(l) ? '' : l.replace(/\S*(?:https?:\/\/|www\.|\.(?:com|org|net|cn|edu|html?)\b)\S*/gi,' ')).join('\n').replace(/’/g, "'").replace(/([A-Za-z])-\n([a-z])/g, '$1$2'), found = new Map();
  for (let s of flat.split(/(?<=[.!?])\s+|\n\s*\n/)) {
    s = s.replace(/\s+/g, ' ').trim();
    for (const raw of s.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || []) {
      if (raw.length < 4) continue;
      let d = baseWord(raw); if (!d) continue;
      if (d.lemma && dict.has(d.lemma)) d = dict.get(d.lemma);
      let f = found.get(d.w); if (!f) found.set(d.w, f = { w: d.w, zh: d.zh, p: d.p ? '/' + d.p + '/' : '', syn: '', s: '', tag: d.tag, rank: d.rank, n: 0, low: false });
      f.n++; if (/^[a-z]/.test(raw)) f.low = true;
      const k = s.split(' ').length; if (!f.s && k >= 5 && k <= 40) f.s = s;
    }
  }
  const order = { 雅思: 0, 考纲: 1, 超纲: 2, 基础: 3 }, out = [];
  for (const f of found.values()) {
    if (!f.low && !f.tag) continue;                // 只以大写出现又不在考纲里：人名地名
    const easy = f.tag.includes('z') || f.rank < 1500, exam = /[it6kr]/.test(f.tag);
    f.level = easy ? '基础' : f.tag.includes('i') ? '雅思' : f.tag ? '考纲' : '超纲';
    f.pick = !easy && exam && !f.tag.includes('g'); delete f.low; out.push(f);
  }
  return out.sort((a, b) => b.pick - a.pick || order[a.level] - order[b.level] || a.rank - b.rank);
}
const API = { base: '', ocr: async () => { throw new Error('这里没有文字识别功能'); }, loadDict, loadStudyTerms, studyTerm, loadPhrases, phraseGloss, scannedBook, studyEntry, look, baseWord, suspect, decode, csvRows, fromLine, fromRow, fromLines, wordsFromBoxes, dedupe, readBook, readText, openPdf, storyPage, storySentences, sentences, examWords, unglueText, ocrLines };
root.Parse = API;
})(typeof window !== 'undefined' ? window : globalThis);
