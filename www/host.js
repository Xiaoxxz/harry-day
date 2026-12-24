/* 与运行环境打交道的全部入口：朗读、语音转文字、录音、文字识别、存文件、本地存储。
   手机版走安卓桥 window.Native，电脑版走浏览器与本机小服务。业务代码不直接调这些接口。 */
const Host = (() => {
  const N = window.Native, android = !!N, wait = {}; let seq = 0;
  window.nativeDone = (id, ok, data) => { const w = wait[id]; if (w) { delete wait[id]; ok ? w[0](data) : w[1](new Error(data)); } };
  const call = f => new Promise((a, b) => { const id = 'n' + (++seq); wait[id] = [a, b]; f(id); });

  /* 存储 */
  let db; const open = () => db ? Promise.resolve(db) : new Promise((ok, no) => { const r = indexedDB.open('ielts', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(db = r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('设备存储空间不足')); }); };
  const kv = { batch: pairs => tx('readwrite', s => { try { for(const [k,v] of pairs) v===undefined ? s.delete(k) : s.put(v,k); } catch(e) { s.transaction.abort(); throw e; } }), get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };

  /* 英语发音。默认使用本机语音，同一请求只允许一个播放器，取消时必须结束旧 Promise。 */
  let token=0, cancelAudio, lastWave, lastKey, lastLocale;
  function stop(){
    ++token;
    if(cancelAudio) {const cancel=cancelAudio;cancelAudio=null;cancel();}
    if(android) N.stopSpeak();
    else window.speechSynthesis?.cancel();
  }
  function status(lang,accent) {
    const actual=lang==='en-GB'?'英式英语':lang==='en-US'?'美式英语':lang||'英语';
    return (accent && accent!==lang ? '首选语音不可用，已用' : '')+actual;
  }
  const duration=(text,rate)=>Math.max(10000,5000+text.length*210/rate);
  async function windowsAudio(text,rate,accent,my) {
    const key=accent+'\n'+text;
    if(key!==lastKey){
      const abort=new AbortController(), timer=setTimeout(()=>abort.abort(),6000);
      cancelAudio=()=>abort.abort();
      try{
        const res=await fetch('/dictation-audio',{method:'POST',headers:{'X-App':'1','X-Accent':accent},body:text,signal:abort.signal});
        if(!res.ok) throw Error('Windows '+res.status);
        const wave=await res.blob();
        if(my!==token) return;
        if(wave.size<=44) throw Error('空音频');
        lastWave=wave; lastKey=key; lastLocale=res.headers.get('X-Voice-Language')||'';
      }finally{clearTimeout(timer);}
    }
    const url=URL.createObjectURL(lastWave), audio=new Audio(url);
    let timer;
    try{
      audio.playbackRate=rate;
      audio.preservesPitch=true;
      await new Promise((ok,no)=>{
        cancelAudio=ok;
        const fail=()=>no(Error('播放超时或音频不可用'));
        timer=setTimeout(fail,4000);
        audio.onplaying=()=>{clearTimeout(timer);timer=setTimeout(fail,duration(text,rate));};
        audio.onended=ok;audio.onerror=fail;
        audio.play().catch(no);
      });
      return status(lastLocale,accent);
    }finally{
      clearTimeout(timer);
      audio.onplaying=audio.onended=audio.onerror=null;
      audio.pause();audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);
    }
  }
  async function browserAudio(text,rate,v){
    let timer;
    try {
      await new Promise((ok,no)=>{
        const u=new SpeechSynthesisUtterance(text);
        u.voice=v;u.lang=v.lang;u.rate=rate;
        cancelAudio=ok;
        const fail=()=>{no(Error('朗读超时'));speechSynthesis.cancel();};
        timer=setTimeout(fail,3500);
        u.onstart=()=>{clearTimeout(timer);timer=setTimeout(fail,duration(text,rate));};
        u.onend=ok;u.onerror=()=>no(Error('英语语音不可用'));
        Host._u=u;speechSynthesis.speak(u);
      });
    }finally{clearTimeout(timer);}
  }
  async function speak(text,o={}) {
    stop();
    const my=token,rate=o.rate||1, accent=['en-GB','en-US'].includes(o.accent)?o.accent:'';
    if(android){
      N.setAccent?.(o.local ? '' : accent);
      try {
        const lang=await call(id=>{
          let timer;
          const settle=(ok,data)=>{clearTimeout(timer);window.nativeDone(id,ok,data);};
          cancelAudio=()=>settle(true,'');
          timer=setTimeout(()=>{settle(false,'英语朗读超时，请检查系统英文语音包');N.stopSpeak();},duration(text,rate)+6000);
          const callbacks=wait[id];
          wait[id]=callbacks.map(f=>data=>{clearTimeout(timer);f(data);});
          try { N.speak(text,rate,o.who ? .92 : 1,id); } catch(e) { settle(false,e.message); }
        });
        if(my===token) return status(lang,accent);
      }finally{if(my===token) cancelAudio=null;}
    }
    const voices=()=> (window.speechSynthesis?.getVoices()||[]).filter(v=>/^en[-_]/i.test(v.lang) && (v.localService || (!o.local && !!accent && navigator.onLine)));
    const locale=v=>v.lang.replace('_','-');
    const chosen=accent||'en-GB';
    const rank=v=>(locale(v)===chosen?100:0)+(v.localService?20:0)+(/natural/i.test(v.name)?6:0)+(o.who && /Ryan|Thomas|Guy|David|George|Mark/.test(v.name)?8:0);
    const candidates=()=>voices().sort((a,b)=>rank(b)-rank(a));
    const tried=new Set();
    async function browser(v) {
      tried.add(v.voiceURI||v.name);
      await browserAudio(text,rate,v);
      return status(locale(v),accent);
    }
    try{
      if(accent && !voices().length) await new Promise(ok=>setTimeout(ok,350));
      if(my!==token) return;
      const best=candidates()[0];
      if(best && (accent && locale(best)===accent || o.who && best.localService)){
        try{return await browser(best);}catch(e){if(my!==token)return;}
      }
      if(pc){
        try{return await windowsAudio(text,rate,accent,my);}catch(e){if(my!==token)return;}
      }
      if(!voices().length) await new Promise(ok=>setTimeout(ok,450));
      if(my!==token) return;
      for(const v of candidates().filter(v=>!tried.has(v.voiceURI||v.name)).slice(0,2)){
        try{return await browser(v);}catch(e){if(my!==token)return;}
      }
      throw Error('没有可用的英语语音，请在系统中安装英语语音包后重试');
    }finally{if(my===token) cancelAudio=null;}
  }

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
