(()=>{
 const send=(type,payload)=>window.dispatchEvent(new MessageEvent('message',{data:{type,payload}}));
 const status=text=>document.querySelector('.composer-hint').textContent=text;
 async function request(route,msg){
  const r=await fetch(route,msg?{method:'POST',body:JSON.stringify(msg)}:{});
  if(!r.ok)throw Error('HTTP '+r.status);
  return r.json();
 }
 let stamp,queue=Promise.resolve(),dirty=false;
 async function handle(msg){
  const {type,payload:p}=msg;
  switch(type){
   case 'ready':{
    const data=await request('init');
    stamp=data.mtimeMs;
    data.layoutPref=localStorage.layout || (innerWidth<930?'bottom':'side');
    send('init',data);send('audioStatus',{status:'native',detectedFps:data.fps});
    status('Codex · 自动保存');
    setInterval(async()=>{
     try{const meta=await request('stat');if(meta.mtimeMs!==stamp){stamp=meta.mtimeMs;send('videoUpdated',meta)}}catch{status('连接中断')}
    },4000);
    break;
   }
   case 'saveSession':await request('api',msg);dirty=false;status('已保存 · 回对话说「按意见改」');break;
   case 'saveAnnotatedFrame':send('annotatedFrameSaved',await request('api',msg));break;
   case 'saveLayout':localStorage.layout=p;break;
   case 'reloadVideo':send('videoUpdated',{...await request('stat'),reason:'manual'});break;
   case 'retryAudio':send('audioStatus',{status:'native'});break;
   case 'revealInOS':await request('api',msg);break;
   case 'copyText':case 'copyPrompt':
    await navigator.clipboard.writeText(p.text);if(type==='copyPrompt')send('copied',p);break;
   case 'confirmClearAll':if(confirm('确定清空所有评论？'))send('clearAllConfirmed');break;
   case 'exportJson':case 'exportMarkdown':{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([type==='exportJson'?JSON.stringify(p,null,2):p.text]));
    a.download=type==='exportJson'?'review.json':'修改意见.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);break;
   }
   case 'importJson':{
    const input=document.createElement('input');input.type='file';input.accept='.json';
    input.onchange=async()=>{try{
     const data=JSON.parse(await input.files[0].text());
     if(!Array.isArray(data.comments))throw Error();
     if(confirm('用导入的审片记录覆盖当前评论？'))send('sessionImported',data);
    }catch{alert('审片记录格式错误')}};
    input.click();break;
   }
  }
 }
 window.acquireVsCodeApi=()=>({postMessage(msg){
  if(msg.type==='saveSession'){dirty=true;status('保存中…')}
  queue=queue.then(()=>handle(msg)).catch(e=>{status('操作失败 · '+msg.type);console.error(e)});
 }});
 addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
})();
