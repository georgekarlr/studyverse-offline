// Study Standard presentation, adapted to the public Session Game item contract.
// Never import the canonical evaluator or inspect answer keys in the guest.
const TYPE_LABELS={flashcard:'Flashcard',multiple_choice:'Multiple Choice',multiple_select:'Multiple Select',short_answer:'Short Answer',fill_blank:'Fill in the Blank',matching:'Matching',ordering:'Ordering'};
const cleanupByPanel=new WeakMap();
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(text,fn,kind='secondary'){const b=el('button',text,'sv-study-'+kind);b.type='button';b.addEventListener('click',fn);return b;}
function shuffle(values){const a=[...values];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function clearStudyPresentation(root){cleanupByPanel.get(root)?.();cleanupByPanel.delete(root);root.classList.remove('ba-study-panel');}
function header(root,item,state){
  const top=el('div',undefined,'sv-study-meta');
  top.append(el('strong',TYPE_LABELS[item.item_type]||'Study question'),el('span','Arena paused · Study question unlocked'));
  root.append(top);
  if(Number.isInteger(state?.total)&&state.total>0&&Number.isInteger(state?.index)){
    const progress=el('div',undefined,'sv-study-progress');const value=Math.max(0,Math.min(100,(state.index+1)/state.total*100));
    progress.setAttribute('role','progressbar');progress.setAttribute('aria-label','Study item progress');progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax','100');progress.setAttribute('aria-valuenow',String(Math.round(value)));
    const fill=el('span');fill.style.width=value+'%';progress.append(fill);root.append(progress,el('p',(state.encounter?.mode==='mastery'?'Mastery':'Completion')+' · Item '+(state.index+1)+' of '+state.total,'sv-study-small'));
  }
}
function hint(root,text){
  if(typeof text!=='string'||!text.trim())return;
  const details=el('div','Hint: '+text,'sv-study-hint');details.hidden=true;
  const toggle=button('Reveal Hint',()=>{details.hidden=!details.hidden;toggle.textContent=details.hidden?'Reveal Hint':'Hide Hint';toggle.setAttribute('aria-expanded',String(!details.hidden));},'link');
  toggle.setAttribute('aria-expanded','false');root.append(toggle,details);
}
function textInput(label,placeholder){
  const input=el('input',undefined,'sv-study-input');input.type='text';input.placeholder=placeholder||'Answer';input.maxLength=10000;input.setAttribute('aria-label',label);return input;
}
function matching(group,c,onCleanup){
  const connections=new Map(),leftButtons=new Map(),rightButtons=new Map();let selected=null;
  const helper=el('div',undefined,'sv-study-between'),pairCount=el('span','','sv-study-small');pairCount.setAttribute('role','status');
  helper.append(el('p','Select a prompt on the left, then select its match on the right.','sv-study-small'),button('Reset',()=>{connections.clear();selected=null;refresh();},'link'));
  const board=el('div',undefined,'sv-study-matching'),left=el('div',undefined,'sv-study-match-column'),right=el('div',undefined,'sv-study-match-column');
  left.setAttribute('aria-label','Prompts');right.setAttribute('aria-label','Matches');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('sv-study-lines');svg.setAttribute('aria-hidden','true');
  board.append(svg,left,right);group.append(helper,pairCount,board);
  const leftLabels=new Map(c.left.map(l=>[l.id,l.label]));
  function drawLines(){
    const rect=board.getBoundingClientRect();svg.replaceChildren();if(!rect.width||!rect.height)return;
    svg.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);
    for(const [l,r] of connections){
      const lb=leftButtons.get(l)?.getBoundingClientRect(),rb=rightButtons.get(r)?.getBoundingClientRect();if(!lb||!rb)continue;
      const line=document.createElementNS('http://www.w3.org/2000/svg','line');
      for(const [key,val] of Object.entries({x1:lb.right-rect.left,y1:lb.top+lb.height/2-rect.top,x2:rb.left-rect.left,y2:rb.top+rb.height/2-rect.top}))line.setAttribute(key,String(val));
      line.setAttribute('stroke','#6366f1');line.setAttribute('stroke-width','2.5');line.setAttribute('stroke-linecap','round');svg.append(line);
    }
  }
  function refresh(){
    pairCount.textContent=connections.size+' / '+c.left.length+' pairs selected';
    for(const [id,b] of leftButtons){b.classList.toggle('selected',selected===id);b.classList.toggle('paired',connections.has(id));b.setAttribute('aria-pressed',String(selected===id));b.querySelector('.sv-study-pair-label').textContent=connections.has(id)?'Paired':'';}
    for(const [id,b] of rightButtons){const entry=[...connections].find(([,v])=>v===id);b.classList.toggle('paired',Boolean(entry));b.classList.toggle('available',selected!==null);b.querySelector('.sv-study-pair-label').textContent=entry?'← '+leftLabels.get(entry[0]):'';}
    drawLines();
  }
  c.left.forEach((l,i)=>{const b=button('',()=>{selected=selected===l.id?null:l.id;refresh();},'match');b.dataset.leftId=l.id;b.append(el('span',(i+1)+'. '+l.label),el('span','','sv-study-pair-label'));leftButtons.set(l.id,b);left.append(b);});
  for(const r of shuffle(c.right)){const b=button('',()=>{if(selected===null)return;for(const [l,value] of connections)if(value===r.id||l===selected)connections.delete(l);connections.set(selected,r.id);selected=null;refresh();},'match');b.dataset.rightId=r.id;b.append(el('span',r.label),el('span','','sv-study-pair-label'));rightButtons.set(r.id,b);right.append(b);}
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(drawLines):null;observer?.observe(board);for(const b of [...leftButtons.values(),...rightButtons.values()])observer?.observe(b);
  onCleanup(()=>observer?.disconnect());refresh();
  return ()=>connections.size===c.left.length&&new Set(connections.values()).size===c.left.length?{kind:'matching_pairs',pairs:c.left.map(l=>({left:l.id,right:connections.get(l.id)}))}:null;
}
export function renderQuestion(root,item,submit,state){
  clearStudyPresentation(root);root.replaceChildren();root.classList.add('ba-study-panel');
  const cleanups=[];cleanupByPanel.set(root,()=>cleanups.forEach(fn=>fn()));
  const c=item.content,error=el('p',undefined,'sv-study-error');error.setAttribute('role','alert');error.setAttribute('aria-live','polite');
  header(root,item,state);hint(root,c.hint);
  const group=el('div',undefined,'ba-form sv-study-controls');group.setAttribute('role','group');group.setAttribute('aria-label','Answer controls');root.append(group,error);
  let read=()=>null,send=null,label='Submit Answer';
  const title=(text)=>group.append(el('h3',text||'Study question','sv-study-question'));
  const helper=text=>group.append(el('p',text,'sv-study-small'));
  function submitAnswer(){
    if(group.dataset.locked==='true')return;
    const answer=read();
    if(!answer||answer.kind==='flashcard'&&!answer.reviewed){error.textContent='Complete your response before submitting.';error.scrollIntoView({block:'nearest'});return;}
    error.textContent='';submit(answer,group,error);
  }
  switch(item.item_type){
    case 'flashcard':{
      let flipped=false;const face=button('',()=>show(!flipped),'flashcard');
      const faceTop=el('span',undefined,'sv-study-between'),side=el('span'),prompt=el('span',undefined,'sv-study-flash-prompt'),bottom=el('span',undefined,'sv-study-small');
      faceTop.append(side,el('span','Click or press Enter to flip'));face.append(faceTop,prompt,bottom);
      const actions=el('div',undefined,'sv-study-actions'),reveal=button('Reveal Answer',()=>show(true)),done=button('Mark as Reviewed',()=>{show(true);submitAnswer();},'primary');
      actions.append(reveal,done);group.append(face,actions);
      function show(value){flipped=value;face.setAttribute('aria-pressed',String(flipped));side.textContent=flipped?'Back (Answer)':'Front (Prompt)';prompt.textContent=flipped?(c.back||'No back text set'):(c.front||'No front prompt set');bottom.textContent=flipped?'Showing answer':'Tap card to reveal answer';}
      show(false);read=()=>({kind:'flashcard',reviewed:flipped});break;
    }
    case 'multiple_choice':case 'multiple_select':{
      const many=item.item_type==='multiple_select';title(c.question);if(many)helper('Select all matching options.');
      const choices=el('fieldset',undefined,'sv-study-choices');const legend=el('legend',many?'Multiple select options':'Answer choices','sv-study-sr');choices.append(legend);
      const inputs=[];
      for(const o of c.options){const input=el('input');input.type=many?'checkbox':'radio';input.name='ba-choice';input.value=o.id;
        const row=el('label',undefined,'sv-study-choice');row.append(input,el('span',o.text));choices.append(row);inputs.push(input);}
      group.append(choices);read=()=>{const selected=inputs.filter(i=>i.checked).map(i=>i.value);return selected.length?(many?{kind:'multiple_select',choiceIds:selected}:{kind:'single_choice',choiceId:selected[0]}):null;};if(many)label='Submit Selection';break;
    }
    case 'short_answer':{
      title(c.question);const field=el('label','Your answer','sv-study-field'),input=textInput('Your answer',c.placeholder||'Enter your answer');field.append(input);group.append(field);read=()=>input.value.trim()?{kind:'exact_text',answers:[input.value]}:null;break;
    }
    case 'fill_blank':{
      const blanks=c.blanks||[],parts=String(c.prompt||'').split('{{blank}}'),inputs=blanks.map((b,i)=>textInput('Blank '+(i+1),b.placeholder||'Answer'));
      if(parts.length===inputs.length+1){const prompt=el('div',undefined,'sv-study-inline');parts.forEach((part,i)=>{prompt.append(el('span',part));if(inputs[i])prompt.append(inputs[i]);});group.append(prompt);}
      else{title(c.prompt);inputs.forEach((input,i)=>{const field=el('label','Blank '+(i+1),'sv-study-field');field.append(input);group.append(field);});}
      read=()=>inputs.length&&inputs.every(i=>i.value.trim())?{kind:'exact_text',answers:inputs.map(i=>i.value)}:null;break;
    }
    case 'matching':title(c.prompt||'Match the items');read=matching(group,c,fn=>cleanups.push(fn));label='Submit Matches';break;
    case 'ordering':{
      title(c.prompt||'Order the items');helper('Drag items or use Move Up / Move Down to arrange the correct sequence.');
      const order=shuffle(c.choices),list=el('ol',undefined,'sv-study-order');group.append(list);let dragIndex=null;
      function draw(){list.replaceChildren();order.forEach((entry,i)=>{const li=el('li');li.draggable=true;
        const text=el('span',undefined,'sv-study-order-text');text.append(el('small',(i+1)+'.'),el('span',entry.label));const actions=el('div',undefined,'sv-study-order-actions');
        const up=button('↑',()=>move(i,i-1,-1)),down=button('↓',()=>move(i,i+1,1));up.disabled=i===0;down.disabled=i===order.length-1;up.setAttribute('aria-label','Move '+entry.label+' up');down.setAttribute('aria-label','Move '+entry.label+' down');actions.append(up,down);li.append(text,actions);
        li.addEventListener('dragstart',e=>{if(group.dataset.locked==='true'){e.preventDefault();return;}dragIndex=i;e.dataTransfer?.setData('text/plain',String(i));});
        li.addEventListener('dragover',e=>{if(group.dataset.locked!=='true')e.preventDefault();});
        li.addEventListener('drop',e=>{e.preventDefault();if(dragIndex!==null&&group.dataset.locked!=='true')move(dragIndex,i);dragIndex=null;});
        li.addEventListener('dragend',()=>{dragIndex=null;});list.append(li);});}
      function move(from,to,focusDirection=0){if(group.dataset.locked==='true'||to<0||to>=order.length||from===to)return;const [value]=order.splice(from,1);order.splice(to,0,value);draw();if(focusDirection){const controls=list.children[to]?.querySelectorAll('button');const preferred=controls?.[focusDirection<0?0:1],alternative=controls?.[focusDirection<0?1:0];(preferred&&!preferred.disabled?preferred:alternative)?.focus({preventScroll:true});}}draw();read=()=>({kind:'sequence_order',order:order.map(o=>o.id)});label='Submit Order';break;
    }
    default:title('Unsupported study item');return;
  }
  if(item.item_type!=='flashcard'){
    send=button(label,submitAnswer,'primary');group.append(send);
    group.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!e.repeat&&e.target instanceof HTMLInputElement&&e.target.type==='text'&&!send.disabled){e.preventDefault();const next=Array.from(group.querySelectorAll('input[type=text]')).find(input=>!input.value.trim());if(next){next.focus();return;}submitAnswer();}});
  }
}
export function renderFeedback(root,feedback,continuation,label='Continue'){
  // Keep the submitted question and learner selections visible, like Study Standard.
  root.classList.add('ba-study-panel');
  const group=root.querySelector('.sv-study-controls');
  if(group){group.dataset.locked='true';group.removeAttribute('aria-busy');group.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);group.querySelectorAll('[draggable]').forEach(e=>e.draggable=false);group.querySelectorAll('.sv-study-primary').forEach(e=>e.hidden=true);}
  const error=root.querySelector('.sv-study-error');if(error){error.textContent='';delete error.dataset.pending;}
  root.querySelector('.sv-study-feedback')?.remove();root.querySelector('.sv-study-next')?.remove();
  const status=el('p','','sv-study-small');status.setAttribute('role','status');
  const tone=feedback.isCompletionOnly?'reviewed':feedback.isCorrect?'correct':feedback.score>0?'partial':'incorrect';
  const card=el('section',undefined,'sv-study-feedback '+tone);card.setAttribute('role','status');card.tabIndex=-1;
  const body=el('div',undefined,'sv-study-feedback-body');
  const heading=feedback.isCompletionOnly?'Reviewed':feedback.isCorrect?'Correct':feedback.score>0?'Partial Credit ('+Math.round(feedback.score*100)+'%)':'Incorrect';
  card.append(el('span',feedback.isCompletionOnly||feedback.isCorrect?'✓':'!', 'sv-study-feedback-icon'),body);body.append(el('strong',heading),el('p',feedback.feedback||''));
  // Only host-projected fields are displayed. No local correctness inference.
  if(!feedback.isCompletionOnly&&feedback.correctAnswerDisplay)body.append(el('p','Expected answer: '+feedback.correctAnswerDisplay,'sv-study-detail'));
  if(feedback.explanation)body.append(el('p','Explanation: '+feedback.explanation,'sv-study-detail sv-study-explanation'));
  const footer=el('div',undefined,'sv-study-next'),action=button(label,()=>continuation(action,status),'primary');footer.append(status,action);root.append(card,footer);
  return card;
}
