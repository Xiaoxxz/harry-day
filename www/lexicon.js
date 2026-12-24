/* 个人词典按设备保存，与学习进度和 Wi-Fi 同步包分开。 */
const Lexicon = (() => {
  const clean = w => String(w||'').replace(/[’‘]/g,"'").trim().toLowerCase();
  // 构建时按词头分成 64 份。冷启动不解压词典，查词时只缓存最近三块。
  const blocks=new Map();
  async function openEntry(w) {
    let n=0;
    for(const c of w) n=(n*31+c.codePointAt(0))%64;
    let pending=blocks.get(n);
    if(!pending){
      pending=fetch('data/wordnet/'+String(n).padStart(2,'0')+'.bin').then(async res=>{
        if(!res.ok) throw Error('词典文件读取失败');
        const bytes=fflate.gunzipSync(new Uint8Array(await res.arrayBuffer()));
        return JSON.parse(new TextDecoder().decode(bytes));
      }).catch(e=>{if(blocks.get(n)===pending) blocks.delete(n);throw e;});
      if(blocks.size>=3) blocks.delete(blocks.keys().next().value);
      blocks.set(n,pending);
    }
    const items=await pending;
    return Object.prototype.hasOwnProperty.call(items,w) ? items[w] : null;
  }
  async function wordnet(word,base) {
    const w=clean(word).replace(/\s+/g,' ');
    if(!w) return null;
    const direct=await openEntry(w);
    if(direct?.s) return {...direct,w};
    const lemma=direct?.base || clean(base);
    if(!lemma || lemma===w) return null;
    const entry=await openEntry(lemma);
    return entry?.s ? {...entry,w:lemma} : null;
  }
  let extra;
  const cached = new Map();
  async function details(w) {
    if (!extra) extra = fetch('data/meanings.bin').then(async res=>{
      if(!res.ok) throw Error('词典扩展未安装');
      const rows = new TextDecoder().decode(fflate.gunzipSync(new Uint8Array(await res.arrayBuffer())));
      return new Map(rows.trimEnd().split('\n').map(line=>{const i=line.indexOf('\t');return [line.slice(0,i),line.slice(i+1)];}));
    }).catch(()=>new Map());
    const raw=(await extra).get(clean(w));
    return raw ? raw.split('\t') : [];
  }
  function glossary(name,bytes) {
    const text=Parse.decode(bytes).replace(/^\uFEFF/,''), entries=new Map();
    function add(w,meaning,ipa,example) {
      if(typeof w!=='string' || w.length>120 || !clean(w) || typeof meaning!=='string' || !meaning.trim()) return;
      const key=clean(w), body=[ipa,meaning,example].filter(x=>typeof x==='string' && x.trim()).join('\n');
      entries.set(key,((entries.get(key)||'')+'\n'+body).trim().slice(0,60000));
    }
    if (/\.json$/i.test(name)) {
      const json=JSON.parse(text);
      const ingest=(e,w)=> typeof e==='string' ? add(w,e) :
        e && add(e.word||e.w||w,e.translation||e.meaning||e.definition||e.zh,e.phonetic||e.p,e.example||e.s);
      if (Array.isArray(json)) json.forEach(e=>ingest(e));
      else for(const [w,e] of Object.entries(json)) ingest(e,w);
    } else {
      const tab=text.split('\n',1)[0].includes('\t') || /\.tsv$/i.test(name);
      const rows=Parse.csvRows(text,tab?'\t':',');
      const head=rows[0].map(clean);
      const col=keys=>head.findIndex(h=>keys.includes(h));
      const word=col(['word','headword','单词','英文','词头','w']);
      const meaning=col(['translation','meaning','中文','释义','解释','zh']);
      const def=col(['definition','英文释义']),ipa=col(['phonetic','音标','ipa','p']),ex=col(['example','例句','s']);
      const header=word>=0 && (meaning>=0 || def>=0);
      for(let i=Number(header);i<rows.length;i++){
        const r=rows[i];
        if(header) add(r[word],[r[meaning],r[def]].filter(Boolean).join('\n').replace(/\\n/g,'\n'),r[ipa],r[ex]);
        else if(r.length===1) { const m=r[0].match(/^(.+?)\s+([\u3400-\u9fff].*)$/); if(m) add(m[1],m[2]); }
        else add(r[0],r.slice(1).join(tab?'\n':','));
      }
    }
    if(!entries.size) throw Error('没有找到词条。每行请用制表符隔开英文和释义。');
    return entries;
  }
  const list = async () => await Host.kv.get('lexicons') || [];
  // 文件选择器返回的 File 可能只引用临时路径。分块复制，导入后无需再次访问源文件。
  async function copyMdx(file,onProgress) {
    const meta=await Mdx.index(file);
    const chunks=[], step=4*1024*1024;
    for(let i=0;i<file.size;i+=step) {
      const buf=await file.slice(i,i+step).arrayBuffer();
      if(buf.byteLength!==Math.min(step,file.size-i)) throw Error('文件读取不完整，请重新选择');
      chunks.push(new Blob([buf]));
      onProgress?.(Math.round((i+buf.byteLength)*100/file.size));
    }
    return {meta,file:new Blob(chunks)};
  }
  async function install(file,onProgress) {
    const name=file.name, mdx=/\.mdx$/i.test(name);
    if(!mdx && !/\.(csv|txt|tsv|json)$/i.test(name)) throw Error('请选择 MDX、CSV、TSV、TXT 或 JSON');
    if(!mdx && file.size>32*1024*1024) throw Error('文本词典请分成每份 32 MB 以内，或使用 MDX');
    const data=mdx ? await copyMdx(file,onProgress) : glossary(name,new Uint8Array(await file.arrayBuffer()));
    const entry={name,mdx,n:mdx?data.meta.n:data.size};
    const next=[entry,...(await list()).filter(e=>e.name!==name)];
    await Host.kv.batch([['lex:'+name,data],['lexicons',next]]);
    cached.delete(name);
    return entry;
  }
  async function remove(name) {
    const next=(await list()).filter(e=>e.name!==name);
    await Host.kv.batch([['lex:'+name],['lexicons',next]]);
    cached.delete(name);
  }
  async function lookup(entry,w,lemma) {
    let source=cached.get(entry.name);
    if(!source) {
      source=await Host.kv.get('lex:'+entry.name);
      if (cached.size>=2) cached.delete(cached.keys().next().value);
      cached.set(entry.name,source);
    }
    const get=k=>entry.mdx ? Mdx.lookup(source.file,source.meta,k) : source.get(clean(k));
    return await get(w) || (lemma && clean(lemma)!==clean(w) ? await get(lemma) : '');
  }
  return {details,wordnet,list,install,remove,lookup};
})();
