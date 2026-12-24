/* 与运行环境打交道的全部入口：朗读、语音转文字、录音、文字识别、存文件、本地存储。
   手机版走安卓桥 window.Native，电脑版走浏览器与本机小服务。业务代码不直接调这些接口。 */
const Host = (() => {
  const N = window.Native, android = !!N, wait = {}; let seq = 0;
  window.nativeDone = (id, ok, data) => { const w = wait[id]; if (w) { delete wait[id]; ok ? w[0](data) : w[1](new Error(data)); } };
  const call = f => new Promise((a, b) => { const id = 'n' + (++seq); wait[id] = [a, b]; f(id); });

  /* 存储 */
  let db; const open = () => db ? Promise.resolve(db) : new Promise((ok, no) => { const r = indexedDB.open('ielts', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(db = r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); };
  const kv = { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };

  /* 朗读 */
  let voices = [], token = 0; const loadV = () => { voices = speechSynthesis.getVoices().filter(v => /^en[-_]/i.test(v.lang)); };
  if (!android && window.speechSynthesis) { loadV(); speechSynthesis.onvoiceschanged = loadV; }
  const pickV = (local, who) => {
    const s = voices.filter(v => !local && navigator.onLine || v.localService), rank = v => (/en[-_]GB/i.test(v.lang) ? 4 : /en[-_]US/i.test(v.lang) ? 2 : 0) + (/natural/i.test(v.name) ? 8 : 0) + (/Sonia|Ryan/.test(v.name) ? 1 : 0);
    const sorted = s.slice().sort((a, b) => rank(b) - rank(a)); if (!who) return sorted[0];
    return sorted.find(v => v !== sorted[0] && /Ryan|Thomas|Guy|David|George|Mark/.test(v.name)) || sorted[0];
  };
  /* o: rate 语速, local 只用本机语音, who 0/1 两种声音 */
  let cancelAudio, lastSentence, lastWave;
  async function playSentence(text, rate) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    cancelAudio = () => controller.abort();
    try {
      if (text !== lastSentence) {
        const response = await fetch('/dictation-audio', {
          method: 'POST', headers: { 'X-App': '1' }, body: text, signal: controller.signal
        });
        if (!response.ok) throw new Error('SAPI ' + response.status);
        const wave = await response.blob();
        controller.signal.throwIfAborted();
        lastWave = wave;
        lastSentence = text;
      }
      clearTimeout(timer);
      const url = URL.createObjectURL(lastWave);
      const audio = new Audio(url);
      try {
        audio.playbackRate = rate;
        await new Promise((resolve, reject) => {
          cancelAudio = resolve;
          audio.onended = resolve;
          audio.onerror = () => reject(new Error('audio'));
          audio.play().catch(reject);
        });
      } finally {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(url);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  async function speak(text, o = {}) {
    stop(); const my = ++token, rate = o.rate || 1;
    if (android) return call(id => N.speak(text, rate, o.who ? 0.78 : 1, id));
    if (o.dictation && pc) {
      try { await playSentence(text, rate); return; }
      catch (error) {
        if (my !== token) return;
        console.warn('Windows dictation audio unavailable', error);
      } finally { if (my === token) cancelAudio = null; }
    }
    if (!window.speechSynthesis) throw new Error('这个浏览器不能朗读');
    if (!voices.length) { loadV(); if (!voices.length) await new Promise(r => setTimeout(r, 400)); loadV(); }
    if (my !== token) return;
    const once = local => new Promise((ok, no) => {
      const u = new SpeechSynthesisUtterance(text), v = pickV(local, o.who); let begun = false;
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
      u.rate = rate; if (o.who && !(v && /Ryan|Thomas|Guy|David|George|Mark/.test(v.name))) u.pitch = 0.7;
      u.onstart = () => { begun = true; }; u.onend = () => ok(); u.onerror = e => /cancel|interrupt/.test(e.error) ? ok() : no(new Error(e.error));
      speechSynthesis.speak(u); Host._u = u;
      if (!local) setTimeout(() => { if (!begun && my === token) { no(new Error('timeout')); speechSynthesis.cancel(); } }, 3500);
    });
    try { await once(!!o.local); } catch (e) { if (my !== token) return; if (o.local || !voices.some(v => v.localService)) throw new Error('朗读没成功：' + e.message); await once(true); }
  }
  function stop() { token++; if (cancelAudio) { cancelAudio(); cancelAudio = null; } if (android) N.stopSpeak(); else if (window.speechSynthesis) speechSynthesis.cancel(); }

  /* 语音转文字：on(已定文字, 未定文字)；结束或出错调 end(错误说明) */
  let rec = null;
  const canListen = () => android ? N.canListen() : !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  let speech = null;
  if (android) {
    window.nativeStt = (id, fin, mid) => { if (speech?.id === id) speech.on(fin, mid); };
    window.nativeSttEnd = (id, message) => {
      if (speech?.id !== id) return;
      const old = speech; speech = null;
      clearTimeout(old.timeout);
      old.resolve();
      old.end(message);
    };
  }
  const speechDialog = () => call(id => N.speechDialog(id));
  function listen(on, end) {
    if (android) {
      if (speech) window.nativeSttEnd(speech.id, '');
      const id = 'speech' + (++seq);
      const item = speech = {id, on, end};
      item.done = new Promise(resolve => { item.resolve = resolve; });
      N.listen(id);
      return;
    }
    const C = window.SpeechRecognition || window.webkitSpeechRecognition; const r = rec = new C(); let live = true, err = '';
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true;
    r.onresult = e => { let mid = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) on(t.trim(), ''); else mid += t; } on('', mid); };
    r.onerror = e => { if (e.error === 'no-speech' || e.error === 'aborted') return; live = false; err = { 'not-allowed': '没有麦克风权限，请在浏览器里允许', network: '转写服务连不上，可以直接打字', 'audio-capture': '没找到麦克风' }[e.error] || '转写出错：' + e.error; };
    r.onend = () => { if (live && rec === r) { try { r.start(); return; } catch (e) { err = e.message; } } if (rec === r) rec = null; end(err); };
    r.start();
  }
  function stopListen() { if (android) {
    const item = speech;
    if (!item) return;
    if (!item.timeout) {
      item.timeout = setTimeout(() => window.nativeSttEnd(item.id, ''), 2400);
      N.stopListen(item.id);
    }
    return item.done;
  } else if (rec) { const r = rec; rec = null; r.stop(); } }

  /* 录音：只在内存里，离开页面就没了 */
  let mr = null, chunks = [];
  async function record() { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks = []; mr = new MediaRecorder(st); mr.ondataavailable = e => chunks.push(e.data); mr.start(); }
  const stopRecord = () => new Promise(ok => { if (!mr) return ok(null); const m = mr; mr = null; m.onstop = () => { m.stream.getTracks().forEach(t => t.stop()); ok(URL.createObjectURL(new Blob(chunks, { type: m.mimeType }))); }; m.stop(); });

  /* 图片文字识别 */
  async function ocr(canvas) {
    if (android) return JSON.parse(await call(id => N.ocr(canvas.toDataURL('image/jpeg', 0.92).split(',')[1], id)));
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.92)), res = await fetch('/ocr', { method: 'POST', headers: { 'X-App': '1' }, body: blob });
    if (!res.ok) throw new Error('图片识别失败：' + await res.text()); return res.json();
  }
  function save(name, text) {
    if (android) return N.saveFile(name, text);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })); a.download = name; a.click();
  }
  /* 电脑版：文件夹里的单词书、磁盘上的进度备份 */
  const pc = !android && location.protocol === 'http:' ? {
    list: () => fetch('/list').then(r => r.json()), file: (dir, n) => fetch('/file?d=' + dir + '&n=' + encodeURIComponent(n)).then(r => r.arrayBuffer()).then(b => new Uint8Array(b)),
    backup: t => fetch('/backup', { method: 'POST', headers: { 'X-App': '1' }, body: t }), restore: () => fetch('/backup').then(r => r.ok ? r.text() : '')
  } : null;
  if (pc && window.EventSource) {
    let events;
    const connect = () => { if (!events) events = new EventSource('/window-events'); };
    connect();
    addEventListener('pagehide', () => { events?.close(); events = null; });
    addEventListener('pageshow', connect);
  }
  return { android, pc, wifi: (action,body) => call(id=>N.wifi(action,body,id)).then(JSON.parse), kv, speak, stop, canListen, listen, stopListen, speechDialog, record, stopRecord, ocr, save };
})();
Parse.ocr = Host.ocr;
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.js';
