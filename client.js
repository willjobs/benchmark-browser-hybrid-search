import {corpus, vectors, qualityRows, queries, reference, matches} from './fixtures.js';
window.benchmark = async function({engine,n,repeats=2,quality=false,model=null,native=true}) {
  const report={engine,n,quality,isolated:crossOriginIsolated,runs:[],errors:[]};
  const rows=quality?qualityRows:corpus(n), matrix=quality?new Float32Array(model.docs.flat()):vectors(n);
  const qVectors=quality?new Float32Array(model.queries.flat()):vectors(queries.length,917);
  report.comments=new Set(rows.map(r=>r.comment)).size;
  for(let round=0;round<repeats;round++){
    const worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    let seq=0;const call=(action,payload)=>new Promise((resolve,reject)=>{
      const id=++seq,start=performance.now(), timeout=setTimeout(()=>reject(new Error(action+' timed out')),120000);
      worker.onmessage=({data})=>{if(data.id!==id)return;clearTimeout(timeout);data.e2e=performance.now()-start;data.error?reject(new Error(data.error)):resolve(data);};
      worker.onerror=e=>{clearTimeout(timeout);reject(new Error(e.message));};
      worker.postMessage({id,action,payload});
    });
    const run={round,queries:[],checks:[]};report.runs.push(run);
    let gaps=[];let last=performance.now(); const timer=setInterval(()=>{let now=performance.now();gaps.push(now-last);last=now;},20);
    try{
      run.init=await call('init',engine);
      run.build=await call('build',{rows,matrix});
      for(let iteration=-1;iteration<(quality?1:4);iteration++){
        for(let i=0;i<queries.length;i++){
          const q=queries[i],vector=qVectors.slice(i*384,(i+1)*384);
          for(const filter of [null,{topic:i},{group:i*2+1,date:quality?20260101:20240101}]){
            const referenceIds=iteration===0?reference(rows,matrix,vector,filter):null;
            for(const mode of ['lexical','semantic','hybrid',...(engine==='orama'&&native?['native']:[])]){
              const result=await call('query',{mode,term:q.term,vector,filter});
              if(iteration<0)continue;
              const ids=result.value, hits=ids.map(id=>rows[id-1]);
              const valid=hits.every(r=>r&&matches(r,filter));
              const comments=[...new Set(hits.map(r=>r.comment))];
              const relevant=quality?comments.filter(c=>rows.some(r=>r.comment===c&&r.topic===i)).length:null;
              run.queries.push({mode,filter:filter?.group!==undefined?'selective':filter?'broad':'none',i,iteration,ms:result.ms,e2e:result.e2e,valid,recall:mode==='semantic'&&referenceIds?(referenceIds.length?ids.filter(x=>referenceIds.includes(x)).length/referenceIds.length:Number(ids.length===0)):null,precision:quality?relevant/10:null,commentPrecision:quality?(comments.length?relevant/comments.length:0):null,commentRecall:quality?relevant/Math.max(1,new Set(rows.filter(r=>r.topic===i&&matches(r,filter)).map(r=>r.comment)).size):null,ids:quality?ids:undefined});
            }
          }
        }
      }
      for(const term of ['"drinking water"','"do not exist anywhere"','"José García"','"MAYA CHEN"','"compliance costs"']){
        const result=await call('query',{mode:engine==='orama'?'phrase':'lexical',term:engine==='orama'?term.slice(1,-1):term,vector:qVectors.slice(0,384),k:100});
        const expected=rows.filter(r=>r.text.toLowerCase().includes(term.slice(1,-1).toLowerCase())).map(r=>r.id);
        run.checks.push({term,count:result.value.length,expected:expected.length,valid:result.value.every(id=>expected.includes(id)),complete:expected.length<=100?result.value.length===expected.length:null});
      }
      try{run.snapshot=await call('snapshot');
      run.restoreCheck=await call('query',{mode:'semantic',term:queries[0].term,vector:qVectors.slice(0,384),filter:{topic:0}});
      run.restoreCheck.valid=run.restoreCheck.value.join(',')===reference(rows,matrix,qVectors.slice(0,384),{topic:0}).join(',');}catch(e){run.snapshotError=String(e);}
    }catch(e){report.errors.push({round,error:String(e)});}
    finally{clearInterval(timer);run.maxMainThreadGap=Math.max(0,...gaps);worker.terminate();}
    if(report.errors.length)break;
  }
  return report;
};
