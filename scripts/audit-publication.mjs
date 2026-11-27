import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const secretValues=[];
if(fs.existsSync('.dev.vars'))secretValues.push(...fs.readFileSync('.dev.vars','utf8').split('\n').map(x=>x.split('=').slice(1).join('=')).filter(x=>x.length>20));
if(fs.existsSync('.local'))for(const f of fs.readdirSync('.local').filter(x=>x.endsWith('.json')))secretValues.push(...(fs.readFileSync('.local/'+f,'utf8').match(/[a-f0-9]{64}/g)||[]));
const issues=[];
for(const f of files){
 if(/(^|\/)(\.local|\.wrangler|node_modules|data\/images)(\/|$)|\.dev\.vars/.test(f))issues.push(f+': excluded directory');
 const text=fs.readFileSync(f).toString('utf8');
 if(secretValues.some(value=>text.includes(value)))issues.push(f+': private capability/key found');
 if(/(?:github_pat_|ghp_|AKIA)[a-zA-Z0-9]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text))issues.push(f+': credential pattern');
}
console.log(JSON.stringify({trackedFiles:files.length,issues},null,2));if(issues.length)process.exitCode=1;
