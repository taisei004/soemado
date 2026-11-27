import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:8787';
const label=origin.startsWith('http://127')?'local':'production';
const key=(await fs.readFile(new URL('../.dev.vars',import.meta.url),'utf8')).match(/^REGISTRATION_KEY=(.+)$/m)[1];
await fs.mkdir(new URL('../.local/',import.meta.url),{recursive:true});
await fs.mkdir(new URL('../docs/screenshots/',import.meta.url),{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['clipboard-read','clipboard-write']});
const page=await context.newPage();const errors=[];const results=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text());});
async function test(name,run){try{await run();results.push({name,status:'pass'});console.log('PASS '+name);}catch(e){results.push({name,status:'fail',error:e.message});console.log('FAIL '+name+': '+e.message);throw e;}}
const wait=fn=>page.waitForFunction(fn,null,{timeout:15000});
let credentials;let monitor;let obsContext;
const state=()=>page.evaluate(async()=>{const c=JSON.parse(localStorage.getItem('soemado-project'));return fetch(`/api/p/${c.id}/state`,{headers:{Authorization:`Bearer ${c.key}`}}).then(r=>r.json());});
try {
 await test('初回アクセス・登録キーによる作成制限',async()=>{
  await page.goto(origin);await page.locator('#accessGate').waitFor({state:'visible'});
  await page.locator('#registrationKey').fill('invalid-key');await page.getByRole('button',{name:'モニターを作成',exact:true}).click();
  await page.getByText('登録用キーが正しくありません。',{exact:true}).waitFor();
 });
 await test('専用準備画面の作成・復元',async()=>{
  const saved=new URL(`../.local/test-project-${label}.json`,import.meta.url);
  try{credentials=JSON.parse(await fs.readFile(saved,'utf8'));await page.goto(origin+'/#'+new URLSearchParams({p:credentials.id,key:credentials.key,control:credentials.control}));await page.reload();}
  catch{await page.locator('#registrationKey').fill(key);await page.getByRole('button',{name:'モニターを作成',exact:true}).click();await wait(()=>!!localStorage.getItem('soemado-project'));credentials=await page.evaluate(()=>JSON.parse(localStorage.getItem('soemado-project')));await fs.writeFile(saved,JSON.stringify(credentials));}
  await wait(()=>document.getElementById('liveStatus').textContent==='非表示'||document.getElementById('liveStatus').textContent==='表示中');
  // Only remove files belonging to this harness's dedicated test project.
  for(const image of (await state()).images)await page.evaluate(async id=>{const {api}=await import('/shared.js');await api('delete',{id});},image.id);
  await wait(()=>document.querySelectorAll('.image-row').length===0);
 });
 const files=await page.evaluate(()=>{
  return ['話したいものを、画面へ。','今日のトピック','配信のなかで、自然に。'].map((text,i)=>{
   const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');x.fillStyle=['#143e50','#e4edf3','#deeae4'][i];x.fillRect(0,0,1280,720);x.fillStyle=i?'#21495c':'#eff7fa';x.font='28px sans-serif';x.fillText('SOEMADO / SLIDE '+(i+1),80,100);x.font='bold 54px sans-serif';x.fillText(text,80,350);x.font='26px sans-serif';x.fillText('画像を並べて、配信から操作する。',80,420);return c.toDataURL('image/png').split(',')[1];
  });
 });
 await test('複数画像の追加',async()=>{
  await page.locator('#fileInput').setInputFiles(files.slice(0,2).map((f,i)=>({name:`slide-${i+1}.png`,mimeType:'image/png',buffer:Buffer.from(f,'base64')})));
  await wait(()=>document.querySelectorAll('.image-row').length===2);
 });
 await test('ドラッグ＆ドロップによる追加',async()=>{
  await page.evaluate(base64=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'slide-3.png',{type:'image/png'}));document.getElementById('dropZone').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));},files[2]);
  await wait(()=>document.querySelectorAll('.image-row').length===3);
 });
 await test('画像の並べ替え・キーボードで操作可能な代替ボタン',async()=>{
  await page.getByRole('button',{name:'slide-1.pngを後ろへ',exact:true}).click();await wait(()=>document.querySelector('.image-row .select-image span').textContent==='slide-2.png');
 });
 await test('ドラッグによる並べ替え',async()=>{
  const rows=page.locator('.image-row');const a=await rows.nth(2).locator('.select-image').boundingBox(),b=await rows.nth(0).boundingBox();
  await page.mouse.move(a.x+40,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+50,b.y+3,{steps:12});await page.mouse.up();
  await wait(()=>document.querySelector('.image-row .select-image span').textContent==='slide-3.png');
 });
 await test('画像選択・表示・前後切り替え',async()=>{
  await page.getByRole('button',{name:/1枚目 slide-3.png を選択/}).click();await page.locator('#visibilityButton').click();
  await wait(()=>document.getElementById('liveStatus').textContent==='表示中');
  await page.locator('.transport [data-action="next"]').click();await wait(()=>document.getElementById('currentName').textContent==='slide-2.png');
  await page.locator('.transport [data-action="previous"]').click();await wait(()=>document.getElementById('currentName').textContent==='slide-3.png');
 });
 await test('表示・非表示の切り替え',async()=>{await page.locator('#visibilityButton').click();await wait(()=>document.getElementById('liveStatus').textContent==='非表示');await page.locator('#visibilityButton').click();await wait(()=>document.getElementById('liveStatus').textContent==='表示中');});
 await test('拡大・復帰',async()=>{await page.locator('#expandButton').click();await wait(()=>document.getElementById('expandButton').textContent==='元に戻す');assert.equal((await state()).expanded,true);await page.locator('#expandButton').click();await wait(()=>document.getElementById('expandButton').textContent==='拡大する');});
 await test('サイズ・カラー変更とプレビュー反映',async()=>{
  await page.locator('#smallSize').fill('65');await page.locator('#smallSize').dispatchEvent('input');
  await wait(()=>document.getElementById('saveStatus').textContent==='保存済み');
  await page.getByRole('button',{name:'ラベンダー',exact:true}).click();await wait(()=>document.getElementById('frameColorValue').textContent==='#D3C8EB');
  const frame=page.frameLocator('#preview');await frame.locator('#monitor').waitFor();
  await page.waitForFunction(()=>document.getElementById('preview').contentDocument.getElementById('monitor').style.getPropertyValue('--frame-color')==='#d3c8eb');
  assert.equal((await state()).sizes.small,65);
 });
 await test('保存・再読み込みで設定と画像を復元',async()=>{await page.reload();await wait(()=>document.querySelectorAll('.image-row').length===3);await wait(()=>document.getElementById('frameColorValue').textContent==='#D3C8EB');assert.equal(await page.locator('#smallSize').inputValue(),'65');});
 let obsUrl;
 await test('OBS用URL生成・コピー成功',async()=>{obsUrl=await page.locator('#obsUrl').inputValue();assert.match(obsUrl,/\/monitor.html#soemado=2&p=/);await page.locator('#copyUrl').click();await page.getByText('OBS用URLをコピーしました。',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),obsUrl);});
 await test('独立したOBSブラウザコンテキストで画像・設定復元',async()=>{
  obsContext=await browser.newContext({viewport:{width:1920,height:1080}});monitor=await obsContext.newPage();monitor.on('pageerror',e=>errors.push(e.message));await monitor.goto(obsUrl);
  await monitor.waitForFunction(()=>document.getElementById('slideImage').complete&&document.getElementById('slideImage').naturalWidth>0);
  assert.equal(await monitor.locator('#monitor').evaluate(el=>el.style.getPropertyValue('--frame-color')),'#d3c8eb');
  assert.equal(await monitor.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
 });
 await test('OBS相当画面からの画像送り・準備画面同期',async()=>{await monitor.locator('[data-action="next"]').click();await wait(()=>document.getElementById('currentName').textContent==='slide-2.png');});
 await test('OBS相当画面でモニターをドラッグ',async()=>{
  const b=await monitor.locator('#monitor').boundingBox();const before=(await state()).position;
  await monitor.mouse.move(b.x+b.width/2,b.y+40);await monitor.mouse.down();await monitor.mouse.move(b.x+b.width/2-120,b.y+100,{steps:10});await monitor.mouse.up();
  await page.waitForTimeout(2500);assert.notDeepEqual((await state()).position,before);
 });
 await test('編集権限分離・未認証・他サイト操作の拒否',async()=>{
  const request=context.request;const base=origin+`/api/p/${credentials.id}`;
  assert.equal((await request.get(base+'/state')).status(),401);
  assert.equal((await request.post(base+'/settings',{headers:{Authorization:`Bearer ${credentials.control}`},data:{showBrand:false}})).status(),403);
  assert.equal((await request.post(base+'/delete',{headers:{Authorization:`Bearer ${credentials.control}`},data:{id:'invalid'}})).status(),403);
  assert.equal((await request.post(base+'/action',{headers:{Authorization:`Bearer ${credentials.key}`,Origin:'https://example.com'},data:{action:'next'}})).status(),403);
 });
 await test('不正ファイルのUI・サーバー側拒否',async()=>{
  await page.locator('#fileInput').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('not an image')});await page.getByText('bad.png: 画像を読み込めません。',{exact:true}).waitFor();
  const r=await context.request.post(origin+`/api/p/${credentials.id}/upload`,{headers:{Authorization:`Bearer ${credentials.key}`},data:{name:'bad.png',base64:Buffer.from('not an image').toString('base64')}});assert.equal(r.status(),400);assert.equal((await state()).images.length,3);
  const tooLarge=await context.request.post(origin+`/api/p/${credentials.id}/upload`,{headers:{Authorization:`Bearer ${credentials.key}`},data:{name:'too-large.png',base64:'A'.repeat(1600000)}});assert.equal(tooLarge.status(),413);
 });
 await test('JPEG登録と長辺1920pxへの自動縮小',async()=>{
  const jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=2400;c.height=1300;const x=c.getContext('2d');x.fillStyle='#2b6678';x.fillRect(0,0,c.width,c.height);return c.toDataURL('image/jpeg',.9).split(',')[1];});
  await page.locator('#fileInput').setInputFiles({name:'large-slide.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')});
  await wait(()=>document.querySelectorAll('.image-row').length===4);
  const thumbnail=page.locator('.image-row').filter({hasText:'large-slide.jpg'}).locator('img');
  await thumbnail.evaluate(img=>img.decode());assert.equal(await thumbnail.evaluate(img=>img.naturalWidth),1920);
  await page.getByRole('button',{name:'large-slide.jpgを一覧から削除',exact:true}).click();await wait(()=>document.querySelectorAll('.image-row').length===3);
 });
 await test('画像削除',async()=>{await page.getByRole('button',{name:'slide-1.pngを一覧から削除',exact:true}).click();await wait(()=>document.querySelectorAll('.image-row').length===2);});
 await test('デスクトップ画面とスクリーンショット',async()=>{
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#notice.shown').waitFor({state:'hidden',timeout:10000});
  await page.locator('body').click({position:{x:20,y:20}});
  await page.screenshot({path:new URL(`../docs/screenshots/${label}-desktop.png`,import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/,''),fullPage:true,maskColor:'#dce7ee',mask:[page.locator('#obsUrl')]});
  await monitor.screenshot({path:new URL(`../docs/screenshots/${label}-monitor.png`,import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/,''),omitBackground:true});
 });
 await test('モバイル表示とスクリーンショット',async()=>{
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:new URL(`../docs/screenshots/${label}-mobile.png`,import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/,''),fullPage:true,maskColor:'#dce7ee',mask:[page.locator('#obsUrl')]});
 });
 await test('キーボード操作とフォーカス表示',async()=>{await page.setViewportSize({width:1440,height:1000});await page.locator('#copyUrl').focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');assert.equal(await page.locator('#copyUrl').evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle==='solid'),true);});
 await test('コンソールの未処理エラーなし',async()=>{assert.deepEqual(errors,[]);});
}catch(e){console.error('Browser suite stopped at failed requirement.');}
finally {await browser.close();await fs.writeFile(new URL(`../docs/test-results-${label}.json`,import.meta.url),JSON.stringify({origin,date:new Date().toISOString(),results,consoleErrors:errors},null,2));}
console.log(JSON.stringify({pass:results.filter(x=>x.status==='pass').length,fail:results.filter(x=>x.status==='fail').length}));
if(results.some(x=>x.status==='fail'))process.exitCode=1;
