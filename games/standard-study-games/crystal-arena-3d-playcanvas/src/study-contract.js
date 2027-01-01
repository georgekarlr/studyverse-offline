import {fail} from './arena-errors.js';
// Standard Study public item only. No answer key or local grading.
const SAMPLE={id:'crystal-arena-sample',item_type:'multiple_select',content:{question:'Which of these are planets?',options:[{id:'earth',text:'Earth'},{id:'moon',text:'Moon'},{id:'mars',text:'Mars'},{id:'sun',text:'Sun'},{id:'venus',text:'Venus'}]}};
export function crystalLetter(index){
 let label='';for(let n=index+1;n>0;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;return label;
}
export function normalizeItem(raw){
 if(raw?.item_type!=='multiple_select'||typeof raw.id!=='string'||!raw.id.trim()||typeof raw.content?.question!=='string'||!raw.content.question.trim())fail('item');
 const choices=raw.content.options;
 if(!Array.isArray(choices)||choices.length<2||choices.length>100)fail('count');
 const ids=new Set();
 const options=choices.map((o,i)=>{
  if(typeof o?.id!=='string'||!o.id.trim()||ids.has(o.id)||typeof o.text!=='string'||!o.text.trim())fail('option');
  ids.add(o.id);return Object.freeze({id:o.id,text:o.text,letter:crystalLetter(i)});
 });
 return Object.freeze({id:raw.id,question:raw.content.question,hint:typeof raw.content.hint==='string'?raw.content.hint:'',options:Object.freeze(options)});
}
export function createStudyContract(ctx){
 let submitted=false,loaded=null;
 const hosted=!!ctx.item;
 return {hosted,canExit:typeof ctx.exitToStandard==='function',
  async load(){
   const item=hosted?ctx.item:SAMPLE;
   loaded=normalizeItem({...item,id:item.id||'study-item'});
   return loaded;
  },
  async submit(ids){
   if(submitted||!loaded||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||
    ids.some(id=>!loaded.options.some(option=>option.id===id)))fail('option');
   submitted=true;
   if(!hosted)return {status:'sample_only'};
   await ctx.submit({kind:'multiple_select',choiceIds:ids.slice()});
   return {ok:true};
  },
  async exit(){await ctx.exitToStandard();}
 };
}
