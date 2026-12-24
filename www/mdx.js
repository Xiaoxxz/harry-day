/* 本地 MDict 2.x 只读查询。文件留在 IndexedDB，按索引读取命中的块。
   接受未加密、原始或 zlib 格式。解释只作为纯文本交给界面。 */
const Mdx = (() => {
  const limit = 32 * 1024 * 1024;
  const check = ok => { if (!ok) throw Error('词典索引或数据块不完整，请检查 MDX 文件'); };
  async function part(file, start, n) {
    check(Number.isSafeInteger(start) && start >= 0 && n > 0 && n <= limit && start+n <= file.size);
    const bytes = new Uint8Array(await file.slice(start,start+n).arrayBuffer());
    check(bytes.length === n);
    return bytes;
  }
  function reader(bytes) {
    const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let at = 0;
    const take = n => { check(at+n <= bytes.length); at+=n; return bytes.subarray(at-n,at); };
    const number = (n=8) => {
      check(at+n <= bytes.length);
      const x = n===2 ? view.getUint16(at) : n===4 ? view.getUint32(at) :
        view.getUint32(at)*4294967296+view.getUint32(at+4);
      check(Number.isSafeInteger(x)); at+=n; return x;
    };
    return {take,number,left:()=>bytes.length-at};
  }
  async function block(file, pos, size, raw) {
    check(raw>0 && raw<=limit);
    const bytes = await part(file,pos,size), input = bytes.subarray(8);
    if(bytes[0]===1) throw Error('暂不支持 LZO 压缩，请使用未加密的 zlib 版或导出 TSV');
    check(bytes[0]===0 || bytes[0]===2);
    const out = bytes[0]===0 ? input : fflate.unzlibSync(input,{out:new Uint8Array(raw+1)});
    check(out.length===raw);
    return out;
  }
  const norm = w => w.normalize('NFKC').toLowerCase().replace(/[\s’'.,_-]/g,'');
  const decoder = encoding => new TextDecoder(encoding);
  async function index(file) {
    const size = reader(await part(file,0,4)).number(4);
    check(size<1048576);
    const head = decoder('utf-16le').decode(await part(file,4,size));
    const attr = name => (head.match(new RegExp('\\b'+name+'\\s*=\\s*["\\x27]([^"\\x27]*)','i'))||[])[1]||'';
    if (!/^2\./.test(attr('GeneratedByEngineVersion'))) throw Error('支持 MDX 2.x，请检查文件或导出 TSV');
    if (!/^(?:no|0)?$/i.test(attr('Encrypted'))) throw Error('这本词典带加密标记，请使用授权的未加密 MDX 或导出的词表');
    let encoding = (attr('Encoding') || 'utf-8').toLowerCase();
    if (/^utf-?16/.test(encoding)) encoding='utf-16le';
    const width = encoding==='utf-16le' ? 2 : 1, decode = decoder(encoding);
    const h = reader(await part(file,size+8,44)), count=h.number(), n=h.number();
    const raw=h.number(), packed=h.number(), keySize=h.number();
    check(count && count<=200000 && n>=count);
    const start = size+52, info = reader(await block(file,start,packed,raw));
    const label = () => {
      const t=decode.decode(info.take(info.number(2)*width)); info.take(width); return t;
    };
    const keys=[], records=[];
    let pos=start+packed, total=0;
    for(let i=0;i<count;i++) {
      const len=info.number(), first=label(), last=label(), size=info.number(), raw=info.number();
      check(size>0 && raw>0 && len<=raw/9);
      keys.push({first:norm(first),last:norm(last),pos,size,raw,len}); pos+=size; total+=len;
    }
    check(total===n && pos===start+packed+keySize);
    const r=reader(await part(file,pos,32)), blocks=r.number();
    check(blocks && blocks<=500000 && r.number()===n && r.number()===blocks*16);
    const recordSize=r.number(), table=reader(await part(file,pos+32,blocks*16));
    pos+=32+blocks*16;
    const base=pos;
    let offset=0;
    for(let i=0;i<blocks;i++){
      const size=table.number(),raw=table.number();
      records.push({pos,size,raw,offset}); pos+=size; offset+=raw;
    }
    check(pos===base+recordSize && pos<=file.size);
    const meta={keys,records,encoding,width,n,offset};
    await keywords(file,meta,0);
    await block(file,base,records[0].size,records[0].raw);
    return meta;
  }
  async function keywords(file,meta,i) {
    const k=meta.keys[i], data=reader(await block(file,k.pos,k.size,k.raw));
    const dec=decoder(meta.encoding), rows=[];
    for (let j=0;j<k.len;j++) {
      const offset=data.number(), chars=[];
      while(true) {
        const c=data.take(meta.width);
        if (!c[0] && !c[1]) break;
        check(chars.length<8192); chars.push(...c);
      }
      check(offset<=meta.offset);
      rows.push([dec.decode(new Uint8Array(chars)),offset]);
    }
    return rows;
  }
  function plain(s) {
    // 不将不可信的词典 HTML 插入文档，也不加载图片、脚本或外链。
    return s.replace(/\0/g,'').replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
      .replace(/<\/?(?:br|li|div|p|tr|hr|h[1-6])\b[^>]*>/gi,'\n').replace(/<[^>]{1,4096}>/g,' ')
      .replace(/&(?:nbsp|lt|gt|amp|quot|apos|#(?:x[\da-f]+|\d+));/gi, t=>{
        const k=t.slice(1,-1).toLowerCase();
        if(k[0]!=='#') return ({nbsp:' ',lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[k];
        const n=k[1]==='x' ? parseInt(k.slice(2),16) : Number(k.slice(1));
        return n>0 && n<=0x10ffff ? String.fromCodePoint(n) : '';
      }).replace(/[ \t]+/g,' ').replace(/ *\n\s*/g,'\n').trim().slice(0,60000);
  }
  async function lookup(file,meta,word,depth=0) {
    if (depth>4) return '';
    const q=norm(word); if(!q) return '';
    const {keys,records}=meta;
    for(let i=0;i<keys.length;i++){
      if (q<keys[i].first || q>keys[i].last) continue;
      const list=await keywords(file,meta,i);
      let j=list.findIndex(([w])=>w.toLowerCase()===word.toLowerCase());
      if(j<0) j=list.findIndex(([w])=>norm(w)===q);
      if(j<0) continue;
      const start=list[j][1];
      let end=list.slice(j+1).find(x=>x[1]>start)?.[1];
      for(let k=i+1;end===undefined && k<keys.length;k++)
        end=(await keywords(file,meta,k)).find(x=>x[1]>start)?.[1];
      end ??= meta.offset;
      check(end-start>0 && end-start<=4*1024*1024);
      const buf=new Uint8Array(end-start);
      for(const r of records){
        if(r.offset>=end) break;
        if(r.offset+r.raw<=start) continue;
        const b=await block(file,r.pos,r.size,r.raw);
        buf.set(b.subarray(Math.max(start-r.offset,0),end-r.offset),Math.max(r.offset-start,0));
      }
      const text=plain(decoder(meta.encoding).decode(buf));
      return text.startsWith('@@@LINK=') ? lookup(file,meta,text.slice(8).trim(),depth+1) : text;
    }
    return '';
  }
  return {index,lookup};
})();
