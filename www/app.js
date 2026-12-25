/* 界面与学习进度。朗读、识别等走 Host；文件解析走 Parse；题目内容在 content.js / scenes.js */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), main = $('#main');
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return dayKey(d); };
const dayKey = d => { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3200); };
const say = (t, o) => Host.speak(t, Object.assign({ rate: P.set.rate, accent: P.set.accent }, o)).catch(e => toast(e.message));

/* ---------- 数据 ---------- */
const STEP = [0, 1, 2, 4, 7, 15, 30, 60];            // 复习间隔（天）
const COLORS = { red: ['红日', '10 分钟', 5, 10, '--red'], yellow: ['黄日', '20 分钟', 10, 40, '--yel'], green: ['绿日', '40 分钟', 20, 80, '--grn'] };
let P = null, books = [], cache = {};                // P: {id, set, words, days, own}
const blank = () => ({ id: Math.random().toString(36).slice(2, 8), set: { rate: 1, book: '' }, words: {}, days: {}, sents: [] });
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 400); };
const flush = async () => { clearTimeout(saveT); await Host.kv.set('prog', P); if (Host.pc) Host.pc.backup(JSON.stringify(P)).catch(() => {}); };
const levels = [
  ['灰日',0,'再练一会儿，点亮今天。'],
  ['红日',10,'坚持了 10 分钟，今天已经打卡！'],
  ['黄日',20,'已经专注 20 分钟，做得好！'],
  ['绿日',40,'40 分钟达成！今天的努力值得庆祝。']
];
const rankDay = ms => ms >= 2400000 ? 3 : ms >= 1200000 ? 2 : ms >= 600000 ? 1 : 0;
const duration = ms => Math.floor(ms/60000) + ' 分 ' + String(Math.floor(ms/1000)%60).padStart(2,'0') + ' 秒';
let lastTick = Date.now(), activeUntil = 0, practicing = false;
const roasts = [
  '你昨天说的“明天一定”，今天来上班了吗？',
  '我腿这么短都出门遛了两圈，你的英语还在原地趴着。',
  '你点开我，是来学英语，还是来检查我掉不掉毛？',
  '背单词要是有你给自己找借口这么流利，我早就退休了。',
  '再盯着我看，我也不会替你去考雅思。',
  '你都把我点开了，十分钟还得我替你学？'
];
const dogFace = '<img src="harry.png" alt="小柯基">';
let lastNudge='', cheerTimer;
function nudge() {
  if (!P || document.hidden || practicing || cur!=='home' || !$('.days') || $('#dogNudge')) return;
  const key=day(), ms=sum(key,'studyMs');
  if (ms>=600000 || lastNudge===key) return;
  try { if (localStorage.getItem('dogNudgeDay')===key) return; } catch {}
  lastNudge=key;
  const box=document.createElement('dialog');
  box.id='dogNudge';
  box.setAttribute('aria-labelledby','dogTitle');
  const line=ms ? (ms>=480000?'就差这点时间了，你打算在终点线前安营扎寨？':'练到一半就跑，我叼球都知道要叼回来。') : roasts[Math.floor(Math.random()*roasts.length)];
  box.innerHTML=dogFace+'<h2 id="dogTitle">今天还没打卡！</h2><p>'+line+'</p><p class="sub">再练 '+duration(Math.ceil((600000-ms)/1000)*1000)+' 就能点亮红日。</p><div class="row"><button id="dogLater">知道了</button><button class="pri" id="dogStart">这就去练</button></div>';
  document.body.append(box);
  box.addEventListener('cancel',e=>{ e.preventDefault(); box.remove(); });
  $('#dogLater').onclick=()=>box.remove();
  $('#dogStart').onclick=()=>{ box.remove(); go('words'); };
  box.showModal();
  try { localStorage.setItem('dogNudgeDay',key); } catch {}
}
function cheer(rank) {
  clearTimeout(cheerTimer);
  const el=$('#dogCheer') || document.createElement('aside');
  el.id='dogCheer'; el.setAttribute('role','status');
  const message=['','十分钟拿下！来，跟我的小短爪击个掌！','二十分钟！你管住了拖延，我没管住尾巴。','四十分钟！今天你是学霸，我负责给你当头号粉丝！'][rank];
  el.innerHTML=dogFace+'<div><b>'+levels[rank][0]+'打卡成功 · 时长奖励 '+[0,1,2,4][rank]+' 分</b><div>'+message+'</div></div><button aria-label="关闭祝贺">×</button>';
  document.body.append(el);
  el.querySelector('button').onclick=()=>el.remove();
  cheerTimer=setTimeout(()=>el.remove(),5500);
}
function tick() {
  const now = Date.now(), start = lastTick;
  lastTick = now;
  if (!P || !practicing || now <= start || now - start > 10000) return;
  const end = Math.min(now, activeUntil);
  for (let a = start; a < end;) {
    const d = new Date(a), key = dayKey(d);
    d.setHours(24,0,0,0);
    const b = Math.min(end,d.getTime()), before = sum(key,'studyMs');
    const entries = P.days[key] ||= {}, row = entries[P.id] ||= {nw:0,rv:0};
    row.studyMs = (row.studyMs || 0) + b - a;
    const rank = rankDay(before + b - a);
    if (rank > rankDay(before)) cheer(rank);
    a = b;
    if (rank > rankDay(before) || Math.floor(before/15000) !== Math.floor(sum(key,'studyMs')/15000)) save();
  }
}
function activity() {
  tick();
  if (!document.hidden) activeUntil = Date.now() + 90000;
}
for (const name of ['pointerdown','keydown','input','wheel','touchmove']) document.addEventListener(name,activity,{capture:true,passive:true});
document.addEventListener('visibilitychange', () => {
  tick();
  activeUntil = document.hidden ? 0 : Date.now()+90000;
  if (document.hidden && P) flush(); else if (!document.hidden) nudge();
});
addEventListener('pagehide', () => { tick(); activeUntil = 0; if (P) flush(); });
setInterval(() => { if (!document.hidden) tick(); },1000);
// Store tenths of a point. Only the first answer feeds the ability estimate.
const domains = {L:'听力', S:'口语', R:'阅读', W:'写作'};
const bonus = ms => [0,10,20,40][rankDay(ms)];
function reward(skill,question,correct,quality=Number(correct),hint=false,picture=false) {
  const d=today(), items=d.attempts ||= {};
  const id=skill+'|'+question;
  const r=items[id] ||= {n:0,points:0,first:Math.max(0,Math.min(1,quality))*(hint ? .5 : 1)};
  if (skill==='S' && !r.n) r.picture=picture;
  if (r.done) return '今天这题已得分';
  r.n++;
  const gain=correct ? Math.max(2,10-2*(r.n-1+(hint?1:0))) : r.n===1 ? 1 : 0;
  r.points+=gain; r.done=correct;
  d.tenths=(d.tenths||0)+gain;
  save();
  const msg=(correct ? '答对了' : '再试一次')+' · 第 '+r.n+' 次'+(gain?'　+'+(gain/10).toFixed(1)+' 分':'');
  if (gain) toast(msg);
  return msg;
}
function responseReward(id,pts,text,spoke,helped=false,picture=false) {
  const quality=pts.filter(p=>hit(p,text)).length/Math.max(1,pts.length);
  reward(spoke?'S':'W','response:'+id,quality===1,quality,helped,picture);
}
function report() {
  const recent=day(-27), stats=Object.fromEntries(Object.keys(domains).map(k=>[k,{n:0,hits:0}]));
  // Older records lack a source flag. Count only known picture titles.
  const priorPictures=new Set(PICS.map(p=>'S|response:'+p.t));
  let total=0,time=0;
  for(const [date,devices] of Object.entries(P.days)){
    total+=sum(date,'tenths')+bonus(sum(date,'studyMs'));
    if(date<recent || date>day()) continue;
    time+=sum(date,'studyMs');
    for(const entry of Object.values(devices)){
      for(const [key,r] of Object.entries(entry.attempts||{})){
        if (key[0]==='S' && !(r.picture ?? priorPictures.has(key))) continue;
        const stat=stats[key[0]];
        if(stat) {stat.n++; stat.hits+=r.first;}
      }
    }
  }
  const scores=[], todayBonus=bonus(sum(day(),'studyMs')), todayPoints=sum(day(),'tenths');
  const rows=Object.entries(domains).map(([skill,name])=>{
    const {n,hits}=stats[skill], rate=n?hits/n:0, min={L:10,S:5,R:20,W:10}[skill];
    const band=Math.floor(2*Math.min(6.5, (2+5*rate)*Math.min(1,n/(2*min)*.2+.8)*(.9+.1*Math.min(1,time/14400000))))/2;
    if(n>=min) scores.push(band);
    return `<div class="ability"><b>${name}</b><span>${n} 题 · ${n?Math.round(rate*100)+'%':'暂无'}</span><b>${n>=min?band.toFixed(1):'还差 '+(min-n)+' 题'}</b></div>`;
  }).join('');
  return `<section class="card"><h2 style="margin:0">今日 +${((todayPoints+todayBonus)/10).toFixed(1)} 分</h2>
    <p class="sub">答题 ${(todayPoints/10).toFixed(1)} · 时长奖励 ${todayBonus/10} · 累计 ${(total/10).toFixed(1)} 分</p>
    <details><summary>积分规则</summary><p>首次答对 +1，第二次 +0.8，第三次 +0.6，第四次 +0.4，之后 +0.2。首次答错另奖 0.1，同一设备每天每题只奖励一次答错和一次答对。用提示答对降一档。</p>
    <p>红、黄、绿日分别奖励 1、2、4 分，只取当天最高档。重听不扣分。单词按练习模式分别记录。</p></details></section>
    <h2>近 28 天 · 雅思练习粗估</h2><section class="card">
    <strong>${scores.length===4?'综合参考 '+(Math.floor(scores.reduce((a,b)=>a+b,0)/2)/2).toFixed(1):'四项样本够了再估综合分'}</strong>
    <p class="sub">练习 ${Math.floor(time/60000)} 分钟 · 下列百分比为首次表现</p>${rows}
    <p class="sub">口语只统计「场景」里的看图口述。近 28 天满 5 个样本后显示估分。</p>
    <details><summary>估分依据与局限</summary>
    <p>听力看听音拼词和整句听写，阅读看认词自评，写作看拼写和打字表达，口语只看场景描述的语音转写要点。词句按首次正误，表达按首次要点命中比例，提示减半。</p>
    <p>单项以 2 加首次表现乘 5 为基础，题量不足最低样本两倍时下调最多 20%，近四周总练习不足 240 分钟时再下调最多 10%。单项最高 6.5，综合取四项平均，均向下取半分。积分不换分。</p>
    <p>这是自定的保守练习指标，不能测出真实发音、长文阅读或整篇作文水平，也不能预测正式考试成绩。</p></details></section>`;
}

function calendar(date = new Date()) {
  const year=date.getFullYear(), month=date.getMonth(), first=new Date(year,month,1);
  const count=new Date(year,month+1,0).getDate(), todayKey=day(), ms=sum(todayKey,'studyMs'), rank=rankDay(ms);
  const next=levels[rank+1], goal=color(), target=goal ? COLORS[goal][0] : '';
  let total=0, done=0, grid='';
  for (let i=1;i<=count;i++) {
    const key=dayKey(new Date(year,month,i)), time=sum(key,'studyMs'), r=rankDay(time);
    total+=time; if (r) done++;
    grid+=`<button data-date="${key}" class="d${r}" ${key>todayKey?'disabled':key===todayKey?'aria-current="date"':''} aria-label="${key} ${levels[r][0]} ${duration(time)}">${i}<small>${time>=60000?Math.floor(time/60000)+'分':time?'&lt;1分':'&nbsp;'}</small></button>`;
  }
  top(`<h1>练习打卡</h1><section class="card">
    <p class="sub">今天 ${target?' · 目标 '+target:''}</p><h2 style="margin-top:0">${duration(ms)} · ${levels[rank][0]}</h2>
    <div class="bar"><i style="width:${Math.min(100,ms/24000)}%"></i></div>
    <p>${levels[rank][2]}</p>${next?'<p class="sub">距'+next[0]+'还差 '+duration(Math.ceil((next[1]*60000-ms)/1000)*1000)+'</p>':''}</section>
    <div class="row sp"><button id="prev" aria-label="上个月">‹</button><b>${year} 年 ${month+1} 月</b><button id="next" aria-label="下个月" ${first>=new Date(new Date().getFullYear(),new Date().getMonth(),1)?'disabled':''}>›</button></div>
    <p class="sub">本月打卡 ${done} 天 · 累计 ${Math.floor(total/60000)} 分钟</p>
    <div class="calendar">${Array.from('一二三四五六日',x=>'<b>'+x+'</b>').join('')}${'<span></span>'.repeat((first.getDay()+6)%7)}${grid}</div>
    <div class="legend">${levels.map(([name,min],i)=>`<span class="d${i}">${name} ${min?min+'分':'不足10分'}</span>`).join('')}</div>
    <p id="details" aria-live="polite">点日期查看练习时长。</p>${report()}
    <p class="sub">按实际练习时长点亮日期。切到后台或连续 90 秒没有操作会暂停计时，前台录音期间持续计时。更新前未记录的时长不补算。</p>`);
  $('#prev').onclick=()=>calendar(new Date(year,month-1,1));
  $('#next').onclick=()=>calendar(new Date(year,month+1,1));
  on('[data-date]', b => { const key=b.dataset.date,t=sum(key,'studyMs'); $('#details').textContent=key+' · '+levels[rankDay(t)][0]+' · '+duration(t); });
}

const today = () => { const d = P.days[day()] = P.days[day()] || {}; return d[P.id] = d[P.id] || { nw: 0, rv: 0 }; };
const sum = (d, k) => Object.values(P.days[d] || {}).reduce((s, x) => s + (x[k] || 0), 0);
const bump = (k, n = 1) => { const t = today(); t[k] = (t[k] || 0) + n; save(); };
const color = () => Object.values(P.days[day()] || {}).map(x => x.color).find(Boolean) || '';
const key = w => w.toLowerCase();

