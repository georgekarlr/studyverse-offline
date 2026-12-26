import type {CanonicalStudyItem,StudyItemType} from '../types/study';
import {ACTIVE_STUDY_ITEM_TYPES} from '../types/study';
import {validateStudyItem} from './validator';
import {WordDocument,paragraph,matchingTable,pageBreak} from './docx-package';

export type WordSource={id:string;title:string;items:readonly {id:string;data:CanonicalStudyItem}[]};
export type WordGroup='none'|'set'|'type'|'both';
export type WordOrder='custom'|'original'|'random';
export type WordAnswers='none'|'inline'|'end';
export const MAX_WORD_ITEMS=2000;
export const MAX_WORD_SETS=10;
export const WORD_TYPES:readonly StudyItemType[]=[...ACTIVE_STUDY_ITEM_TYPES];
export const WORD_LABELS:Record<StudyItemType,string>={
 flashcard:'Flashcard',multiple_choice:'Multiple Choice',multiple_select:'Multiple Select',
 fill_blank:'Fill in the Blank',short_answer:'Question and Answer',matching:'Matching',ordering:'Ordering'
};
export type WordEntry={key:string;setId:string;setTitle:string;data:CanonicalStudyItem;setIndex:number};
export function wordCatalog(sources:readonly WordSource[]):WordEntry[]{
 return sources.flatMap((source,setIndex)=>source.items.map(item=>({
  key:JSON.stringify([source.id,item.id]),setId:source.id,setTitle:source.title,data:item.data,setIndex
 })));
}
function shuffle<T>(items:readonly T[],avoidOriginal=false):T[]{
 const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
 if(avoidOriginal&&out.length>1&&out.every((x,i)=>x===items[i]))out.push(out.shift()!);
 return out;
}
export function wordQuestion(item:CanonicalStudyItem):string{
 switch(item.item_type){
  case 'flashcard':return item.content.front;
  case 'multiple_choice':case 'multiple_select':case 'short_answer':return item.content.question;
  case 'fill_blank':return item.content.prompt.replaceAll('{{blank}}','________________');
  case 'ordering':return item.content.prompt;
  case 'matching':return 'Match the items in Column A with Column B.';
 }
}
export function arrangeWordEntries(sources:readonly WordSource[],selected:readonly string[],group:WordGroup,order:WordOrder):WordEntry[]{
 if(!sources.length||sources.length>MAX_WORD_SETS||new Set(sources.map(s=>s.id)).size!==sources.length)throw Error('Choose 1 to 10 distinct Study Sets.');
 if(!selected.length||selected.length>MAX_WORD_ITEMS||new Set(selected).size!==selected.length)throw Error('Choose 1 to 2,000 unique Study Items.');
 const all=wordCatalog(sources),map=new Map(all.map(x=>[x.key,x])),ids=new Set(selected);
 if(map.size!==all.length||selected.some(k=>!map.has(k)))throw Error('The item selection changed. Reopen export.');
 let entries=order==='original'?all.filter(x=>ids.has(x.key)):selected.map(k=>map.get(k)!);
 if(order==='random')entries=shuffle(entries);
 const rank=(x:WordEntry)=>WORD_TYPES.indexOf(x.data.item_type);
 return entries.sort((a,b)=>group==='set'?a.setIndex-b.setIndex:group==='type'?rank(a)-rank(b):group==='both'?a.setIndex-b.setIndex||rank(a)-rank(b):0);
}
const letter=(n:number):string=>{let s='';for(let i=n+1;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;};
const aliases=(a:string,other?:string[])=>[...new Set([a,...(other??[])].filter(s=>s.trim()))].join(' / ');
function writeItem(doc:WordDocument,item:CanonicalStudyItem,n:number):string{
 doc.add(paragraph(n+'. '+wordQuestion(item),'item'));
 switch(item.item_type){
  case 'flashcard':
   doc.add(paragraph('________________________________________________'));return item.content.back;
  case 'short_answer':
   doc.add(paragraph('________________________________________________'));return aliases(item.answer_key.evaluator.expected,item.answer_key.accepted_answers);
  case 'multiple_choice':case 'multiple_select':{
   const correct=item.item_type==='multiple_choice'?[item.answer_key.evaluator.correct_choice_id]:item.answer_key.evaluator.correct_choice_ids;
   item.content.options.forEach((o,i)=>doc.add(paragraph((item.item_type==='multiple_select'?'☐ ':'')+letter(i)+'. '+o.text)));
   return item.content.options.flatMap((o,i)=>correct.includes(o.id)?[letter(i)+'. '+o.text]:[]).join('; ');
  }
  case 'fill_blank':{
   if(item.content.blanks.length===1)return aliases(item.answer_key.evaluator.expected,item.answer_key.accepted_answers);
   return item.content.blanks.map((b,i)=>{const a=item.answer_key.blanks_answers?.find(x=>x.blank_id===b.id);return 'Blank '+(i+1)+': '+(a?aliases(a.expected,a.accepted_answers):'Unavailable');}).join('; ');
  }
  case 'matching':{
   const left=item.content.left,right=shuffle(item.content.right,true);
   doc.add(matchingTable(left.map((x,i)=>(i+1)+'. '+x.label),right.map((x,i)=>letter(i)+'. '+x.label)));
   return left.map((l,i)=>{const id=item.answer_key.evaluator.correct_pairs.find(p=>p.left===l.id)?.right;const j=right.findIndex(r=>r.id===id);return (i+1)+'–'+(j<0?'?':letter(j)+'. '+right[j].label);}).join('; ');
  }
  case 'ordering':{
   shuffle(item.content.choices,true).forEach(x=>doc.add(paragraph('____  '+x.label)));
   return item.answer_key.evaluator.correct_order.map(id=>item.content.choices.find(x=>x.id===id)?.label??'Unavailable').join(' → ');
  }

 }
}
export async function createStudyWord(sources:readonly WordSource[],selected:readonly string[],group:WordGroup,order:WordOrder,answers:WordAnswers,readImage:(setId:string,assetId:string)=>Blob):Promise<Blob>{
 const entries=arrangeWordEntries(sources,selected,group,order);
 for(const [i,e] of entries.entries()){
  const error=validateStudyItem(e.data).find(x=>x.severity==='error');
  if(error)throw Error('Question '+(i+1)+' is incomplete or invalid. Edit it or exclude it: '+error.message);
 }
 const doc=new WordDocument(),key:string[]=[];
 doc.add(paragraph(sources.length===1?sources[0].title||'Study Set':'Wide Study reviewer','title'));
 let lastSet=-1,lastType='';
 for(const [i,e] of entries.entries()){
  if((group==='set'||group==='both')&&lastSet!==e.setIndex){doc.add(paragraph('Study Set '+(e.setIndex+1)+' — '+e.setTitle,'group'));lastSet=e.setIndex;lastType='';}
  if((group==='type'||group==='both')&&lastType!==e.data.item_type){doc.add(paragraph(WORD_LABELS[e.data.item_type],'group'));lastType=e.data.item_type;}
  const {image_asset_id,image_alt}=e.data.content;
  if(image_asset_id)await doc.addImage(readImage(e.setId,image_asset_id),image_alt?.trim()||'Study illustration');
  const answer=writeItem(doc,e.data,i+1);
  if(answers==='inline')doc.add(paragraph('Answer: '+answer,'answer'));
  if(answers==='end')key.push((i+1)+'. '+answer);
 }
 if(key.length){doc.add(pageBreak());doc.add(paragraph('Answer key','title'));key.forEach(x=>doc.add(paragraph(x,'answer')));}
 return doc.finish();
}
