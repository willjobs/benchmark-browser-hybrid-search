import {matches} from './fixtures.js';
let engine, rows, matrix, py, sql, db, orama, odb;
const now=()=>performance.now();
function rrf(a,b,k){const scores=new Map();for(const list of [a,b])list.forEach((id,i)=>scores.set(id,(scores.get(id)||0)+1/(60+i+1)));return [...scores].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,k).map(x=>x[0]);}
function where(filter={}){
  const result={};
  for(const [key,value] of Object.entries(filter||{})) result[key]=key==='date'?{gte:value}:{eq:value};
  return result;
}
async function init(name) {
  engine=name;
  if(name==='numpy'){
    const {loadPyodide}=await import(/* @vite-ignore */ '/runtime/pyodide/pyodide.mjs');
    py=await loadPyodide({indexURL:'/runtime/pyodide/'});
    await py.loadPackage(['numpy','sqlite3']);
    await py.runPythonAsync(await (await fetch('/baseline.py')).text());
    return JSON.parse(py.runPython("json.dumps({'sqlite':sqlite3.sqlite_version,'numpy':np.__version__,'fts5':sqlite3.connect(':memory:').execute(\"select sqlite_compileoption_used('ENABLE_FTS5')\").fetchone()[0]})"));
  }
  if(name==='vec'||name==='vec-demo'){
    const init= (await import(/* @vite-ignore */ name==='vec-demo'?'/runtime/vec/sqlite3.mjs':'/runtime/vec-alt/sqlite3.mjs')).default;
    sql=await init(); db=new sql.oo1.DB(':memory:','c');
    return {sqlite:db.selectValue('select sqlite_version()'),vec:db.selectValue('select vec_version()'),fts5:db.selectValue("select sqlite_compileoption_used('ENABLE_FTS5')")};
  }
  orama=await import('/runtime/orama.mjs');
  return {version:'3.1.18'};
}
async function build(data){
  rows=data.rows; matrix=data.matrix;
  if(engine==='numpy'){
    const fn=py.globals.get('build'), converted=py.toPy(matrix);
    try{fn(JSON.stringify(rows),converted);}finally{fn.destroy();converted.destroy();}
  }else if((engine==='vec'||engine==='vec-demo')){
    db.exec('DROP TABLE IF EXISTS passages; DROP TABLE IF EXISTS vectors; CREATE VIRTUAL TABLE passages USING fts5(text, topic UNINDEXED, date UNINDEXED, grp UNINDEXED); CREATE VIRTUAL TABLE vectors USING vec0(embedding float[384] distance_metric=cosine, topic integer, date integer, grp integer); BEGIN;');
    const p=db.prepare('INSERT INTO passages(rowid,text,topic,date,grp) VALUES(?,?,?,?,?)'), v=db.prepare('INSERT INTO vectors(rowid,embedding,topic,date,grp) VALUES(?,?,?,?,?)');
    try{for(let i=0;i<rows.length;i++){const r=rows[i];p.bind([r.id,r.text,r.topic,r.date,r.group]).step();p.reset();v.bind([r.id,new Uint8Array(matrix.buffer,i*384*4,384*4),r.topic,r.date,r.group]).step();v.reset();}db.exec('COMMIT');}finally{p.finalize();v.finalize();}
  }else{
    odb=orama.create({schema:{id:'string',text:'string',topic:'number',date:'number',group:'number',embedding:'vector[384]'}});
    // Sequential ingestion avoids overlapping asynchronous batches.
    for(let i=0;i<rows.length;i++){const r=rows[i];await orama.insert(odb,{...r,id:String(r.id),embedding:Array.from(matrix.subarray(i*384,(i+1)*384))});}
  }
  return {count:rows.length};
}
function sqlFilter(filter={},fields={topic:'topic',date:'date',group:'grp'}) {
  let clauses=[],args=[];
  for(const [key,value] of Object.entries(filter||{})){clauses.push(fields[key]+(key==='date'?'>=':'=')+'?');args.push(value);}
  return [clauses.length?' AND '+clauses.join(' AND '):'',args];
}
async function query({mode,term,vector,filter,k=10}){
  if(mode==='hybrid')return rrf(await query({mode:'lexical',term,vector,filter,k:100}),await query({mode:'semantic',term,vector,filter,k:100}),k);
  if(engine==='numpy'){
    const fn=py.globals.get('query'), converted=py.toPy(vector);
    try{return JSON.parse(fn(mode,term,converted,JSON.stringify(filter||{}),k));}finally{fn.destroy();converted.destroy();}
  }
  if((engine==='vec'||engine==='vec-demo')){
    const [clause,args]=sqlFilter(filter);
    const values=mode==='lexical'?db.selectArrays('SELECT rowid FROM passages WHERE passages MATCH ?'+clause+' ORDER BY bm25(passages),rowid LIMIT ?',[term,...args,k]):db.selectArrays('SELECT rowid,distance FROM vectors WHERE embedding MATCH ? AND k = ?'+clause+' ORDER BY distance',[new Uint8Array(vector.buffer,vector.byteOffset,vector.byteLength),k,...args]);
    return values.map(x=>x[0]);
  }
  if(mode==='phrase'){
    return rows.filter(r=>matches(r,filter)&&r.text.toLowerCase().includes(term.toLowerCase())).slice(0,k).map(r=>r.id);
  }
  const params={mode:mode==='lexical'?'fulltext':mode==='native'?'hybrid':'vector',term:mode==='lexical'||mode==='native'?term:undefined,vector:mode==='lexical'?undefined:{value:Array.from(vector),property:'embedding'},properties:['text'],where:where(filter),limit:k,similarity:-1,exact:true};
  const result=await orama.search(odb,params);return result.hits.map(x=>Number(x.document.id));
}
async function snapshot(){
  if(engine==='numpy'){
    const x=py.globals.get('snapshot')(); const bytes=x.toJs(); const start=now(); const restore=py.globals.get('restore'); restore(x); restore.destroy(); x.destroy(); const reloadMs=now()-start;
    return {bytes:bytes.byteLength+matrix.byteLength, reloadMs,detail:'sqlite serialized bytes plus raw float32 matrix (metadata must be restored)'};
  }
  if((engine==='vec'||engine==='vec-demo')){
    const bytes=sql.capi.sqlite3_js_db_export(db.pointer);
    const start=now(); db.close(); db=new sql.oo1.DB(':memory:','c');
    const ptr=sql.wasm.allocFromTypedArray(bytes);
    sql.capi.sqlite3_deserialize(db.pointer,'main',ptr,bytes.byteLength,bytes.byteLength,sql.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sql.capi.SQLITE_DESERIALIZE_RESIZEABLE);
    return {bytes:bytes.byteLength,reloadMs:now()-start};
  }
  const save=await orama.save(odb);const serialized=JSON.stringify(save); const bytes=new TextEncoder().encode(serialized).byteLength;const start=now(); odb=orama.create({schema:{id:'string',text:'string',topic:'number',date:'number',group:'number',embedding:'vector[384]'}}); await orama.load(odb,JSON.parse(serialized)); return {bytes,reloadMs:now()-start};
}
async function exportIndex(){
  if(engine==='numpy'){
    const fn=py.globals.get('snapshot'), blob=fn(), bytes=blob.toJs();
    blob.destroy();fn.destroy();
    return {rows,matrix,bytes};
  }
  if(engine==='vec'||engine==='vec-demo')return {rows,bytes:sql.capi.sqlite3_js_db_export(db.pointer)};
  return {rows,json:JSON.stringify(await orama.save(odb))};
}
async function importIndex(data){
  rows=data.rows;
  if(engine==='numpy'){
    matrix=data.matrix;
    const fn=py.globals.get('restore_full'), blob=py.toPy(data.bytes), converted=py.toPy(matrix);
    try{fn(blob,JSON.stringify(rows),converted);}finally{fn.destroy();blob.destroy();converted.destroy();}
  }else if(engine==='vec'||engine==='vec-demo'){
    db.close(); db=new sql.oo1.DB(':memory:','c');
    const ptr=sql.wasm.alloc(data.bytes.byteLength);
    // Allocation may grow WASM memory; acquire a fresh heap view afterwards.
    sql.wasm.heap8u().set(data.bytes,ptr);
    const rc=sql.capi.sqlite3_deserialize(db.pointer,'main',ptr,data.bytes.byteLength,data.bytes.byteLength,sql.capi.SQLITE_DESERIALIZE_FREEONCLOSE|sql.capi.SQLITE_DESERIALIZE_RESIZEABLE);
    if(rc!==0)throw new Error('sqlite3_deserialize returned '+rc);
  }else{
    odb=orama.create({schema:{id:'string',text:'string',topic:'number',date:'number',group:'number',embedding:'vector[384]'}});
    await orama.load(odb,JSON.parse(data.json));
  }
  return {count:rows.length};
}
self.onmessage=async({data:{id,action,payload}})=>{
  const start=now();
  try{
    let value=await ({init,build,query,snapshot,exportIndex,importIndex}[action])(payload);
    self.postMessage({id,value,ms:now()-start,resources:action==='init'?performance.getEntriesByType('resource').map(x=>({name:x.name,transferSize:x.transferSize,encodedBodySize:x.encodedBodySize})):undefined});
  }catch(e){self.postMessage({id,error:String(e.stack||e),ms:now()-start});}
};
