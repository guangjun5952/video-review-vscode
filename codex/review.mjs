import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import os from 'node:os';
const video=fs.realpathSync(process.argv[2]);
if(!fs.statSync(video).isFile() || !/\.(mp4|mov|m4v|webm)$/i.test(video)) throw Error('请选择视频文件');
const dir=path.join(os.homedir(),'Library/Application Support/Codex-Video-Review',createHash('sha256').update(video).digest('hex'));
const session=path.join(dir,'review.json'), notes=path.join(dir,'修改意见.md');
if(process.argv.includes('--notes')){ console.log(notes);process.exit() }
fs.mkdirSync(dir,{recursive:true,mode:0o700});
function write(file,data){
 const tmp=file+'.'+randomUUID();
 fs.writeFileSync(tmp,data,{mode:0o600});fs.renameSync(tmp,file);
}
const read=file=>fs.readFileSync(new URL(file,import.meta.url),'utf8');
const html=read('../src/videoReviewProvider.ts').split('/* html */ `')[1].split('</html>')[0]
 .replace(/\$\{webview.cspSource\}/g,"'self'").replace("script-src 'nonce-${nonce}'","connect-src 'self'; script-src 'self'")
 .replace('${styleUri}','review.css').replace(/nonce="\$\{nonce\}" /,'')
 .replace('<script src="${scriptUri}">','<script src="bridge.js"></script><script src="review.js">')+'</html>';
const assets={'':html,'review.css':read('../media/review.css'),'bridge.js':read('bridge.js'),
 'review.js':read('../media/review.js')
 .replace('state.fps = imported.fps || state.fps;', 'state.fps = imported.fps || state.fps; scheduleSaveSession();')
 .replace("type: 'saveSession',","type: 'saveSession', prompt: buildAiPrompt({includeResolved:true}).text,")};
let fps=30;
try{
 const [n,d]=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=avg_frame_rate','-of','csv=p=0',video],{encoding:'utf8'}).trim().split('/').map(Number);
 if(d && n) fps=n/d;
}catch{}
const key='/'+randomUUID()+'/';
let origin,last=Date.now();
const safe=id=>typeof id==='string' && /^[\w-]{1,128}$/.test(id);
const frame=id=>path.join(dir,id+'.png');
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Referrer-Policy','no-referrer');
 const fail=code=>{res.writeHead(code);res.end()};
 const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v))};
 try{
 if('http://'+req.headers.host!==origin || !req.url.startsWith(key)) return fail(404);
 last=Date.now();
 const name=req.url.slice(key.length).split('?')[0];
 if(req.method==='POST'){
  if(req.headers.origin!==origin || name!=='api')return fail(403);
  let size=0,parts=[];
  for await(const chunk of req){if((size+=chunk.length)>64000000)return fail(413);parts.push(chunk)}
  const {type,payload:p,prompt}=JSON.parse(Buffer.concat(parts).toString());
  if(type==='saveSession' && Array.isArray(p.comments) && typeof prompt==='string'){
   write(session,JSON.stringify(p,null,2));write(notes,prompt);
  }else if(type==='saveAnnotatedFrame' && safe(p.commentId) && p.dataUrl.startsWith('data:image/png;base64,')){
   write(frame(p.commentId),Buffer.from(p.dataUrl.split(',')[1],'base64'));
   return json({commentId:p.commentId,filePath:frame(p.commentId),webviewSrc:p.commentId+'.png'});
  }else if(type==='revealInOS'){
   spawn('open',['-R',p?.filePath && path.dirname(p.filePath)===dir?p.filePath:video]);
  }else return fail(400);
  return json({});
 }
 if(Object.hasOwn(assets,name)){
  res.setHeader('Content-Type',(name.endsWith('.js')?'application/javascript':name?'text/css':'text/html')+'; charset=utf-8');return res.end(assets[name]);
 }
 if(name.endsWith('.png') && safe(name.slice(0,-4))){
  res.setHeader('Content-Type','image/png');return res.end(fs.readFileSync(frame(name.slice(0,-4))));
 }
 const {size,mtimeMs}=fs.statSync(video);
 const meta={videoSrc:'video?v='+mtimeMs,fileSize:size,mtimeMs};
 if(name==='stat')return json(meta);
 if(name==='init'){
  const saved=fs.existsSync(session)?JSON.parse(fs.readFileSync(session)):{comments:[]};
  const urls={};
  for(const c of saved.comments)if(safe(c.id)&&fs.existsSync(frame(c.id)))urls[c.id]=c.id+'.png';
  return json({...meta,filePath:video,fileName:path.basename(video),session:saved,annotatedWebviewUrls:urls,fps,config:{defaultFps:30,autoPauseOnType:true,includeFrameNumber:true,includeAbsolutePath:true,includeAnnotatedImage:true}});
 }
 if(name!=='video')return fail(404);
 const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
 const start=range?+range[1]:0,end=Math.min(size-1,range?.[2]?+range[2]:size-1);
 if(start>end)return fail(416);
 res.setHeader('Accept-Ranges','bytes');
 res.setHeader('Content-Type',/webm$/i.test(video)?'video/webm':'video/mp4');
 res.setHeader('Content-Length',end-start+1);
 if(range){res.statusCode=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)}
 if(req.method==='HEAD')return res.end();
 const stream=fs.createReadStream(video,{start,end});
 res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy()).pipe(res);
 }catch(e){console.error(e.message);if(!res.headersSent)fail(500);else res.destroy()}
});
server.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+server.address().port;
 console.log(origin+key,notes,session);
});
setInterval(()=>{if(Date.now()-last>8*3600000)process.exit()},60000).unref();
