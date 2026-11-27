import { api, connect, bindActions, bindKeys, credentials, monitorUrl } from '/shared.js';
let state = null; let signature = ''; let noticeTimer; let libraryDragId = null;
const $ = id => document.getElementById(id);
function notice(message) { $('notice').textContent = message; $('notice').classList.add('shown'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('notice').classList.remove('shown'), 6000); }
function button(label, description, run, disabled = false) {
  const element = document.createElement('button'); element.textContent = label; element.title = description; element.setAttribute('aria-label', description); element.disabled = disabled;
  element.addEventListener('click', () => run().catch(error => notice(error.message))); return element;
}
function render(next) {
  state = next; const index = state.images.findIndex(image => image.id === state.currentId);
  $('imageCount').textContent = `${state.images.length}枚`; $('position').textContent = `${index + 1} / ${state.images.length}`;
  $('visibilityButton').textContent = state.visible ? '非表示にする' : '表示する';
  $('expandButton').textContent = state.expanded ? '元に戻す' : '拡大する';
  $('currentName').textContent = state.images[index]?.name || '表示する画像を追加してください';
  $('emptyLibrary').hidden = state.images.length > 0;
  document.querySelector('[data-action="previous"]').disabled = index <= 0;
  document.querySelector('[data-action="next"]').disabled = index < 0 || index >= state.images.length - 1;
  $('visibilityButton').disabled = !state.images.length;
  $('expandButton').disabled = !state.images.length;
  $('showBrand').checked = state.showBrand !== false;
  if (document.activeElement !== $('backgroundColor')) $('backgroundColor').value = state.background || '#0d1418';
  $('backgroundColorValue').textContent = (state.background || '#0d1418').toUpperCase();
  document.querySelectorAll('[data-background]').forEach(element => element.setAttribute('aria-pressed', String(element.dataset.background === state.background)));
  for (const key of ['small', 'large']) {
    const input = $(`${key}Size`);
    if (document.activeElement !== input && !sizeBusy) input.value = (state.sizes || { small: 54, large: 90 })[key];
    $(`${key}SizeValue`).textContent = `${input.value}%`;
  }
  for (const [id, key] of [['frameColor', 'frame'], ['buttonColor', 'buttons']]) {
    // 色選択中はサーバーの返信で入力を巻き戻さない。
    if (document.activeElement !== $(id)) $(id).value = state.colors[key];
    $(id === 'frameColor' ? 'frameColorValue' : 'buttonColorValue').textContent = state.colors[key].toUpperCase();
  }
  document.querySelectorAll('.preset-button').forEach(element => element.setAttribute('aria-pressed', String(element.dataset.frame === state.colors.frame && element.dataset.buttons === state.colors.buttons)));
  const nextSignature = JSON.stringify([state.images, state.currentId]);
  if (libraryDragId) return;
  if (signature === nextSignature) return; signature = nextSignature;
  $('imageList').replaceChildren();
  state.images.forEach((image, position) => {
    const row = document.createElement('li'); row.className = `image-row${image.id === state.currentId ? ' selected' : ''}`; row.dataset.id = image.id; row.draggable = false;
    row.title = '上下にドラッグして並べ替え';
    const select = document.createElement('button'); select.className = 'select-image'; select.setAttribute('aria-label', `${position + 1}枚目 ${image.name} を選択`);
    const img = document.createElement('img'); img.src = image.url; img.alt = ''; img.draggable = false; const name = document.createElement('span'); name.textContent = image.name;
    const number = document.createElement('small'); number.textContent = String(position + 1).padStart(2, '0'); select.append(number, img, name);
    select.addEventListener('click', () => { if (Date.now() >= suppressSelectUntil) api('select', { id: image.id }).catch(error => notice(error.message)); });
    const actions = document.createElement('div'); actions.className = 'row-actions';
    const move = direction => { const ids = state.images.map(item => item.id); const current = ids.indexOf(image.id); const target = current + direction; [ids[current], ids[target]] = [ids[target], ids[current]]; return api('reorder', { ids }); };
    actions.append(button('↑', `${image.name}を前へ`, () => move(-1), position === 0), button('↓', `${image.name}を後ろへ`, () => move(1), position === state.images.length - 1), button('×', `${image.name}を一覧から削除`, () => api('delete', { id: image.id })));
    row.append(select, actions); $('imageList').append(row);
  });
}
let sortingPointer = null; let suppressSelectUntil = 0; let sortFrame = null;
function clearDropMarks() { document.querySelectorAll('.drop-before,.drop-after').forEach(row => row.classList.remove('drop-before', 'drop-after')); }
function markSortTarget() {
  clearDropMarks(); if (!sortingPointer || !libraryDragId) return;
  const row = document.elementFromPoint(sortingPointer.x, sortingPointer.y)?.closest('.image-row');
  sortingPointer.target = null;
  if (row && row.dataset.id !== libraryDragId) {
    const after = sortingPointer.y >= row.getBoundingClientRect().top + row.offsetHeight / 2;
    sortingPointer.target = { id: row.dataset.id, after }; row.classList.add(after ? 'drop-after' : 'drop-before');
  }
}
function scrollWhileSorting() {
  if (!sortingPointer || !libraryDragId) return;
  const y = sortingPointer.y;
  if (y < 60) window.scrollBy(0, -12); else if (y > window.innerHeight - 60) window.scrollBy(0, 12);
  markSortTarget(); sortFrame = requestAnimationFrame(scrollWhileSorting);
}
$('imageList').addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !event.target.closest('.select-image')) return;
  const row = event.target.closest('.image-row');
  sortingPointer = { pointerId: event.pointerId, id: row.dataset.id, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, target: null };
});
$('imageList').addEventListener('pointermove', event => {
  if (!sortingPointer || event.pointerId !== sortingPointer.pointerId) return;
  sortingPointer.x = event.clientX; sortingPointer.y = event.clientY;
  if (!libraryDragId && Math.hypot(event.clientX - sortingPointer.startX, event.clientY - sortingPointer.startY) < 6) return;
  if (!libraryDragId) {
    $('imageList').setPointerCapture(event.pointerId);
    libraryDragId = sortingPointer.id;
    [...$('imageList').children].find(row => row.dataset.id === libraryDragId)?.classList.add('sorting');
    sortFrame = requestAnimationFrame(scrollWhileSorting);
  }
  event.preventDefault(); markSortTarget();
});
function endSorting(cancelled = false) {
  if (!sortingPointer) return;
  const previous = sortingPointer; const movedId = libraryDragId;
  sortingPointer = null; libraryDragId = null; cancelAnimationFrame(sortFrame); clearDropMarks();
  if ($('imageList').hasPointerCapture(previous.pointerId)) $('imageList').releasePointerCapture(previous.pointerId);
  document.querySelectorAll('.sorting').forEach(row => row.classList.remove('sorting'));
  if (movedId) {
    suppressSelectUntil = Date.now() + 300;
    // Suppress only the click generated by this drag release, not a new click.
    setTimeout(() => { suppressSelectUntil = 0; }, 0);
    if (!cancelled && previous.target) {
      const ids = state.images.map(item => item.id).filter(item => item !== movedId);
      const index = ids.indexOf(previous.target.id);
      if (index >= 0) { ids.splice(index + (previous.target.after ? 1 : 0), 0, movedId); api('reorder', { ids }).catch(error => notice(error.message)); }
    }
    render(state);
  }
}
$('imageList').addEventListener('pointerup', () => endSorting());
$('imageList').addEventListener('pointercancel', () => endSorting(true));
$('imageList').addEventListener('lostpointercapture', () => endSorting(true));
$('imageList').addEventListener('dragstart', event => event.preventDefault());
async function upload(files) {
  $('fileInput').disabled = true; let successes = 0;
  try {
    for (const file of files) {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024) { notice(`${file.name}: PNG・JPEG、10MB以下を選んでください。`); continue; }
      notice(`${file.name} を保存しています…`);
      let base64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
      // 壊れた画像を登録しない。実際にブラウザが読み込めることを確認する。
      const image = new Image(); image.src = `data:${file.type};base64,${base64}`;
      try { await image.decode(); } catch { throw new Error(`${file.name}: 画像を読み込めません。`); }
      if(file.size > 1024*1024 || image.naturalWidth>1920 || image.naturalHeight>1920) {
        const scale=Math.min(1,1920/Math.max(image.naturalWidth,image.naturalHeight));
        const canvas=document.createElement('canvas');canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        base64=canvas.toDataURL(file.type,.86).split(',')[1];
      }
      if(base64.length>1398104){notice(file.name+': 保存サイズが1MBを超えています。画像を小さくして再登録してください。');continue;}
      await api('upload', { name: file.name, base64 }); successes++;
    }
    if (successes) notice(`${successes}枚の画像を追加しました。表示ボタンで画面に出せます。`);
  } catch (error) { notice(error.message || '画像の登録に失敗しました。'); }
  finally { $('fileInput').disabled = false; $('fileInput').value = ''; }
}
$('fileInput').addEventListener('change', event => upload([...event.target.files]));
let dragging = 0;
$('dropZone').addEventListener('dragenter', event => { event.preventDefault(); dragging++; $('dropZone').classList.add('dragging'); });
$('dropZone').addEventListener('dragover', event => event.preventDefault());
$('dropZone').addEventListener('dragleave', () => { if (--dragging <= 0) $('dropZone').classList.remove('dragging'); });
$('dropZone').addEventListener('drop', event => { event.preventDefault(); dragging = 0; $('dropZone').classList.remove('dragging'); upload([...event.dataTransfer.files]); });
if(credentials) $('obsUrl').value = monitorUrl();
$('copyUrl').addEventListener('click', () => navigator.clipboard.writeText($('obsUrl').value).then(() => notice('OBS用URLをコピーしました。')).catch(() => notice('URLを選択してコピーしてください。')));
const palettes = [
  { name: 'グラファイト', frame: '#243337', buttons: '#203034' },
  { name: 'アイボリー', frame: '#e8e6de', buttons: '#647779' },
  { name: 'さくら', frame: '#f0c6d5', buttons: '#a65577' },
  { name: 'ミント', frame: '#c1ded1', buttons: '#397966' },
  { name: 'ラベンダー', frame: '#d3c8eb', buttons: '#74629d' },
];
let colorPending = null; let colorBusy = false;
async function saveColors(colors) {
  colorPending = colors;
  if (colorBusy) return;
  colorBusy = true;
  try {
    while (colorPending) { const next = colorPending; colorPending = null; await api('settings', { colors: next }); }
  } catch (error) { colorPending = null; notice(error.message); }
  finally { colorBusy = false; }
}
for (const palette of palettes) {
  const element = document.createElement('button'); element.className = 'preset-button'; element.dataset.frame = palette.frame; element.dataset.buttons = palette.buttons; element.setAttribute('aria-pressed', 'false');
  const swatch = document.createElement('span'); swatch.className = 'palette-swatch'; swatch.style.background = palette.frame;
  const dot = document.createElement('span'); dot.style.background = palette.buttons; swatch.append(dot); element.append(swatch, document.createTextNode(palette.name));
  element.addEventListener('click', () => { $('frameColor').value = palette.frame; $('buttonColor').value = palette.buttons; saveColors({ frame: palette.frame, buttons: palette.buttons }); });
  $('colorPresets').append(element);
}
for (const id of ['frameColor', 'buttonColor']) $(id).addEventListener('input', () => saveColors({ frame: $('frameColor').value, buttons: $('buttonColor').value }));
let backgroundPending = null; let backgroundBusy = false;
async function saveBackground(value) {
  backgroundPending = value; $('backgroundColor').value = value;
  if (backgroundBusy) return; backgroundBusy = true;
  try { while (backgroundPending) { const background = backgroundPending; backgroundPending = null; await api('settings', { background }); } }
  catch (error) { backgroundPending = null; notice(error.message); }
  finally { backgroundBusy = false; }
}
$('backgroundColor').addEventListener('input', event => saveBackground(event.target.value));
for (const [name, color] of [['黒', '#000000'], ['白', '#ffffff'], ['グリーンバック', '#00ff00'], ['ブルーバック', '#0000ff'], ['ダークグレー', '#0d1418']]) {
  const element = document.createElement('button'); element.dataset.background = color; element.setAttribute('aria-pressed', 'false');
  const swatch = document.createElement('span'); swatch.style.background = color; element.append(swatch, document.createTextNode(name));
  element.addEventListener('click', () => saveBackground(color)); $('backgroundPresets').append(element);
}
$('resetPosition').addEventListener('click', () => api('settings', { resetPosition: true }).then(() => notice('大きいとき・小さいときの位置を初期位置に戻しました。')).catch(error => notice(error.message)));
let sizePending = null; let sizeBusy = false;
async function saveSizes() {
  sizePending = { small: Number($('smallSize').value), large: Number($('largeSize').value) };
  if (sizeBusy) return;
  sizeBusy = true;
  try {
    while (sizePending) { const next = sizePending; sizePending = null; await api('settings', { sizes: next }); }
  } catch (error) { sizePending = null; notice(error.message); }
  finally { sizeBusy = false; }
}
for (const key of ['small', 'large']) $(`${key}Size`).addEventListener('input', () => {
  $(`${key}SizeValue`).textContent = `${$(`${key}Size`).value}%`;
  saveSizes();
});
$('showBrand').addEventListener('change', async () => {
  const input = $('showBrand'); input.disabled = true;
  try { await api('settings', { showBrand: input.checked }); }
  catch (error) { input.checked = state.showBrand !== false; notice(error.message); }
  finally { input.disabled = false; }
});
bindActions(error => notice(error.message)); bindKeys(error => notice(error.message));
if(credentials) connect(render, (connected, message) => { $('liveStatus').textContent = connected ? (state?.visible ? '表示中' : '非表示') : (message || '再接続中'); document.querySelector('.workspace').setAttribute('aria-busy',String(!connected)); $('liveStatus').classList.toggle('offline', !connected); });
