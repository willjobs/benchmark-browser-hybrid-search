import {build} from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const version='0.28.3';
await fs.mkdir('runtime/pyodide',{recursive:true});
await fs.mkdir('runtime/vec',{recursive:true});
for(const file of ['pyodide.mjs','pyodide.asm.js','pyodide.asm.wasm','pyodide-lock.json','python_stdlib.zip']){
  await fs.copyFile('node_modules/pyodide/'+file,'runtime/pyodide/'+file);
}
for(const file of ['sqlite3.mjs','sqlite3.wasm']) await fs.copyFile('node_modules/sqlite-vec-wasm-demo/'+file,'runtime/vec/'+file);
const lock=JSON.parse(await fs.readFile('runtime/pyodide/pyodide-lock.json','utf8'));
await fs.mkdir('runtime/vec-alt',{recursive:true});
for(const file of ['sqlite3.mjs','sqlite3.wasm']) await fs.copyFile('node_modules/sqlite-wasm-vec/sqlite-wasm/jswasm/'+file,'runtime/vec-alt/'+file);
await build({entryPoints:['node_modules/@orama/orama/dist/browser/index.js'],bundle:true,format:'esm',minify:true,outfile:'runtime/orama.mjs'});
for(const name of ['numpy','sqlite3']){
  const pkg=lock.packages[name], dest=path.join('runtime/pyodide',pkg.file_name);
  let data;
  try{data=await fs.readFile(dest);}catch{
    const resp=await fetch('https://cdn.jsdelivr.net/pyodide/v'+version+'/full/'+pkg.file_name);
    if(!resp.ok)throw new Error('Could not fetch '+pkg.file_name+' '+resp.status);
    data=Buffer.from(await resp.arrayBuffer());await fs.writeFile(dest,data);
  }
  if(createHash('sha256').update(data).digest('hex')!==pkg.sha256) throw new Error('Unexpected hash '+name);
}
