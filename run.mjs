import {chromium,firefox,webkit} from 'playwright';
import {serve} from './server.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
const server=await serve();
const sizes=(process.env.SIZES||'1000,10000,50000,100000').split(',').map(Number);
const engines=(process.env.ENGINES||'numpy,vec,orama').split(',');
const browserName=process.env.BROWSER||'chromium';
const executablePath=process.env.CHROME;
const browser=await {chromium,firefox,webkit}[browserName].launch({headless:true,...(executablePath?{executablePath}:{}),args:browserName==='chromium'?['--disable-dev-shm-usage']:[]});
const file=process.env.RESULTS||'results.json';
let model=null;try{model=JSON.parse(await fs.readFile('model-vectors.json','utf8'));}catch{}
const output={timestamp:new Date().toISOString(),browser:browserName,browserVersion:browser.version(),platform:os.platform(),release:os.release(),cpu:os.cpus()[0].model,cores:os.cpus().length,ram:os.totalmem(),model:model?{model:model.model,dtype:model.dtype,inferenceMs:model.inferenceMs}:null,results:[]};
try{
  for(const engine of engines){
    for(const n of [...(model?[0]:[]),...sizes]){
      const context=await browser.newContext();
      const page=await context.newPage();
      const requests=[];
      page.on('request',request=>requests.push({url:request.url(),method:request.method()}));
      page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
      await page.goto('http://127.0.0.1:4173/');
      await page.waitForFunction(()=>!!window.benchmark);
      console.log('START',engine,n||'quality');
      let result;
      try{
        result=await Promise.race([page.evaluate(options=>window.benchmark(options),{engine,n,repeats:n===0?1:Number(process.env.REPEATS||2),quality:n===0,model:n===0?model:null,native:process.env.NATIVE!=='0'}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error('Dataset deadline exceeded')),Number(process.env.BUDGET||360000));timer.unref();})]);
      }catch(e){result={engine,n,errors:[{error:String(e)}]};}
      result.requests=requests;
      output.results.push(result);
      await fs.writeFile(file,JSON.stringify(output,null,2)+'\n');
      console.log('DONE',engine,n,result.errors,result.runs?.map(r=>({init:r.init?.ms,build:r.build?.ms,queries:r.queries.length})));
      await context.close();
      if(result.errors?.length&&n>0)break;
    }
  }
}finally{await browser.close();await server.close();}
