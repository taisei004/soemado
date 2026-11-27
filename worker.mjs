import {initialState, settings, action, validateImage, fail, MAX_TOTAL} from './domain.mjs';
const security = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8'}});
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
async function read(request) {
 if(Number(request.headers.get('content-length'))>1500000) fail('送信データが大きすぎます。',413);
 if(!request.headers.get('content-type')?.startsWith('application/json')) fail('JSON形式で送信してください。',415);
 const reader=request.body?.getReader(); if(!reader) fail('データがありません。'); let size=0; const chunks=[];
 while(true){ const {value,done}=await reader.read(); if(done) break; size+=value.length; if(size>1500000){await reader.cancel();fail('送信データが大きすぎます。',413);}chunks.push(value); }
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 try {const b=JSON.parse(new TextDecoder().decode(bytes));if(!b || typeof b!=='object'||Array.isArray(b))fail('データの形式が正しくありません。');return b;}catch{fail('データの形式が正しくありません。');}
}
export default {async fetch(request,env) {
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/')) {
  const r=await env.ASSETS.fetch(request); const response=new Response(r.body,r); response.headers.set('Referrer-Policy','no-referrer');response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");return response;
 }
 try {
  if(request.method!=='GET' && request.method!=='POST') fail('対応していない操作です。',405);
  if(request.headers.get('origin') && request.headers.get('origin')!==url.origin) fail('別サイトからの操作はできません。',403);
  if(url.pathname==='/api/health') return json({app:'soemado',version:'0.2.0'});
  if(url.pathname==='/api/projects' && request.method==='POST') {
   const b=await read(request);
   if(!env.REGISTRATION_KEY) fail('新規作成は現在準備中です。管理者へ連絡してください。',503);
   if(typeof b.key!=='string' || await hash(b.key)!==await hash(env.REGISTRATION_KEY)) fail('登録用キーが正しくありません。',403);
   const id=crypto.randomUUID(),edit=token(),control=token();
   const result=await env.DB.prepare('INSERT INTO projects(id,edit_hash,control_hash,state) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM projects)<10').bind(id,await hash(edit),await hash(control),JSON.stringify(initialState())).run();
   if(!result.meta.changes) fail('作成数の上限に達しました。管理者へ連絡してください。',429);
   return json({id,edit,control},201);
  }
  const match=url.pathname.match(/^\/api\/p\/([a-f0-9-]{36})\/(state|action|settings|upload|select|reorder|delete|image\/([a-f0-9-]{36}))$/);
  if(!match) fail('ページが見つかりません。',404);
  const [,id,endpoint,imageId]=match;
  const bearer=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!bearer) fail('専用URLから開き直してください。',401);
  const project=await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(id).first();
  const digest=await hash(bearer);const editor=project?.edit_hash===digest;
  if(!project || (!editor && project.control_hash!==digest)) fail('URLが無効です。準備画面からURLをコピーし直してください。',403);
  if(endpoint.startsWith('image/') && request.method==='GET') {
   const img=await env.DB.prepare('SELECT mime,content FROM images WHERE id=? AND project_id=?').bind(imageId,id).first();
   if(!img) fail('画像が見つかりません。',404);
   // D1 returns BLOB values as arrays. Response needs an explicit byte view.
   const content=new Uint8Array(img.content);
   return new Response(content,{headers:{...security,'Content-Type':img.mime}});
  }
  const snapshot=s=>({...s,revision:project.revision,images:s.images.map(x=>({...x,url:`/api/p/${id}/image/${x.id}`}))});
  let state=JSON.parse(project.state);
  if(endpoint==='state' && request.method==='GET') return json(snapshot(state));
  if(request.method!=='POST') fail('対応していない操作です。',405);
  const b=await read(request);const statements=[];
  if(endpoint==='action') state=action(state,b.action);
  else if(endpoint==='settings') state=settings(state,b,editor);
  else {
   if(!editor) fail('画像の編集には準備画面のURLが必要です。',403);
   if(endpoint==='upload') {
    if(state.images.length>=100) fail('画像は100枚までです。');
    if(typeof b.name!=='string'||typeof b.base64!=='string'||b.base64.length>1400000) fail('画像が正しくありません。');
    let bytes;try{bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));}catch{fail('画像が正しくありません。');}
    const mime=validateImage(bytes);
    const total=await env.DB.prepare('SELECT COALESCE(SUM(bytes),0) AS total FROM images WHERE project_id=?').bind(id).first();
    if(total.total+bytes.length>MAX_TOTAL) fail('保存容量20MBに達しました。不要な画像を削除してください。',413);
    const imageId=crypto.randomUUID();state.images.push({id:imageId,name:b.name.slice(0,200),bytes:bytes.length});if(!state.currentId)state.currentId=imageId;
    statements.push(env.DB.prepare('INSERT INTO images(id,project_id,mime,bytes,content) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM projects WHERE id=? AND revision=?)').bind(imageId,id,mime,bytes.length,bytes.buffer,id,project.revision));
   } else if(endpoint==='select') {if(!state.images.some(x=>x.id===b.id))fail('画像が見つかりません。',404);state.currentId=b.id;}
   else if(endpoint==='reorder') {if(!Array.isArray(b.ids)||b.ids.length!==state.images.length||new Set(b.ids).size!==b.ids.length||!b.ids.every(x=>state.images.some(y=>y.id===x)))fail('画像の順序が正しくありません。');state.images=b.ids.map(x=>state.images.find(y=>y.id===x));}
   else if(endpoint==='delete') {
    const index=state.images.findIndex(x=>x.id===b.id);if(index<0)fail('画像が見つかりません。',404);state.images.splice(index,1);
    if(state.currentId===b.id)state.currentId=state.images[Math.min(index,state.images.length-1)]?.id||null;
    if(!state.images.length){state.visible=false;state.expanded=false;}
    statements.push(env.DB.prepare('DELETE FROM images WHERE id=? AND project_id=? AND EXISTS(SELECT 1 FROM projects WHERE id=? AND revision=?)').bind(b.id,id,id,project.revision));
   } else fail('対応していない操作です。',405);
  }
  statements.push(env.DB.prepare('UPDATE projects SET state=?,revision=revision+1 WHERE id=? AND revision=?').bind(JSON.stringify(state),id,project.revision));
  const results=await env.DB.batch(statements);
  if(!results.at(-1).meta.changes) fail('別の画面で更新されました。もう一度操作してください。',409);
  project.revision++;return json(snapshot(state));
 }catch(e){return json({error:e.status?e.message:'保存・通信に失敗しました。時間を置いて再試行してください。'},e.status||500);}
}};
