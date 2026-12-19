import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {serve} from './server.mjs';
import {evidenceRows,evidenceQueries} from './evidence-fixture.js';
const model=JSON.parse(await fs.readFile('evidence-vectors.json','utf8'));
const server=await serve();
const browser=await chromium.launch({headless:true,...(process.env.CHROME?{executablePath:process.env.CHROME}:{})});
const checks=[];
try{
  for(const engine of ['numpy','vec','orama']){
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:4173/');
    const result=await page.evaluate(async({engine,rows,queries,model})=>{
      const w=new Worker('/worker.js',{type:'module'});
      let id=0;function call(action,payload){return new Promise((resolve,reject)=>{w.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data.value);w.onerror=reject;w.postMessage({id:++id,action,payload});});}
      const result={engine,queries:[],regressions:[]};
      await call('init',engine);await call('build',{rows,matrix:new Float32Array(model.docs.flat())});
      const byId=new Map(rows.map(r=>[r.id,r]));
      for(let i=0;i<queries.length;i++){
        const q=queries[i],vector=new Float32Array(model.queries[i]);
        for(const mode of ['lexical','semantic','hybrid',...(engine==='orama'?['native']:[])]){
          const ids=await call('query',{mode,term:q.term,vector,filter:q.filter,k:10});
          const seen=new Set(),matches=[];
          for(const id of ids){const row=byId.get(id);if(!seen.has(row.comment)){
            seen.add(row.comment);matches.push({passageId:id,commentId:row.comment,relevant:q.relevant.includes(id),text:row.text});
          }}
          const ideal=new Set(q.relevant.map(id=>byId.get(id).comment)).size;
          const dcg=matches.reduce((sum,r,i)=>sum+(r.relevant?1/Math.log2(i+2):0),0);
          const idcg=Array.from({length:Math.min(ideal,10)},(_,i)=>1/Math.log2(i+2)).reduce((a,b)=>a+b,0);
          result.queries.push({i,mode,ids,matches,ndcg:dcg/idcg,precision:matches.filter(x=>x.relevant).length/10});
        }
      }
      for(const [name,term,filter,expected] of [
        ['personalized phrase','Elena Ortiz',{group:9},[2]],
        ['quoted phrase','drinking water',null,[7,8]],
        ['case','MAYA CHEN',null,[7]],
        ['accent','José García',null,[7]],
        ['accent folding','Jose Garcia',null,[]],
        ['no match','nonexistent token',null,[]],
        ['multi-topic provenance','home addresses',{topic:5},[13,14]]
      ]){
        const ids=await call('query',{mode:engine==='orama'?'phrase':'lexical',term:engine==='orama'?term:'"'+term+'"',vector:new Float32Array(model.queries[0]),filter,k:10});
        result.regressions.push({name,term,expectedLiteral:expected,ids,exactLiteralMatch:ids.slice().sort().join(',')===expected.slice().sort().join(',')});
      }
      if(engine!=='orama'){
        const ids=await call('query',{mode:'lexical',term:'"exhaust standards" NOT "Elena Ortiz"',vector:new Float32Array(model.queries[0]),filter:null,k:10});
        result.regressions.push({name:'Boolean NOT',expectedLiteral:[1,3,4],ids,exactLiteralMatch:ids.slice().sort().join(',')==='1,3,4'});
      }
      w.terminate();return result;
    },{engine,rows:evidenceRows,queries:evidenceQueries,model});
    checks.push(result);await page.close();
  }
  const page=await browser.newPage();await page.goto('http://127.0.0.1:4173/');
  const pythonGate=await page.evaluate(async()=>{
    const source=`import {loadPyodide} from 'http://127.0.0.1:4173/runtime/pyodide/pyodide.mjs';
    const py=await loadPyodide({indexURL:'http://127.0.0.1:4173/runtime/pyodide/'});
    await py.loadPackage('sqlite3');
    self.postMessage(JSON.parse(py.runPython(\`import sqlite3, json
db=sqlite3.connect(':memory:')
def test_load():
    try:
        db.enable_load_extension(True)
        return 'enabled'
    except Exception as e:
        return type(e).__name__+': '+str(e)
json.dumps({'enable_load_extension':hasattr(db,'enable_load_extension'),'load_extension':hasattr(db,'load_extension'),'omit_load_extension':db.execute("select sqlite_compileoption_used('OMIT_LOAD_EXTENSION')").fetchone()[0],'test_load':test_load()})
\`)));`;
    const worker=new Worker(URL.createObjectURL(new Blob([source],{type:'application/javascript'})),{type:'module'});
    return await new Promise((resolve,reject)=>{worker.onmessage=e=>{resolve(e.data);worker.terminate();};worker.onerror=e=>reject(Error(e.message));});
  });
  await fs.writeFile('evidence-results.json',JSON.stringify({browser:browser.version(),pythonGate,checks},null,2)+'\n');
}finally{await browser.close();server.close();}
