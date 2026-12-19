export const topics = [
  ["air", "The proposed air pollution rule should require tighter particulate emission limits near schools. Children with asthma deserve cleaner air.", "Air quality and respiratory health"],
  ["water", "Please protect drinking water and require testing for PFAS contamination of wells and municipal water supplies.", "Prevent toxic chemicals in tap water"],
  ["cost", "Small businesses cannot absorb the compliance costs. Extend the implementation deadline and reduce reporting burdens.", "Financial hardship from regulation"],
  ["wildlife", "Protect endangered migratory birds and wetlands. Habitat fragmentation will threaten breeding populations.", "Conservation of animal habitats"],
  ["transit", "Expand electric buses and affordable public transportation in rural and underserved communities.", "Access to low carbon transport"],
  ["privacy", "Do not require publishing home addresses or identifying information. Protect the confidentiality of public commenters.", "Personal information and anonymity"],
];
const variants = [
  "I am writing to express my views on the proposed rule.",
  "As a resident who attended the public hearing, I ask the agency to consider this issue.",
  "My family has lived in this county for decades. Please consider our experience.",
  "I reviewed the draft environmental impact assessment and submit these comments.",
  "Dr. Maya Chen testified at the hearing about this issue.",
  "The agency must explain how its analysis addresses the concerns of local communities.",
  "My neighbor José García shared his experience at the meeting.",
  "I respectfully urge a transparent and evidence-based decision.",
];
export const qualityRows = topics.flatMap(([topic,text], t) => variants.map((variant,i)=>({
  id:t*variants.length+i+1, comment: t*4+Math.floor(i/2)+1, topic: t,
  date:20200101+i*10000, group:t*2+Number(i>=4), text:variant+" "+text+(i===6?" I also worry about compliance costs.":"")
})));
export const queries = topics.map(([_,text,semantic], i)=>({term: ["particulate emission","drinking water","compliance costs","migratory birds","electric buses","home addresses"][i], semantic, topic:i, relevant:i}));
export function rng(seed) {
  return () => {seed = (Math.imul(seed, 1664525)+1013904223)>>>0;return seed/4294967296;};
}
export function vectors(n,seed=47) {
  const random=rng(seed), result=new Float32Array(n*384);
  for(let i=0;i<n;i++){
    let sum=0; for(let j=0;j<384;j++){const x=random()*2-1;result[i*384+j]=x;sum+=x*x;}
    for(let j=0;j<384;j++) result[i*384+j]/=Math.sqrt(sum);
  } return result;
}
export function corpus(n) {
  const random=rng(412); let comment=0, remaining=0;
  return Array.from({length:n},(_,i)=>{
    if(!remaining){comment++;remaining=1+Math.floor(random()*5);}
    remaining--;
    const row=qualityRows[Math.floor(random()*qualityRows.length)];
    return {...row,id:i+1,comment,date:20200101+Math.floor(random()*6)*10000, text:row.text+" "+("The public record should reflect our comments on this proposal. ".repeat(Math.floor(random()*5)))};
  });
}
export function reference(rows, matrix, vector, filter, k=10) {
  const scores=[];
  for (let i=0;i<rows.length;i++) {
    if (!matches(rows[i],filter)) continue;
    let score=0;for(let j=0;j<384;j++) score+=matrix[i*384+j]*vector[j];
    scores.push([rows[i].id,score]);
  }
  return scores.sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,k).map(x=>x[0]);
}
export function matches(row,filter){return !filter || (filter.topic===undefined||row.topic===filter.topic)&&(filter.group===undefined||row.group===filter.group)&&(filter.date===undefined||row.date>=filter.date);}
