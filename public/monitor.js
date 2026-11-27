import { api, bindActions, bindKeys, connect } from '/shared.js';
if (new URLSearchParams(location.search).get('preview') === '1') document.body.classList.add('preview-background');
const monitor = document.getElementById('monitor'); const image = document.getElementById('slideImage');
let loadedUrl = ''; let position = { x: 42 / 46, y: 17 / (100 - 54 - 4.1 * 16 / 9) }; let expanded = false; let drag = null;
const scene = document.getElementById('scene');
let sizes = { small: 54, large: 90 };
function placeMonitor() {
  const width = scene.clientWidth; const height = scene.clientHeight;
  if (!width || !height) return;
  // 画像の16:9と下枠の高さを含め、全体が画面内に収まる幅にする。
  const fitted = Math.min(width * sizes[expanded ? 'large' : 'small'] / 100, height * (expanded ? .98 : 1) / ((1 - 2 * 1.05 / 54) * 9 / 16 + (1.05 + .65 + 4.1) / 54));
  monitor.style.width = `${fitted}px`;
  monitor.style.left = `${Math.max(0, width - monitor.offsetWidth) * position.x / width * 100}%`;
  monitor.style.top = `${Math.max(0, height - monitor.offsetHeight) * position.y / height * 100}%`;
}
function contrast(color) {
  const rgb = color.slice(1).match(/../g).map(value => parseInt(value, 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  return luminance > .179 ? '#162126' : '#ffffff';
}
let pendingPosition = null; let savingPosition = false;
async function savePosition(next) {
  pendingPosition = { ...pendingPosition, [expanded ? 'expandedPosition' : 'position']: { ...next } }; if (savingPosition) return; savingPosition = true;
  try { while (pendingPosition) { const next = pendingPosition; pendingPosition = null; await api('settings', next); } }
  catch (error) { console.error(error.message); }
  finally { savingPosition = false; }
}
connect(state => {
  document.getElementById('monitorBrand').hidden = state.showBrand === false;
  const current = state.images.find(item => item.id === state.currentId); const url = current?.url || '';
  if (url !== loadedUrl) { loadedUrl = url; if (url) image.src = url; else image.removeAttribute('src'); }
  image.hidden = !state.visible || !current;
  monitor.style.setProperty('--screen-background', state.background || '#0d1418');
  document.getElementById('standby').hidden = state.visible && !!current;
  const changedMode = expanded !== state.expanded;
  if (changedMode && drag) endDrag(true);
  expanded = state.expanded;
  sizes = state.sizes || { small: 54, large: 90 };
  monitor.classList.toggle('expanded', expanded);
  if (!drag && (!savingPosition || changedMode)) position = expanded ? (state.expandedPosition || { x: .5, y: .5 }) : state.position;
  placeMonitor();
  for (const [name, value] of Object.entries({ 'frame-color': state.colors.frame, 'button-color': state.colors.buttons, 'frame-text': contrast(state.colors.frame), 'button-text': contrast(state.colors.buttons) })) monitor.style.setProperty(`--${name}`, value);
  document.getElementById('powerButton').classList.toggle('on', state.visible);
  document.getElementById('powerButton').setAttribute('aria-label', state.visible ? '非表示にする' : '表示する');
  document.getElementById('zoomButton').setAttribute('aria-label', state.expanded ? '元に戻す' : '拡大する');
  const index = state.images.findIndex(item => item.id === state.currentId);
  document.querySelector('[data-action="previous"]').disabled = index <= 0;
  document.querySelector('[data-action="next"]').disabled = index < 0 || index >= state.images.length - 1;
  document.getElementById('powerButton').disabled = !current;
  document.getElementById('zoomButton').disabled = !current;
});
// 拡大・縮小それぞれの位置を保存。ボタン以外の画像・枠をつかんで移動する。
image.draggable = false;
monitor.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
  event.preventDefault();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: { ...position }, moved: false, lastSent: 0 };
  monitor.setPointerCapture(event.pointerId);
  monitor.classList.add('dragging');
});
monitor.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x; const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  const width = Math.max(0, scene.clientWidth - monitor.offsetWidth); const height = Math.max(0, scene.clientHeight - monitor.offsetHeight);
  position = { x: width ? Math.max(0, Math.min(1, drag.start.x + dx / width)) : 0, y: height ? Math.max(0, Math.min(1, drag.start.y + dy / height)) : 0 };
  placeMonitor();
  if (Date.now() - drag.lastSent > 100) { drag.lastSent = Date.now(); savePosition(position); }
});
function endDrag(cancelled = false) {
  if (!drag) return;
  const previous = drag; drag = null;
  if (cancelled) position = previous.start;
  monitor.classList.remove('dragging');
  if (monitor.hasPointerCapture(previous.id)) monitor.releasePointerCapture(previous.id);
  placeMonitor();
  if (previous.moved) savePosition(position);
}
monitor.addEventListener('pointerup', () => endDrag());
monitor.addEventListener('pointercancel', () => endDrag(true));
monitor.addEventListener('lostpointercapture', () => endDrag());
new ResizeObserver(placeMonitor).observe(scene);
new ResizeObserver(placeMonitor).observe(monitor);
// OBSの映像に通知やデバッグ文字を出さない。通信失敗は準備画面で確認する。
bindActions(error => console.error(error.message)); bindKeys(error => console.error(error.message));
