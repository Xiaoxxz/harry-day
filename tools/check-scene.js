const fs=require('fs'),vm=require('vm');
const source=fs.readFileSync(require('path').join(__dirname,'../www/app.js'),'utf8');
const env={SCENES:{},sceneLines:{},TRANSLATIONS:{},PICS:[],esc:String};
vm.runInNewContext(source.slice(source.indexOf('function compilePack'),source.indexOf('async function installPack')),env);
for (const path of process.argv.slice(2)){
  const pack=JSON.parse(fs.readFileSync(path,'utf8'));
  env.compilePack(pack)();
  console.log('OK',pack.id,pack.words.length,pack.lines.length);
}
