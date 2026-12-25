/* 自动测试：node test.js。自己起一个测试服务（8779 端口、临时目录），不碰真实进度。
   Requires puppeteer-core and Edge. */
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const pp = require('puppeteer-core'), WWW = path.join(__dirname, '..', 'www');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ielts-')), sl = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? '通过' : '失败', n, c ? '' : JSON.stringify(x)); };
const PY = process.env.PYTHON || 'python', URL0 = 'http://127.0.0.1:8779/';
const mock = () => { window.LOG = []; window.Native = { ready() {}, speak(t, r, q, id) { window.question=t; LOG.push(q); setTimeout(() => nativeDone(id, true, ''), 20); }, stopSpeak() {}, canListen: () => true, listen(id) { setTimeout(() => nativeStt(id,'I have a sore throat and a cough', ''), 60); }, stopListen(id) { nativeSttEnd(id,''); }, speechDialog(id) {nativeDone(id,true,'in London');}, ocr(x, id) { nativeDone(id, true, JSON.stringify([[10, 10, 90, 30, 'capsule'], [100, 10, 160, 30, 'n.胶囊']])); }, saveFile(n) { LOG.push('save ' + n); } }; };
async function page(b, android) {
  const p = await (await b.createBrowserContext()).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); await p.setViewport({ width: 393, height: 820 });
  if (android) await p.evaluateOnNewDocument(mock); await p.goto(URL0); await p.waitForSelector('.days',{timeout:7500}); if(await p.$('#dogLater')) await p.click('#dogLater'); p.tx = s => p.$eval(s, e => e.innerText); p.tab = async t => { await p.click(`[data-tab=${t}]`); await sl(250); };
  p.up = async (s, f) => { const [c] = await Promise.all([p.waitForFileChooser(), p.click(s)]); await c.accept([f]); }; return p;
}
async function passRole(p,index) {
  await p.click('[data-k="'+index+'"]');
  await p.evaluate(i=>{
    const data=ROLE_STUDY[TASKS[i].t], $=s=>document.querySelector(s);
    for(const [en] of data.words) {
      if($('#ans') || $('#sp')) throw Error('role lock');
      $('#in').value=en; $('#checkWord').click(); $('#checkWord').click();
    }
    for(const line of data.lines) {
      if($('#ans')) throw Error('early role');
      $('#in').value=line; $('#ok').click();
      if(!$('.translation').textContent.includes(TRANSLATIONS[line])) throw Error('translation');
      $('#ok').click();
    }
    if(!$('#ans')) throw Error('missing role');
  },index);
}
const T = {
  '扫描释义核验与批量确认': async b=>{
    const p=await page(b,true);
    await p.evaluate(async()=>{
      const list=[{w:'Emily',zh:'甲、李某某'},{w:'orange juice',zh:'识别字样'},
        ...Array.from({length:34},(_,i)=>({w:'five penguins '+i,zh:'核对内容'+i}))];
      await Host.kv.set('book:btest',list);
      await Host.kv.set('books',[{id:'btest',name:'旧同步词表',n:list.length,rev:1}]);
      const prog=await Host.kv.get('prog')||{set:{rate:1}};
      prog.set.book='btest';await Host.kv.set('prog',prog);
    });
    await p.reload();await p.waitForSelector('.days');if(await p.$('#dogLater'))await p.click('#dogLater');
    await p.tab('words');await p.click('#see');await p.waitForSelector('#reviewBook',{timeout:5000});
    ok('旧同步词表可识别来源，短语按完整词条查开源词典',(await p.tx('#ls')).includes('橘子汁') &&
      !/Emily|识别字样|核对内容/.test(await p.tx('#ls')));
    await p.click('#reviewBook');await p.waitForSelector('#confirmChecked');
    ok('可疑署名只允许更正，未勾选时不能直接加入',!await p.$('[data-pick="0"]') && await p.$eval('#confirmChecked',e=>e.disabled));
    await p.setViewport({width:320,height:680});
    ok('待核对在窄屏不溢出',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('#reviewList .row')].every(row=>row.scrollWidth<=row.clientWidth+1)));
    await p.click('[data-pick="1"]');await p.click('#nextReview');
    ok('翻页保留勾选', (await p.tx('#reviewCount')).includes('2 / 2') && (await p.tx('#confirmChecked')).includes('1'));
    await p.type('#reviewQuery','penguins 32');await p.click('[data-pick="0"]');
    ok('跨页搜索只选中指定原词条',(await p.tx('#confirmChecked')).includes('2') &&
       await p.$$eval('[data-check]',a=>a.length===1 && a[0].innerText.includes('32')));
    await p.click('#confirmChecked');
    await p.waitForFunction(()=>document.querySelector('h1')?.innerText.includes('33'),{timeout:5000});
    const rows=await p.evaluate(async()=>(await Host.kv.get('book:btest')).filter(e=>e.verified).map(e=>e.zh));
    ok('只确认勾选过的原文，其他候选保持待核对',JSON.stringify(rows)===JSON.stringify(['核对内容0','核对内容32']) && !p.errs.length,{rows,errors:p.errs});
  },
  '扫描释义核验': async b=>{
    const p=await page(b,true);
    const checks=await p.evaluate(async()=>{
      const credits={w:'Emily',zh:'甲、李某某'},bad={w:'thousand',zh:'干',p:'/BAD/',syn:'BAD',s:'BAD'};
      const phrase={w:'end of term',zh:'错误配对'},unknown={w:'five penguins',zh:'误认短语'};
      const edited={w:'harbour',zh:'我核对过的词义',verified:true};
      const items=[credits,bad,phrase,unknown,edited];
      await Host.kv.set('book:bscan',items);
      await Host.kv.set('books',[{id:'bscan',src:'sample.pdf|123|1',name:'旧扫描',n:items.length,rev:4}]);
      await Host.kv.set('mistakes',[['emily',credits],['thousand',bad],['end of term',phrase]]);
      const prog=await Host.kv.get('prog')||{set:{rate:1}};prog.set.book='bscan';prog.set.mode='card';
      await Host.kv.set('prog',prog);
      const project=(e)=>Parse.studyEntry(e,true);
      const cleaned=project(bad);
      return {
        credit:!Parse.fromLine('甲、李某某、Emily、张某、乙').length && !project(credits) &&
          !project({w:'John',zh:'甲、张某'}) && Parse.scannedBook({},items),
        safe:cleaned?.zh.includes('千') && !JSON.stringify(cleaned).includes('BAD') &&
          project({w:'waist',zh:'易混'})?.zh.includes('腰') && !project(unknown) &&
          project({w:'major',zh:'某某'})?.zh.includes('专业') && project(phrase)?.zh==='学期末',
        sources:Parse.studyEntry({...bad,scan:true})?.zh===cleaned.zh && project(edited)===edited &&
          Parse.studyEntry(phrase)===phrase && !Parse.scannedBook({scan:false},[phrase]) &&
          Parse.scannedBook({src:'sample.pdf|10|20'},[]) && Parse.scannedBook({scan:true},[]),
        name:Parse.look('Emily')?.zh.includes('女子名') && project({...credits,verified:true,zh:'埃米莉'})?.zh==='埃米莉'
      };
    });
    ok('名单、错误释义、未知短语和手动更正分别处理',Object.values(checks).every(Boolean),checks);
    await p.reload();await p.waitForSelector('.days');if(await p.$('#dogLater'))await p.click('#dogLater');
    await p.tab('words');await p.click('#see');await p.waitForSelector('#reviewBook',{timeout:5000});
    const text=await p.tx('#ls');
    ok('词表只显示可信释义',!/(?:Emily|李某某|错误配对|BAD|误认短语|干)/.test(text) &&
      text.includes('千') && text.includes('学期末') && text.includes('我核对过的词义') && (await p.tx('#reviewBook')).includes('2'),text);
    await p.click('#ls [data-s="thousand"]');await p.waitForSelector('#definition');
    ok('详情不再追加扫描错义',(await p.tx('#cnDef')).includes('千') && !/词书|BAD|干/.test(await p.tx('#definition')));
    await p.click('#closeDef');await p.click('#reviewBook');await p.waitForSelector('[data-check]');
    await p.click('[data-check="0"]');await p.waitForSelector('#definition');
    ok('名单中的名字仍能单独查词',(await p.tx('#cnDef')).includes('女子名') && !(await p.tx('#definition')).includes('李某某'));
    await p.click('#closeDef');await p.tab('words');await p.click('#more');await p.waitForSelector('#rev');
    await p.click('#rev');ok('实际背词卡片不用扫描内容',(await p.tx('.word'))==='thousand' &&
      (await p.tx('#inf')).includes('千') && !/BAD|干/.test(await p.tx('#inf')));
    await p.tab('words');await p.click('#wrongBook');await p.waitForSelector('[data-wrong]');
    const wrong=await p.tx('#wrongList');
    await p.click('[data-wrong]');await p.waitForSelector('#definition');
    ok('旧错词和查词弹窗均不再显示误配',!/(Emily|李某某|错误配对|BAD|干)/.test(wrong+await p.tx('#definition')) &&
      wrong.includes('千') && wrong.includes('学期末'),wrong);
    ok('隔离保留原始词书和历史记录',await p.evaluate(async()=>
      (await Host.kv.get('book:bscan'))[1].zh==='干' && (await Host.kv.get('mistakes')).length===3));
    await p.click('#closeDef');await p.tab('words');await p.click('#see');await p.waitForSelector('#reviewBook');
    await p.click('#reviewBook');await p.waitForSelector('[data-restore="1"]');
    await p.evaluate(()=>{const input=['five penguins','五只企鹅'];window.prompt=()=>input.shift();});
    await p.click('[data-restore="1"]');await p.waitForFunction(()=>document.querySelectorAll('[data-restore]').length===1,{timeout:4000});
    await p.tab('words');await p.click('#see');await p.waitForSelector('#ls');
    ok('手动核对的短语可练习，其他条目仍受保护',(await p.tx('#ls')).includes('五只企鹅') && !/BAD|李某某/.test(await p.tx('#ls')));
  },
  '书前编目隔离': async b=>{
    const p=await page(b,true);
    const result=await p.evaluate(async()=>{
      const noise={w:'III',zh:'甲②乙'}, word={w:'receptionist',zh:'接待员'};
      await Host.kv.set('book:cip',[noise,word]);
      await Host.kv.set('books',[{id:'cip',name:'旧版扫描',n:2}]);
      await Host.kv.set('mistakes',[['iii',noise],['receptionist',word]]);
      const prog=await Host.kv.get('prog')||{set:{rate:1}};
      prog.set.book='cip';await Host.kv.set('prog',prog);
      const boxes=lines=>lines.map((s,i)=>[0,i*40,300,i*40+24,s]);
      const cip=['图书在版编目（CIP）数据','ISBN978-7-000-12345-6'];
      const notes=Parse.wordsFromBoxes(boxes(['advanced course 高级课程（注意d）','contamination n.污染（=pollution）']));
      return {
        old:Parse.suspect(noise) && Parse.suspect({...noise,w:'Ⅲ'},true) && !Parse.suspect({...noise,verified:true},true),
        line:!Parse.fromLine('①甲②乙III.①英语一词汇一高等教育').length,
        notes:notes.length===2 && notes[0].zh==='高级课程（注意d）' && notes[1].zh.endsWith('污染（=pollution）'),
        page:!Parse.wordsFromBoxes(boxes([...cip,'III','甲②乙']),true).length,
        mixed:Parse.wordsFromBoxes(boxes([...cip,'apple n. 苹果'])).some(e=>e.w==='apple'),
        valid:['mix','civil','ill','civic','III'].every(w=>!Parse.suspect({w,zh:'三'},true)) &&
          Parse.look('III')?.zh.includes('罗马数字3'),
        dedupe:Parse.dedupe([{...noise,scan:true},{w:'III',zh:'三',scan:true}])[0].zh==='三'
      };
    });
    ok('跳过编目和分类编号，保留合页正文、正常释义和人工更正',Object.values(result).every(Boolean),result);
    await p.reload();await p.waitForSelector('.days');if(await p.$('#dogLater'))await p.click('#dogLater');
    await p.tab('words');await p.click('#see');await p.waitForSelector('#reviewBook',{timeout:4000});
    ok('旧书误配只留待核对',!(await p.tx('#ls')).includes('III') && (await p.tx('#ls')).includes('receptionist') &&
      await p.evaluate(async()=>(await Host.kv.get('book:cip')).length===2));
    await p.click('#reviewBook');await p.waitForSelector('[data-check]');await p.click('[data-check]');await p.waitForSelector('#definition');
    ok('查词保留罗马数字义，不把待核对的文字当成释义',(await p.tx('#cnDef')).includes('罗马数字3') &&
      !(await p.tx('#definition')).includes('甲②乙'));
    await p.click('#closeDef');await p.tab('words');await p.click('#more');await p.waitForSelector('.stage .word',{timeout:4000});
    ok('练习仅出正文词条',(await p.tx('.stage .word'))==='receptionist');
    await p.tab('words');await p.click('#wrongBook');await p.waitForSelector('#wrongList');
    ok('错词本隐藏编目但保留原始记录',!(await p.tx('#wrongList')).includes('III') && (await p.tx('#wrongList')).includes('receptionist') &&
      await p.evaluate(async()=>(await Host.kv.get('mistakes')).length===2));
  },
  '内置开源词典': async b=>{
    const folder=path.join(WWW,'data','wordnet'), zip=require('zlib');
    const stats=JSON.parse(fs.readFileSync(path.join(folder,'catalog.json'),'utf8'));
    let words=0,senses=0,examples=0,translated=0,misplaced=0;
    for(let i=0;i<64;i++){
      const rows=JSON.parse(zip.gunzipSync(fs.readFileSync(path.join(folder,String(i).padStart(2,'0')+'.bin'))));
      for(const [w,item] of Object.entries(rows)){
        let slot=0;
        for(const c of w) slot=(slot*31+c.codePointAt(0))%64;
        if(slot!==i) misplaced++;
        if(item.base) continue;
        words++;senses+=item.s.length;
        for(const [,en,zh,,example] of item.s){
          if(!en) throw Error('Empty definition '+w);
          if(zh) translated++;
          if(example) examples++;
        }
      }
    }
    ok('离线词典分块及计数',!misplaced && words>150000 && words===stats.headwords && senses===stats.senses &&
       examples===stats.examples && stats.translated===translated,{words,senses,examples,translated,misplaced});
    const p=await page(b,true);
    await p.evaluate(()=>{
      const old=window.fetch;
      window.wordRequests=[];
      window.fetch=(url,options)=>{
        const local=new URL(url,location.href);
        if(local.origin!==location.origin) throw Error('External lookup');
        if(local.pathname.includes('/wordnet/')) wordRequests.push(local.pathname);
        return old(url,options);
      };
    });
    await p.tab('words');await p.click('#dictionary');await p.waitForSelector('#openWordCount');
    await p.waitForFunction(()=>document.querySelector('#openWordCount').textContent.includes('义项'),{timeout:5000});
    await p.click('#openLicense summary');
    await p.waitForFunction(()=>document.querySelector('#openLicense pre').innerText.includes('Princeton'),{timeout:5000});
    ok('已内置且有许可，无需手工导入', (await p.tx('main')).includes('Open English Wordnet') &&
      (await p.tx('#openLicense pre')).includes('Chinese Open WordNet') && !await p.evaluate(()=>wordRequests.some(s=>s.endsWith('.bin'))));
    await p.click('#openLicense summary');
    await p.type('#searchWord input','receptionist');await p.click('#searchWord button');
    await p.waitForSelector('#longDef .senses');
    ok('查接待员的中文、英文及音标',(await p.tx('#cnDef')).includes('接待员') && (await p.tx('#longDef')).includes('receive visitors') &&
      (await p.tx('#wordIpa')).includes('sɛp') && await p.evaluate(()=>wordRequests.filter(s=>s.endsWith('.bin')).length===1));
    async function lookup(word){
      await p.evaluate(word=>{
        const f=document.querySelector('#lookAgain');
        f.querySelector('input').value=word;f.querySelector('button').click();
      },word);
      await p.waitForSelector('#longDef .senses',{timeout:5000});
    }
    await lookup('schedule');
    ok('分列英美音标和核心词标记',/英 .*美 /.test(await p.tx('#wordIpa')) && await p.$eval('#coreLabel',e=>!e.hidden));
    await lookup('bank');
    const documentText=await p.tx('#longDef');
    ok('区分河岸、银行两种词义，例句对应本词', ['银行','岸','bank'].every(x=>documentText.includes(x)) &&
       !!await p.$('#longDef .senseExample') && !!await p.$('#longDef details'));
    await lookup('train station');
    ok('短语和近义词可查',(await p.tx('#longDef')).includes('火车站') && !(await p.tx('#definition')).includes('没有查到'));
    await p.click('#longDef [data-define="railway station"]');
    await p.waitForSelector('#longDef .senses');
    ok('点近义词切换词条',await p.tx('#headword')==='railway station');
    await lookup('read');ok('保留多个音标',(await p.tx('#wordIpa')).split('/').length>=5);
    await lookup('geese');ok('不规则复数能找到原形', (await p.tx('#longDef')).includes('goose'));
    await lookup('book');ok('普通名词排在同名专名之前', (await p.tx('#longDef .senses li')).includes('书籍'));
    await p.evaluate(()=>{for(const word of ['wrong','receive','reception']){
      const f=document.querySelector('#lookAgain');f.querySelector('input').value=word;f.querySelector('button').click();
    }});
    await p.waitForSelector('#longDef .senses');await sl(250);
    ok('快速切换保持最后一个词，界面无溢出',await p.tx('#headword')==='reception' &&
       (await p.tx('#longDef')).includes('招待会') && await p.$eval('#definition',el=>el.scrollWidth<=el.clientWidth+1));
    ok('词典页面无报错',!p.errs.length,p.errs);
  },
  '词典与错词': async b=>{
    const p=await page(b,true);
    const sentence='She works as a receptionist at a dental clinic.';
    const noise=['euec','IE','CHINA MACHINE PRESS','club.topsage.com','forum-63-1.html','mp','com'];
    const flagged=await p.evaluate(async ({sentence,noise})=>{
      const list=noise.map((w,i)=>({w,zh:['完美/更新版','[计] 中断启动','附赠光盘','','','上','[计] 计算机输出缩微胶片'][i]}));
      list.push({w:'receptionist',zh:'接待员'});
      await Host.kv.set('book:old',list);
      await Host.kv.set('books',[{id:'old',name:'旧扫描词书',n:list.length}]);
      const prog=await Host.kv.get('prog')||{set:{rate:1}};
      prog.sents=[sentence];prog.set.book='old';await Host.kv.set('prog',prog);
      const boxes=[[0,0,50,20,'机经词汇'],[60,0,180,22,'endofterm学期末'],[190,0,440,22,'assignment[esainmant]n.作业'],[0,30,55,50,'www.TopSage.com']];
      const found=Parse.wordsFromBoxes(boxes);
      return [list.filter(x=>Parse.suspect(x,true)).length,found.map(e=>[e.w,e.zh]),Parse.baseWord('receptionists')?.w];
    },{sentence,noise});
    const merged=await p.evaluate(()=>Parse.wordsFromBoxes([[0,0,410,40,'机geographical [d3i:agraefikladj地理学的'],[0,60,400,100,'机经advancedcourse高级课程'],[0,120,400,159,'机避boarding school 住宿学校']]).map(e=>[e.w,e.zh]));
    ok('侧栏标签与正文粘连',JSON.stringify(merged)===JSON.stringify([['geographical','地理学的'],['advanced course','高级课程'],['boarding school','住宿学校']]),merged);
    ok('七项噪声、同框释义、词形',JSON.stringify(flagged)===JSON.stringify([7,[['end of term','学期末'],['assignment','n. 作业']],'receptionist']),flagged);
    await p.reload();await p.waitForSelector('.days'); if(await p.$('#dogLater')) await p.click('#dogLater');
    await p.tab('words');await p.click('#see');await p.waitForSelector('#reviewBook');
    ok('旧书隔离保留原始记录',(await p.tx('#reviewBook')).includes('7') && !(await p.tx('#ls')).includes('topsage') &&
       await p.evaluate(async()=>(await Host.kv.get('book:old')).length===8));
    await p.click('#ls [data-s]');await p.waitForSelector('#definition');await p.click('#closeDef');
    await p.tab('words');await p.click('#dictionary');await p.waitForSelector('#loadDict');
    const f=path.join(tmp,'my-dictionary.csv');
    fs.writeFileSync(f,'word,translation,example\nreceptionist,"前台,接待人员",Ask the receptionist.\n');
    await p.up('#loadDict',f);
    await p.waitForFunction(()=>document.querySelector('#lexStatus')?.innerText.includes('已导入'),{timeout:4000});
    await p.reload();await p.waitForSelector('.days');if(await p.$('#dogLater')) await p.click('#dogLater');
    await p.tab('dict');await p.click('[data-l="9"]');await p.type('#in',sentence.replace('receptionist','reception'));
    await p.click('#ok');await p.click('#out .miss');
    await p.waitForFunction(()=>document.querySelector('#ownDefinition')?.innerText.includes('接待人员') && document.querySelector('#longDef')?.innerText.includes('secretary'),{timeout:5000});
    ok('点正确用词查自带词典和导入词典', (await p.tx('#headword'))==='receptionist' && (await p.tx('#definition')).includes(sentence));
    await p.click('.compare button');
    ok('对照误写词', (await p.tx('#headword'))==='reception' && (await p.tx('#cnDef')).includes('招待会'));
    await p.keyboard.press('Escape');await p.waitForSelector('#definition',{hidden:true});
    await p.click('#out .extra');await p.evaluate(()=>window.appBack());
    ok('关闭后原句、重试和得分保留',!!await p.$('#retry') && (await p.tx('.reward')).includes('0.1') && (await p.$eval('#in',x=>x.disabled)));
    await p.tab('words');await p.click('#wrongBook');await p.waitForSelector('[data-wrong]');
    await p.click('[data-wrong]');ok('错词本保留原句',(await p.tx('#definition')).includes(sentence));
    ok('小屏查词不溢出',await p.evaluate(()=>{const d=document.querySelector('#definition');return d.scrollWidth<=d.clientWidth+1;}));
    ok('查词无脚本错误',!p.errs.length,p.errs);
  },
  'MDX 本地查词': async b=>{
    const p=await page(b), z=require('zlib'), concat=Buffer.concat, buf=s=>Buffer.from(s);
    const num=(n,size=8)=>{const a=Buffer.alloc(size);a.writeUIntBE(n,size-4,4);return a;};
    const block=raw=>concat([buf('\x02\0\0\0'),z.deflateSync(raw).subarray(-4),z.deflateSync(raw)]);
    const d1=buf('@@@LINK=receptionist\n\0'),d2=buf('<div><script>alert(3)</script>诊所接待员<br>front desk</div>\x00');
    const rec=concat([d1,d2]), r1=rec.subarray(0,d1.length+14),r2=rec.subarray(r1.length);
    const label=w=>concat([buf('\0'),buf(String.fromCharCode(w.length)),buf(w+'\0')]);
    const keys=concat([num(0),buf('clerk\0'),num(d1.length),buf('receptionist\0')]);
    const info=concat([num(2),label('clerk'),label('receptionist'),num(block(keys).length),num(keys.length)]);
    const head=Buffer.from('<Dictionary GeneratedByEngineVersion="2.0" Encoding="UTF-8" Encrypted="No"/>\0','utf16le');
    const file=concat([num(head.length,4),head,num(0,4),num(1),num(2),num(info.length),num(block(info).length),num(block(keys).length),num(0,4),block(info),block(keys),
      num(2),num(2),num(32),num(block(r1).length+block(r2).length),num(block(r1).length),num(r1.length),num(block(r2).length),num(r2.length),block(r1),block(r2)]);
    const pathMdx=path.join(tmp,'sample.mdx');fs.writeFileSync(pathMdx,file);
    await p.tab('words');await p.click('#dictionary');await p.waitForSelector('#loadDict');await p.up('#loadDict',pathMdx);
    await p.waitForFunction(()=>document.querySelector('#lexStatus')?.innerText && !document.querySelector('#loadDict')?.disabled,{timeout:5000});
    const result=await p.tx('#lexStatus');
    fs.unlinkSync(pathMdx);
    ok('MDX 压缩索引导入',result.includes('已导入 2'),result);
    await p.reload();await p.waitForSelector('.days');
    const data=await p.evaluate(async()=>{
      const [e]=await Lexicon.list();if(!e) return '';
      try {await Lexicon.install(new File(['bad'],e.name));} catch{}
      return await Lexicon.lookup(e,'Clerk');
    });
    ok('MDX 跨块释义、别名、安全文本与导入失败保留旧词典',data==='诊所接待员\nfront desk',data);
  },
  'Picture speaking estimate': async b => {
    const p=await page(b,true);
    const tabs=await p.$$eval('#nav button',els=>els.map(x=>x.dataset.tab));
    ok('edition tabs',tabs.join(',')==='home,words,dict,scene,companion,calendar'&&await p.$$eval('[data-t]',els=>els.length)===3,tabs);
    // Use completed scene preparation so these tests focus on assessment.
    await p.evaluate(async()=>{
      const sceneStudy={};
      for(const pic of PICS.slice(0,5)){
        const box=document.createElement('div');box.innerHTML=SCENES[pic.id];
        sceneStudy[pic.id]={words:Array.from(box.querySelectorAll('[data-n]'),g=>g.dataset.n.split('|')[0]),line:100};
      }
      const date=new Date(Date.now()-86400000);
      const d=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
      const attempts={['S|response:'+PICS[0].t]:{n:1,first:1},'S|response:unrelated':{n:1,first:0}};
      const data={kind:'ielts-progress',prog:{sceneStudy,words:{},days:{[d]:{old:{attempts}}}}};
      await nativeFile('history.json',btoa(unescape(encodeURIComponent(JSON.stringify(data)))));
    });
    const check=async(n)=>{
      await p.tab('calendar');
      const text=await p.$eval('.ability:nth-of-type(2)',el=>el.innerText);
      ok('spoken pictures '+n,text.includes('口语')&&text.includes(n+' 题 · 100%')&&text.includes('还差')===(n<5),text);
    };
    const submit=async()=>{await p.click('#ans [data-ok]');await p.waitForSelector('#res > button',{timeout:3000});};
    await check(1);
    await p.tab('scene');await p.click('[data-a="0"]');await p.click('#ans [data-system]');await submit();
    await p.tab('scene');await passRole(p,1);await p.click('#ans [data-system]');await p.click('#ans [data-ok]');await sl(100);
    await p.tab('scene');await p.click('[data-p="0"]');await p.type('#ans textarea','The train is here.');await submit();
    ok('text only',!(await p.$('[data-speaking]')));
    await check(1);
    for(let i=0;i<4;i++){
      await p.tab('scene');await p.click('[data-p="'+i+'"]');
      await p.evaluate(i=>{Native.speechDialog=id=>nativeDone(id,true,PICS[i].ref);},i);
      await p.click('#ans [data-system]');await submit();
      ok('coverage '+i,(await p.tx('[data-speaking]')).includes('100%'));
      if(i===0){
        await p.click('#res > button');await p.click('#ans [data-system]');await submit();
        await check(2);
      }
    }
    await check(5);
    ok('picture report errors',!p.errs.length,p.errs);
  },
  'Story PDF and spelling':async b=>{
    const pdf=path.join(tmp,'story.pdf'), book=await b.newPage();
    await book.setContent('<style>p{break-before:page}</style><main>Skip this cover.</main><p>Come here!<br>Mr. Green is waiting.</p><p>Are you ready? We can go now. Take my hand. We found it! Let us go home.</p>');
    await book.pdf({path:pdf});await book.close();
    for(const mobile of [false,true]){
      const p=await page(b,mobile);
      const size=()=>p.$eval('#in',e=>[e.offsetWidth,e.offsetHeight,getComputedStyle(e).fontSize,document.documentElement.scrollWidth<=innerWidth]);
      await p.setViewport({width:mobile?360:1280,height:840});
      await p.tab('words');await p.click('[data-m=type]');await sl(150);await p.click('#more');await p.waitForSelector('#in');
      const reference=await size();
      await p.tab('scene');await p.click('[data-p="0"]');const actual=await size();
      ok('spelling dimensions '+actual,actual.join()===reference.join()&&actual[3],reference);
      await p.type('#in','train');await p.keyboard.press('Enter');
      ok('scene keyboard',await p.$eval('#in',x=>x.readOnly));
      await p.tab('dict');await p.up('#storyPdf',pdf);await p.waitForSelector('#firstPage',{timeout:6000});
      await p.$eval('#firstPage',x=>x.value=2);await p.click('#extractStory');
      await p.waitForFunction(()=>document.querySelector('#saveStory')||document.querySelector('#storyStatus').textContent.includes('失败'),{timeout:8000});
      const lines=await p.$$eval('#storyPreview .en',els=>els.map(e=>e.textContent));
      ok('short dialogue + selected pages '+mobile,lines.length===7&&lines[0]==='Come here!'&&lines[1]==='Mr. Green is waiting.',lines);
      await p.click('#toggleStory');ok('empty disabled',await p.$eval('#saveStory',el=>el.disabled));await p.click('#toggleStory');
      await p.click('#storyPreview label:nth-child(2) input');await p.click('#saveStory');
      ok('selection',/6 句/.test(await p.tx('[data-l="9"]'))&& /0\/6/.test(await p.tx('[data-story]')));
      await p.click('[data-story]');ok('group of five',/共 5 句/.test(await p.tx('h1')));
      await p.type('#in','Come here');await p.click('#ok');ok('first line',/Come here!/.test(await p.tx('#out')));
      await p.click('#ok');await sl(650);await p.reload();await p.waitForSelector('.days');await p.tab('dict');
      ok('resume after reload',/1\/6/.test(await p.tx('[data-story]')));
      await p.up('#storyPdf',pdf);await p.waitForSelector('#firstPage');await p.$eval('#firstPage',x=>x.value=2);await p.click('#extractStory');await p.waitForSelector('#saveStory');await p.click('#storyPreview label:nth-child(2) input');await p.click('#startStory');
      await p.type('#in','Are you ready');await p.click('#ok');ok('resume in order',/Are you ready/.test(await p.tx('#out')));
      await p.tab('dict');ok('no duplicates',(await p.$$('[data-story]')).length===1&&!p.errs.length,p.errs);
      await p.click('main details > summary');await p.click('#cl');ok('clear stories',!(await p.$('[data-story]')));
    }
  },
  'Custom scenes':async b=>{
    const p=await page(b,true);await p.tab('scene');
    for(const width of [360,1280]){
      await p.setViewport({width,height:820});
      ok('empty scene list hidden '+width,await p.$eval('#importPack + .list',e=>!e.childElementCount&&e.getClientRects().length===0));
    }
    await p.up('#importPack',path.join(__dirname,'../examples/palace-snow.json'));
    await p.waitForSelector('[data-p="10"]',{timeout:5000});
    for(const width of [1280,360]){
      await p.setViewport({width,height:820});
      ok('imported scene visible '+width,await p.$eval('#importPack + .list',e=>e.offsetHeight>40&&e.getBoundingClientRect().top>e.previousElementSibling.getBoundingClientRect().bottom));
    }
    await p.reload();await p.waitForSelector('.days');await p.tab('scene');
    await p.click('[data-p="10"]');
    ok('custom scene persists',!!await p.$('#spell')&&!p.errs.length,p.errs);
  },
  'Android speech sessions':async b=>{
    const p=await page(b,true);
    await p.evaluate(()=>{
      window.ids=[];
      Native.listen=id=>ids.push(id);
      Native.stopListen=id=>setTimeout(()=>{
        nativeStt(id,'I am studying engineering','');
        nativeSttEnd(id,'');
      },380);
    });
    await p.tab('scene');await p.click('[data-a="0"]');await p.click('#ans [data-mic]');
    await p.evaluate(()=>nativeStt(ids[0],'','I am'));
    await p.click('#ans [data-ok]');
    await p.waitForSelector('#res > button',{timeout:5000});
    ok('wait for final result',await p.evaluate(()=>document.querySelector('#ans textarea').value==='I am studying engineering'&&document.querySelector('#ans textarea').readOnly));
    await p.click('#res > button');await p.click('#ans [data-mic]');
    await p.evaluate(()=>{
      nativeStt(ids[1],'','at university');
      nativeStt(ids[0],'old answer','');
      nativeSttEnd(ids[0],'error 5');
    });
    ok('ignore late speech',await p.evaluate(()=>document.querySelector('#ans textarea').value==='at university'&&document.querySelector('#ans [data-mic]').classList.contains('rec')));
    await p.evaluate(()=>nativeSttEnd(ids[1],'error 5'));await sl(100);
    await p.click('#ans [data-system]');
    ok('append after error',await p.$eval('#ans textarea',e=>e.value)==='at university in London');
    await p.click('#ans [data-mic]');await p.evaluate(()=>nativeStt(ids[2],'this year',''));
    ok('resume after error',await p.$eval('#ans textarea',e=>e.value)==='at university in London this year'&&!p.errs.length,p.errs);
  },
  'Companion':async b=>{
    const p=await page(b,true);await p.setViewport({width:320,height:780});await p.tab('companion');
    const result=await p.evaluate(()=>{
      const $=s=>document.querySelector(s);
      for(const x of READINGS){
        $('[data-shelf="'+x.group+'"]').click();$('[data-read="'+x.id+'"]').click();
        if(!$('#reading')||!x.translation||!x.answer||document.body.scrollWidth>320) throw Error(x.id);
        $('#readAloud').click();$('#silence').click();$('#readDone').click();window.appBack();
      }
      return READINGS.length;
    });
    await sl(650);ok('read and save all cards',result===14&&await p.evaluate(async()=>Object.keys((await Host.kv.get('prog')).readCards).length===14)&&!p.errs.length,p.errs);
  },
  'Wi-Fi loopback':async b=>{
    const pc=await page(b), mobile=await page(b,true);
    await pc.click('#wifiPair');
    await pc.waitForSelector('#wifiCode textarea',{timeout:10000});
    const code=await pc.$eval('#wifiCode textarea',x=>x.value);
    const [pin,token]=code.split('/').slice(-2);
    ok('QR rendered',await pc.$eval('#wifiCode canvas',c=>c.width>160));
    const cert=new (require('crypto').X509Certificate)(fs.readFileSync(path.join(tmp,'data','wifi-private','tls.pem')));
    const send=(route,key,data)=>new Promise((resolve,reject)=>{
      const req=require('https').request({host:'127.0.0.1',port:18779,path:'/'+route,method:'POST',
        ca:cert.toString(),checkServerIdentity:(name,c)=>c.fingerprint256.replaceAll(':','').toLowerCase()===pin?undefined:Error('pin'),
        headers:{Authorization:'Bearer '+key,'Content-Length':Buffer.byteLength(data)}},res=>{
        let raw='';res.setEncoding('utf8');res.on('data',s=>raw+=s);res.on('end',()=>resolve([res.statusCode,JSON.parse(raw)]));
      });req.on('error',reject);req.end(data);
    });
    ok('unauthorized blocked',(await send('exchange','bad','{}'))[0]===403);
    let secret;
    await mobile.exposeFunction('testWifi',async(action,data)=>{
      if(action==='pair'){const r=await send('pair',token,'{}');secret=r[1].key;return '{}';}
      const r=await send('exchange',secret,data);if(r[0]!==200)throw Error('HTTP '+r[0]);return JSON.stringify(r[1]);
    });
    await mobile.evaluate(()=>{Native.wifi=(a,d,id)=>testWifi(a,d).then(v=>nativeDone(id,true,v),e=>nativeDone(id,false,e.message))});
    const d='2026-01-05';
    const backup={kind:'ielts-progress',prog:{id:'old',set:{},words:{bakery:{b:2,t:2}},days:{[d]:{old:{studyMs:600000,tenths:23}}},sents:['A small kitchen.'],stories:[{title:'Short story',lines:['A small kitchen.'],done:1}],sceneStudy:{metro:{words:['train'],line:0}}}};
    await mobile.evaluate(o=>nativeFile('old.json',btoa(JSON.stringify(o))),backup);
    await pc.evaluate(()=>nativeFile('pc.json',btoa(JSON.stringify({kind:'ielts-progress',prog:{words:{station:{b:1,t:3}},days:{},sents:[]}}))));
    await mobile.evaluate(async()=>{
      await Host.kv.set('books',[{id:'btest',name:'animals',n:1,rev:4},{id:'bsheet',name:'old sheet',src:'sample.pdf|10|20',n:1,rev:6}]);
      await Host.kv.set('book:btest',[{w:'puppy',zh:'dog'}]);
      await Host.kv.set('book:bsheet',[{w:'waist',zh:'易混'}]);
    });
    await mobile.reload();await mobile.waitForSelector('.days');
    await mobile.evaluate(()=>{Native.wifi=(a,d,id)=>testWifi(a,d).then(v=>nativeDone(id,true,v),e=>nativeDone(id,false,e.message))});
    await mobile.evaluate(code=>pairComputer(code),code);
    const synced=()=>mobile.waitForFunction(()=>document.querySelector('#wifiStatus')?.innerText.startsWith('已同步'),{timeout:22000});
    await synced();
    ok('invite single use',(await send('pair',token,'{}'))[0]===403);
    await mobile.click('#wifiNow');await synced();
    for(const device of [pc,mobile]){
      const prog=await device.evaluate(()=>Host.kv.get('prog'));
      ok('story sync',prog.stories?.length===1&&prog.stories[0].done===1);
      ok('backup and repeat sync',prog.days[d].old.tenths===23&&prog.days[d].old.studyMs===600000&&prog.words.station&&prog.words.bakery&&prog.sents.length===1&&prog.sceneStudy.metro.words.length===1);
      const own=await device.evaluate(()=>Host.kv.get('books'));
      ok('custom book',own?.some(x=>x.name.includes('animals')),own);
      ok('扫描词书同步保留来源和原始记录',await device.evaluate(async()=>{
        const b=(await Host.kv.get('books')).find(x=>x.id==='bsheet');
        const list=await Host.kv.get('book:bsheet');
        return b && list && list[0].zh==='易混' && Parse.studyEntry(list[0],Parse.scannedBook(b,list))?.zh.includes('腰');
      }));
    }
    await pc.click('#wifiOff');await sl(600);
  },
  'Corgi reminder': async b=>{
    const p=await page(b,true);
    await p.evaluate(()=>localStorage.removeItem('dogNudgeDay'));
    await p.reload();await p.waitForSelector('#dogNudge[open]',{timeout:4000});
    ok('harry day theme',await p.evaluate(()=>document.title==='harry day' && getComputedStyle(document.body).backgroundColor==='rgb(255, 241, 181)' && getComputedStyle(document.querySelector('#dogLater')).backgroundColor==='rgb(193, 219, 232)' && getComputedStyle(document.querySelector('#dogStart')).backgroundColor==='rgb(67, 48, 46)'));
    await p.waitForFunction(()=>document.querySelector('#dogNudge img')?.complete,{timeout:5000});
    ok('dog art',await p.evaluate(()=>document.querySelector('#dogNudge img').naturalWidth>0));
    await p.click('#dogStart');await p.waitForSelector('[data-tab=words][aria-current]');
    await p.reload();await p.waitForSelector('.days');
    ok('one reminder per day',!await p.$('#dogNudge'));
  },
  'Reward and retry':async b=>{
    const p=await page(b,true);
    await p.tab('dict');await p.click('[data-l="1"]');
    const result=await p.evaluate(()=>{
      const $=s=>document.querySelector(s), gains=[];
      for(let i=0;i<5;i++){
        for(let j=0;j<i;j++){
          $('#in').value='oops'; $('#ok').click();
          if(j===0 && !$('.reward').innerText.includes('+0.1')) throw Error('wrong');
          if(j>0 && $('.reward').innerText.includes('+')) throw Error('duplicate');
          $('#retry').click();
        }
        $('#in').value=Host.android?window.question:'';
        $('#ok').click();
        gains.push($('.reward').innerText.split('+')[1].trim().split(' ')[0]);
        $('#ok').click();
      }
      return gains;
    });
    ok('1 to 0.2',result.join()==='1.0,0.8,0.6,0.4,0.2',result);
    await p.tab('calendar');ok('3.4 points', (await p.tx('main')).includes('今日 +3.4')&&!p.errs.length,p.errs);
  },
  'Role preparation and layout': async b=>{
    const p=await page(b,true);
    for(const width of [320,393,1280]) {
      await p.setViewport({width,height:820});
      await p.tab('home');
      ok('settings gap '+width,await p.evaluate(()=>document.querySelector('#out').getBoundingClientRect().top-document.querySelector('#rate').getBoundingClientRect().bottom>=10));
      await p.tab('scene');
      ok('upload gap '+width,await p.evaluate(()=>document.querySelector('#ap').getBoundingClientRect().top-document.querySelector('#ap').previousElementSibling.getBoundingClientRect().bottom>=10));
    }
    for(let i=0;i<10;i++){await passRole(p,i);await p.tab('scene');}
    ok('10 roles',!p.errs.length,p.errs);
    await p.close();
  },
  'Calendar':async b=>{
    const p=await page(b,true);
    await p.click('[data-c=green]'); await p.tab('calendar');
    const today='.calendar [aria-current]';
    ok('goal alone stays grey',await p.$(today+'.d0')!==null);
    await p.click('#prev'); await p.click('#next');
    await p.tab('dict'); await p.click('[data-l="1"]');
    await p.type('#in','answer');await p.click('#ok');
    ok('dictation translation',await p.evaluate(()=>document.querySelector('.translation').innerText.includes('译文') && SENTS.every(x=>TRANSLATIONS[x[1]]) && Object.keys(TRANSLATIONS).length===123));
    for (const [minutes,level] of [[10,1],[10,2],[20,3]]) {
      await p.evaluate(m=>{
        const original=Date.now; let t=original(); Date.now=()=>t;
        document.dispatchEvent(new Event('input')); for(let i=0;i<m*12;i++){ t+=5000; document.dispatchEvent(new Event('input')); }
        Date.now=original;
      },minutes);
      ok('corgi '+level,(await p.tx('#dogCheer')).includes(['','红日','黄日','绿日'][level])); await p.tab('calendar');ok('calendar '+level,!!await p.$(today+'.d'+level),await p.tx('main'));
      await p.tab('dict');await p.click('[data-l="1"]');
    }
    await p.tab('calendar');await sl(600);await p.reload();await p.waitForSelector('.days');await p.tab('calendar');
    ok('calendar saved',!!await p.$(today+'.d3')&&!p.errs.length,p.errs);
    await p.close();
  },
  '朗读切换': async b=>{
    const p=await page(b);
    const r=await p.evaluate(async()=>{
      const f=window.fetch, calls=[];
      window.fetch=(url,opts)=>{
        if(url!=='/dictation-audio') return f(url,opts);
        calls.push(opts.body);
        if(opts.body==='first') return new Promise((_,no)=>opts.signal.onabort=()=>no(Error('aborted')));
        return f(url,opts);
      };
      const first=Host.speak('first');
      const last=Host.speak('receptionist');
      const status=await last; await first;
      const again=await Host.speak('receptionist',{rate:.8});
      return {status,again,calls};
    });
    ok('单词优先本机英语、快速切换、复用缓存',r.calls.join(',')==='first,receptionist' && r.status===r.again && !!r.status,r);
    const a=await page(b,true);
    const result=await a.evaluate(async()=>{
      Native.speak=()=>{};
      const pending=Host.speak('stale');Host.stop();await pending;
      Native.speak=(t,r,q,id)=>nativeDone(id,true,'en-US');
      return Host.speak('test',{accent:'en-GB'});
    });
    ok('手机取消无回调请求，回退口音有提示',result.includes('美式')&&result.includes('不可用'),result);
  },
  'Windows audio': async b => {
    const p = await page(b);
    await p.evaluate(() => {
      const Base = window.Audio;
      window.events = [];
      window.Audio = class extends Base {
        constructor(url) {
          super(url);
          for (const k of ['playing','ended','error','pause']) this.addEventListener(k, () => events.push([k,this.playbackRate]));
        }
      };
    });
    await p.tab('dict'); await p.click('[data-l="1"]');
    await p.waitForFunction(() => events.some(x => x[0] === 'playing'), {timeout: 8000});
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.click('#sl');
    await p.waitForFunction(() => events.some(([k,r]) => k === 'ended' && r < .8), {timeout: 40000});
    const log = await p.evaluate(() => events);
    ok('Tab + slow audio', log.some(([k,r]) => k === 'playing' && r === 1) && !log.some(x => x[0] === 'error'),log);
    await p.close();
  },
  'Scene gates': async b => {
    const p = await page(b,true);
    await p.tab('scene'); await p.click('[data-p="0"]'); await p.click('#reveal'); await p.click('#checkWord');
    ok('reveal stays locked', await p.evaluate(() => document.querySelector('#spell') !== null && !document.querySelector('#sp') && document.querySelector('main').innerText.includes('0 / 11')));
    await p.evaluate(() => { document.querySelector('#in').value='train'; document.querySelector('#checkWord').click(); });
    await sl(650); await p.reload(); await p.waitForSelector('.days'); await p.tab('scene');
    ok('resume', await p.evaluate(() => document.querySelector('[data-p="0"]').innerText.includes('1/11')));
    const source = fs.readFileSync(path.join(WWW,'app.js'),'utf8');
    const data = Function(source.slice(source.indexOf('const sceneLines ='),source.indexOf('function sceneWords')) + 'return sceneLines')();
    const result = await p.evaluate(async sceneLines => {
      const $ = sel => document.querySelector(sel);
      let count=0,n=0;
      for (const [i,pic] of PICS.entries()) {
        if (i) {
          window.appBack();
          while (!$('[data-p]')) await new Promise(r=>setTimeout(r,20));
        }
        document.querySelector('[data-p="'+i+'"]').click();
        const box=document.createElement('div'); box.innerHTML=SCENES[pic.id];
        const words=Array.from(box.querySelectorAll('[data-n]'),g=>g.dataset.n.split('|')), lines=sceneLines[pic.id];
        for (const [en] of words) {
          if (!lines.join(' ').toLowerCase().includes(en.toLowerCase())) throw Error(en);
          count++;
          if (!i && en === 'train') continue;
          if (!$('#spell') || $('#sp') || $('#ans')) throw Error('word gate');
          $('#in').value=en; $('#checkWord').click(); $('#checkWord').click();
        }
        for (const line of lines) {
          if (!$('#sp') || $('#ans') || !TRANSLATIONS[line]) throw Error('dictation gate');
          $('#ok').click(); if ($('.diff')) throw Error('empty');
          $('#in').value=line; $('#ok').click(); $('#ok').click(); n++;
        }
        if (!$('#ans') || !$('.scene')) throw Error('picture');
      }
      return [count,n];
    },data);
    ok('all scenes',result.join() === '87,38' && !p.errs.length,[result,p.errs]);
  },
  '内容库': async () => { const c = require(path.join(WWW, 'content.js')), miss = [], t = (w, ps, r) => ps.forEach(p => new RegExp(p[1], 'i').test(r) || miss.push(w + '/' + p[0])); [...c.PICS, ...c.TALKS].forEach(x => t(x.t || x.zh, x.pts, x.ref)); c.TASKS.forEach(x => x.turns.forEach(u => t(x.t, u.pts, u.m))); ok('参考说法都能命中自己的要点', !miss.length, miss); },
  '解析': async b => { const p = await page(b), f = s => p.evaluate(s => Parse.fromLine(s).map(e => e.w + '|' + e.zh), s), eq = async (s, w) => { const g = await f(s); ok('解析 ' + s, JSON.stringify(g) === JSON.stringify(w), g); };
    await eq('29) postgraduate 研究生', ['postgraduate|研究生']); await eq('lack v.&n.缺乏 working n.工作', ['lack|v.&n. 缺乏', 'working|n. 工作']); await eq('参加 join / attend / sit in（旁听）', ['join|参加', 'attend|参加', 'sit in|参加']); await eq('hard 一 difficult 困难的', ['difficult|困难的']);
    ok('粘连英文切开', await p.evaluate(() => Parse.unglueText('neartheancientsettlement')) === 'near the ancient settlement'); },
  '单词': async b => { const p = await page(b); await p.click('[data-c=yellow]'); await sl(200); await p.click('[data-go]'); await p.waitForSelector('#rev'); await p.click('#rev'); await p.click('[data-g="0"]'); for (let i = 0; i < 20 && await p.$('#rev'); i++) { await p.click('#rev'); await p.click('[data-g="2"]'); } ok('认词一组，错词重现', /10 个词，一次就对 9 个/.test(await p.tx('main')), await p.tx('main'));
    await p.tab('words'); await p.click('[data-m=type]'); await sl(150); await p.click('#more'); await p.waitForSelector('#in'); await p.type('#in', 'zzz'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); ok('重复回车不算第二次错', /再试一次/.test(await p.tx('#msg'))); await p.type('#in', 'yyy'); await p.keyboard.press('Enter'); await sl(100); ok('两次错后给正确写法', /正确写法/.test(await p.tx('#msg')));
    await sl(600); await p.reload(); await p.waitForSelector('.days'); ok('重开后进度还在', /1\s*天有练习/.test(await p.tx('.stat')), await p.tx('.stat')); ok('页面无报错', !p.errs.length, p.errs); },
  '导入与识别': async b => { const w = path.join(tmp, 'book', '测试词.txt'); fs.writeFileSync(w, 'resilient\nput off 推迟\n'); const p = await page(b); fs.unlinkSync(w); await p.tab('words'); ok('文件夹自动读入', (await p.tx('.list')).includes('测试词')); const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 260; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 260); g.fillStyle = '#000'; g.font = '30px Arial'; g.fillText('The archaeological manuscript was discovered in a remote valley.', 10, 60); g.fillText('Researchers proposed a controversial hypothesis about it.', 10, 130); return c.toDataURL().split(',')[1]; });
    const f = path.join(tmp, 'q.png'); fs.writeFileSync(f, png, 'base64'); await p.up('#adde', f); await p.waitForSelector('#keep', { timeout: 40000 }); const l = await p.tx('main'); ok('图片提词', /manuscript/.test(l) && /hypothesis/.test(l), l.slice(0, 300)); ok('提出听写句子', !!await p.$('#ss')); await p.click('#test'); ok('直接打字测试', !!await p.waitForSelector('#in')); ok('页面无报错', !p.errs.length, p.errs); },
  '角色扮演与听写': async b => { const p = await page(b), say = async x => { await p.type('#ans textarea', x); await p.click('#ans [data-ok]'); await sl(420); }, c = require(path.join(WWW, 'content.js')); await p.tab('scene'); await passRole(p,1); await say('hello there friend'); ok('漏说会追问', /对方没听到/.test(await p.tx('.card'))); for (const u of c.TASKS[1].turns) await say(u.m); ok('任务走完', /5 步里 4 步一次说清/.test(await p.tx('main')), (await p.tx('main')).slice(0, 80));
    await p.tab('dict'); await p.click('[data-l="1"]'); await p.type('#in', 'the a'); await p.click('#ok'); ok('听写核对', !!await p.waitForSelector('.diff')); ok('页面无报错', !p.errs.length, p.errs); },
  '手机接口（模拟）': async b => { const p = await page(b, true); await p.click('#out'); await p.tab('scene'); await passRole(p,1); await sl(100); await p.click('[data-mic]'); await sl(300); ok('语音转文字', /sore throat/.test(await p.$eval('#ans textarea', e => e.value))); await p.evaluate(() => nativeFile('w.txt', btoa('resilient\nmitigate'))); await sl(400); await p.click('#k1'); await sl(600); ok('接收外部文件', /^w/.test(await p.tx('.card'))); ok('返回键', JSON.stringify(await p.evaluate(() => [appBack(), appBack()])) === '[true,false]'); ok('导出进度', await p.evaluate(() => LOG.some(x => /^save /.test(x)))); ok('页面无报错', !p.errs.length, p.errs); }
};
(async () => {
  fs.mkdirSync(path.join(tmp, 'book'));
  const s = spawn(PY, ['-X', 'utf8', path.join(__dirname, '..', 'pc', 'serve.py'), '--no-window'], { env: { ...process.env, IELTS_PORT: '8779', IELTS_TEST: tmp }, stdio: 'ignore' });
  let b; try { for (let i = 0; i < 40; i++) { try { if ((await fetch(URL0 + 'ping')).ok) break; } catch (e) { await sl(200); } }
    b = await pp.launch({ executablePath: process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: 'new' });
    for (const [n, f] of Object.entries(T)) { if(process.env.ONLY && !n.includes(process.env.ONLY)) continue; for (const ctx of b.browserContexts()) if (ctx!==b.defaultBrowserContext()) await ctx.close(); await sl(350); fs.rmSync(path.join(tmp, 'data'), { recursive: true, force: true, maxRetries: 5 }); fs.mkdirSync(path.join(tmp, 'data')); console.log('—— ' + n); try { await f(b); } catch (e) { ok(n, false, e.message); } }
  } finally { if (b) await b.close(); s.kill(); await sl(300); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
  console.log(bad ? `有 ${bad} 项失败` : '全部通过'); process.exit(bad ? 1 : 0);
})();
