import fs from 'node:fs/promises';
const input=process.argv[2]||'results.json';
const output=process.argv[3]||input.replace(/\.json$/,'.csv');
const report=JSON.parse(await fs.readFile(input,'utf8'));
function quantile(values,p){
  const v=values.slice().sort((a,b)=>a-b);
  return v.length?v[Math.ceil(v.length*p)-1]:null;
}
function median(values){
  const v=values.slice().sort((a,b)=>a-b), mid=Math.floor(v.length/2);
  return v.length?(v.length%2?v[mid]:(v[mid-1]+v[mid])/2):null;
}
const mean=v=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
const rows=[];
for(const dataset of report.results){
  const runs=dataset.runs||[], all=runs.flatMap(r=>r.queries||[]);
  for(const mode of new Set(all.map(q=>q.mode))){
    for(const filter of ['none','broad','selective']){
      const q=all.filter(v=>v.mode===mode&&v.filter===filter);
      rows.push({engine:dataset.engine,passages:dataset.quality?48:dataset.n,comments:dataset.comments,quality:!!dataset.quality,mode,filter,queries:q.length,core_median_ms:median(q.map(v=>v.ms)),core_p95_ms:quantile(q.map(v=>v.ms),.95),e2e_median_ms:median(q.map(v=>v.e2e)),e2e_p95_ms:quantile(q.map(v=>v.e2e),.95),recall_at_10:mean(q.map(v=>v.recall).filter(v=>v!==null)),comment_p_at_10:mean(q.map(v=>v.precision).filter(v=>v!==null)),comment_precision:mean(q.map(v=>v.commentPrecision).filter(v=>v!=null)),comment_recall:mean(q.map(v=>v.commentRecall).filter(v=>v!=null)),invalid_filters:q.filter(v=>!v.valid).length,build_median_e2e_ms:median(runs.map(r=>r.build?.e2e).filter(v=>v!=null)),cold_init_ms:runs[0]?.init?.e2e,warm_init_ms:runs[1]?.init?.e2e,snapshot_bytes:median(runs.map(r=>r.snapshot?.value?.bytes).filter(v=>v!=null)),restore_ms:median(runs.map(r=>r.snapshot?.value?.reloadMs).filter(v=>v!=null)),max_main_gap_ms:Math.max(...runs.map(r=>r.maxMainThreadGap||0)),errors:dataset.errors?.length||0});
    }
  }
}
const keys=Object.keys(rows[0]||{engine:''});
await fs.writeFile(output,keys.join(',')+'\n'+rows.map(row=>keys.map(key=>row[key]??'').join(',')).join('\n')+'\n');
