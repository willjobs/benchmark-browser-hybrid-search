import {pipeline,env} from '@huggingface/transformers';
import fs from 'node:fs/promises';
import {evidenceRows,evidenceQueries} from './evidence-fixture.js';
env.cacheDir='.cache';
const model='Xenova/all-MiniLM-L6-v2';
const extractor=await pipeline('feature-extraction',model,{dtype:'q8',device:'cpu',revision:'751bff37182d3f1213fa05d7196b954e230abad9'});
const result=await extractor([...evidenceRows.map(r=>r.text),...evidenceQueries.map(q=>q.semantic)],{pooling:'mean',normalize:true});
const arrays=result.tolist();
await fs.writeFile('evidence-vectors.json',JSON.stringify({model,dtype:'q8',docs:arrays.slice(0,evidenceRows.length),queries:arrays.slice(evidenceRows.length)}));
