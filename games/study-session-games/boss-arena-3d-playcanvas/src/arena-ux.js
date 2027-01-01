// Presentation only: no changes to encounter outcomes or trusted session state.
import {arenaIcon} from './arena-icons.js';
import {QUESTION_CHARGE_REQUIRED} from './encounter-state.js';
export function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
export function action(label,fn,cls=''){const e=node('button',cls,label);e.type='button';e.addEventListener('click',fn);return e;}
function attribute(e,name,value){if(e.getAttribute(name)!==value)e.setAttribute(name,value);}
function title(e,value){if(e.title!==value)e.title=value;}
function updateText(e,v){if(e.textContent!==v)e.textContent=v;}
function meter(name,cls){
 const root=node('div','ba-ux-meter '+cls),track=node('div','ba-ux-track'),fill=node('span','ba-ux-fill'),captionRow=node('div','ba-meter-caption'),captionName=node('span','',name),captionValue=node('span','');captionRow.setAttribute('aria-hidden','true');captionRow.append(captionName,captionValue);
 track.append(fill);root.append(captionRow,track);track.setAttribute('role','meter');attribute(track,'aria-label',name);track.setAttribute('aria-valuemin','0');
 let last='';
 return {root,set(n,max,caption='',visibleLabel=name,visibleValue=null){
  max=Math.max(1,Number.isFinite(max)?max:1);const value=Math.max(0,Math.min(max,Number.isFinite(n)?n:0));
  const signature=[Math.round(value*10),max,caption,visibleLabel,visibleValue].join('|');if(signature===last)return;last=signature;
  updateText(captionName,visibleLabel);updateText(captionValue,visibleValue??Math.ceil(value)+'/'+max);const scale='scaleX('+Math.round(value/max*1000)/1000+')';if(fill.style.transform!==scale)fill.style.transform=scale;attribute(track,'aria-valuemax',String(max));attribute(track,'aria-valuenow',String(Math.round(value*10)/10));attribute(track,'aria-valuetext',Math.ceil(value)+' of '+max+(caption?'. '+caption:''));title(root,name+': '+Math.ceil(value)+' / '+max+(caption?' · '+caption:''));
 }};
}
export function createArenaHud(){
 const root=node('div','ba-ux-hud'),health=meter('Hero vitality','hero'),guardian=meter('Guardian vitality','guardian'),completion=meter('Study requirement progress','completion');
 const left=node('div','ba-hud-left'),right=node('div','ba-hud-right'),meta=node('div','ba-hud-meta'),charge=node('div','ba-ux-charge'),dots=Array.from({length:QUESTION_CHARGE_REQUIRED},()=>node('span','ba-ux-dot')),chargeCount=node('span','ba-charge-count');
 const aegis=node('div','ba-guardian-aegis'),aegisLabel=node('span','ba-aegis-label'),aegisTrack=node('span','ba-guardian-aegis-track'),aegisFill=node('span','ba-guardian-aegis-fill'),aegisTime=node('span','ba-aegis-time');aegisTrack.append(aegisFill);aegisLabel.setAttribute('aria-hidden','true');aegis.append(arenaIcon('barrier'),aegisLabel,aegisTrack,aegisTime);aegis.setAttribute('role','meter');aegis.setAttribute('aria-valuemin','0');attribute(aegis,'aria-valuemax','100');aegis.hidden=true;
 charge.setAttribute('role','img');chargeCount.setAttribute('aria-hidden','true');charge.append(...dots,chargeCount);meta.append(aegis,charge);right.append(guardian.root,completion.root,meta);
 const live=node('p','ba-ux-sr');live.setAttribute('role','status');live.setAttribute('aria-live','polite');left.append(health.root);root.append(left,right,live);
 let previous='',lastCharge='',lastShield='';
 return {root,cueSlot:left,menuSlot:right,statusSlot:meta,update(v,s,skills={}){
  const e=s?.encounter,available=Boolean(e),total=Math.max(1,s?.total||1),answered=Math.max(0,Math.min(total,s?.answeredCount||0));
  health.set(v.health,100,v.relaxed?'Relaxed mode':skills.barrier>0?'Aegis active':'','Hero');
  health.root.classList.toggle('low',v.health<=25&&!v.relaxed);health.root.classList.toggle('caution',v.health>25&&v.health<=50&&!v.relaxed);health.root.classList.toggle('protected',skills.barrier>0);
  guardian.set(v.guardian,v.maximum,v.eligible?'Study requirement complete':'Study requirement pending','Guardian');
  const shield=skills.guardianAegis,showShield=Boolean(shield)&&!['victory','defeat'].includes(v.phase);
  guardian.root.classList.toggle('protected',showShield&&shield.active);if(aegis.hidden===showShield)aegis.hidden=!showShield;
  if(showShield){const percent=Math.round(Math.max(0,Math.min(1,shield.progress))*100),seconds=Math.ceil(shield.remaining);const label=shield.active?'Guardian Aegis active':'Guardian Aegis recharging';const signature=[label,percent,seconds].join('|');if(signature!==lastShield){lastShield=signature;aegis.classList.toggle('active',shield.active);aegis.classList.toggle('recharging',!shield.active);const scale='scaleX('+percent/100+')';if(aegisFill.style.transform!==scale)aegisFill.style.transform=scale;attribute(aegis,'aria-label',label);attribute(aegis,'aria-valuenow',String(percent));attribute(aegis,'aria-valuetext',seconds+' seconds remaining');title(aegis,label+' · '+seconds+'s');updateText(aegisTime,seconds+'s');updateText(aegisLabel,shield.active?'Protected':'Recharge');}}
  // Completion bar is based on public host progress, not arena actions.
  // Keep the final sliver unfilled until the host confirms eligibility.
  const mastery=e?.mode==='mastery',graded=Math.max(0,e?.gradedTotal||0),mastered=Math.min(graded,Math.max(0,e?.mastered||0));
  const ratio=mastery&&graded>0?mastered/graded:answered/total;
  const display=e?.eligible?100:Math.min(98,ratio*100);
  const details=!available?'Connecting':(mastery?'Mastery: '+mastered+' of '+graded+' mastered. ':'Completion. ')+answered+' of '+total+' studied'+(e.eligible?'. Requirement complete':'');
  completion.set(display,100,details,mastery?'Mastery':'Completion',!available?'—':e.eligible?'Complete':mastery&&graded>0?mastered+'/'+graded:answered+'/'+total);completion.root.classList.toggle('mastery',mastery);completion.root.classList.toggle('complete',Boolean(e?.eligible));
  const chargeSignature=[v.charge,v.eligible,shield?.active].join('|');if(lastCharge!==chargeSignature){lastCharge=chargeSignature;charge.setAttribute('aria-label','Question charge '+v.charge+' of '+QUESTION_CHARGE_REQUIRED+(shield?.active?', Aegis active, charge retained':''));updateText(chargeCount,v.charge+'/'+QUESTION_CHARGE_REQUIRED);dots.forEach((d,i)=>d.classList.toggle('filled',i<v.charge));charge.hidden=v.eligible;charge.classList.toggle('near-ready',v.charge===QUESTION_CHARGE_REQUIRED-1&&!v.eligible);charge.classList.toggle('shielded',Boolean(shield?.active));}
  const text=!available?'Preparing study session':v.phase==='question'?'Answer the study question':v.phase==='feedback'?'Review your response':v.phase==='defeat'?'Vitality depleted. Session exit requested.':v.phase==='victory'?'Study requirement resolved':v.eligible?'Study requirement complete':'Build question charge';
  if(previous!==text){previous=text;updateText(live,text);}
 }};
}
export function createCameraAnchor(){
  let position=null;
  return {reset(){position=null;},update(point,dt,reduced){
    if(!position||reduced){position={x:point.x,z:point.z};}
    else{const a=1-Math.exp(-14*Math.max(0,Math.min(.1,dt||0)));position.x+=(point.x-position.x)*a;position.z+=(point.z-position.z)*a;}
    return {...position};
  }};
}