// 只在第一次读取扫描词书或查短语时解压。缺少索引时未收录的短语仍待核对。
let phraseIndex;
function ensurePhrases() {
  if(!phraseIndex) phraseIndex=fetch('data/phrases.bin').then(async res=>{
    if(!res.ok) throw Error('短语词典未安装');
    const data=fflate.gunzipSync(new Uint8Array(await res.arrayBuffer()));
    Parse.loadPhrases(new TextDecoder().decode(data));
  }).catch(()=>{phraseIndex=null;});
  return phraseIndex;
}
async function book(id, review=false) {
  const b=books.find(b=>b.id===id), raw=await rawBook(id);
  if(!b || b.built) return review ? [] : raw;
  const scan=Parse.scannedBook(b,raw), result=[];
  if(scan) await ensurePhrases();
  for(const e of raw) {
    const item=Parse.studyEntry(e,scan);
    if(review && !item) result.push(e);
    if(!review && item) result.push(item);
  }
  return result;
}
async function rescanBook(b) {
  const name=b.src.split('|')[0];
  const file=(await Host.pc.list()).find(f=>f.name===name);
  if(!file) return toast('请把原 PDF 放回单词书文件夹');
  const src=file.name+'|'+file.size+'|'+file.time;
  if(!confirm('将按新版规则重读 PDF。识别后可预览条数，再决定是否替换旧词表。已有练习记录会保留。')) return;
  const previous=await rawBook(b.id);
  try{
    const step=progress('重新识别 '+name);
    const list=await Parse.readBook(name,await Host.pc.file('book',name),step);
    if(!$('#stopit')) return;
    if(!list.length) throw Error('没有识别到词条，保留原词表');
    const updated=Parse.dedupe(previous.filter(e=>e.verified).concat(list));
    await ensurePhrases();
    const active=updated.filter(e=>Parse.studyEntry(e,true)).length;
    if(active && confirm('可练习 '+active+' 条，待核对 '+(updated.length-active)+' 条。替换原词表并保留手动更正吗？'))
      await addBook(b.name,updated,src);
    else toast('已保留原词表');
  }catch(e){if (e.message==='已停下') return; toast(e.message);}
  if($('#stopit')){leave=null;await browse(b.id);}
}
async function reviewBook(id, state={query:'',page:0,picked:new Set()}) {
  const review=await book(id,true), raw=await rawBook(id), b=books.find(b=>b.id===id);
  const {picked}=state, size=30, scan=Parse.scannedBook(b,raw);
  const selectable=e=>scan && !Parse.suspect(e,true) && /[\u3400-\u9fff]/.test(e.zh||'');
  const batch=review.some(selectable);
  deep(backBtn+'<h1>待核对 · '+review.length+'</h1>'+
    '<p class="sub">这里显示识别原文，暂不进入练习。点单词查词典。'+
    (batch?'拼写和释义都正确时，勾选后确认加入。':'')+'可疑名单或残词需逐条更正。</p>'+
    '<input type="text" id="reviewQuery" placeholder="搜索英文或识别原文" aria-label="搜索待核对词条">'+
    '<div class="row sp" id="reviewActions"><span class="sub" id="reviewCount"></span>'+
    (batch?'<button class="pri" id="confirmChecked" disabled>确认加入</button>':'')+'</div>'+
    '<ul class="list card" id="reviewList"></ul>'+
    '<div class="row sp" id="reviewPages"><button id="prevReview">上一页</button><button id="nextReview">下一页</button></div>');
  bindBack();
  const confirmButton=$('#confirmChecked'), list=$('#reviewList'), query=$('#reviewQuery');
  query.value=state.query;
  function refreshSelection() {
    if(!confirmButton) return;
    confirmButton.disabled=!picked.size;
    confirmButton.textContent=picked.size?'确认加入 '+picked.size+' 条':'确认加入';
  }
  async function accept(changes) {
    if(!books.includes(b) || cache[id]!==raw) return toast('词书已更新，请重新打开核对列表');
    const next=raw.map(e=>{
      if(!changes.has(e)) return e;
      const {w,zh}=changes.get(e), d=Parse.look(w);
      return {w,zh,p:d?.p?'/'+d.p+'/':'',verified:true,syn:'',s:''};
    });
    await addBook(b.name,next,b.src,scan);
    for(const e of changes.keys()) picked.delete(e);
    if(!list.isConnected) return;
    if(review.length===changes.size) await browse(id);
    else await reviewBook(id,state);
    toast('已加入 '+changes.size+' 条');
  }
  function draw() {
    const q=key(state.query.trim());
    const matches=review.filter(e=>!q || key(e.w).includes(q) || key(String(e.zh||'')).includes(q));
    const pages=Math.max(1,Math.ceil(matches.length/size));
    state.page=Math.max(0,Math.min(state.page,pages-1));
    const slice=matches.slice(state.page*size,(state.page+1)*size);
    $('#reviewCount').textContent=matches.length+' 条'+(pages>1?' · 第 '+(state.page+1)+' / '+pages+' 页':'');
    $('#reviewPages').hidden=pages===1;
    $('#prevReview').disabled=state.page===0;
    $('#nextReview').disabled=state.page===pages-1;
    list.innerHTML=slice.map((e,i)=>'<li class="row">'+
      (selectable(e)?'<label class="reviewPick"><input type="checkbox" data-pick="'+i+'" aria-label="确认 '+esc(e.w)+'" '+(picked.has(e)?'checked':'')+'></label>':'')+
      '<button class="item grow" data-check="'+i+'"><span><b class="en">'+esc(e.w)+'</b><br><span class="sub">'+esc(e.zh||'缺少释义')+'</span></span></button>'+
      '<button data-restore="'+i+'">更正并加入</button></li>').join('') || '<li class="sub">没有匹配的词条</li>';
    on('[data-check]',x=>showDefinition(slice[x.dataset.check].w));
    on('[data-pick]',x=>{
      const e=slice[x.dataset.pick];
      if(x.checked) picked.add(e); else picked.delete(e);
      refreshSelection();
    });
    on('[data-restore]',async x=>{
      const e=slice[x.dataset.restore], w=prompt('确认英文',e.w)?.trim();
      if(!w) return;
      if(raw.some(a=>a!==e && key(a.w)===key(w))) return toast('词表里已有这个词');
      const zh=prompt('请核对或填写释义，确认后用于练习',Parse.studyTerm(w)||Parse.phraseGloss(w)||Parse.look(w)?.zh||e.zh||'')?.trim();
      if(zh) await accept(new Map([[e,{w,zh}]]));
    });
    refreshSelection();
  }
  if(confirmButton) confirmButton.onclick=async()=>{
    if(!picked.size || !confirm('已核对所选 '+picked.size+' 条的拼写和释义，加入练习？')) return;
    await accept(new Map(Array.from(picked,e=>[e,e])));
  };
  query.oninput=()=>{state.query=query.value;state.page=0;draw();};
  function turn(by){state.page+=by;draw();scrollTo(0,0);}
  $('#prevReview').onclick=()=>turn(-1);
  $('#nextReview').onclick=()=>turn(1);
  draw();
}
async function rawBook(id) {
  if (cache[id]) return cache[id];
  const b = books.find(b => b.id === id); if (!b) return [];
  return cache[id] = b.built ? (await seeds())[b.name] : (await Host.kv.get('book:' + id)) || [];
}
let _seed; const seeds = () => _seed = _seed || fetch('data/books.json').then(r => r.json());
async function addBook(name, list, src, scan=list.some(e=>e.scan)) {
  const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), old = books.find(b => !b.built && b.name === name);
  const bid = old ? old.id : id; await Host.kv.set('book:' + bid, list); cache[bid] = list;
  if (old) { old.n = list.length; old.src = src; old.scan=scan; old.rev=Date.now(); } else books.push({ id: bid, name, n: list.length, src, scan, rev:Date.now() });
  await Host.kv.set('books', books.filter(b => !b.built)); return bid;
}
function grade(w, g) {                                 // g: 2 会 / 1 模糊 / 0 不会 / 9 早就会了
  const k = key(w), old = P.words[k], s = P.words[k] = old || { b: 0, ok: 0, ng: 0 };
  if (!old) { if (g !== 9) bump('nw'); } else bump('rv');
  if (g === 9) { s.k = 1; s.b = 7; s.d = '9999'; } else {
    s.b = g === 2 ? Math.min(7, s.b + 1) : 1; s.d = day(STEP[s.b]); g === 2 ? s.ok++ : g === 0 ? s.ng++ : 0; delete s.k;
  }
  s.t = Date.now(); save();
}
async function plan(id, more) {                        // 今天这本书该学哪些
  const list = await book(id), c = COLORS[color() || 'yellow'], t = day();
  const due = list.filter(e => { const s = P.words[key(e.w)]; return s && s.d <= t; }).sort((a, b) => P.words[key(a.w)].d < P.words[key(b.w)].d ? -1 : 1);
  const fresh = list.filter(e => !P.words[key(e.w)]);
  if (more) return { due: due.slice(0, 20), fresh: due.length >= 20 ? [] : fresh.slice(0, 10) };
  return { due: due.slice(0, Math.max(0, c[3] - sum(t, 'rv'))), fresh: fresh.slice(0, Math.max(0, c[2] - sum(t, 'nw'))), left: fresh.length };
}

/* ---------- 框架 ---------- */
const TABS = { home: '今天', words: '单词', dict: '听写', scene: '场景', companion: '陪伴', calendar: '打卡' };
let leave = null, cur = 'home', keys = null;
function show(html, o = {}) { if (leave) { const f = leave; leave = null; f(); } Host.stop(); keys = o.keys || null; tick();
  main.innerHTML = html;
  const wasPracticing = practicing;
  practicing = !!main.querySelector('.stage,#spell,#sp,#ans,.scene,#pl,#reading');
  if (practicing && !wasPracticing) activity();
  if (!practicing && wasPracticing) save(); if (!o.stay) scrollTo(0, 0); }
