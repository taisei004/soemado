import fs from 'node:fs';
import {spawn} from 'node:child_process';
const key=fs.readFileSync(new URL('../.dev.vars',import.meta.url),'utf8').match(/^REGISTRATION_KEY=(.+)$/m)?.[1];
if(!key)throw new Error('Set REGISTRATION_KEY in ignored .dev.vars first.');
const cli=process.env.WRANGLER_CLI;
if(!cli)throw new Error('Set WRANGLER_CLI to wrangler/bin/wrangler.js.');
const child=spawn(process.execPath,[cli,'secret','put','REGISTRATION_KEY'],{cwd:new URL('..',import.meta.url),stdio:['pipe','inherit','inherit'],env:process.env});
child.stdin.end(key+'\n');child.on('exit',code=>process.exitCode=code);
