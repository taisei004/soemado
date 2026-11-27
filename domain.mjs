export const MAX_IMAGE = 1024 * 1024;
export const MAX_TOTAL = 20 * 1024 * 1024;
export function fail(message, status = 400) { throw Object.assign(new Error(message), {status}); }
export function initialState() {
 return {images: [], currentId: null, visible: false, expanded: false, showBrand: true,
 position: {x: .85, y: .7}, expandedPosition: {x: .5, y: .5},
 sizes: {small: 54, large: 90}, colors: {frame: '#243337', buttons: '#203034'}, background: '#0d1418'};
}
export function settings(state, body, editor) {
 const next = structuredClone(state);
 const allowed = editor ? ['position','expandedPosition','sizes','colors','background','showBrand','resetPosition'] : ['position','expandedPosition'];
 if (!Object.keys(body).length || Object.keys(body).some(k => !allowed.includes(k))) fail('このURLでは外観や画像を変更できません。準備画面を開いてください。', 403);
 for (const key of ['position','expandedPosition']) if (key in body) {
  if (!body[key] || !['x','y'].every(k => Number.isFinite(body[key][k]))) fail('位置は数値で指定してください。');
  next[key] = Object.fromEntries(['x','y'].map(k => [k, Math.max(0,Math.min(1,body[key][k]))]));
 }
 if ('sizes' in body) {
  if (!body.sizes || !['small','large'].every(k => Number.isFinite(body.sizes[k]) && body.sizes[k]>=20 && body.sizes[k]<=100)) fail('サイズは20〜100%で指定してください。');
  next.sizes = {small: body.sizes.small, large: body.sizes.large};
 }
 const color = x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
 if ('colors' in body) {
  if (!body.colors || !['frame','buttons'].every(k => color(body.colors[k]))) fail('色は6桁のカラーコードで指定してください。');
  next.colors = {frame: body.colors.frame.toLowerCase(), buttons: body.colors.buttons.toLowerCase()};
 }
 if ('background' in body) { if (!color(body.background)) fail('余白の色が正しくありません。'); next.background=body.background.toLowerCase(); }
 if ('showBrand' in body) { if (typeof body.showBrand !== 'boolean') fail('名前の表示はONまたはOFFで指定してください。'); next.showBrand=body.showBrand; }
 if (body.resetPosition === true) { next.position=initialState().position; next.expandedPosition=initialState().expandedPosition; }
 return next;
}
export function action(state, value) {
 const next=structuredClone(state); const index=next.images.findIndex(x=>x.id===next.currentId);
 if (value==='next' || value==='previous') next.currentId=next.images[Math.max(0,Math.min(next.images.length-1,index+(value==='next'?1:-1)))]?.id || null;
 else if(value==='toggle-visible') next.visible=next.images.length>0 && !next.visible;
 else if(value==='toggle-expanded') { if(next.images.length) next.expanded=!next.expanded; }
 else fail('不明な操作です。');
 return next;
}
export function validateImage(bytes) {
 if (!bytes.length || bytes.length>MAX_IMAGE) fail('保存画像は1MB以下にしてください。',413);
 if(bytes.length>32 && [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength); const w=v.getUint32(16),h=v.getUint32(20);
  if(!w || !h || w>4096 || h>4096 || String.fromCharCode(...bytes.slice(12,16))!=='IHDR' || String.fromCharCode(...bytes.slice(-8,-4))!=='IEND') fail('PNG画像の形式が正しくありません。');
  return 'image/png';
 }
 if(bytes[0]===255 && bytes[1]===216 && bytes[2]===255 && bytes.at(-2)===255 && bytes.at(-1)===217) {
  let i=2; let valid=false;
  while(i+4<bytes.length) {
   if(bytes[i++]!==255) break; let marker=bytes[i++]; while(marker===255) marker=bytes[i++];
   if(marker===0xda || marker===0xd9) break;
   const n=bytes[i]*256+bytes[i+1]; if(n<2 || i+n>bytes.length) break;
   if([0xc0,0xc1,0xc2].includes(marker)) {const h=bytes[i+3]*256+bytes[i+4],w=bytes[i+5]*256+bytes[i+6]; valid=w>0&&h>0&&w<=4096&&h<=4096; break;} i+=n;
  }
  if(valid) return 'image/jpeg';
 }
 fail('PNG・JPEGの画像データを選んでください。');
}
