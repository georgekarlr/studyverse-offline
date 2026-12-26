import { visualLabel } from './studyImages';
import type { CanonicalStudyItem, LearnerAnswer } from '../types/study';

// Keep functions self-contained so the same implementation can run in a local sandbox.
export function normalizeGameAnswer(item: {item_type:string;content:any},answer:any):LearnerAnswer{
  if(!item||!item.content||!answer||typeof answer!=="object"||Array.isArray(answer)||Object.keys(answer).length!==2)throw new Error("Invalid game answer.");
  const c=item.content,k=answer.kind;
  switch(item.item_type){
    case "flashcard":
      if(k!=="flashcard"||answer.reviewed!==true)throw new Error("Review the flashcard first.");
      return {kind:k,reviewed:true};
    case "multiple_choice":
      if(k!=="single_choice"||typeof answer.choiceId!=="string"||!Array.isArray(c.options)||!c.options.some((o:{id:string})=>o.id===answer.choiceId))throw new Error("Invalid Multiple Choice answer proposal.");
      return {kind:k,choiceId:answer.choiceId};
    case "multiple_select":
      if(k!=="multiple_select"||!Array.isArray(c.options)||!Array.isArray(answer.choiceIds)||!answer.choiceIds.length||answer.choiceIds.length>c.options.length||new Set(answer.choiceIds).size!==answer.choiceIds.length||!Array.from(answer.choiceIds).every(id=>typeof id==="string"&&c.options.some((o:{id:string})=>o.id===id)))throw new Error("Invalid Multiple Select answer proposal.");
      return {kind:k,choiceIds:answer.choiceIds.slice()};
    case "short_answer":
    case "fill_blank":
      if(k!=="exact_text"||!Array.isArray(answer.answers)||answer.answers.length!==(item.item_type==="short_answer"?1:Array.isArray(c.blanks)?c.blanks.length:0)||!answer.answers.length||!Array.from(answer.answers).every(a=>typeof a==="string"&&a.trim().length>0&&a.length<=10000))throw new Error("Complete every answer before submitting.");
      return {kind:k,answers:answer.answers.slice()};
    case "matching":{
      const left=c.left,right=c.right,pairs=answer.pairs;
      if(k!=="matching_pairs"||!Array.isArray(left)||!left.length||!Array.isArray(right)||!Array.isArray(pairs)||pairs.length!==left.length)throw new Error("Invalid Matching answer proposal.");
      const leftIds=new Set(left.map(e=>e.id)),rightIds=new Set(right.map(e=>e.id)),usedLeft=new Set(),usedRight=new Set();
      return {kind:k,pairs:Array.from(pairs).map((p:any)=>{
        if(!p||typeof p!=="object"||Object.keys(p).length!==2||typeof p.left!=="string"||typeof p.right!=="string"||!leftIds.has(p.left)||!rightIds.has(p.right)||usedLeft.has(p.left)||usedRight.has(p.right))throw new Error("Invalid Matching answer proposal.");
        usedLeft.add(p.left);usedRight.add(p.right);return {left:p.left,right:p.right};
      })};
    }
    case "ordering":
      if(k!=="sequence_order"||!Array.isArray(c.choices)||!c.choices.length||!Array.isArray(answer.order)||answer.order.length!==c.choices.length||new Set(answer.order).size!==answer.order.length||!Array.from(answer.order).every(id=>typeof id==="string"&&c.choices.some((o:{id:string})=>o.id===id)))throw new Error("Invalid Ordering answer proposal.");
      return {kind:k,order:answer.order.slice()};
    default:throw new Error("This Study Item type is not supported.");
  }
}
function decodeModuleProposal(item:{id:string;item_type:string;content:any},proposal:any,normalize:typeof normalizeGameAnswer):LearnerAnswer{
  if(!item||!proposal||typeof proposal!=="object"||Object.keys(proposal).length!==2||proposal.item_id!==item.id||!proposal.response||typeof proposal.response!=="object"||Array.isArray(proposal.response))throw new Error("Invalid answer proposal.");
  const r=proposal.response;
  if(item.item_type==="multiple_choice"&&Object.keys(r).length===1&&Object.hasOwn(r,"value"))return normalize(item,{kind:"single_choice",choiceId:r.value});
  if(item.item_type==="matching"&&Object.keys(r).length===1&&Object.hasOwn(r,"pairs"))return normalize(item,{kind:"matching_pairs",pairs:r.pairs});
  return normalize(item,r);
}
// Runtime source contains no external references and is never evaluated in the trusted host.
export const LOCAL_GAME_RESPONSE_NORMALIZER = normalizeGameAnswer.toString();
export const LOCAL_HTML_PROPOSAL_DECODER = 'function(item,proposal){return ('+decodeModuleProposal.toString()+')(item,proposal,('+LOCAL_GAME_RESPONSE_NORMALIZER+'));}';
export function normalizeModuleProposal(item:{id:string;item_type:string;content:any},proposal:unknown):LearnerAnswer {
  return decodeModuleProposal(item,proposal,normalizeGameAnswer);
}
export function projectPublicGameItem(item:CanonicalStudyItem): {item_type:CanonicalStudyItem['item_type'];content:CanonicalStudyItem['content']} {
  // Explicitly project the public schema; never forward private metadata or grading keys.
  switch(item.item_type){
    case 'flashcard':return {item_type:item.item_type,content:{front:item.content.front || (item.content.image_asset_id ? "See the image in the session menu" : ""),back:item.content.back || (item.content.back_image?.image_asset_id ? "Reveal the answer image in the session menu" : ""),hint:item.content.hint}};
    case 'multiple_choice':case 'multiple_select':return {item_type:item.item_type,content:{question:item.content.question || "See the image in the session menu",options:item.content.options.map(o=>({id:o.id,text:visualLabel(o,item.content.options)})),hint:item.content.hint}};
    case 'short_answer':return {item_type:item.item_type,content:{question:item.content.question,placeholder:item.content.placeholder,hint:item.content.hint}};
    case 'fill_blank':return {item_type:item.item_type,content:{prompt:item.content.prompt,blanks:item.content.blanks.map(({id,placeholder})=>({id,placeholder})),hint:item.content.hint}};
    case 'matching':return {item_type:item.item_type,content:{left:item.content.left.map(o=>({id:o.id,label:visualLabel(o,item.content.left)})),right:item.content.right.map(o=>({id:o.id,label:visualLabel(o,item.content.right)})),hint:item.content.hint}};
    case 'ordering':return {item_type:item.item_type,content:{prompt:item.content.prompt || "Order the images in the session menu",choices:item.content.choices.map(o=>({id:o.id,label:visualLabel(o,item.content.choices)})),hint:item.content.hint}};
  }
}
export function summarizeGameAnswer(item:{content:any},answer:LearnerAnswer):string {
  const c=item.content;
  const label=(items:any[],id:string)=>{const found=items.find(x=>x.id===id);return String(found?.text??found?.label??id)};
  switch(answer.kind){
    case 'flashcard':return 'Flashcard reviewed';
    case 'single_choice':return label(c.options,answer.choiceId);
    case 'multiple_select':return answer.choiceIds.map(id=>label(c.options,id)).join(', ');
    case 'exact_text':return answer.answers.join(' / ');
    case 'matching_pairs':return answer.pairs.map(p=>label(c.left,p.left)+' → '+label(c.right,p.right)).join('; ');
    case 'sequence_order':return answer.order.map(id=>label(c.choices,id)).join(' → ');
  }
}