// Compact, readable live information; detailed diagnostics stay in the menu.
export function createEncounterStatus(){
 const root=node('section','ba-encounter-status'),context=node('span','ba-ux-sr'),warning=node('span','ba-ux-sr'),signal=node('span','ba-encounter-signal','!'),phaseLabel=node('span','ba-phase-label');
 root.setAttribute('aria-label','Arena status');warning.setAttribute('role','status');warning.setAttribute('aria-live','polite');signal.setAttribute('aria-hidden','true');signal.hidden=true;phaseLabel.setAttribute('aria-hidden','true');root.append(phaseLabel,signal,context,warning);
 return {root,update(sk,ga){
  const count=sk.summons.filter(f=>f.state!=='disperse').length;
  updateText(context,'Phase '+sk.phase+' · '+sk.difficulty+' · '+count+' familiars');updateText(phaseLabel,'Phase '+['','I','II','III'][sk.phase]);
  const sequence=ga.total>1?' '+ga.index+'/'+ga.total:'';
  const text=ga.kind==='dash_warning'?'Guardian Dash preparing':ga.kind==='blink_warning'?'Guardian Blink preparing':ga.kind==='dash_travel'?'Guardian Dash':ga.kind==='blink_travel'?'Guardian Blink':ga.kind==='smash_warning'?(ga.linked?'Guardian '+(ga.linked==='dash'?'Dash':'Blink')+' · Magic pulse preparing':'Magic pulse preparing'+sequence):ga.kind==='orb_warning'?'Magic orb charging'+sequence:ga.kind==='orb_release'||ga.kind==='smash_effect'?'Guardian recovering'+sequence:sk.specialWarning?'Guardian: '+(sk.specialWarning.id==='convergence'?'Celestial convergence':sk.specialWarning.id):'';
  updateText(warning,text);const preparing=Boolean(sk.specialWarning)||['smash_warning','orb_warning','dash_warning','blink_warning','dash_travel','blink_travel'].includes(ga.kind);if(signal.hidden===preparing)signal.hidden=!preparing;title(signal,text);root.classList.toggle('preparing',preparing);
 }};
}
export function renderSessionOverview(state,v,sk){
 const root=node('section','ba-session-overview');root.setAttribute('aria-label','Current session overview');
 const e=state?.encounter,mode=e?.mode==='mastery'?'Mastery':'Completion',total=state?.total||0,answered=state?.answeredCount||0;
 const title=node('div','ba-session-overview-title');title.append(node('strong','',e?mode:'Preparing session'),node('span','',sk.difficulty));root.append(title);
 const metrics=node('div','ba-overview-metrics');
 for(const [label,value] of [['Study items',total?answered+' / '+total:'—'],['Hero vitality',Math.ceil(v.health)+' / 100'],['Ascension',sk.energy+'%']]){const metric=node('div','ba-overview-metric');metric.append(node('span','',label),node('strong','',value));metrics.append(metric);}
 root.append(metrics);if(e?.mode==='mastery')root.append(node('p','ba-ux-muted',e.mastered+' / '+e.gradedTotal+' graded items mastered'));if(e?.eligible)root.append(node('p','ba-ux-muted','Study requirement complete'));return root;
}
export function renderArenaDetails(sk){
 const details=node('details','ba-arena-details'),summary=node('summary','','Arena details');details.append(summary);
 const familiars=sk.summons.filter(f=>f.state!=='disperse');
 details.append(node('p','','Familiars: '+(familiars.length?familiars.map(f=>f.kind+' '+f.health+'/'+f.maximum).join(' · '):'None')));
 const names={orb:'Magic orb',smash:'Magic pulse',step:'Celestial step',summon:'Summon familiars',convergence:'Celestial convergence',dash:'Guardian Dash',blink:'Guardian Blink'};
 const rows=node('dl','ba-detail-list');
 if(sk.guardianAegis){const shield=sk.guardianAegis,row=node('div');row.append(node('dt','','Guardian Aegis'),node('dd','',(shield.active?'Active':'Recharging')+' · '+Math.ceil(shield.remaining)+'s'));rows.append(row);}
 for(const [id,left] of Object.entries(sk.guardianCooldowns)){const row=node('div');row.append(node('dt','',names[id]||id),node('dd','',left>0?Math.ceil(left)+'s':'Ready'));rows.append(row);}
 details.append(rows);return details;
}

