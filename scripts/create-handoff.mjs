// Local private handoff. Never commit .local/ or print capability URLs.
import fs from 'node:fs/promises';
const origin='https://soemado.now-task.workers.dev';
const key=(await fs.readFile(new URL('../.dev.vars',import.meta.url),'utf8')).match(/^REGISTRATION_KEY=(.+)$/m)[1];
let owner;
const file=new URL('../.local/submission-project.json',import.meta.url);
try {owner=JSON.parse(await fs.readFile(file,'utf8'));}
catch {
 const r=await fetch(origin+'/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
 if(!r.ok)throw new Error('Could not create submission project: '+r.status);const c=await r.json();owner={id:c.id,key:c.edit,control:c.control};await fs.writeFile(file,JSON.stringify(owner));
}
const editor=origin+'/#'+new URLSearchParams({p:owner.id,key:owner.key,control:owner.control});
const monitor=origin+'/monitor.html#'+new URLSearchParams({soemado:'2',p:owner.id,key:owner.control});
await fs.writeFile(new URL('../.local/提出用リンク.md',import.meta.url),`# そえまど 提出用の非公開リンク\n\nこのファイルはGitHubへ公開しません。各URLは権限を持つため、自分と試用を依頼する相手だけで共有してください。\n\n- [準備画面を開く](${editor})\n- [OBS用モニターを開く](${monitor})\n\nOBSブラウザソースに貼るURL:\n\n\`\`\`text\n${monitor}\n\`\`\`\n\n新しいモニターを作るための登録用キー:\n\n\`\`\`text\n${key}\n\`\`\`\n\n画像は未登録です。準備画面から提出用の画像を追加してください。幅1920・高さ1080でOBSへ取り込んでください。公開トップページだけでは自分のモニターは復元されません。\n`);
console.log('Private handoff written to .local/提出用リンク.md (URLs not printed).');
