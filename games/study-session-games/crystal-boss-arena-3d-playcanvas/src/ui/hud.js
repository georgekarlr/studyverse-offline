import {glyph} from './glyphs.js';
import {QUESTION_CHARGE_REQUIRED} from '../session/encounter-state.js';
function el(tag,cls,text){
  const node=document.createElement(tag);node.className=cls;
  if(text)node.textContent=text;
  return node;
}
function button(text,cls='cb-option'){
  const node=el('button',cls,text);node.type='button';return node;
}
function text(node,value){if(node.textContent!==value)node.textContent=value;}
function meter(label,style,max){
  const root=el('div','cb-meter '+style),number=el('strong',''),bar=el('progress','');
  bar.max=max;bar.value=max;bar.setAttribute('aria-label',label);
  root.append(glyph(style==='cb-boss'?'boss':'hero'),el('span','',label),number,bar);
  return {root,set(value){
    const rounded=Math.ceil(value);if(rounded!==bar.value)bar.value=rounded;
    text(number,String(rounded));
  }};
}
export function createHud(){
  const root=el('main','cb-root'),canvas=el('div','cb-world'),hud=el('div','cb-hud');
  canvas.tabIndex=0;canvas.setAttribute('aria-label','Crystal Boss Arena 3D – PlayCanvas. Press H for controls.');
  const top=el('div','cb-top'),hero=meter('Vitality','cb-hero',100),boss=meter('Crown Warden','cb-boss',180);
  const menu=button('','cb-menu');menu.append(glyph('pause'));menu.setAttribute('aria-label','Pause and open guide');

  const objective=el('div','cb-objective'),progress=el('span','cb-progress'),charge=el('span','cb-charge');
  const pips=el('span','cb-pips'),gems=[];
  pips.setAttribute('aria-hidden','true');
  for(let i=0;i<QUESTION_CHARGE_REQUIRED;i++){const gem=el('i','');pips.append(gem);gems.push(gem);}
  objective.append(progress,pips,charge);
  top.append(menu,hero.root,objective,boss.root);
  const tower=el('div','cb-tower'),towerName=el('span',''),countdown=el('strong','');
  tower.setAttribute('aria-label','Next fireball tower');
  tower.append(glyph('tower'),towerName,countdown);
  const cue=el('div','cb-cue');
  cue.setAttribute('role','status');
  const joystick=el('div','cb-stick'),thumb=el('span','cb-thumb');
  joystick.append(thumb);joystick.setAttribute('aria-label','Move');
  const buttons=el('div','cb-buttons'),actions={},timers={};
  for(const [name,label,key] of [['guard','Guard','Q'],['blink','Blink','E'],['dash','Dash','Shift'],['attack','Strike','F']]){
    const control=button('','cb-action cb-'+name),hint=el('small','',key);
    control.append(glyph(name),el('span','',label),hint);
    control.setAttribute('aria-label',label+' ('+key+')');
    actions[name]=control;timers[name]=hint;buttons.append(control);
  }
  const finisher=button('Perfect finish','cb-finisher');finisher.hidden=true;
  const combo=el('div','cb-combo');
  hud.append(top,tower,cue,joystick,buttons,combo,finisher);
  const overlay=el('div','cb-overlay'),panel=el('section','ba-panel');
  overlay.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;
  overlay.append(panel);
  const loading=el('div','cb-loading','Preparing the arena…');loading.setAttribute('role','status');
  root.append(canvas,hud,overlay,loading);
  function recovery(message,exit){
    root.classList.toggle('cb-restoring',!!message);
    loading.hidden=!message;loading.textContent=message;
    if(exit){
      const leave=button('Exit session');
      leave.addEventListener('click',exit);
      loading.append(leave);
    }
  }
  function update(view,stats,host,cooldowns){
    hero.set(stats.health);boss.set(stats.guardian);
    text(progress,'Question '+Math.min(host.index+1,host.total)+' / '+host.total+'  ·  '+(view.rage?'Phase II':'Phase I'));
    for(let i=0;i<gems.length;i++)gems[i].classList.toggle('charged',stats.eligible||i<stats.charge);
    const source=view.nextTower;
    text(towerName,source.name);
    tower.classList.toggle('charging',source.charging);
    text(countdown,source.charging?'Dodge':source.remaining.toFixed(1)+'s');
    text(combo,view.inRange?view.attack+(view.queued?'  ·  Queued':''):'Out of range');
    actions.attack.classList.toggle('cb-dim',!view.inRange);
    actions.attack.classList.toggle('cb-queued',view.queued);
    text(charge,stats.eligible?'Crown exposed':stats.charge+' / '+QUESTION_CHARGE_REQUIRED+' hits');
    const warn=view.warning;
    const message=warn&&source.charging?'Volley and tower fire · Guard or dodge'
      :warn?'Volley · Sidestep the arrows':source.charging?source.name+' tower · Keep moving'
      :!view.inRange?'Move closer to strike':view.guard>0?'Guard active'
      :stats.eligible?'Break the crown':stats.guardian<=1?'Keep striking to study':'';
    text(cue,message);if(cue.hidden===!!message)cue.hidden=!message;
    const danger=String(!!warn||source.charging);
    if(cue.dataset.danger!==danger)cue.dataset.danger=danger;
    if(finisher.hidden===stats.perfect)finisher.hidden=!stats.perfect;
    for(const [name,key] of [['guard','Q'],['blink','E'],['dash','Shift']]){
      const remaining=cooldowns[name];
      text(timers[name],remaining>0?Math.ceil(remaining)+'s':key);
      if(actions[name].disabled!==(remaining>0))actions[name].disabled=remaining>0;
    }
  }
  function notice(title,body,options){
    panel.className='ba-panel';panel.replaceChildren();
    panel.setAttribute('aria-label',title);
    panel.append(el('div','cb-eyebrow','CRYSTAL BOSS ARENA  ·  PLAYCANVAS'),el('h2','',title),el('p','',body));
    const choices=el('div','cb-options');
    for(const [label,action] of options){
      const btn=button(label);btn.addEventListener('click',action);choices.append(btn);
    }
    panel.append(choices);
  }
  function guide(){
    const list=el('div','cb-guide');
    for(const [icon,label,body] of [
      ['attack','Strike','Tap the Warden or press F or Space. Chain strikes for a powerful fifth hit.'],
      ['tower','Dodge','Move with the stick, WASD or arrows. Dodge volleys and orange fireballs. The timer names the next of three towers to fire.'],
      ['guard','Defend','Guard with Q, dash with Shift or blink with E. Press H to pause.']
    ]){
      const row=el('div',''),copy=el('span','');
      copy.append(el('strong','',label+'  '),document.createTextNode(body));row.append(glyph(icon),copy);list.append(row);
    }
    panel.insertBefore(list,panel.lastElementChild);
  }
  return {guide,recovery,root,canvas,hud,menu,joystick,thumb,actions,finisher,overlay,panel,loading,update,notice};
}
