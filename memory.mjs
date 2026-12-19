import {chromium} from 'playwright';
import {serve} from './server.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
const exec=promisify(execFile), server=await serve();
const results=[];
const engines=(process.env.ENGINES||'numpy,vec,orama').split(',');
const sizes=(process.env.SIZES||'1000,10000,50000,100000').split(',').map(Number);
try{
  for(const engine of engines){
    for(const n of sizes){
      const browser=await chromium.launch({headless:true,...(process.env.CHROME?{executablePath:process.env.CHROME}:{})});
      const page=await browser.newPage();await page.goto('http://127.0.0.1:4173/');
      const session=await browser.newBrowserCDPSession();
      async function rss(){
        const {processInfo}=await session.send('SystemInfo.getProcessInfo');
        const pids=processInfo.map(p=>p.id).filter(x=>x>0);
        const {stdout}=await exec('ps',['-o','rss=','-p',pids.join(',')]);
        return stdout.trim().split(/\s+/).map(Number).reduce((a,b)=>a+b,0)*1024;
      }
      const result={engine,n,browser:browser.version(),method:'CDP process IDs and ps summed resident set size (shared pages may be counted multiple times), sampled every ~100 ms'};
      let running=true;let samples=[];
      const sample=async()=>{while(running){try{samples.push(await rss());}catch{}await new Promise(r=>setTimeout(r,100));}};
      try{
        result.idleBytes=await rss();
        const monitoring=sample();
        try{
          result.worker=await page.evaluate(async({engine,n})=>{
            const {corpus,vectors}=await import('/fixtures.js');
            const worker=new Worker('/worker.js',{type:'module'});
            let id=0;function call(action,payload){return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error(action+' timeout')),120000);worker.onmessage=({data})=>{clearTimeout(timeout);data.error?reject(new Error(data.error)):resolve(data.value);};worker.onerror=reject;worker.postMessage({id:++id,action,payload});});}
            const init=await call('init',engine);
            const rows=corpus(n),matrix=vectors(n);
            await call('build',{rows,matrix});
            const vector=vectors(1,111);
            for(let i=0;i<5;i++)await call('query',{mode:'hybrid',term:'drinking water',vector,filter:i%2?{topic:1}:null});
            await new Promise(r=>setTimeout(r,500));
            worker.terminate();
            return init;
          },{engine,n});
        }finally{running=false;await monitoring;}
        result.peakBytes=Math.max(...samples,result.idleBytes);
        result.deltaBytes=result.peakBytes-result.idleBytes;
        result.samples=samples;
      }catch(e){result.error=String(e);}
      finally{running=false;await browser.close();}
      results.push(result);console.log(engine,n,result.peakBytes,result.error);
      await fs.writeFile('memory-results.json',JSON.stringify(results,null,2)+'\n');
    }
  }
}finally{server.close();}
