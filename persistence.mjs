import {chromium} from 'playwright';
import {serve} from './server.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const server=await serve(), all=[];
try{
  for(const engine of (process.env.ENGINES||'numpy,vec,orama').split(','))for(const n of (process.env.SIZES||'1000,10000').split(',').map(Number)){
    const profile=await fs.mkdtemp(path.join(os.tmpdir(),'search-benchmark-persistence-'));
    const options={headless:true,...(process.env.CHROME?{executablePath:process.env.CHROME}:{})};
    let browser;
    const result={engine,n};
    try{
      for(const phase of ['write','read']){
        browser=await chromium.launchPersistentContext(profile,options);
        const page=browser.pages()[0];
        await page.goto('http://127.0.0.1:4173/');
        result[phase]=await page.evaluate(async({engine,n,phase})=>{
          const {corpus,vectors}=await import('/fixtures.js');const w=new Worker('/worker.js',{type:'module'});
          let id=0;function call(action,payload){return new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error(action+' timed out')),120000);w.onmessage=({data})=>{clearTimeout(t);data.error?reject(new Error(data.error)):resolve(data.value);};w.onerror=reject;w.postMessage({id:++id,action,payload});});}
          const initStart=performance.now();await call('init',engine);const initMs=performance.now()-initStart;
          const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('benchmark',1);req.onupgradeneeded=()=>req.result.createObjectStore('indexes');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
          let storedBytes=null,writeMs=null,restoreMs=null;
          if(phase==='write'){
            await call('build',{rows:corpus(n),matrix:vectors(n)});
            const start=performance.now();const data=await call('exportIndex');storedBytes=(data.bytes?.byteLength||0)+(data.matrix?.byteLength||0)+(data.json?new TextEncoder().encode(data.json).byteLength:0)+new TextEncoder().encode(JSON.stringify(data.rows)).byteLength;
            await new Promise((resolve,reject)=>{const tx=db.transaction('indexes','readwrite');tx.objectStore('indexes').put(data,'data');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
            writeMs=performance.now()-start;
          }else{
            const start=performance.now();
            const data=await new Promise((resolve,reject)=>{const req=db.transaction('indexes').objectStore('indexes').get('data');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
            if(!data)throw Error('Missing stored index');
            await call('importIndex',data);restoreMs=performance.now()-start;
          }
          const vector=vectors(1,917);
          const results=[];
          for(const mode of ['lexical','semantic','hybrid'])results.push(await call('query',{mode,term:'particulate emission',vector,filter:{topic:0},k:10}));
          db.close();w.terminate();return {initMs,storedBytes,writeMs,restoreMs,results};
        },{engine,n,phase});
        await browser.close();browser=null;
      }
      result.matches=JSON.stringify(result.write.results)===JSON.stringify(result.read.results);
    }catch(e){result.error=String(e);}
    finally{if(browser)await browser.close();await fs.rm(profile,{recursive:true,force:true});}
    all.push(result);console.log(engine,n,result.matches,result.read?.restoreMs,result.error);
    await fs.writeFile(process.env.RESULTS||'persistence-results.json',JSON.stringify(all,null,2)+'\n');
  }
}finally{server.close();}
