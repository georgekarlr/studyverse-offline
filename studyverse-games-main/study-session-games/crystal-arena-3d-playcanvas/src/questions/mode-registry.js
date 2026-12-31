const alphabet=i=>{let s='';for(let x=i+1;x>0;x=Math.floor((x-1)/26))s=String.fromCharCode(65+(x-1)%26)+s;return s;};
const shuffled=a=>{const r=[...a];for(let i=r.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}return r;};
const options=(a)=>a.map((v,i)=>({id:String(v.id),letter:alphabet(i),text:String(v.text??v.label??'')}));
const slots=n=>Array.from({length:n},(_,i)=>({id:'slot-'+i,label:String(i+1)}));
export function createQuestionMode(item){
 const type=item.item_type,c=item.content||{},modal=['flashcard','fill_blank','short_answer'].includes(type);
 let choices,holders,prompt=c.question||c.prompt||'Study question';
 if(modal){choices=options(Array.from({length:4},(_,i)=>({id:'energy-'+i,text:'Energy crystal'})));holders=slots(4);}
 else if(type==='multiple_choice'||type==='multiple_select'){choices=options(c.options||[]);holders=slots(type==='multiple_choice'?1:choices.length);}
 else if(type==='matching'){choices=options(c.left||[]);holders=shuffled(c.right||[]).map((x,i)=>({id:String(x.id),label:String(i+1),text:String(x.label??x.text??'')}));}
 else if(type==='ordering'){choices=options(shuffled(c.choices||[]));holders=slots(choices.length);}
 else throw Error('Unsupported study question.');
 if(!choices.length||choices.length>100||!holders.length||holders.length>100||new Set(choices.map(x=>x.id)).size!==choices.length||new Set(holders.map(x=>x.id)).size!==holders.length||type==='matching'&&holders.length<choices.length)throw Error('Unsupported question size.');
 const needed=type==='multiple_select'||type==='multiple_choice'?1:choices.length;
 function ready(crystals){return crystals.selected().length>=needed;}
 function serialize(crystals){if(!ready(crystals)||modal)return null;const selected=crystals.selected();
  if(type==='multiple_choice')return {kind:'single_choice',choiceId:selected[0].id};
  if(type==='multiple_select')return {kind:'multiple_select',choiceIds:selected.map(x=>x.id)};
  if(type==='matching')return {kind:'matching_pairs',pairs:selected.map(x=>({left:x.id,right:x.holderId}))};
  return {kind:'sequence_order',order:holders.map(h=>crystals.occupant(h.id)?.id)};
 }
 function restore(answer,crystals){if(!answer)return false;let pairs=[];if(modal){pairs=choices.map((c,i)=>({id:c.id,holderId:holders[i].id}));}else if(type==='multiple_choice'&&answer.kind==='single_choice'){pairs=[{id:answer.choiceId,holderId:holders[0].id}];}else if(type==='multiple_select'&&answer.kind==='multiple_select'){pairs=answer.choiceIds.map((id,i)=>({id,holderId:holders[i]?.id}));}else if(type==='matching'&&answer.kind==='matching_pairs'){pairs=answer.pairs.map(p=>({id:p.left,holderId:p.right}));}else if(type==='ordering'&&answer.kind==='sequence_order'){pairs=answer.order.map((id,i)=>({id,holderId:holders[i]?.id}));}else return false;return crystals.restore(pairs);}
 return {restore,type,modal,options:choices,holders,prompt,hint:c.hint,needed,ready,serialize,resetPlaced:type==='multiple_choice'||type==='multiple_select'};
}
