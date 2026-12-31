const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
function row(body,id,text){const r=el('div',undefined,'ca-option');r.append(el('strong',id),el('span',text));body.append(r);}
export function reference(dialogs,mode,initial=false){dialogs.custom('reference','Question',(body,footer,api)=>{
 body.append(el('p',mode.modal?'Fill all four energy holders, then activate the central Energy Crystal.':mode.prompt,'ca-question'));
 if(!mode.modal){if(mode.hint)body.append(el('p',mode.hint,'ca-hint'));body.append(el('p','Collect a golem crystal, carry it to a holder and use Interact. Activate the central Energy Crystal when ready.','ca-hint'));for(const o of mode.options)row(body,o.letter,o.text);
 if(mode.type==='matching'){body.append(el('h3','Destination holders'));for(const h of mode.holders)row(body,h.label,h.text);}
 if(mode.type==='ordering')body.append(el('p','Numbered holders represent positions in the sequence.','ca-hint'));}
 api.done(initial?'Enter arena':'Resume');
 });}
export function answerModal(dialogs,item,draft,submit){dialogs.custom('answer','Study question',(body,footer,api)=>{
 const c=item.content||{},type=item.item_type,status=el('p','','ca-hint');status.setAttribute('role','alert');let read;
 if(c.hint)body.append(el('p',c.hint,'ca-hint'));
 if(type==='flashcard'){
  const face=button('',()=>show(!draft.revealed));face.className='ca-flashcard';const show=v=>{draft.revealed=v;face.textContent=(v?'Back · ':'Front · ')+(v?c.back:c.front);face.setAttribute('aria-pressed',String(v));};show(!!draft.revealed);body.append(face);footer.append(button('Reveal Answer',()=>show(true)));read=()=>{show(true);return {kind:'flashcard',reviewed:true};};
 }else{
  const fields=type==='fill_blank'?c.blanks||[]:[{placeholder:c.placeholder}],parts=String(c.prompt||'').split('{{blank}}');
  if(type==='short_answer'||parts.length!==fields.length+1)body.append(el('p',c.question||c.prompt||'Study question','ca-question'));
  const inputs=fields.map((f,i)=>{const l=el('label',type==='fill_blank'?'Blank '+(i+1):'Your answer','ca-setting'),input=el('input');input.type='text';input.placeholder=f.placeholder||'Enter your answer';input.value=draft.answers?.[i]||'';input.setAttribute('aria-label',l.textContent);input.addEventListener('input',()=>{draft.answers=inputs.map(x=>x.value);});l.append(input);if(type==='fill_blank'&&parts.length===fields.length+1)body.append(el('span',parts[i]));body.append(l);return input;});
  if(type==='fill_blank'&&parts.length===fields.length+1)body.append(el('span',parts.at(-1)));
  read=()=>inputs.length&&inputs.every(i=>i.value.trim())?{kind:'exact_text',answers:inputs.map(i=>i.value)}:null;
 }
 body.append(status);const send=button(type==='flashcard'?'Mark as Reviewed':'Submit Answer',()=>{const answer=read();if(!answer){status.textContent='Complete your response before submitting.';return;}submit(answer);});footer.append(send);
 });}
export function feedbackModal(dialogs,feedback,proceed){dialogs.custom('feedback',feedback.isCompletionOnly?'Reviewed':feedback.isCorrect?'Correct':feedback.score>0?'Partially correct':'Review answer',(body,footer,api)=>{
 if(feedback.feedback)body.append(el('p',feedback.feedback,'ca-question'));
 if(feedback.correctAnswerDisplay)body.append(el('p',Array.isArray(feedback.correctAnswerDisplay)?feedback.correctAnswerDisplay.join('\n'):feedback.correctAnswerDisplay,'ca-question'));
 if(feedback.explanation)body.append(el('p',feedback.explanation,'ca-hint'));
 api.lock(true);footer.append(button('Continue',()=>{api.lock(false);api.close();proceed();}));
 });}
export function returnModal(dialogs,crystal,confirm){dialogs.custom('return','Return Crystal '+crystal.letter+'?',(body,footer,api)=>{body.append(el('p','Return this crystal to its original golem. Other placements stay unchanged.'));footer.append(button('Cancel',api.close),button('Return',()=>{api.close();confirm(crystal.id);}));});}
