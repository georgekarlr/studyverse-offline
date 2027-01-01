// StudyVerse Standard matching contract. Samples never submit grades.
const SAMPLE={id:'cargo-crane-demo',item_type:'matching',content:{left:[{id:'l1',label:'CPU'},{id:'l2',label:'RAM'},{id:'l3',label:'SSD'}],right:[{id:'r1',label:'Storage'},{id:'r2',label:'Processor'},{id:'r3',label:'Memory'}]}};
export function createSession(ctx){
  const hosted=!!ctx.item;
  let submitted=false;
  if(hosted&&typeof ctx.submit!=='function')throw new Error('StudyVerse Module SDK is unavailable.');
  return {hosted,canExit:typeof ctx.exitToStandard==='function',async load(){
    const raw=hosted?ctx.item:SAMPLE;
    if(raw?.item_type!=='matching'||!raw.content)throw new Error('Cargo Crane requires a Matching item. Use Study Standard for other items.');
    const copy=entries=>{if(!Array.isArray(entries))throw new Error('Missing matching entries.');return entries.map(e=>({id:e.id,label:e.label}));};
    return {item_type:'matching',content:{left:copy(raw.content.left),right:copy(raw.content.right),hint:raw.content.hint}};
  },async submit(item,pairs){
    if(submitted)throw new Error('Shipment was already submitted.');
    submitted=true;
    if(!hosted)return {status:'sample_only'};
    const receipt=await ctx.submit({kind:'matching_pairs',pairs});
    if(receipt?.ok===false)throw new Error('StudyVerse did not accept the shipment.');
    return receipt;
  },async exit(){if(typeof ctx.exitToStandard==='function')await ctx.exitToStandard();}};
}
