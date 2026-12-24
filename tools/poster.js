const pp=require('puppeteer-core'),fs=require('fs');
(async()=>{
 const b=await pp.launch({executablePath:process.env.BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try {
 const p=await b.newPage();await p.setViewport({width:1200,height:630});
 const dog='data:image/png;base64,'+fs.readFileSync('www/harry.png').toString('base64');
 await p.setContent(`<style>body{margin:0;color:#43302e;background:#fff1b5;font:24px 'Microsoft YaHei';padding:65px 76px}img{position:absolute;width:354px;right:80px;top:86px;transform:rotate(7deg)}h1{font:bold 86px Georgia;letter-spacing:-4px;margin:12px 0 16px}h2{font-size:45px;margin:0 0 10px}p{font-size:25px;margin:0}header{font:bold 18px Arial;letter-spacing:4px}footer{display:flex;gap:20px;margin-top:100px}div{background:white;border-radius:22px;flex:1;padding:20px 24px;font-size:21px}b{font-size:30px;display:block;margin-bottom:6px}i{display:inline-block;width:20px;height:20px;border-radius:50%;margin-right:12px}</style><img src="${dog}"><header>WINDOWS　 /　 ANDROID</header><h1>harry day</h1><h2>把喜欢的一幕，说成英语。</h2><p>自定义词书　·　从题目提词　·　用 GPT 定制场景</p><footer><div style="background:#ffd2c6"><b><i style="background:#d54b36"></i>红日　10 分钟</b>等车，背一组词</div><div style="background:#fffaf0"><b><i style="background:#e8a40b"></i>黄日　20 分钟</b>午休，再听写几句</div><div style="background:#c6e7d4"><b><i style="background:#258652"></i>绿日　40 分钟</b>晚上，开口讲故事</div></footer>`);
 await p.screenshot({path:'docs/cover.png'});
 await p.setViewport({width:1200,height:920});await p.setContent('<style>body{margin:0;background:#c1dbe8;display:grid;align-content:start;grid-template-columns:1fr 1fr;gap:22px;padding:24px}figure{margin:0;overflow:hidden;border-radius:20px;background:#fffcf1}svg{width:100%;display:block}figcaption{text-align:center;font:bold 24px Microsoft YaHei;color:#43302e;padding:14px}</style>');
 for(const n of ['content','scenes','study','friends']) await p.addScriptTag({path:'www/'+n+'.js'});
 await p.evaluate(()=>{for(const x of PICS.filter(x=>x.series))document.body.insertAdjacentHTML('beforeend','<figure>'+SCENES[x.id]+'<figcaption>'+x.t+'</figcaption></figure>')});
 await p.screenshot({path:'docs/scenes.png',fullPage:true});
 }finally{await b.close()}
})();