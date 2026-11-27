const params=new URLSearchParams(location.hash.slice(1));
export let credentials=params.has('p')?{id:params.get('p'),key:params.get('key'),control:params.get('control')}:null;
const isEditor=!location.pathname.includes('monitor');
if(!credentials && isEditor) {try{credentials=JSON.parse(localStorage.getItem('soemado-project'));}catch{}}
if(credentials && isEditor) {localStorage.setItem('soemado-project',JSON.stringify(credentials));history.replaceState(null,'',location.pathname);}
export function monitorUrl(preview=false) {return `${location.origin}/monitor.html${preview?'?preview=1':''}#${new URLSearchParams({soemado:'2',p:credentials.id,key:credentials.control||credentials.key})}`;}
export function editorUrl() {return `${location.origin}/#${new URLSearchParams({p:credentials.id,key:credentials.key,control:credentials.control})}`;}
const headers=()=>({'Content-Type':'application/json',Authorization:`Bearer ${credentials?.key||''}`});
const blobs=new Map();let latest=-1;let listeners=[];let sequence=Promise.resolve();
async function decorate(state) {
 for(const image of state.images) {
  if(!blobs.has(image.id)) {
   const r=await fetch(image.url,{headers:headers()});if(!r.ok)throw new Error('画像を取得できません。接続と専用URLを確認してください。');
   blobs.set(image.id,URL.createObjectURL(await r.blob()));
  }image.url=blobs.get(image.id);
 }
 for(const [id,url] of blobs) if(!state.images.some(x=>x.id===id)){URL.revokeObjectURL(url);blobs.delete(id);}
 return state;
}
function deliver(state) {
 sequence=sequence.catch(()=>{}).then(async()=>{
  if(state.revision<=latest)return;
  const ready=await decorate(state);latest=state.revision;
  listeners.forEach(l=>{l.render(ready);l.status(true);});
 });return sequence;
}
// Serialize rapid clicks/settings within each page, including slow networks.
let mutations=Promise.resolve();
export function api(endpoint,body) {
 const result=mutations.catch(()=>{}).then(()=>performApi(endpoint,body));
 mutations=result;return result;
}
async function performApi(endpoint,body) {
 const save=document.getElementById('saveStatus');if(save)save.textContent='保存中…';
 try {
  const response=await fetch(`/api/p/${credentials.id}/${endpoint}`,{method:'POST',headers:headers(),body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'通信に失敗しました。');
  await deliver(result);if(save)save.textContent='保存済み';
  window.dispatchEvent(new Event('soemado-update'));return result;
 }catch(e){if(save)save.textContent='保存できませんでした';throw e;}
}
export function connect(render,status=()=>{}) {
 listeners.push({render,status});let busy=false,stopped=false;
 async function refresh(){if(busy||stopped||!credentials)return;busy=true;
  try{const r=await fetch(`/api/p/${credentials.id}/state`,{headers:headers()});const s=await r.json();if(!r.ok)throw new Error(s.error);await deliver(s);status(true);}
  catch(e){status(false,e.message);}finally{busy=false;}}
 refresh();const interval=setInterval(refresh,2000);
 window.addEventListener('soemado-update',refresh);
 window.addEventListener('message',e=>{if(e.origin===location.origin && e.data==='soemado-update')refresh();});
 return {close(){stopped=true;clearInterval(interval);}};
}
window.addEventListener('soemado-update',()=>{if(window.parent!==window)window.parent.postMessage('soemado-update',location.origin);for(const frame of document.querySelectorAll('iframe'))frame.contentWindow?.postMessage('soemado-update',location.origin);});
export function bindActions(onError){document.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',()=>api('action',{action:button.dataset.action}).catch(onError)));}
export function bindKeys(onError){document.addEventListener('keydown',event=>{
 if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName))return;
 const action={ArrowLeft:'previous',ArrowRight:'next',v:'toggle-visible',V:'toggle-visible',f:'toggle-expanded',F:'toggle-expanded'}[event.key];
 if(action){event.preventDefault();api('action',{action}).catch(onError);}
});}