function nav(t) { cur = t; $('#nav').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" ${k === t ? 'aria-current="page"' : ''}>${v}</button>`).join(''); }
const go = t => { nav(t); ({ home, words, dict: dictation, scene: sceneList, companion, calendar })[t](); };
$('#nav').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
const on = (sel, f) => main.querySelectorAll(sel).forEach(b => { b.onclick = e => f(b, e); });
addEventListener('keydown', e => { if (!$('#definition') && !$('#dogNudge') && keys && !e.isComposing && !e.ctrlKey && !e.altKey && !e.metaKey) keys(e); });
let backTo = 'home'; window.appBack = () => { if ($('#definition')) { $('#definition').close(); return true; } if ($('#dogNudge')) { $('#dogNudge').remove(); return true; } if (main.dataset.deep) { main.dataset.deep = ''; go(cur); return true; } if (cur !== 'home') { go('home'); return true; } return false; };
const deep = (html, o) => { show(html, o); main.dataset.deep = '1'; }, top = (html, o) => { show(html, o); main.dataset.deep = ''; };
const backBtn = '<button class="txt" data-back>← 返回</button>', bindBack = () => on('[data-back]', () => go(cur));

/* ---------- 今天 ---------- */
let shelf=0;
const shelves=['出国小常识','笑话与谜题','学术科普'];
function companion(){
  const cards=READINGS.filter(x=>x.group===shelf);
  const unread=cards.filter(x=>!P.readCards?.[x.id]);
  const pick=unread[0]||cards[new Date().getDate()%cards.length];
  top(`<h1>陪伴学习</h1><p class="sub">和 harry 读一小篇 · 本栏已读 ${cards.length-unread.length} / ${cards.length}</p>
    <div class="shelf">${shelves.map((t,i)=>`<button data-shelf="${i}" aria-pressed="${shelf===i}" class="${shelf===i?'on':''}">${t}</button>`).join('')}</div>
    <button class="readPick" data-read="${pick.id}"><img src="harry.png" alt=""><span><small>${shelf===1?'来，猜一个':'推荐阅读'} · ${pick.tag}</small><br><b>${pick.title}</b><br>${pick.zh}</span></button>
    <ul class="list card">${cards.map(x=>`<li><button class="item" data-read="${x.id}"><span class="grow"><small class="sub">${x.tag}</small><br><b>${x.zh}</b><br><span lang="en">${x.title}</span></span><span class="end">${P.readCards?.[x.id]?'已读':'›'}</span></button></li>`).join('')}</ul>`);
  on('[data-shelf]',b=>{shelf=+b.dataset.shelf;companion();});
  on('[data-read]',b=>readCard(READINGS.find(x=>x.id===b.dataset.read)));
}
function readCard(x){
  const cards=READINGS.filter(c=>c.group===x.group);
  const next=cards[(cards.indexOf(x)+1)%cards.length];
  deep(`${backBtn}<p class="sub">${x.tag} · ${toks(x.text).length} 词</p><h1 lang="en">${x.title}</h1>
    <p>${x.zh}</p><div class="row"><button id="readAloud">朗读</button><button id="readSlow">慢速</button><button id="silence">停止</button></div>
    <article class="card" id="reading"><p lang="en" class="en">${x.text}</p>
    <details><summary>看中文</summary><p>${x.translation}</p></details><p class="translation">${x.vocab}</p></article>
    <section class="card"><b lang="en">${x.question}</b><details><summary>${shelf===1?'揭晓答案':'参考回答'}</summary><p>${x.answer}</p></details></section>
    <details class="sub"><summary>来源与说明</summary><p>${x.credit}</p>${x.url?'<input aria-label="来源网址" readonly value="'+esc(x.url)+'"><button class="txt" id="copySource">复制网址</button>':''}</details>
    <div class="row"><button id="readDone" class="pri" ${P.readCards?.[x.id]?'disabled':''}>${P.readCards?.[x.id]?'已读':'读完了'}</button><button id="readNext">下一篇</button></div>`);
  bindBack();
  $('#readAloud').onclick=()=>say(x.text,{dictation:true});
  $('#readSlow').onclick=()=>say(x.text,{dictation:true,rate:.75});
  $('#silence').onclick=()=>Host.stop();
  if($('#copySource')) $('#copySource').onclick=async()=>{try{await navigator.clipboard.writeText(x.url);toast('网址已复制');}catch{main.querySelector('input').select();toast('请长按复制');}};
  $('#readDone').onclick=e=>{
    (P.readCards ||= {})[x.id]=day(); save();e.target.disabled=true;e.target.textContent='已读';toast('又读完一篇！今天多知道了一点。');
  };
  $('#readNext').onclick=()=>readCard(next);
}
async function home() {
  const c = color(), t = day(), ph = PHASES.find(p => t >= p[0] && t <= p[1]) || (t < PHASES[0][0] ? PHASES[0] : PHASES[PHASES.length - 1]);
  const id = curBook(), b = books.find(b => b.id === id), pl = b ? await plan(id) : { due: [], fresh: [] }, n = pl.due.length + pl.fresh.length;
  const known = Object.values(P.words).filter(s => s.k).length, learn = Object.values(P.words).filter(s => !s.k);
  const wk = [...Array(7)].map((_, i) => day(-i)), did = wk.filter(d => ['nw', 'rv', 'dt', 'sc', 'studyMs'].some(k => sum(d, k))).length;
  const what = c ? '今天的目标是'+COLORS[c][1]+'。单词、听写和口语都计时。' : '选择今天的目标，打卡颜色按实际练习时间计算。';
  top(`<h1>今天的练习目标</h1><button class="txt" data-t="calendar">已练 ${duration(sum(t,'studyMs'))} · ${levels[rankDay(sum(t,'studyMs'))][0]}　查看打卡 ›</button><p class="sub">${ph[2]} · ${ph[3]}</p>
  <div class="days">${Object.entries(COLORS).map(([k, v]) => `<button data-c="${k}" class="${c === k ? 'on' : ''}" aria-pressed="${c === k}" style="--c:var(${v[4]})">${v[0]}<small>${v[1]}</small></button>`).join('')}</div>
  <div class="card"><p>${what}</p><div class="row"><button class="pri" data-go>${n ? `单词 ${n} 个` : '今天的单词做完了'}</button><button data-t="dict">听写 5 句</button><button data-t="scene">场景口语</button></div>
  ${b ? `<p class="sub">当前单词书：${esc(b.name)}。新词 ${pl.fresh.length}，复习 ${pl.due.length}。积压的旧词不会一次全推给你。</p>` : ''}</div>
  <h2>最近七天</h2><div class="stat"><div><b>${did}</b><span>天有练习</span></div><div><b>${wk.reduce((s, d) => s + sum(d, 'nw'), 0)}</b><span>新学的词</span></div><div><b>${learn.filter(s => s.b >= 4).length}</b><span>已记牢的词</span></div><div><b>${known}</b><span>本来就会</span></div><div><b>${wk.reduce((s, d) => s + sum(d, 'dt'), 0)}</b><span>听写句子</span></div><div><b>${wk.reduce((s, d) => s + sum(d, 'sc'), 0)}</b><span>口语段数</span></div></div>
  <h2>设置与进度</h2><div class="card"><label class="row">朗读语速 <select id="rate" style="width:auto">${[[.75, '慢'], [.9, '稍慢'], [1, '正常'], [1.15, '稍快']].map(([v, n]) => `<option value="${v}" ${P.set.rate == v ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="txt" id="try">试听</button></label>
  <label class="row">英语发音 <select id="accent" style="width:auto"><option value="">稳定 · 本机英语</option><option value="en-GB">英式优先</option><option value="en-US">美式优先</option></select></label><p class="sub" id="voiceInfo" role="status">首选口音取决于已安装的语音。指定口音可能使用联网语音，点试听可查看实际口音。</p>
  <div class="row"><button id="out">导出进度</button><button id="in">导入进度</button></div><p class="sub">${Host.android ? '导出后可发到电脑' : '导出后可用微信或数据线传到手机'}，在另一边点“导入进度”。同一个词以最近一次练习为准，不会互相覆盖。</p></div>`);
  on('[data-c]', x => { today().color = x.dataset.c; for (const v of Object.values(P.days[t])) v.color = x.dataset.c; save(); home(); });
  on('[data-go]', () => { nav('words'); n ? study(id) : words(); }); on('[data-t]', x => go(x.dataset.t));
  wifiPanel();
  $('#rate').onchange = e => { P.set.rate = +e.target.value; save(); }; $('#accent').value=P.set.accent||'';
  $('#accent').onchange=e=>{P.set.accent=e.target.value; save(); $('#try').click();};
  $('#try').onclick=async()=>{
    const info=$('#voiceInfo'); info.textContent='试听中…';
    try{const actual=await Host.speak('The library closes at half past nine.',{accent:P.set.accent,rate:P.set.rate}); if(actual) info.textContent=actual;}
    catch(e){info.textContent=e.message;}
  };
  $('#out').onclick = () => Host.save('雅思进度_' + day() + '.json', JSON.stringify({ kind: 'ielts-progress', prog: P, books: null })); $('#in').onclick = () => pickFile('.json,application/json,application/octet-stream', fs => importProgress(fs[0]));
}
// The PC waits for an authenticated request. The phone initiates every exchange.
let wifiOn=false, wifiBusy=false, wifiText='未配对', polling=false, wifiEpoch=0;
function wifiState(text) {
  wifiText=text;
  if ($('#wifiStatus')) $('#wifiStatus').textContent=text;
  if ($('#wifiOff')) $('#wifiOff').hidden=!wifiOn;
  if ($('#wifiNow')) $('#wifiNow').hidden=!wifiOn;
}
async function wifiCall(action,body={}) {
  if (Host.android) return Host.wifi(action,typeof body==='string'?body:JSON.stringify(body));
  const result=await fetch('/wifi/'+action,{method:'POST',headers:{'X-App':'1'},body:JSON.stringify(body)});
  if (!result.ok) throw Error('请确认电脑端已重启、Wi-Fi 已连接且端口 18778 可用');
  return result.json();
}
async function snapshot() {
  const own=[];
  for(const b of books.filter(b=>!b.built)) {
    const list=await rawBook(b.id);
    own.push({id:b.id,name:b.name,rev:b.rev||0,scan:Parse.scannedBook(b,list),list});
  }
  const {id,days,words,sceneStudy,sents,stories,readCards,removedBooks,clearSents}=P;
  return {version:1,prog:{id,days,words,sceneStudy,sents,stories,readCards,removedBooks,clearSents},own};
}
async function receiveSync(data){
  if (data.version!==1 || !data.prog?.id || !Array.isArray(data.own)) throw Error('请更新两端软件');
  const q=data.prog;
  if (q.id===P.id) throw Error('设备标识重复，未合并');
  if ((q.clearSents||0)>(P.clearSents||0)) { P.sents=[]; P.stories=[]; P.clearSents=q.clearSents; }
  if ((q.clearSents||0)<(P.clearSents||0)) { q.sents=[]; q.stories=[]; }
  mergeProgress(q);
  P.removedBooks ||= {};
  let changed=false;
  for (const [id,t] of Object.entries(q.removedBooks||{})){
    if(!/^b[a-z0-9]+$/.test(id)) continue;
    P.removedBooks[id]=Math.max(t,P.removedBooks[id]||0);
    const old=books.find(b=>b.id===id&&!b.built);
    if(old && (old.rev||0)<=t) {books=books.filter(b=>b!==old); changed=true;}
  }
  for(const item of data.own){
    if(!/^b[a-z0-9]+$/.test(item.id)||!Array.isArray(item.list)||typeof item.name!=='string') continue;
    const old=books.find(b=>b.id===item.id);
    // 同一版旧词书只补来源，不覆盖本机原文和人工修改。
    if(old && (old.rev||0)===item.rev && item.scan===true && old.scan===undefined) {
      old.scan=true; changed=true;
    }
    if((old && (old.rev||0)>=item.rev) || (P.removedBooks[item.id]||-1)>=item.rev) continue;
    await Host.kv.set('book:'+item.id,item.list);
    cache[item.id]=item.list;
    const meta={name:item.name,id:item.id,n:item.list.length,rev:item.rev,scan:Parse.scannedBook(item,item.list)};
    if(old) Object.assign(old,meta); else books.push(meta);
    changed=true;
  }
  if(changed) await Host.kv.set('books',books.filter(b=>!b.built));
  await flush();
}
function synced(){
  wifiState('已同步 · '+new Date().toLocaleTimeString('zh-CN',{hour12:false}));
  if($('#wifiCode')) $('#wifiCode').replaceChildren();
  if(cur==='home' && $('.days') && !$('#wifiInput:focus') && !$('#wifiInput')?.value && !main.querySelector('details[open]')) home();
}
async function pcLoop(){
  if(polling) return;
  polling=true;
  while(wifiOn){
    try{
      const req=await wifiCall('poll');
      if(!wifiOn) break;
      if(!req.id) { await new Promise(r=>setTimeout(r,500)); continue; }
      await receiveSync(req.data);
      const ack=await wifiCall('finish',{id:req.id,data:await snapshot()});
      if(ack.ok) synced();
    }catch(e){wifiState('等待重连 · '+e.message);await new Promise(r=>setTimeout(r,4000));}
  }
  polling=false;
}
async function phoneSync(){
  if(!wifiOn || wifiBusy || document.hidden) return;
  wifiBusy=true;
  const epoch=wifiEpoch;
  try {
    wifiState('正在同步…');
    const data=await wifiCall('exchange',await snapshot());
    if(epoch!==wifiEpoch) return;
    await receiveSync(data);
    synced();
  } catch(e) { if(epoch===wifiEpoch) wifiState('本机进度已保留 · '+e.message); }
  finally {wifiBusy=false;}
}
window.pairComputer=async raw=>{
  const code=raw.trim(), match=/^harrydaycommunity:\/\/pair\/(\d{1,3}(?:\.\d{1,3}){3})\/[a-f0-9]{64}\/[a-f0-9]{32}$/.exec(code);
  if(!match || !Host.android) return toast('请复制电脑上完整的配对链接');
  $('#dogNudge')?.remove();
  if(!confirm('只配对你自己的电脑。确认地址 '+match[1]+' 与电脑显示一致？确认后双方会自动交换学习记录与自定义词书。')) return;
  try{
    wifiEpoch++;
    await wifiCall('pair',code);
    wifiOn=true;
    if($('#wifiInput')) $('#wifiInput').value='';
    toast('电脑配对成功');
    phoneSync();
  }catch(e){wifiState(e.message);toast(e.message);}
};
function wifiPanel(){
  if(!Host.pc && !Host.android) return;
  const panel=document.createElement('section');
  panel.className='card';
  panel.innerHTML=`<b>Wi-Fi 同步</b><p id="wifiStatus" class="sub" role="status"></p>
    <div class="row">${Host.android?'<button id="wifiNow">立即同步</button>':'<button id="wifiPair">配对手机</button>'}<button id="wifiOff" class="txt">解除配对</button></div>
    ${Host.android?'<details><summary>连接电脑</summary><p>电脑首页点“配对手机”，用手机系统扫一扫打开二维码。也可在下方粘贴配对链接。</p><input id="wifiInput" aria-label="配对链接" type="password" autocomplete="off"><button id="wifiPaste">确认配对</button></details>':'<div id="wifiCode"></div>'}
    <p class="sub">两端打开并连接同一可信 Wi-Fi。自动同步进度与自建词书，不传图片和录音。电脑地址变化后重新配对。</p>`;
  $('#out').closest('.card').before(panel);
  wifiState(wifiText);
  $('#wifiOff').onclick=async()=>{
    if(!confirm('停止本机同步？保留已合并的记录。')) return;
    try{wifiEpoch++; await wifiCall('off'); wifiOn=false; wifiState('已解除配对'); $('#wifiCode')?.replaceChildren();}
    catch(e){toast(e.message);}
  };
  if(Host.android){
    $('#wifiNow').onclick=phoneSync;
    $('#wifiPaste').onclick=()=>pairComputer($('#wifiInput').value);
  }else $('#wifiPair').onclick=()=>showPair('');
}
async function showPair(ip){
  try{
    const r=await wifiCall('pair',{ip});
    wifiOn=true;pcLoop();wifiState('等待扫码 · 5 分钟内有效');
    const box=$('#wifiCode'); if(!box) return;
    box.innerHTML='<p>请选择 WLAN 地址，在可信的家庭 Wi-Fi 下将 Windows 网络配置设为“专用”。用手机系统扫一扫并核对地址。二维码请勿分享。</p><select aria-label="电脑地址"></select><canvas style="display:block;width:min(100%,290px);margin:12px auto"></canvas><details><summary>扫码不便？复制配对链接</summary><textarea readonly></textarea></details>';
    const sel=box.querySelector('select');
    for(const addr of r.ips) sel.add(new Option(r.labels[addr]+' · '+addr,addr));
    sel.value=ip||r.ips[0];sel.onchange=()=>showPair(sel.value);
    box.querySelector('textarea').value=r.code;
    const cv=box.querySelector('canvas'),ctx=cv.getContext('2d');
    cv.width=cv.height=(r.qr.length+8)*6;cv.hidden=!r.qr.length;
    ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle='black';
    r.qr.forEach((row,y)=>row.forEach((dark,x)=>{if(dark)ctx.fillRect((x+4)*6,(y+4)*6,6,6);}));
    setTimeout(()=>{if(cv.isConnected){box.replaceChildren();wifiState('二维码已到期，请重新生成');}},300000);
  }catch(e){toast(e.message);}
}
async function startWifi(){
  if(!Host.pc && !(Host.android && window.Native.wifi)) return;
  try{
    const state=await wifiCall('status');
    wifiOn=!!(state.on||state.paired);
    if(wifiOn) wifiState('等待另一台设备连接');
    if(Host.pc) pcLoop();
    else {
      phoneSync();
      setInterval(phoneSync,30000);
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)phoneSync();});
    }
  }catch(e){wifiState(e.message);}
}

function mergeProgress(q){ let n=0;
    for (const [k, s] of Object.entries(q.words)) if (!P.words[k] || (s.t || 0) > (P.words[k].t || 0)) { P.words[k] = s; n++; }
    for (const [d, v] of Object.entries(q.days)) {
      const merged = Object.assign({}, v, P.days[d]);
      for (const [id, info] of Object.entries(v)) {
        if ((info.tenths||0) > (merged[id].tenths||0)) { merged[id].attempts=info.attempts; merged[id].tenths=info.tenths; }
        if (Number.isFinite(info.studyMs)) merged[id].studyMs = Math.max(merged[id].studyMs || 0, info.studyMs);
      }
      for (const [id,info] of Object.entries(v)) {
        for(const k of ['nw','rv','dt','sc']) if(info[k]) merged[id][k]=Math.max(merged[id][k]||0,info[k]);
        if(info.attempts) merged[id].attempts={...info.attempts,...merged[id].attempts};
      }
      P.days[d] = merged;
    }
    P.sceneStudy ||= {};
    for (const lesson of [...PICS,...TASKS.map(roleLesson)]) {
      const incoming=q.sceneStudy?.[lesson.id];
      if (!Array.isArray(incoming?.words)) continue;
      const local=P.sceneStudy[lesson.id] ||= {words:[],line:0};
      local.words=sceneWords(lesson).map(w=>w[0]).filter(w=>local.words.includes(w)||incoming.words.includes(w));
      if (Number.isInteger(incoming.line)) local.line=Math.min((lesson.lines || sceneLines[lesson.id]).length,Math.max(local.line,incoming.line));
    }
    P.sents = Array.from(new Set([...(P.sents || []), ...(q.sents || [])]));
    if (Array.isArray(q.stories)) q.stories.forEach(mergeStory);
    P.readCards={...q.readCards,...P.readCards}; return n;
}
async function importProgress(f) {
  try {
    const o = JSON.parse(await f.text()); if (o.kind !== 'ielts-progress') throw 0; const q = o.prog; let n = 0;
    n=mergeProgress(q); await flush(); toast(`已合并，更新了 ${n} 个词`); home();
  } catch (e) { toast('这不是本应用导出的进度文件'); }
}
function pickFile(accept, f, cam) { const i = $('#file'); i.value = ''; i.accept = accept; cam ? i.setAttribute('capture', 'environment') : i.removeAttribute('capture'); i.onchange = () => i.files.length && f(Array.from(i.files)); i.click(); }

/* ---------- 单词 ---------- */
const curBook = () => books.some(b => b.id === P.set.book) ? P.set.book : (books[0] || {}).id;
/* 只在本机保存听写错词的上下文，不更改答题分数。 */
let mistakes;
const wrongHistory = () => mistakes ||= Host.kv.get('mistakes').then(rows=>new Map(rows||[]));
async function remember(w,info={}) {
  const map=await wrongHistory(), k=key(w);
  map.set(k,{...map.get(k), ...info, w, time:Date.now()});
  await Host.kv.set('mistakes',Array.from(map)).catch(()=>toast('错词本保存失败，请检查设备空间'));
}
function wordLink(w,cls='') {
  return '<button type="button" class="define '+cls+'" data-define="'+esc(w)+'" aria-label="查词 '+esc(w)+'">'+esc(w)+'</button>';
}
// 新词典单独按需读取；用户词典仍放在最前。所有释义和例句均作为文本显示。
function wordnetHtml(entry,original) {
  const pos={n:'名词',v:'动词',a:'形容词',s:'形容词',r:'副词'};
  const rows=entry.s.map(([tag,en,zh,syn,example],i)=>
    '<li><span class="senseTag">'+(i+1)+' · '+esc(pos[tag]||tag)+'</span>'+
    (zh ? ' '+esc(zh) : '')+'<div lang="en">'+esc(en)+'</div>'+
    (example ? '<p class="senseExample" lang="en">'+esc(example)+'</p>' : '')+
    (syn?.length ? '<div class="sub">近义词　'+syn.map(w=>wordLink(w)).join('　')+'</div>' : '')+'</li>');
  const list=a=>'<ol class="senses">'+a.join('')+'</ol>';
  return '<h3>Open English Wordnet'+(entry.w!==key(original)?' · '+esc(entry.w):'')+'</h3>'+
    list(rows.slice(0,2))+(rows.length>2 ? '<details><summary>展开其余 '+(rows.length-2)+' 个义项</summary>'+list(rows.slice(2))+'</details>' : '');
}
function fillWordnet(entry,w,dialog) {
  const p=entry.p;
  if(p && entry.w===key(w)) {
    const labels=[], seen=new Set();
    for(const [dialect,label] of [['GB','英 '],['US','美 '],['ipa','']]) {
      for(const value of p[dialect]||[]) {
        if(dialect==='ipa' && seen.has(value)) continue;
        seen.add(value); labels.push(label+'/'+value+'/');
      }
    }
    if(labels.length) $('#wordIpa',dialog).textContent=labels.join('　');
  }
  if(entry.core) $('#coreLabel',dialog).hidden=false;
  const box=$('#longDef',dialog);
  box.insertAdjacentHTML('beforeend',wordnetHtml(entry,w));
  box.querySelectorAll('[data-define]').forEach(x=>x.onclick=()=>showDefinition(x.dataset.define));
}
function showDefinition(word,context={}) {
  const w=String(word||'').trim(); if(!w) return;
  let dialog=$('#definition');
  if(!dialog) {
    dialog=document.createElement('dialog'); dialog.id='definition';
    dialog.setAttribute('aria-labelledby','headword');
    dialog.onclose=()=>{ Host.stop(); dialog.remove(); };
    document.body.append(dialog);
  }
  const exact=Parse.look(w), d=Parse.baseWord(w)||exact, base=d?.w||w;
  const ipa=exact?.p || (!exact && key(w)===key(base) && d?.p);
  const phonetic=ipa ? '/'+ipa+'/' : context.p||'';
  const meaning=exact?.zh || d?.zh;
  const term=Parse.studyTerm(w);
  const hint=(!context.scan || context.verified) && context.zh && context.zh!==meaning
    ? '<p>'+(context.verified?'已确认':'词书')+'　'+esc(context.zh)+'</p>'
    : term && term!==meaning ? '<p>常用释义　'+esc(term)+'</p>' : '';
  const pair=context.pair;
  const other=pair && (w===pair[0]?pair[1]:pair[0]);
  const s=context.s;
  dialog.innerHTML='<header class="row sp"><b>查词</b><button type="button" id="closeDef" autofocus>关闭</button></header>'+
    '<div class="defBody"><div class="row"><strong class="en" id="headword" lang="en">'+esc(w)+'</strong><button class="pri" id="pronounce">听发音</button></div>'+
    '<div class="sub" id="pronStatus"></div><p id="wordIpa" class="ph">'+esc(phonetic)+'</p>'+
    (key(base)!==key(w) ? '<p>原形　'+wordLink(base)+'</p>' : '')+
    (other?'<p class="compare">'+(w===pair[0]?'正确用词':'你写的是')+'　'+wordLink(other)+'</p>':'')+
    '<div id="ownDefinition"></div><section id="defaultDefinition">'+
    '<h3 id="cnHead" '+(meaning?'':'hidden')+'>英汉释义 · ECDICT<span id="coreLabel" hidden>牛津核心词</span></h3><div id="cnDef">'+esc(meaning).replace(/；/g,'<br>')+'</div>'+
    hint+(context.syn?'<p>相关词　'+esc(context.syn)+'</p>':'')+'<div id="longDef"></div></section>'+
    (s ? '<section><h3>练习原句</h3><div class="en">'+esc(s)+'</div><p class="sub">'+esc(TRANSLATIONS[s]||'')+'</p><button id="speakExample">重听原句</button></section>' : '')+
    '<form class="row" id="lookAgain"><input type="text" class="grow" placeholder="查另一个词" aria-label="查另一个词" maxlength="120" required><button>查词</button></form></div>';
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0; $('#closeDef').onclick=()=>dialog.close();
  $('#pronounce').onclick=()=>{
    const status=$('#pronStatus');status.textContent='朗读中…';
    Host.speak(w,{rate:P.set.rate,accent:P.set.accent}).then(t=>status.textContent=t||'已播放',e=>status.textContent=e.message);
  };
  if(s) $('#speakExample').onclick=()=>say(s,{dictation:true});
  $('#lookAgain').onsubmit=e=>{e.preventDefault();showDefinition($('input',e.currentTarget).value);};
  dialog.querySelectorAll('[data-define]').forEach(x=>x.onclick=()=>showDefinition(x.dataset.define,x.dataset.define===other?context:{s}));
  const own=$('#ownDefinition'), ext=$('#longDef'), cn=$('#cnDef');
  const builtin=(async()=>{
    let failed=false;
    const [wn,[en,forms,full]]=await Promise.all([
      Lexicon.wordnet(w,base).catch(()=>{failed=true;return null;}),
      Lexicon.details(base),
      /[ -]/.test(w) ? ensurePhrases() : null
    ]);
    if(!ext.isConnected) return false;
    const chinese=(key(base)===key(w) && full) || meaning || Parse.phraseGloss(w) || wn?.z || (wn && Parse.look(wn.w)?.zh);
    if(chinese) {
      $('#cnHead',dialog).hidden=false;
      cn.innerHTML=esc(chinese).replace(/；/g,'<br>');
    }
    if(forms) ext.innerHTML='<p class="sub">'+esc(forms)+'</p>';
    if(wn) fillWordnet(wn,w,dialog);
    else if(en) ext.innerHTML+='<h3>英文释义'+(key(base)!==key(w)?' · '+esc(base):'')+'</h3><div lang="en">'+esc(en).split('  |  ').join('<br>')+'</div>';
    if(failed) ext.insertAdjacentHTML('beforeend','<p class="sub">开源词典暂时无法读取，请重新查词。</p>');
    return !!(chinese || wn || en || failed);
  })();
  (async()=>{
    for(const entry of await Lexicon.list()) {
      if(!own.isConnected) return;
      try{
        const text=await Lexicon.lookup(entry,w,base);
        if(text) own.insertAdjacentHTML('beforeend','<section><h3>'+esc(entry.name)+'</h3><div class="definitionText">'+esc(text)+'</div></section>');
      }catch(e){own.insertAdjacentHTML('beforeend','<p class="sub">'+esc(entry.name)+' · '+esc(e.message)+'</p>');}
    }
    const found=await builtin;
    if(own.isConnected && !own.children.length && !found && !hint) own.textContent='没有查到这个写法。可点正确用词，或在「单词 → 词典」导入词典。';
  })().catch(e=>own.textContent=e.message);
}
async function dictionaries() {
  const source=await Lexicon.list();
  deep(backBtn+'<h1>词典</h1><form class="row" id="searchWord"><input type="text" class="grow" maxlength="120" required placeholder="输入英文单词或短语" aria-label="查英文"><button class="pri">查词</button></form>'+
    '<h2>我的词典</h2><ul class="list card">'+source.map((e,i)=>'<li class="row"><span class="grow">'+esc(e.name)+' · '+e.n+' 条</span><button data-uninstall="'+i+'">移除</button></li>').join('')+
    '<li><b>Open English Wordnet 2026+</b><div class="sub" id="openWordCount">已内置 · 离线可查</div></li><li>Chinese Open Wordnet 1.1 · 中文义项</li><li>ECDICT · 中英释义和牛津核心词标记</li></ul><button class="pri" id="loadDict">导入词典</button><p id="lexStatus" role="status"></p>'+
    '<details id="openLicense"><summary>内置词典来源与许可</summary><p class="sub">例句、近义词与音标按词典收录情况显示。牛津核心词标记来自 ECDICT 的词表字段，不含牛津出版的词典正文。</p><pre>正在读取…</pre></details>'+
    '<div class="card"><b>导入自己的词典</b><p>支持未加密的 MDX 2.x（原始或 zlib 压缩），按词条读取文字释义和例句。无需选择 MDD。暂不支持加密文件、配套音频和应用专用数据。</p>'+
    '<b>自制词典</b><p>支持 TSV、CSV、TXT 或 JSON。每行用制表符分隔英文和释义。可用 word、translation、phonetic、example 作表头。</p>'+
    '<p class="sub">优先显示导入的释义。同名文件重新导入会替换旧版。词典仅保存在本机，不随进度同步。</p></div>');
  bindBack();
  const stats=$('#openWordCount'), notice=$('#openLicense');
  fetch('data/wordnet/catalog.json').then(r=>r.json()).then(data=>{
    stats.textContent=data.headwords.toLocaleString('zh-CN')+' 个词条 · '+data.senses.toLocaleString('zh-CN')+' 个义项';
  }).catch(()=>{stats.textContent='暂时无法读取词典信息';});
  notice.ontoggle=async()=>{
    const body=$('pre',notice);
    if(!notice.open || body.dataset.loaded) return;
    try{
      const response=await fetch('data/wordnet/NOTICE.txt');
      if(!response.ok) throw Error();
      body.textContent=await response.text();body.dataset.loaded='1';
    }catch{body.textContent='无法读取本地许可文件';}
  };
  $('#searchWord').onsubmit=e=>{e.preventDefault();showDefinition($('input',e.currentTarget).value);};
  $('#loadDict').onclick=()=>pickFile('.mdx,.csv,.tsv,.txt,.json', async files=>{
    const status=$('#lexStatus'), button=$('#loadDict'); button.disabled=true;
    const messages=[];
    for (const f of files) {
      status.textContent='正在读取 '+f.name+'…';
      try {
        const e=await Lexicon.install(f,n=>{status.textContent='正在导入 '+f.name+'　'+n+'%';});
        messages.push(e.name+' 已导入 '+e.n+' 条');
      } catch(e) { messages.push(f.name+'　'+e.message); }
    }
    if(status.isConnected) {await dictionaries();$('#lexStatus').textContent=messages.join('。');}
  });
  on('[data-uninstall]',async b=>{
    const e=source[b.dataset.uninstall];
    if(confirm('仅从本机移除“'+e.name+'”？')) {await Lexicon.remove(e.name);await dictionaries();}
  });
}
async function mistakesPage(){
  const all=new Map(await wrongHistory());
  for(const [w,r] of Object.entries(P.words)) if(r.ng && !all.has(w)) all.set(w,{w,time:r.t});
  for(const d of Object.values(P.days)) for(const log of Object.values(d))
    for(const [q,r] of Object.entries(log.attempts||{})) {
      const match=q.match(/^[RLW]\|(?:card|word):(.+)$/);
      if(match && !r.first && !all.has(key(match[1]))) all.set(key(match[1]),{w:match[1]});
    }
  // 旧错词可能没有来源标记。对照原始扫描词书，避免查错词时重新显示旧配对。
  const scanned=new Set();
  for(const b of books.filter(b=>!b.built)) {
    const raw=await rawBook(b.id);
    if(Parse.scannedBook(b,raw)) for(const e of raw) if(!e.verified) scanned.add(key(e.w));
  }
  if(scanned.size || Array.from(all.values()).some(e=>e.scan)) await ensurePhrases();
  const entries=Array.from(all.values(),e=>{
    const scan=e.scan || scanned.has(key(e.w));
    if(!scan && !e.zh) return e;
    const item=Parse.studyEntry(e,scan);
    const sentence=e.s && 'pair' in e ? {s:e.s,pair:e.pair} : null;
    if(!item) return sentence ? {w:e.w,time:e.time,...sentence} : null;
    return item===e ? e : {...item,time:e.time,...sentence};
  }).filter(Boolean).sort((a,b)=>(b.time||0)-(a.time||0));
  deep(backBtn+'<h1>错词本 · '+entries.length+'</h1><p class="sub">点单词查看详细释义。听写保留最近一次错句。</p>'+
    '<input type="text" id="wrongQuery" placeholder="搜索错词" aria-label="搜索错词"><ul class="list card" id="wrongList"></ul>'); bindBack();
  const draw=()=>{
    const q=key($('#wrongQuery').value.trim());
    const list=entries.filter(e=>key(e.w).includes(q));
    $('#wrongList').innerHTML=list.slice(0,300).map((e,i)=>'<li><button class="item" data-wrong="'+i+'"><span class="grow"><b class="en">'+esc(e.w)+'</b><br><span class="sub">'+esc(Parse.baseWord(e.w)?.zh||e.zh||e.s||'查看详情')+'</span></span><span>›</span></button></li>').join('')+
      (!list.length?'<li class="sub">还没有匹配的错词</li>':list.length>300?'<li>搜索可查看其余错词</li>':'');
    on('[data-wrong]',x=>{const e=list[x.dataset.wrong];showDefinition(e.w,e);});
  };
  $('#wrongQuery').oninput=draw;draw();
}
async function words() {
  const id = curBook(), rows = [];
  for (const b of books) { const l = await book(b.id); rows.push([{...b,n:l.length}, l.filter(e => P.words[key(e.w)]).length]); }
  const list = await book(id), pl = await plan(id), M = P.set.mode || 'card';
  top(`<h1>单词</h1><div class="seg" role="group" aria-label="练习方式">${[['card', '认词'], ['hear', '听音拼写'], ['type', '看中文打字']].map(([k, n]) => `<button data-m="${k}" class="${M === k ? 'on' : ''}" aria-pressed="${M === k}">${n}</button>`).join('')}</div>
  <div class="card"><div class="row sp"><div class="grow"><b>${esc((books.find(b => b.id === id) || {}).name || '还没有单词书')}</b><p class="sub">今天新词 ${pl.fresh.length}，复习 ${pl.due.length}，还没学 ${pl.left || 0}</p></div><button class="pri" id="start" ${pl.due.length + pl.fresh.length ? '' : 'disabled'}>开始</button></div>
  <div class="row"><button id="more">再来 10 个</button><button id="sift">快速筛掉会的词</button><button id="see">浏览词表</button></div></div>
  <div class="row"><button id="dictionary">词典 · 导入词典</button><button id="wrongBook">错词本</button></div>
  <h2>单词书</h2><ul class="list card">${rows.map(([b, n]) => `<li class="row"><button class="item grow" data-b="${b.id}"><span class="grow">${b.id === id ? '<b>● ' : '<b>'}${esc(b.name)}</b></span><span class="end">${n} / ${b.n}</span></button>${b.built ? '' : `<button class="txt" data-del="${b.id}" aria-label="删除 ${esc(b.name)}">删除</button>`}</li>`).join('')}</ul>
  <h2>放进新的内容</h2><div class="drop" id="drop"><div class="row" style="justify-content:center"><button class="pri" id="addb">放入单词书</button><button id="adde">从做过的题提词</button>${Host.android ? '<button id="cam">拍题目</button>' : ''}</div>
  <p class="sub">单词书可以是 PDF、Word（docx）、Excel、CSV、TXT 或图片，只有英文也行，会自动补音标和释义。${Host.pc ? '也可以把文件拖到这里，或放进“单词书”文件夹再重新打开。' : '微信里的文件可以选“用其他应用打开”，再选 harry day。'}</p></div>`);
  on('[data-m]', x => { P.set.mode = x.dataset.m; save(); words(); }); on('[data-b]', x => { P.set.book = x.dataset.b; save(); words(); });
  on('[data-del]', async x => { const b = books.find(b => b.id === x.dataset.del); if (!confirm(`删除“${b.name}”？已学的进度会保留。`)) return; (P.removedBooks ||= {})[b.id]=Date.now(); save(); books = books.filter(y => y !== b); await Host.kv.del('book:' + b.id); await Host.kv.set('books', books.filter(b => !b.built)); if (b.src) { P.set.skip = (P.set.skip || []).concat(b.src); save(); } words(); });
  $('#dictionary').onclick=dictionaries; $('#wrongBook').onclick=mistakesPage;
  $('#start').onclick = () => study(id); $('#more').onclick = () => study(id, true); $('#sift').onclick = () => sift(id); $('#see').onclick = () => browse(id);
  const acc = '.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,image/*'; $('#addb').onclick = () => pickFile(acc, importBooks); $('#adde').onclick = () => pickFile(acc, importExam); if ($('#cam')) $('#cam').onclick = () => pickFile('image/*', importExam, true);
  const d = $('#drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
  d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); const f = Array.from(e.dataTransfer.files); if (f.length) askKind(f); };
}
const askKind = f => { deep(`${backBtn}<h1>${esc(f.map(x => x.name).join('、'))}</h1><p>这是什么？</p><div class="row"><button class="pri" id="k1">单词书</button><button id="k2">做过的题，提取生词</button>${f.length===1 && /\.pdf$/i.test(f[0].name) ? '<button id="k3">故事书，练听写</button>' : ''}</div>`); bindBack(); $('#k1').onclick = () => importBooks(f); $('#k2').onclick = () => importExam(f); if ($('#k3')) $('#k3').onclick = () => storyPdf(f); };
document.addEventListener('paste', e => { const f = Array.from(e.clipboardData.files || []); if (f.length && !/TEXTAREA|INPUT/.test(document.activeElement.tagName)) { nav('words'); importExam(f); } });
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault());

const bytes = async f => new Uint8Array(await f.arrayBuffer());
/* 逐页进度；可以随时停下 */
function progress(title) {
  deep(`<h1>${esc(title)}</h1><p id="pg">正在读取…</p><div class="bar"><i style="width:0"></i></div><p class="sub">扫描版和照片需要识别文字，每页要几秒。</p><button id="stopit">停下</button>`);
  let dead = false; leave = () => { dead = true; }; $('#stopit').onclick = () => go(cur);
  return async (i, n) => { if (dead) throw new Error('已停下'); $('#pg').textContent = `第 ${i} 页，共 ${n} 页`; $('.bar i').style.width = i / n * 100 + '%'; await new Promise(r => setTimeout(r)); };
}
async function importBooks(files) {
  let last = '', msg = [];
  for (const f of files) {
    try {
      const l = await Parse.readBook(f.name, await bytes(f), progress(f.name)); if (!l.length) throw new Error('没找到单词');
      last = await addBook(f.name.replace(/\.[^.]+$/, ''), l); const n=(await book(last)).length; msg.push(`${f.name}：${n} 个词`+(l.length===n?'':'，待核对 '+(l.length-n)));
    } catch (e) { if (e.message === '已停下') return; msg.push(`${f.name}：${e.message}`); }
  }
  if (last) { P.set.book = last; save(); } leave = null; toast(msg.join('；')); nav('words'); await words();
}
async function importExam(files) {
  let text = '', bad = [];
  for (const f of files) try { text += '\n\n' + await Parse.readText(f.name || '截图.png', await bytes(f), progress(f.name || '截图')); } catch (e) { if (e.message === '已停下') return; bad.push(`${f.name}：${e.message}`); }
  leave = null; if (bad.length) toast(bad.join('；'));
  const w = Parse.examWords(text), ss = Parse.sentences(text), name = '题目_' + (files[0].name || '截图').replace(/\.[^.]+$/, '') + (files.length > 1 ? ' 等' : '');
  if (!w.length) { deep(`${backBtn}<h1>没有找到英文单词</h1><p>${esc(bad.join('；')) || '照片尽量拍正、光线均匀，再试一次。'}</p>`); return bindBack(); }
  w.forEach(e => { if (P.words[key(e.w)]) { e.pick = false; e.seen = 1; } });
  let lv = '全部'; const draw = () => {
    deep(`${backBtn}<h1>选出要记的词</h1><p class="sub">已帮你勾上考纲里较难的词，太基础的没勾。改好后保存成单词书。</p><label>名称<input type="text" id="nm" value="${esc(name)}"></label>
    <div class="seg">${['全部', '雅思', '考纲', '超纲', '基础'].map(l => `<button data-l="${l}" class="${lv === l ? 'on' : ''}">${l} ${l === '全部' ? w.length : w.filter(e => e.level === l).length}</button>`).join('')}</div>
    <div class="card">${w.map((e, i) => lv !== '全部' && e.level !== lv ? '' : `<label class="pick"><input type="checkbox" data-i="${i}" ${e.pick ? 'checked' : ''}><span><b class="en">${esc(e.w)}</b> <span class="tag">${e.level}</span>${e.seen ? ' <span class="tag">学过</span>' : ''}${e.n > 1 ? ` <span class="sub">出现 ${e.n} 次</span>` : ''}<br><span class="sub">${esc(e.zh.slice(0, 70))}</span></span></label>`).join('')}</div>
    ${ss.length ? `<label class="pick"><input type="checkbox" id="ss" checked><span>把文中 ${ss.length} 个完整句子加入听写</span></label>` : ''}
    <div class="row"><button class="pri" id="keep"></button><button id="test">保存并打字测试</button></div>`);
    bindBack(); const cnt = () => { $('#keep').textContent = `保存 ${w.filter(e => e.pick).length} 个词`; }; cnt();
    main.querySelectorAll('[data-i]').forEach(c => c.onchange = () => { w[c.dataset.i].pick = c.checked; cnt(); }); let nm = $('#nm'); nm.onchange = () => {};
    on('[data-l]', x => { lv = x.dataset.l; draw(); });
    const keep = async () => { const l = w.filter(e => e.pick).map(e => ({ w: e.w, zh: e.zh, p: e.p, syn: '', s: e.s })); if (!l.length) { toast('还没勾选单词'); return ''; } if ($('#ss') && $('#ss').checked) { P.sents = Array.from(new Set([...(P.sents || []), ...ss])); } const id = await addBook(nm.value.trim() || name, l); P.set.book = id; save(); return id; };
    $('#keep').onclick = async () => { if (await keep()) { nav('words'); words(); toast('已保存'); } }; $('#test').onclick = async () => { const id = await keep(); if (id) { nav('words'); run((await book(id)).slice(0, 200), 'type'); } };
  }; nav('words'); draw();
}
async function browse(id) {
  const l = await book(id), b = books.find(b => b.id === id); let q = '';
  const raw=await rawBook(id), hidden=raw.length-l.length;
  const note=!b.built && Parse.scannedBook(b,raw) ? '扫描词使用离线词典或你确认的释义。' : '';
  deep(`${backBtn}<h1>${esc(b.name)}</h1>${hidden ? `<button id="reviewBook">待核对 ${hidden}</button>` : ""}<p class="sub">${note}点单词可查详细释义和发音。</p><input type="text" id="q" placeholder="搜英文或中文" aria-label="搜索"><ul class="list card" id="ls"></ul>`); bindBack();
  const draw = () => { const r = l.filter(e => !q || e.w.toLowerCase().includes(q) || e.zh.includes(q)); $('#ls').innerHTML = r.slice(0, 300).map(e => { const s = P.words[key(e.w)]; return `<li><button class="item" data-s="${esc(e.w)}"><span class="grow"><b class="en">${esc(e.w)}</b> <span class="ph sub">${esc(e.p)}</span><br><span class="sub">${esc(e.zh)}${e.syn ? ' ≈ ' + esc(e.syn) : ''}</span></span><span class="end">${s ? s.k ? '已会' : s.b >= 4 ? '记牢' : '在学' : ''}</span></button></li>`; }).join('') + (r.length > 300 ? `<li class="sub">还有 ${r.length - 300} 个，搜索可缩小范围</li>` : ''); on('[data-s]', x => showDefinition(x.dataset.s,r.find(e=>e.w===x.dataset.s))); }; draw();
  if($('#reviewBook')) $('#reviewBook').onclick=()=>reviewBook(id);
  if(Host.pc && /\.pdf\|/i.test(b.src||'')) {
    $('h1',main).insertAdjacentHTML('afterend','<button id="rescan">重新识别 PDF</button> ');
    $('#rescan').onclick=()=>rescanBook(b).catch(e=>toast(e.message));
  }
  $('#q').oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
}
/* 快速筛词：只回答会不会，会的以后不再出现 */
async function sift(id) {
  const l = (await book(id)).filter(e => !P.words[key(e.w)]); let i = 0, k = 0; const skipped = [];
  const step = () => {
    if (i >= l.length) { deep(`${backBtn}<h1>这本书筛完了</h1><p>标出会的词 ${k} 个。</p>`); return bindBack(); }
    const e = l[i]; deep(`${backBtn}<h1>快速筛词</h1><p class="sub">一看就知道意思也会拼，才算会。还剩 ${l.length - i} 个，已筛掉 ${k} 个。</p><div class="card stage"><p class="word">${esc(e.w)}</p><p class="ph">${esc(e.p)}</p><p class="zh" id="z" hidden>${esc(e.zh || '≈ ' + e.syn)}</p></div><div class="three"><button id="a0">不会，留着学</button><button id="a1">看释义</button><button class="pri" id="a2">会</button></div>${i ? '<button class="txt" id="un">撤回上一个</button>' : ''}`,
      { keys: v => { if (v.key === 'ArrowLeft' || v.key === '1') $('#a0').click(); else if (v.key === 'ArrowRight' || v.key === '3') $('#a2').click(); else if (v.key === ' ') { v.preventDefault(); $('#z').hidden = false; } } });
    bindBack(); $('#a0').onclick = () => { skipped.push(0); i++; step(); }; $('#a1').onclick = () => { $('#z').hidden = false; }; $('#a2').onclick = () => { grade(e.w, 9); skipped.push(1); k++; i++; step(); };
    if ($('#un')) $('#un').onclick = () => { i--; if (skipped.pop()) { delete P.words[key(l[i].w)]; k--; save(); } step(); };
  }; step();
}
async function study(id, more) { const p = await plan(id, more), q = []; const a = p.due.slice(), b = p.fresh.slice(); while (a.length || b.length) { q.push(...a.splice(0, 2)); q.push(...b.splice(0, 1)); } q.length ? run(q, P.set.mode || 'card') : toast('没有可学的词了'); }
const norm = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\(.*?\)/g, ' ').replace(/[-–]/g, ' ').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
const answers = w => { const a = [norm(w)]; if (w.includes('/')) a.push(...w.split('/').map(norm)); return a.filter(Boolean); };
const mask = w => w.replace(/[A-Za-z]+/g, m => m[0] + ' _'.repeat(m.length - 1)).replace(/ (?=[A-Za-z])/g, '   ');
/* 一组单词：card 认词 / hear 听写 / type 看中文打字。答错的词隔几个再出现，直到答对；只有第一次作答计入进度 */
function run(queue, mode) {
  const total = queue.length, wrong = [], q = queue.map(e => ({ e, first: true })); let done = 0;
  const next = () => {
    if (!q.length) return finish(); const it = q.shift(), e = it.e, zh = e.zh || (e.syn ? '≈ ' + e.syn : '（没有释义，听音拼写）');
    const head = `${backBtn}<div class="bar" role="progressbar" aria-valuenow="${done}" aria-valuemax="${total}"><i style="width:${done / total * 100}%"></i></div>`;
    const info = `<button type="button" class="viewWord">词典详情</button><p class="ph">${esc(e.p)}</p><p class="zh">${esc(zh)}</p>${e.syn && e.zh ? `<p class="sub">≈ ${esc(e.syn)}</p>` : ''}${e.s ? `<p class="en sub">${esc(e.s)}</p>` : ''}`;
    const settle = g => { if (mode === 'card') reward('R','card:'+e.w,g===2); if (it.first) { grade(e.w, g); if (g < 2) { wrong.push(e); remember(e.w,e); } } if (g === 0) q.splice(Math.min(4, q.length), 0, { e, first: false }); else done++; next(); };
    if (mode === 'card') {
      const isNew = !P.words[key(e.w)];
      deep(`${head}<div class="card stage"><p class="word">${esc(e.w)}</p><div id="inf" hidden>${info}</div><p><button id="sp">🔊 再听</button></p></div><div id="act"><button class="pri" id="rev" style="width:100%">看释义</button></div>${isNew ? '<button class="txt" id="kn">早就会了，不再出现</button>' : ''}`,
        { keys: v => { if (v.key === ' ' || v.key === 'Enter') { v.preventDefault(); $('#rev') ? $('#rev').click() : say(e.w); } else if (!$('#rev') && '123'.includes(v.key)) settle(+v.key - 1); } });
      say(e.w); $('#sp').onclick = () => say(e.w); if ($('#kn')) $('#kn').onclick = () => { grade(e.w, 9); done++; next(); };
      $('#rev').onclick = () => { $('#inf').hidden = false; $('.viewWord').onclick=()=>showDefinition(e.w,e); $('#act').innerHTML = '<div class="three"><button data-g="0">不会</button><button data-g="1">模糊</button><button class="pri" data-g="2">会</button></div>'; on('[data-g]', x => settle(+x.dataset.g)); };
    } else {
      let hint = false, tried = ''; const hear = mode === 'hear' || !(e.zh || e.syn);
      deep(`${head}<div class="card stage">${hear ? '<p class="sub">听读音，把词打出来</p>' : `<p class="zh">${esc(zh)}</p>`}<p><button id="sp">🔊 ${hear ? '再听一遍' : '听读音'}</button></p><input class="type" type="text" id="in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="en" aria-label="输入英文"><p id="msg" class="sub" aria-live="polite">&nbsp;</p></div><div class="row"><button class="pri grow" id="ok">确定</button><button id="hi">提示</button><button id="no">不会</button></div>`);
      const inp = $('#in'), msg = $('#msg'); inp.focus(); if (hear) say(e.w);
      $('#sp').onclick = () => { if (!hear) hint = true; say(e.w); inp.focus(); }; $('#hi').onclick = () => { hint = true; msg.textContent = mask(e.w); inp.focus(); };
      const awardWord = ok => reward(hear?'L':'W','word:'+e.w,ok,Number(ok),hint);
      const reveal = g => { if (inp.disabled) return; inp.disabled = true; msg.className = ''; msg.innerHTML = `${g ? '<b class="good">对了</b>' : `<b class="bad">正确写法</b>`}<br><span class="word" style="font-size:30px">${esc(e.w)}</span>${info}`; $('.viewWord').onclick=()=>showDefinition(e.w,e); if (!hear || !g) say(e.w); main.lastElementChild.innerHTML = '<button class="pri grow" id="nx">下一个</button>'; $('#nx').onclick = () => settle(g); $('#nx').focus(); };
      const check = () => { const v = norm(inp.value); if (!v || v === tried) return; if (answers(e.w).includes(v)) { awardWord(true); inp.classList.add('good'); return reveal(hint || tried ? 1 : 2); }
        if (!hear && e.syn && e.syn.split(',').map(norm).includes(v)) { msg.textContent = '意思对，不过这里要的是另一个词：' + mask(e.w); inp.select(); return; }
        awardWord(false); remember(e.w,e); inp.classList.add('bad'); if (tried) return reveal(0); tried = v; msg.innerHTML = `<span class="bad">拼写不对，再试一次</span> ${esc(mask(e.w))}`; inp.select(); };
      $('#ok').onclick = check; $('#no').onclick = () => { awardWord(false); reveal(0); }; inp.onkeydown = v => { if (v.isComposing) return; if (v.key === 'Enter') { v.preventDefault(); v.stopPropagation(); check(); } else if (v.key === 'Tab' && !v.shiftKey) { v.preventDefault(); $('#sp').click(); } };
    }
    bindBack();
  };
  const finish = () => { deep(`<h1>这一组完成了</h1><p>${total} 个词，一次就对 ${total - wrong.length} 个。</p>${wrong.length ? `<h2>还不熟的词</h2><ul class="list card">${wrong.map(e => `<li><button class="item" data-s="${esc(e.w)}"><span class="grow"><b class="en">${esc(e.w)}</b><br><span class="sub">${esc(e.zh)}</span></span></button></li>`).join('')}</ul>` : ''}<div class="row"><button class="pri" data-back>回到单词</button>${wrong.length && mode === 'card' ? '<button id="re">把这些词打一遍</button>' : ''}</div>`); bindBack(); on('[data-s]', x => showDefinition(x.dataset.s,wrong.find(e=>e.w===x.dataset.s))); if ($('#re')) $('#re').onclick = () => run(wrong, 'type'); };
  next();
}

/* ---------- 句子听写 ---------- */
// 按书名、页码和实际选句合并，重导同一组时保留听写位置。
function mergeStory(item) {
  if (typeof item?.title !== 'string' || !Array.isArray(item.lines) || !item.lines.length ||
      !item.lines.every(s => typeof s === 'string' && /[a-z]/i.test(s))) return;
  const stories = P.stories ||= [];
  const found = stories.find(b => b.title === item.title && b.lines.length === item.lines.length && b.lines.every((s,i) => s === item.lines[i]));
  const done = Number.isInteger(item.done) ? Math.min(item.lines.length, Math.max(0, item.done)) : 0;
  if (found) { found.done = Math.max(found.done,done); return found; }
  const story = {title:item.title, lines:item.lines, done};
  stories.push(story);
  return story;
}
function playStory(story, offset = story.done === story.lines.length ? 0 : story.done) {
  dictRun(story.lines.slice(offset,offset+5), null, n => {
    if (story.done === offset+n-1) story.done++;
    save();
  });
}
async function storyPdf(files) {
  if (files.length !== 1 || !(/\.pdf$/i.test(files[0].name) || files[0].type === 'application/pdf'))
    return toast('请一次选择一本 PDF 故事书');
  const file=files[0], name=file.name.replace(/\.pdf$/i,'');
  nav('dict');
  deep(backBtn + `<h1>故事书听写</h1><p class="storyName">${esc(name)}</p><div id="storyPanel">正在打开 PDF…</div>`);
  bindBack();
  const panel=$('#storyPanel');
  let doc;
  leave=()=>{ if (doc) doc.destroy().catch(()=>{}); };
  try {
    doc=await Parse.openPdf(await bytes(file));
    if (!panel.isConnected) return await doc.destroy();
  } catch(e) {
    panel.textContent=e.name==='PasswordException'?'这本书有密码，请先选择无密码的 PDF。':'打不开这份 PDF，请检查文件后重试。';
    return;
  }
  const total=doc.numPages;
  panel.innerHTML=`<form class="card" id="range"><b>全书共 ${total} 页</b>
    <p class="sub">按 PDF 页码选取，每次最多 20 页。扫描件会尝试识别文字。</p>
    <div class="row"><label class="grow">起始页<input id="firstPage" type="number" inputmode="numeric" min="1" max="${total}" value="1" required></label>
    <label class="grow">结束页<input id="lastPage" type="number" inputmode="numeric" min="1" max="${total}" value="${Math.min(5,total)}" required></label></div>
    <p class="row"><button id="extractStory" class="pri">提取英文句子</button><button type="button" id="nextPages">下一段</button></p></form>
    <p id="storyStatus" role="status"></p><div id="storyPreview"></div>`;
  const form=$('#range'), first=$('#firstPage'), last=$('#lastPage'), next=$('#nextPages'), status=$('#storyStatus'), preview=$('#storyPreview');
  const reset=()=>{ preview.replaceChildren(); status.textContent=''; next.disabled=+last.value>=total; };
  form.oninput=reset; reset();
  next.onclick=()=>{ const start=+last.value+1; first.value=start; last.value=Math.min(total,start+4); reset(); };
  form.onsubmit=async e=>{
    e.preventDefault();
    const a=+first.value, b=+last.value;
    reset();
    if (b<a || b-a>=20) {status.textContent='结束页不能早于起始页，一次最多选 20 页。';return;}
    const pages=[];
    for(const el of form.elements) el.disabled=true;
    try {
      for(let i=a;i<=b;i++){
        status.textContent='正在读取第 '+i+' 页，共选了 '+(b-a+1)+' 页…';
        pages.push(await Parse.storyPage(doc,i));
        if(!panel.isConnected) return;
      }
    } catch(e) { status.textContent='第 '+(a+pages.length)+' 页读取失败，请换一段或尝试文字版 PDF。';return; }
    finally { for(const el of form.elements) el.disabled=false; next.disabled=b>=total; }
    const lines=Parse.storySentences(pages.join('\n'));
    if(!lines.length){status.textContent='没找到完整英文句子。试试正文页，或将文字粘贴到「加入自己的句子」。';return;}
    const title=name+' · 第 '+a+(a===b?'':'–'+b)+' 页';
    status.textContent='提取到 '+lines.length+' 句，请核对后勾选。只保存选中的文字和书名页码。';
    preview.innerHTML=`<div class="row"><button id="saveStory" class="pri"></button><button id="toggleStory">全不选</button></div>
      <div class="card">${lines.map(s=>'<label class="pick"><input type="checkbox" checked><span class="en">'+esc(s)+'</span></label>').join('')}</div>
      <button id="startStory" class="pri">加入并开始听写</button>`;
    const boxes=Array.from(preview.querySelectorAll('input')), add=$('#saveStory'), start=$('#startStory'), toggle=$('#toggleStory');
    const update=()=>{
      const count=boxes.filter(x=>x.checked).length;
      add.textContent='加入听写（'+count+' 句）'; add.disabled=start.disabled=!count;
      toggle.textContent=count===boxes.length?'全不选':'全选';
    };
    preview.onchange=update;update();
    toggle.onclick=()=>{const all=boxes.every(x=>x.checked);for(const x of boxes)x.checked=!all;update();};
    add.onclick=start.onclick=e=>{
      const selected=lines.filter((s,i)=>boxes[i].checked);
      const story=mergeStory({title,lines:selected});
      P.sents=Array.from(new Set([...(P.sents||[]),...selected]));
      save();
      if(e.currentTarget===start)playStory(story);else dictation();
      toast('已保存 '+selected.length+' 句，按故事顺序练习');
    };
  };
}
function dictation() {
  const mine = P.sents || [];
  top(`<h1>句子听写</h1><p class="sub">听一句，打一句。标点和大小写不算错。</p><ul class="list card">${[1, 2, 3].map(l => `<li><button class="item" data-l="${l}"><b>${LEVELS[l]}</b><span class="end">${SENTS.filter(s => s[0] === l).length} 句</span></button></li>`).join('')}<li><button class="item" data-l="9" ${mine.length ? '' : 'disabled'}><b>我的句子</b><span class="end">${mine.length} 句</span></button></li></ul>
  <div class="card"><div class="row sp"><b>故事书听写</b><button class="pri" id="storyPdf">导入故事书 PDF</button></div>
  <p class="sub">选页、勾选英文句子，按故事顺序每次练 5 句。选中的句子也会加入「我的句子」。</p>
  ${(P.stories||[]).map((book,i)=>`<button class="item" data-story="${i}"><span class="grow storyName">${esc(book.title)}</span><span class="end">${book.done===book.lines.length?'重听':book.done?'继续':'开始'} · ${book.done}/${book.lines.length}</span></button>
    ${book.done===book.lines.length && book.done>5 ? '<details><summary>分组重听</summary><div class="row">'+Array.from({length:Math.ceil(book.done/5)},(_,k)=>'<button data-story="'+i+'" data-start="'+(5*k)+'">第 '+(5*k+1)+'–'+Math.min(5*k+5,book.done)+' 句</button>').join('')+'</div></details>' : ''}`).join('')}</div>
  <details><summary>加入自己的句子</summary><textarea id="ta" placeholder="每行一句英文"></textarea><div class="row"><button class="pri" id="ad">加入</button><button id="fi">从文件提取</button>${mine.length ? '<button id="cl">清空我的句子</button>' : ''}</div></details>`);
  $('#storyPdf').onclick=()=>pickFile('.pdf,application/pdf',storyPdf);
  on('[data-story]', x=>playStory(P.stories[+x.dataset.story],x.dataset.start===undefined?undefined:+x.dataset.start));
  on('[data-l]', x => { const l = +x.dataset.l, a = l === 9 ? mine.slice() : SENTS.filter(s => s[0] === l).map(s => s[1]); a.sort(() => Math.random() - .5); dictRun(a.slice(0, 5)); });
  const add = a => { const n = a.filter(s => !mine.includes(s)); P.sents = mine.concat(n); save(); toast(`加入 ${n.length} 句`); dictation(); };
  $('#ad').onclick = () => { const a = $('#ta').value.split('\n').map(s => s.trim()).filter(s => /[A-Za-z]/.test(s)); a.length && add(a); };
  $('#fi').onclick = () => pickFile('.pdf,.docx,.txt,.md,image/*', async fs => { if(fs.length===1 && /\.pdf$/i.test(fs[0].name)) return storyPdf(fs); let a = []; try { for (const f of fs) a.push(...Parse.sentences(await Parse.readText(f.name, await bytes(f), progress(f.name)))); } catch (e) { if(e.message==='已停下') return; leave = null; go('dict'); return toast(e.message); } leave = null; a.length ? add(a) : (toast('没找到完整的英文句子'), dictation()); });
  if ($('#cl')) $('#cl').onclick = () => { if (confirm('清空自己加入的句子和故事书听写进度？')) { P.clearSents=Date.now(); P.sents = []; P.stories = []; save(); dictation(); } };
}
const toks = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[-–—]/g, ' ').replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
/* 逐词对齐（最长公共子序列），返回 [词, 状态] */
function diff(ref, got) {
  const a = toks(ref), b = toks(got), n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const o = []; let i = 0, j = 0; while (i < n || j < m) { if (i < n && j < m && a[i] === b[j]) { o.push([a[i], 'ok']); i++; j++; } else if (j < m && (i === n || t[i][j + 1] >= t[i + 1][j])) o.push([b[j++], 'extra']); else o.push([a[i++], 'miss']); }
  return { o, hit: t[0][0], n };
}
function dictRun(list, scene, onAdvance) {
  let i = scene?.start || 0; const res = [], miss = Object.create(null);
  const step = () => {
    if (i >= list.length && scene) { bump("dt", list.length); toast('听写完成！试着把刚练的表达说出来。'); return scene.finish(); }
    if (i >= list.length) { bump('dt', list.length); const h = res.reduce((s, r) => s + r.hit, 0), n = res.reduce((s, r) => s + r.n, 0); const ws = Object.keys(miss).filter(w => w.length > 3 && Parse.look(w));
      deep(`<h1>听对 ${Math.round(h / n * 100)}% 的词</h1><ul class="list card">${list.map((s, k) => `<li><button class="item" data-s="${esc(s)}"><span class="grow en">${esc(s)}</span><span class="end">${res[k].hit}/${res[k].n}</span></button></li>`).join('')}</ul><div class="row"><button class="pri" data-back>完成</button>${ws.length ? `<button id="mk">把漏掉的 ${ws.length} 个词加入单词书</button>` : ''}</div>`); bindBack(); on('[data-s]', x => say(x.dataset.s));
      if ($('#mk')) $('#mk').onclick = async e => { const b = books.find(b => b.name === '听写漏掉的词'), old = b ? await book(b.id) : []; const add = ws.map(w => { let d = Parse.look(w); d = d.lemma && Parse.look(d.lemma) || d; return { w: d.w, zh: d.zh, p: d.p ? '/' + d.p + '/' : '', syn: '', s: miss[w] }; }); await addBook('听写漏掉的词', Parse.dedupe(old.concat(add))); e.target.disabled = true; toast('已加入“听写漏掉的词”'); }; return; }
    const s = list[i]; let slow = false, plays = 0, hinted = false;
    const play = () => { plays++; say(s, { dictation: true, rate: slow ? .7 : P.set.rate }); $('#in').focus(); };
    deep(`${scene?.title || backBtn}<h1>第 ${i + 1} 句，共 ${list.length} 句</h1><div class="row"><button class="pri" id="sp">🔊 播放</button><button id="sl" aria-pressed="false">慢速</button><button id="hd">提示词数</button></div><p class="sub" id="tip">按 Tab 可以重听。</p><textarea id="in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="en" aria-label="听写内容"></textarea><div id="out"></div><div class="row"><button class="pri" id="ok">核对</button></div>`); bindBack();
    const inp = $('#in'); $('#sp').onclick = play; $('#sl').onclick = e => { slow = !slow; e.target.classList.toggle('on', slow); e.target.setAttribute('aria-pressed', slow); play(); }; $('#hd').onclick = () => { hinted = true; $('#tip').textContent = `这句有 ${toks(s).length} 个词，开头是“${s.split(' ')[0]}”。`; };
    const check = () => {
      if (inp.disabled) return;
      if (!toks(inp.value).length) return toast('请先写下听到的内容');
      const d = diff(s, inp.value), correct = d.o.every(x=>x[1]==='ok');
      const points = reward('L','dict:'+s,correct,Number(correct),hinted);
      res[i] = d; d.o.forEach(([w, k]) => { if (k === 'miss') miss[w] = s; }); inp.disabled = true; $('#out').innerHTML = `<div class="card"><b class="reward">${points}</b><p class="en diff">${d.o.map(([w, k]) => k === "ok" ? esc(w) : wordLink(w,k)).join(' ')}</p><p class="sub">对 ${d.hit} / ${d.n}，听了 ${plays} 遍。下划线是正确用词，删除线是多写的。点这两种词都能查释义。</p><p class="en">${esc(s)}</p>${TRANSLATIONS[s] ? '<p class="translation">译文　'+esc(TRANSLATIONS[s])+'</p>' : ''}</div>`; const b = $('#ok'); b.textContent = scene && i + 1 === list.length ? scene.endLabel : '下一句';
      if (!correct) {
        const links=Array.from($('#out').querySelectorAll('[data-define]'));
        d.o.forEach(([w,k],j)=>{
          if(k==='ok') return;
          const before=d.o[j-1], after=d.o[j+1];
          const pair=k==='miss' && before?.[1]==='extra' ? [before[0],w] :
            k==='extra' && after?.[1]==='miss' ? [w,after[0]] : null;
          const context={s,pair};
          links.shift().onclick=()=>showDefinition(w,context);
          if(k==='miss') remember(w,context);
        });
        const retry=document.createElement('button');
        retry.id='retry'; retry.textContent='再听写一次';
        retry.onclick=()=>{ retry.remove(); $('#out').innerHTML=''; inp.disabled=false; inp.value=''; b.textContent='核对'; b.onclick=check; play(); };
        b.before(retry);
      }
      b.onclick = () => { i++; if (scene) scene.advance(i); if (onAdvance) onAdvance(i); step(); }; b.focus(); };
    $('#ok').onclick = check; inp.onkeydown = e => { if (e.isComposing) return; if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); play(); } else if (e.key === 'Enter') { e.preventDefault(); check(); } }; play();
  }; step();
}

