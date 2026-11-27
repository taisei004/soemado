import {credentials,monitorUrl,editorUrl} from './shared.js';
const gate=document.getElementById('accessGate');
if(!credentials) {
 document.querySelector('.workspace').hidden=true;
 document.getElementById('openMonitor').hidden=true;
 gate.hidden=false;
 document.getElementById('createProject').addEventListener('submit',async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  const status=document.getElementById('accessStatus');status.textContent='準備しています…';
  try {
   const r=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:document.getElementById('registrationKey').value})});
   const result=await r.json();if(!r.ok)throw new Error(result.error);
   location.hash=new URLSearchParams({p:result.id,key:result.edit,control:result.control});location.reload();
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
 });
} else {
 document.getElementById('preview').src=monitorUrl(true);
 document.getElementById('openMonitor').href=monitorUrl(true);
 document.getElementById('editorUrl').value=editorUrl();
 document.getElementById('copyEditor').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(editorUrl());document.getElementById('editorCopyStatus').textContent='準備画面のURLをコピーしました';}
  catch{document.getElementById('editorUrl').select();document.getElementById('editorCopyStatus').textContent='選択したURLをコピーしてください';}
 });
}