// The information modal is the visible user guide; no labels clutter the live arena.
export function renderArenaGuide(skills,view,state){
 const root=node('div','ba-info-guide');
 const section=(title,body)=>{const e=node('details','ba-info-section ba-guide-section'),heading=node('summary','',title);e.open=['Objective','Read the HUD','Current session'].includes(title);e.append(heading);if(body)e.append(node('p','',body));root.append(e);return e;};
 section('Objective','Complete the study session to remove the guardian’s study protection. Five successful guardian hits during Aegis recharge open a question. Shielded hits do not count. Answer, review the feedback and continue. The trusted session decides when you can finish. After the guardian’s victory animation, StudyVerse opens its own finish confirmation and official results. If you cancel or the request is not accepted, use Continue to results to retry.');
 const hud=section('Read the HUD');
 for(const [cls,text] of [['hero','Green, upper left — your vitality. Amber and red indicate lower vitality; a cyan rim indicates Aegis protection.'],['guardian','Purple, upper right — guardian vitality. The shield indicator and countdown show active Aegis (violet) or recharge (gold).'],['completion','Gold, below guardian — study progress. Completion follows studied items; the patterned Mastery bar follows mastered graded items (studied items when there are no graded questions). The last part fills only when StudyVerse confirms eligibility.']]){
  const row=node('div','ba-info-legend');row.append(node('span','ba-info-swatch '+cls),node('span','',text));hud.append(row);
 }
 hud.append(node('p','','Five tiny gems and a compact count indicate question charge. The filled gems are retained when the guardian’s Aegis activates. Short messages beneath hero vitality explain whether an action added charge or was blocked. Camera, Menu and Information are in the upper-right corner. Turn contextual hints off in Menu if you prefer the minimal view. An exclamation mark indicates a magical preparation cue. The middle of the arena stays clear. Enable Detailed HUD in Menu → Display for vitality values, phase and study progress labels.'));
 const controls=section('Controls','Use the joystick (left by default) to move; drag the arena to rotate the view. Crystal follow starts higher and follows your movement smoothly. The view stays at a steady distance during Blink and Dash. For the original centered view, open Camera and choose Classic · Follow player. Automatic framing and Guardian focus also track the guardian. The large star circle is the main action; the smaller circles are special abilities. Keep one finger on the joystick while pressing the main action or available abilities with other fingers. Each press activates once; cooldowns and energy requirements still apply. In Menu → Controls, change skill size, transparency, joystick sensitivity, side and bounded horizontal/vertical offsets. Use Reset camera in the camera panel to restore Crystal follow.');
 const all=section('Abilities');
 for(const s of skills){
  const row=node('div','ba-info-skill'),text=node('div','');const icon=node('span','ba-info-icon');icon.append(arenaIcon(s.id));text.append(node('strong','',s.name),node('p','',s.description+' Cooldown: '+s.cooldown+' seconds.'));row.append(icon,text);all.append(row);
 }
 all.append(node('p','','A number on a circle shows cooldown seconds; an active ability shows its remaining duration with an Active label. Ascension displays its energy percentage while charging. A bright ring indicates readiness. Energy comes from accepted study feedback. A brief energy reward cue appears when returning to the arena.'));
 section('Guardian forms','Phase I uses the original purple guardian. At the later vitality thresholds the guardian changes to an awakened silver-violet form, then golden Celestial Ascension. Phase II introduces familiar summoning. Phase III adds Celestial convergence and golden Solar Wisps within the existing familiar cap. A brief aerial transformation effect marks each new phase.');
 section('Guardian movement abilities','The guardian periodically prepares Dash (gold cue) or Blink (violet cue) toward your avatar. Dash stops at contact. Blink can cross your path but lands clear of your hero. Watch the cyan effects, then dodge the single magical pulse that follows. Each movement ability has its own cooldown (affected by arena difficulty). Visible magical cues and the information indicator identify the current action. Celestial Step is a short teleport with cyan departure and arrival effects. If it is ready during Dash or Blink, it waits for the move to finish. Existing Aegis protection and Relaxed mode still apply. A study question pauses arena actions.');
 section('Guardian Aegis','The guardian has a repeating magical protection cycle: 3 seconds active, then 2 seconds recharging. A translucent violet shell indicates protection (transparent shield presentation); golden floating crystals indicate recharge. The hero uses the same shell in cyan. Reduced motion stops the shell shimmer. Aerial ripples and the shield indicator mark transitions. Aegis prevents guardian vitality loss and question charge while active. Only unshielded guardian hits count toward the five-hit requirement. Existing charge is retained through each shield cycle. The cycle pauses when arena gameplay pauses.');
 section('Progress & difficulty','Hard is the starting difficulty. Hard and Legendary have stronger magical effects and less time between guardian abilities. Choose Normal or Relaxed in the menu for a gentler experience. Relaxed prevents vitality loss and offers Study Assist, which follows the same five-hit requirement and Aegis protection rule. At zero hero vitality, the encounter ends and requests StudyVerse’s Finish & Review confirmation automatically. Defeat cannot be resumed or canceled. Confirming opens the official results and preserves accepted study responses in regular study sessions. Relaxed mode avoids vitality depletion. In this guide, arena movement and ability timers pause; the StudyVerse session timer may continue.');
 section('Graphics & performance','Display and controller changes apply together when you select Resume. The arena uses Medium scene detail with a 1.2-million-pixel cap. Adjust frame rate, render resolution and effects in the StudyVerse game menu. The detailed HUD is enabled by default, and all interface text, controls and icons retain native screen resolution; actual viewport and hardware limits still apply. The arena loads its required offline assets before starting. Frame limits apply to drawing. Combat continues on the same fixed simulation clock. The arena is open, without pillars. All composed character, scenery, effect, material and shield assets are required. Complete character poses are baked offline and blended from the resident animation pages; no live joint hierarchy is used. If a required asset or shader cannot load, the encounter does not start. Display reports the active renderer, scene objects and CPU submission time. Expand Frame stability by action in Display to compare recent session slow frames during blink, skills and summons; groups can overlap, and callback delays do not identify the GPU by themselves. Simulation advances in bounded 60 Hz steps independently of rendering. Study and gameplay updates remain independent of graphics presentation. Actual frame rate depends on the device. Reduced motion limits decorative motion. If graphics context is interrupted, gameplay pauses while the renderer attempts to restore its resources; StudyVerse progress is retained. The player uses one repeatable attack with constant timing and no combo chaining. The arena is silent. Visual cues and accessible status messages remain available. This edition does not measure GPU time directly.');
 section('Keyboard controls','WASD / arrows: move. Space / F: main action. Shift: Dash. 1: Blink. 2: Aegis Shield. 3: Heal. R: Ascension. Q / E: camera rotation. P: menu. I: information. Escape: close information, menu or camera.');
 const now=section('Current session',state?.encounter?(state.encounter.mode==='mastery'?'Mastery':'Completion')+' · '+state.answeredCount+' / '+state.total+' studied':'Preparing session');
 now.append(node('p','','Difficulty: '+view.difficulty+' · Phase '+view.phase+' · Ascension energy '+view.energy+'%'));
 if(state?.encounter?.mode==='mastery')now.append(node('p','',state.encounter.mastered+' / '+state.encounter.gradedTotal+' mastered'));
 now.append(renderArenaDetails(view));root.prepend(now);return root;
}