/* ---------- 口头作答的公共部分 ---------- */
/* 作答框：可说可打。sec 建议时长；done(文字, 秒数, 是否口头, 录音地址) */
function answerBox(el, { done, label = '说完了，看结果', rows = 5 }) {
  const can = Host.canListen(), mode = () => can ? P.set.voice || 'stt' : 'rec';
  el.innerHTML = `<textarea rows="${rows}" lang="en" spellcheck="false" aria-label="你的回答" placeholder="点“开始说”，或直接打字"></textarea><p class="sub" data-st>&nbsp;</p><div class="row"><button data-mic>🎙 开始说</button><button class="pri" data-ok>${label}</button>${Host.android ? '<button data-system>系统语音输入</button>' : ''}</div>
  ${Host.android && can ? `<label class="row sub" style="flex-wrap:nowrap"><input type="checkbox" style="flex:none;width:auto" data-md ${mode() === 'rec' ? 'checked' : ''}> 改为录音回放（手机上录音和转文字不能同时用）</label>` : ''}`;
  const ta = $('textarea', el), st = $('[data-st]', el), mic = $('[data-mic]', el); let going = false, base = '', used = 0, t0 = 0, tm, url = null, spoke = false;
  const alternate = $('[data-system]',el), submit = $('[data-ok]',el), toggle = $('[data-md]',el);
  let busy = false, disposed = false, finishing = null, inSpeech = false;
  function controls(lock) {
    busy = lock;
    mic.disabled = submit.disabled = lock;
    if (toggle) toggle.disabled = lock || going;
    if (alternate) alternate.disabled = lock || going;
  }
  const off = () => {
    if (!going) return finishing || Promise.resolve();
    going = false; clearInterval(tm); used += (Date.now() - t0) / 1000;
    mic.textContent = '🎙 接着说'; mic.classList.remove('rec');
    controls(true);
    finishing = (async () => {
      const wait = inSpeech ? Host.stopListen() : null;
      const u = await Host.stopRecord().catch(() => null);
      if (u) url = u;
      await wait;
    })().finally(() => { finishing = null; if (!disposed) controls(false); });
    return finishing;
  };
  leave = () => { disposed = true; off(); };
  if (alternate) alternate.onclick = async () => {
    if (busy || going || disposed) return;
    controls(true); Host.stop(); st.textContent = '等待系统语音输入…';
    try {
      const text = await Host.speechDialog();
      if (disposed || !el.isConnected) return;
      if (text?.trim()) { ta.value = (ta.value.trim() + ' ' + text).trim(); spoke = true; }
      st.textContent = text ? '已追加识别结果，可以修改或继续说。' : '未收到新文字，原回答已保留。';
    } catch (e) { st.textContent = e.message; }
    finally { if (!disposed) controls(false); }
  };
  mic.onclick = async () => {
    if (busy || disposed) return;
    if (going) { await off(); st.textContent = `用时 ${Math.round(used)} 秒。可以改字再提交。`; return; }
    Host.stop(); const stt = inSpeech = mode() === 'stt'; controls(true);
    try { if (!stt || !Host.android) await Host.record(); } catch (e) { if (!stt) { controls(false); st.textContent = '麦克风打不开，请检查权限，或直接打字。'; return; } }
    if (disposed) { Host.stopRecord().catch(()=>{}); return; }
    going = true; controls(false); t0 = Date.now(); base = ta.value.trim(); mic.textContent = '■ 停'; mic.classList.add('rec');
    const tick = () => { if (!document.hidden && going) activity(); const s = Math.round(used + (Date.now() - t0) / 1000); st.textContent = `${stt ? '正在转文字' : '正在录音，说完把要点打出来'} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }; tick(); tm = setInterval(tick, 500);
    if (stt) Host.listen((fin, mid) => { if (disposed) return; if (fin) { base = (base + ' ' + fin).trim(); if (fin.trim()) spoke = true; } ta.value = (base + ' ' + (mid || '')).trim(); }, m => { if (m && !disposed) { off(); st.textContent = m; } });
  };
  if ($('[data-md]', el)) $('[data-md]', el).onchange = e => { P.set.voice = e.target.checked ? 'rec' : 'stt'; save(); };
  $('[data-ok]', el).onclick = async () => { if (busy || disposed) return; controls(true); await off(); if (!Host.android) await new Promise(r => setTimeout(r, 250)); if (disposed || !el.isConnected) return; const v = ta.value.trim(); if (v.split(/\s+/).filter(Boolean).length < 2) { controls(false); st.textContent = '还没有内容。录了音也请把要点打成文字，才能核对。'; return; } leave = null; disposed = true; controls(true); ta.readOnly = true; st.textContent = '已提交'; done(v, used, spoke, url); };
  return ta;
}
const hit = (p, t) => new RegExp(p[1], 'i').test(t);
const ptsHtml = (pts, t) => `<ul class="pts">${pts.map(p => { const y = hit(p, t); return `<li class="${y ? 'y' : 'n'}">${esc(p[0])}${y ? '' : `<br><span class="en sub">${esc(p[2])}</span>`}</li>`; }).join('')}</ul>`;
function metrics(t, sec, spoke) {
  const w = toks(t), sents = t.split(/[.!?]+/).filter(s => s.trim()).length, common = new Set('the a an and or but of to in on at is are was were be it i you he she they we my your this that with for as not so have has had do does there their can will would'.split(' ')), c = {};
  w.forEach(x => { if (!common.has(x)) c[x] = (c[x] || 0) + 1; });
  const rep = Object.entries(c).filter(([x, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 4), fil = (t.match(/\b(um+|uh+|er+|you know|I mean|kind of|sort of|basically|actually)\b/gi) || []).length;
  const link = Array.from(new Set((t.toLowerCase().match(/\b(because|however|although|therefore|while|for example|for instance|so that|as a result|first(ly)?|then|finally|instead|also|since|whereas|in addition|overall|despite)\b/g) || [])));
  const wpm = spoke && sec > 5 ? Math.round(w.length / sec * 60) : 0, tips = [];
  if (w.length < 40) tips.push('内容偏短，试着给每个要点加一个原因或例子。'); if (!link.length) tips.push('没有听到连接词，试试 because、however、for example。'); else if (link.length < 3 && w.length > 60) tips.push('连接词种类少，可以再加一个对比或举例。');
  if (rep.length) tips.push(`反复用到 ${rep.map(r => r[0]).join('、')}，换个说法。`); if (fil >= 3) tips.push(`口头填充词 ${fil} 处，停顿一下比 um 更好。`); if (wpm && wpm < 90) tips.push('语速偏慢，先用短句保持连贯。'); if (wpm > 170) tips.push('语速偏快，在要点之间停一下。');
  return `<div class="stat"><div><b>${w.length}</b><span>词</span></div>${wpm ? `<div><b>${wpm}</b><span>词 / 分钟</span></div>` : ''}<div><b>${link.length}</b><span>种连接词</span></div>${spoke ? `<div><b>${fil}</b><span>处填充词</span></div>` : ''}</div>${tips.length ? `<p>${tips.map(esc).join('<br>')}</p>` : ''}`;
}
/* 自由论述的结果 */
function review(el, { pts, ref, t, sec, spoke, url, tip, picture = false }) {
  const n = pts.filter(p => hit(p, t)).length;
  const score = picture ? (spoke
    ? '<p class="reward" data-speaking>本次口语要点覆盖 '+Math.round(100*n/pts.length)+'%</p><p class="sub">按提交的转写文字核对，不评发音。同一设备每天每个场景只用首次口述估分。</p>'
    : '<p class="sub">本次按文字回答点评。用语音转文字描述这张图，才计入口语估分。</p>') : '';
  el.innerHTML = `<div class="card">${score}<h2 style="margin-top:0">说到 ${n} / ${pts.length} 个要点</h2>${ptsHtml(pts, t)}${metrics(t, sec, spoke)}${url ? `<audio controls src="${url}"></audio>` : ''}</div><details><summary>看参考说法</summary><p class="en">${esc(ref)}</p>${tip ? `<p class="sub">${esc(tip)}</p>` : ''}<button data-rd>🔊 听参考</button></details><p class="sub">要点靠关键词判断，换了说法可能漏判；语法没有检查，请对照参考自己听一遍。</p>`;
  $('[data-rd]', el).onclick = () => say(ref.replace(/_{3,}/g, 'something'), { local: true });
}

/* ---------- 场景 ---------- */
const sceneLines = {
  perk: ["An orange sofa faces a low coffee table.","Someone has left a mug near the window.","A guitar stands next to the microphone."],
  monica: ["There is a yellow frame on the purple door.","The fridge is beside a blue cupboard.","A pot is steaming near the dining table."],
  roomies: ["Each recliner has a large footrest.","The remote control is beside the pizza box.","A floor lamp stands next to the television."],
  pivot: ["The sofa is stuck on the staircase.","The handrail makes it hard to turn the corner.","A cardboard box sits below the wall light."],
  metro: [
    'The train is waiting at the platform.',
    'A sign asks passengers to stand behind the yellow line.',
    'A woman with a suitcase is studying the route map.',
    'There is a clock above the man checking his phone.',
    'A queue is forming at the ticket barrier.'
  ],
  market: [
    'A sign shows the price of fresh fruit and vegetables.',
    'A woman pushing a trolley is looking at the shelves.',
    'There is milk in the shopping trolley.',
    'The cashier takes a loaf of bread from the basket at the checkout.'
  ],
  pharmacy: [
    'A green pharmacy sign hangs above the shelves of medicine.',
    'The pharmacist puts the tablets on the counter.',
    'A customer with a cold asks for a bottle of cough syrup.',
    'The patient waiting for a prescription is wearing a scarf.'
  ],
  restaurant: [
    'A painting hangs beside the window.',
    'A lamp hangs above the table.',
    'The woman reading the menu is sitting on a wooden chair.',
    'The man puts two glasses of wine next to the candle.',
    'The waiter writes their order on a notepad.'
  ],
  security: [
    'The sign points towards the X-ray scanner.',
    'A passenger puts a laptop in a tray on the conveyor belt.',
    'A security officer stands beside the metal detector.',
    'The traveller with a backpack is holding a water bottle.'
  ],
  lecture: [
    'The lecturer uses a pointer to explain the graph on the screen.',
    'A laptop sits on the lectern below the clock.',
    'The student raising her hand has an open notebook.',
    'Several students taking notes are sitting in the front row.'
  ]
};
function roleLesson(t) {
  return {id:'role-'+t.t, t:t.t, task:t, ...ROLE_STUDY[t.t]};
}
function sceneWords(p) {
  if (p.task) return p.words;
  const box = document.createElement('div');
  box.innerHTML = SCENES[p.id];
  return Array.from(box.querySelectorAll('[data-n]'), g => g.dataset.n.split('|'));
}
function sceneLabel(p) {
  const s = P.sceneStudy?.[p.id], total = sceneWords(p).length;
  if (!s || s.words.length < total) return `背词 ${s?.words.length || 0}/${total}`;
  return s.line < (p.lines || sceneLines[p.id]).length ? `听写 ${s.line}/${(p.lines || sceneLines[p.id]).length}` : p.task ? '进入扮演' : '进入描述';
}
function studyScene(p) {
  const words = sceneWords(p), lines = p.lines || sceneLines[p.id];
  const finish = () => p.task ? role(p.task) : picture(p);
  P.sceneStudy ||= {};
  const s = P.sceneStudy[p.id] ||= { words: [], line: 0 };
  const queue = words.filter(([en]) => !s.words.includes(en));
  const heading = stage => backBtn + '<h1>' + esc(p.t) + '</h1><p class="sub">' +
    ['背词', '听写', p.task ? '角色扮演' : '描述'].map((name, i) => i === stage ? '<b>【' + name + '】</b>' : name).join(' → ') + '</p>';
  function word() {
    if (!queue.length) { if (!s.line) toast('词语全部掌握，听听它们在句子里怎么用！'); return sentence(); }
    const [en, zh] = queue[0];
    deep(heading(0) + `<p>已掌握 ${s.words.length} / ${words.length}</p>
      <div class="card"><h2>${esc(zh)}</h2><p class="sub">${toks(en).length} 个词 · 首字母 ${esc(en[0])}</p>
      <form id="spell"><input type="text" class="type" autocorrect="off" id="in" lang="en" aria-label="拼写英文" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文">
      <p id="feedback" aria-live="polite"></p><div class="row"><button class="pri" id="checkWord">核对</button><button type="button" id="reveal">先看答案</button><button type="button" id="sound">听发音</button></div></form></div>`);
    bindBack();
    const input = $('#in');
    input.focus();
    $('#sound').onclick = () => say(en, { dictation: true });
    const check = pass => {
      reward('W',p.id+'|'+en,pass);
      input.readOnly = true;
      $('#reveal').hidden = true;
      queue.shift();
      if (pass) { s.words.push(en); save(); } else {queue.push([en, zh]); remember(en,{zh});}
      $('#feedback').textContent = (pass ? '正确 · ' : '稍后再背 · ') + en;
      $('#feedback').insertAdjacentHTML('beforeend','　<button type="button" id="sceneDef">词典详情</button>'); $('#sceneDef').onclick=()=>showDefinition(en,{zh});
      $('#checkWord').textContent = queue.length ? '继续背词' : '开始听写';
      $('#spell').onsubmit = e => { e.preventDefault(); word(); };
      $('#sound').click();
    };
    $('#reveal').onclick = () => check(false);
    $('#spell').onsubmit = e => { e.preventDefault(); check(toks(input.value).join(' ') === toks(en).join(' ')); };
  }
  function sentence() {
    if (s.line >= lines.length) return finish();
    dictRun(lines, { start: s.line, title: heading(1), advance: n => { s.line = n; save(); }, endLabel: p.task ? '开始角色扮演' : '进入场景描述', finish });
  }
  word();
}

// Import plain data only. Raw SVG, scripts, URLs and supplied regular expressions are never evaluated.
function compilePack(x) {
  function check(ok,msg) { if(!ok) throw Error(msg); }
  const clean=(t,n=160)=>typeof t==='string' && t.trim().length && t.length<=n && !/[<>&|]/.test(t);
  check(x?.kind==='harry-scene-v1' && typeof x.id==='string' && /^[a-z][a-z0-9-]{2,40}$/.test(x.id),'请使用 harry-scene-v1 场景文件');
  check(clean(x.title,36)&&clean(x.prompt,280)&&clean(x.reference,900),'请检查标题、问题和参考回答');
  check(Array.isArray(x.words)&&x.words.length>=3&&x.words.length<=12&&Array.isArray(x.lines)&&x.lines.length>=2&&x.lines.length<=8,'需要 3 至 12 个词和 2 至 8 句听写');
  const id='pack-'+x.id, seen=new Set(), lines=[], pts=[];
  for(const [en,zh] of x.lines) {
    check(clean(en,240)&&clean(zh,240)&&/[a-z]/i.test(en)&&!Object.prototype.hasOwnProperty.call(TRANSLATIONS,en),'句子无效或与已有题目重复');
    lines.push(en);
  }
  check(new Set(lines).size===lines.length,'请勿重复句子');
  const body=x.words.map(([en,zh,shapes])=>{
    check(clean(en,52)&&/^[a-zA-Z]+(?:[ -][a-zA-Z]+)*$/.test(en)&&!seen.has(en.toLowerCase())&&clean(zh,40),'请检查英文词条、释义和重复项');
    seen.add(en.toLowerCase());
    check(lines.some(s=>s.toLowerCase().includes(en.toLowerCase())), '听写缺少 '+en);
    if(x.reference.toLowerCase().includes(en.toLowerCase())) pts.push([zh,en,'Can you describe the '+en+'?']);
    check(Array.isArray(shapes)&&shapes.length>0&&shapes.length<=18,'每个词需要 1 至 18 个图形');
    const art=shapes.map(([kind,fill,...v])=>{
      check(typeof fill==='string'&&/^#[a-fA-F0-9]{6}$/.test(fill)&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=600),'绘图颜色或坐标有误');
      const [a,b,c,d]=v;
      if(kind==='box'&&v.length===4&&c&&d&&a+c<=600&&b+d<=380)return `<rect x="${a}" y="${b}" width="${c}" height="${d}" rx="7" fill="${fill}"/>`;
      if(kind==='oval'&&v.length===4&&c&&d&&a>=c&&b>=d&&a+c<=600&&b+d<=380)return `<ellipse cx="${a}" cy="${b}" rx="${c}" ry="${d}" fill="${fill}"/>`;
      if(kind==='poly'&&v.length>=6&&v.length<=32&&v.length%2===0&&v.every((n,i)=>!(i%2)||n<=380))return `<polygon points="${v.join(' ')}" fill="${fill}"/>`;
      throw Error('图形格式或边界有误：'+en);
    }).join('');
    return `<g class="obj" tabindex="0" role="button" aria-label="${en}" data-n="${en}|${esc(zh)}">${art}</g>`;
  }).join('');
  check(pts.length>=3,'参考回答至少使用三个场景词');
  check(!SCENES[id],'该场景已存在，换一个 id 再导入');
  return ()=> {
    SCENES[id]='<svg viewBox="0 0 600 380" stroke="#43302e" stroke-width="3" stroke-linejoin="round"><path fill="#fff1b5" d="M0 0H600V380H0Z"/><path fill="#eac595" d="M0 280H600V380H0Z"/>'+body+'</svg>';
    sceneLines[id]=lines;
    for(const [en,zh] of x.lines) TRANSLATIONS[en]=zh;
    PICS.push({id,t:x.title,q:x.prompt,ref:x.reference,pts,custom:true});
  };
}
async function installPack(file){
  try{
    if(file.size>65536) throw Error('场景文件需小于 64 KB');
    const item=JSON.parse(await file.text()), add=compilePack(item);
    const packs=await Host.kv.get('scenePacks')||[];
    await Host.kv.set('scenePacks',packs.concat([item]));
    add(); go('scene'); toast('已加入 '+item.title);
  }catch(e){toast('导入失败 · '+e.message);}
}
async function sceneList() {
  const pics = (await Host.kv.get('pics')) || [];
  const fan = PICS.map((p,i)=>p.series ? `<button data-p="${i}"><span class="sketch">${SCENES[p.id].replace(/<g class="obj"[^>]+>/g,'<g>')}</span><b>${p.t}</b><small>${sceneLabel(p)}</small></button>` : '').join('');
  top(`<h1>场景口语</h1><p class="sub">用语音转文字描述图片，提交后查看要点得分。打字练习计入写作。</p><h2>老友记 · 简笔画</h2><p class="sub">看图认地点，背 6 个词，听写 3 句，再用自己的话讲一讲。</p><div class="fanGrid">${fan}</div><h2>我的定制场景</h2><button id="importPack">导入 GPT 场景 JSON</button><ul class="list card">${PICS.map((p,i)=>p.custom?`<li><button class="item" data-p="${i}"><b>${esc(p.t)}</b><span class="end">${sceneLabel(p)}</span></button></li>`:'').join('')}</ul><h2>看图描述</h2><ul class="list card">${PICS.map((p, i) => p.series || p.custom ? '' : `<li><button class="item" data-p="${i}"><b>${p.t}</b><span class="end">${sceneLabel(p)}</span></button></li>`).join('')}${pics.map((p, i) => `<li class="row"><button class="item grow" data-o="${i}"><b>${esc(p.name)}</b><span class="end">我的图片</span></button><button class="txt" data-x="${i}">删除</button></li>`).join('')}</ul><button id="ap">放入自己的图片</button>
  <h2>角色扮演，完成任务</h2><ul class="list card">${TASKS.map((t, i) => `<li><button class="item" data-k="${i}"><span class="grow"><b>${t.t}</b><br><span class="sub">${t.goal}</span></span><span class="end">${sceneLabel(roleLesson(t))}</span></button></li>`).join('')}</ul>
  <h2>听对话，再论述</h2><ul class="list card">${TALKS.map((t, i) => `<li><button class="item" data-a="${i}"><b>${t.t}</b><span class="end">${t.who.join(' 和 ')}</span></button></li>`).join('')}</ul>`);
  $('#importPack').onclick=()=>pickFile('.json,application/json',fs=>installPack(fs[0]));
  on('[data-p]', x => studyScene(PICS[x.dataset.p])); on('[data-k]', x => studyScene(roleLesson(TASKS[x.dataset.k]))); on('[data-a]', x => talk(TALKS[x.dataset.a]));
  const free = p => ({ id: '', t: p.name, img: p.img, q: 'Describe this picture in detail. Then say how it makes you feel or what it reminds you of.', pts: [['说出地点或场合', '\\b(this|the) (picture|photo|image|is)|taken (in|at)|shows', 'Where was it taken?'], ['人物或主体', 'man|woman|people|person|child|student|worker|he |she |they |there (is|are)', 'Who or what is the main subject?'], ['正在发生的动作', '\\b(is|are) \\w+ing', 'What is happening?'], ['位置关系', 'left|right|background|foreground|middle|centre|center|next to|behind|front|above|beside', 'Where are things in the picture?'], ['推测', 'might|may|probably|perhaps|seem|look like|looks like|maybe|must be', 'What do you think happened before this?'], ['自己的看法', '\\bI |my |me ', 'What do you think about it?']], ref: 'This picture was taken in ______. In the foreground, there is ______, and in the background I can see ______. The people are ______, so they might be ______. It reminds me of ______.' });
  on('[data-o]', x => picture(free(pics[x.dataset.o]))); on('[data-x]', async x => { pics.splice(+x.dataset.x, 1); await Host.kv.set('pics', pics); sceneList(); });
  $('#ap').onclick = () => pickFile('image/*', async fs => { for (const f of fs) { const im = await createImageBitmap(f).catch(() => null); if (!im) { toast(f.name + ' 打不开'); continue; } const k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); pics.push({ name: f.name.replace(/\.[^.]+$/, ''), img: c.toDataURL('image/jpeg', .85) }); } await Host.kv.set('pics', pics); sceneList(); });
}
function picture(p) {
  deep(`${backBtn}<h1>${esc(p.t)}</h1><p class="en">${esc(p.q)}</p><div class="scene">${p.img ? `<img src="${p.img}" alt="要描述的图片">` : SCENES[p.id]}</div><p class="sub" id="nm" aria-live="polite">${p.img ? '&nbsp;' : '点图里的东西，可以看到并听到它的英文。先自己说，卡住了再点。'}</p><div id="ans"></div><div id="res"></div>`); bindBack();
  const tap = g => { const [e, z] = g.dataset.n.split('|'); $('#nm').innerHTML = `<b class="en">${esc(e)}</b> ${esc(z)}`; say(e); };
  main.querySelectorAll('.obj').forEach(g => { g.onclick = () => tap(g); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(g); } }; });
  if (sceneLines[p.id]) {
    const again = document.createElement('button');
    again.textContent = '重新背词和听写';
    again.onclick = () => {
      if (!confirm('重新练习这个场景的全部词语和句子？')) return;
      delete P.sceneStudy[p.id]; save(); studyScene(p);
    };
    main.append(again);
  }
  freeAnswer(p, true);
}
function freeAnswer(p, picture = false) {
  function again() {
    answerBox($('#ans'), { done: (t, sec, spoke, url) => {
      responseReward(p.t, p.pts, t, spoke, false, picture);
      bump('sc');
      const el=$('#res');
      review(el, { pts:p.pts, ref:p.ref, t, sec, spoke, url, picture });
      const b=document.createElement('button');
      b.textContent='再说一遍';
      b.onclick=()=>{el.replaceChildren(); again();};
      el.append(b);
      el.scrollIntoView({block:'start'});
    }});
  }
  again();
}
function talk(a) {
  let stop = false; const lines = () => a.lines.map(([w, t]) => `<div class="say ${w ? 'me' : ''}"><small>${a.who[w]}</small><span class="en">${esc(t)}</span></div>`).join('');
  deep(`${backBtn}<h1>${esc(a.t)}</h1><p class="sub">先听 ${a.who.join(' 和 ')} 的对话，不看文字，听两遍再论述。</p><div class="row"><button class="pri" id="pl">🔊 播放对话</button><button id="tx">看文字</button></div><div id="lines" hidden>${lines()}</div><h2>你来说</h2><p class="en">${esc(a.q)}</p><div id="ans"></div><div id="res"></div>`); bindBack();
  let playing = false; $('#pl').onclick = async e => { const b = e.target; if (playing) { stop = true; Host.stop(); return; } playing = true; stop = false; b.textContent = '■ 停止'; try { for (const [w, t] of a.lines) { if (stop || !b.isConnected) break; await Host.speak(t, { who: w, rate: P.set.rate }); await new Promise(r => setTimeout(r, 250)); } } catch (x) { toast(x.message); } playing = false; b.textContent = '🔊 再听一遍'; };
  $('#tx').onclick = e => { const l = $('#lines'); l.hidden = !l.hidden; e.target.textContent = l.hidden ? '看文字' : '收起文字'; }; freeAnswer(a);
}
/* 逐轮对话：漏了关键信息，对方会追问，追问一次后给出参考说法再往下走 */
function role(k) {
  const log = [], score = []; let i = 0;
  const bubble = (me, t) => `<div class="say ${me ? 'me' : ''}"><small>${me ? '我' : k.role}</small><span class="en">${esc(t)}</span></div>`;
  const step = (ask, left, said) => {
    if (i >= k.turns.length) return end(); const u = k.turns[i], need = left || u.pts, line = ask || u.n; log.push([0, line]);
    deep(`${backBtn}<h1>${esc(k.t)}</h1><p class="sub">你的任务：${esc(k.goal)}</p><div>${log.map(([m, t]) => bubble(m, t)).join('')}</div><div class="card"><p><b>${ask ? '对方没听到：' + need.map(p => p[0]).join('、') : '第 ' + (i + 1) + ' 步，共 ' + k.turns.length + ' 步：' + esc(u.zh)}</b></p><div id="ans"></div><div class="row"><button class="txt" id="rp">🔊 再听对方说</button><button class="txt" id="hp">给我参考说法</button></div><p class="en" id="ht" hidden>${esc(u.m)}</p></div>`); bindBack();
    if (!i && !ask) {
      const reset = document.createElement('button');
      reset.textContent = '重新背词和听写';
      reset.onclick = () => {
        if (!confirm('重新练习这个角色的词语和句子？')) return;
        const lesson = roleLesson(k);
        delete P.sceneStudy[lesson.id]; save(); studyScene(lesson);
      };
      main.append(reset);
    }
    say(line);
    $('#rp').onclick = () => say(line); let helped = false; $('#hp').onclick = () => { helped = true; $('#ht').hidden = false; };
    answerBox($('#ans'), { label: '回答', rows: 3, done: (t,sec,spoke) => { responseReward(k.t+'|'+i,u.pts,(said||'')+' '+t,spoke,helped); log.push([1, t]); const full = (said || '') + ' ' + t, miss = need.filter(p => !hit(p, full)); if (!miss.length) { score.push(helped ? 1 : ask ? 1 : 2); i++; return step(); } if (!ask) return step(miss[0][2], miss, full); score.push(0); log.push([1, '（参考）' + u.m]); i++; step(); } });
    $('#ans').scrollIntoView({ block: 'center' });
  };
  const end = () => { bump('sc'); const last = { 2: '一次说清', 1: '经追问或提示完成', 0: '没说到关键信息' }; deep(`${backBtn}<h1>任务完成，做得好！${esc(k.t)}</h1><p>${k.turns.length} 步里 ${score.filter(s => s === 2).length} 步一次说清。</p><ul class="list card">${k.turns.map((u, j) => `<li><button class="item" data-s="${esc(u.m)}"><span class="grow"><b class="${['bad', 'warn', 'good'][score[j]]}">${last[score[j]]}</b> ${esc(u.zh)}<br><span class="en sub">${esc(u.m)}</span></span></button></li>`).join('')}</ul><p class="sub">点一行可以听参考说法。</p><div class="row"><button class="pri" id="ag">再来一次</button><button data-back>换一个任务</button></div>`); bindBack(); on('[data-s]', x => say(x.dataset.s)); $('#ag').onclick = () => role(k); };
  step();
}

/* ---------- 启动 ---------- */
/* 电脑版：把“单词书”文件夹里新放的文件自动读进来 */
async function scanFolder() {
  const l = await Host.pc.list().catch(() => []), bad = [];
  for (const f of l) { const src = f.name + '|' + f.size + '|' + f.time; if (books.some(b => b.src === src) || (P.set.skip || []).includes(src)) continue;
    try { const e = await Parse.readBook(f.name, await Host.pc.file('book', f.name), progress('读取新单词书：' + f.name)); if (!e.length) throw new Error('没找到单词'); P.set.book = await addBook(f.name.replace(/\.[^.]+$/, ''), e, src); save(); } catch (e) { if (e.message === '已停下') return; bad.push(f.name + '：' + e.message); } }
  leave = null; if (bad.length) toast(bad.join('；'));
}
/* 手机版：从微信等应用“用其他应用打开”传来的文件 */
window.nativeFile = async (name, b64) => { await ready; $('#dogNudge')?.remove(); const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const f = new File([u], name); if (/\.json$/i.test(name)) { if(f.size<=65536 && await f.text().then(t=>{try{return JSON.parse(t).kind==='harry-scene-v1';}catch{return false;}})) return installPack(f); return importProgress(f); } nav('words'); askKind([f]); };
const ready = (async () => {
  P = await Host.kv.get('prog'); if (!P && Host.pc) { const t = await Host.pc.restore().catch(() => ''); if (t) P = JSON.parse(t); } P = Object.assign(blank(), P);
  Parse.loadDict(await fetch('data/dict.tsv').then(r => r.text()));
  Parse.loadStudyTerms(await fetch('data/study.tsv').then(r=>r.ok?r.text():'').catch(()=>''));
  const s = await seeds().catch(() => ({})); books = Object.keys(s).map((n, i) => ({ id: 'seed' + i, name: n, n: s[n].length, built: 1 })).concat((await Host.kv.get('books')) || []);
  for(const item of await Host.kv.get('scenePacks')||[]) { try{compilePack(item)();}catch(e){console.warn(e.message);} }
  nav('home'); if (Host.pc) await scanFolder(); await home(); nudge(); startWifi(); if (Host.android) Native.ready();
})().catch(e => { main.innerHTML = `<p class="load">打不开：${esc(e.message)}</p>`; });
window.toast = toast;
})();
