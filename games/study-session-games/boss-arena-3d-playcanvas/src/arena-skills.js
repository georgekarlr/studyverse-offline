// Self-contained fantasy game abilities; simulation time only, no host grading.
import {DIFFICULTIES,guardianPacing,DEFAULT_ARENA_DIFFICULTY} from './arena-difficulty.js';
import {arenaIcon} from './arena-icons.js';
import {createFamiliars} from './arena-familiars.js';
import {createGuardianAegis} from './arena-guardian-aegis.js';
import {GUARDIAN_MOBILITY,limitGuardianMove} from './arena-guardian-mobility.js';
export {DIFFICULTIES};
export const ABILITY_RULES=Object.freeze({barrierDuration:3,awakenDuration:6,awakenHeal:15,awakenPower:1.5,awakenMove:1.15,awakenTempo:1.2});
export const HERO_SKILLS=[
 {id:'dash',name:'Dash',key:'Shift',cooldown:3,glyph:'»',description:'Quick magical movement.'},
 {id:'blink',name:'Blink',key:'1',cooldown:8,glyph:'✧',description:'Teleport a short distance.'},
 {id:'barrier',name:'Aegis Shield',key:'2',cooldown:12,glyph:'◇',description:'Prevents vitality loss for 3 seconds.'},
 {id:'heal',name:'Heal',key:'3',cooldown:20,glyph:'+',description:'Restores up to 25 vitality.'},
 {id:'awakening',name:'Ascension',key:'R',cooldown:60,glyph:'☀',description:'At full study energy: 6 seconds of enhanced magic, +15 vitality and 3 seconds of protection.'}
];
export const GUARDIAN_SKILLS={orb:5,smash:8,step:12,summon:25,convergence:18,dash:GUARDIAN_MOBILITY.dash.cooldown,blink:GUARDIAN_MOBILITY.blink.cooldown};
const PHASE_CHOICES=[['step'],['summon','step'],['convergence','step','summon']];
const NORMAL_PACING=Object.freeze({move:1,tempo:1}),AWAKEN_PACING=Object.freeze({move:ABILITY_RULES.awakenMove,tempo:ABILITY_RULES.awakenTempo});
const bound=(p,r)=>{const n=Math.hypot(p.x,p.z);if(n>r){p.x*=r/n;p.z*=r/n;}};
export function createCooldowns(definitions){
 const timers=Object.fromEntries(Object.keys(definitions).map(k=>[k,0]));
 return {ready:k=>Object.hasOwn(timers,k)&&timers[k]<=0,use(k,multiplier=1){if(!this.ready(k))return false;timers[k]=definitions[k]*multiplier;return true;},tick(dt){for(const k in timers)timers[k]=Math.max(0,timers[k]-dt);},view:(out={})=>Object.assign(out,timers)};
}
export function createArenaSkills({player,boss,heal=()=>{},damage=()=>true}){
 const hero=createCooldowns(Object.fromEntries(HERO_SKILLS.map(s=>[s.id,s.cooldown]))),guardian=createCooldowns(GUARDIAN_SKILLS);
 const aegis=createGuardianAegis();
 let difficulty=DEFAULT_ARENA_DIFFICULTY,energy=0,barrier=0,awaken=0,blockedFlash=0,elapsed=0,effects=[],pending=null,cycle=0,phase=1,phaseTransition=0,dash=null;
 const config=()=>DIFFICULTIES[difficulty];
 function effect(kind,p,duration){effects.push({kind,x:p.x,z:p.z,remaining:duration,duration});if(effects.length>12)effects.shift();}
 const familiars=createFamiliars({player,boss,onPulse:receive,onEffect:effect});
 function use(id,input={}){
   if(id==='awakening'&&energy<100)return false;
   if(dash&&(id==='dash'||id==='blink'))return false;
   if(!hero.use(id))return false;
   if(id==='dash'||id==='blink'){const x=Number(input.x)||0,z=Number(input.z)||0,n=Math.hypot(x,z);const origin={...player};const dx=n>.05?x/n:Math.sin(player.heading),dz=n>.05?z/n:Math.cos(player.heading);if(id==='dash'){dash={dx,dz,left:.22};effect(id,origin,.35);}else{player.x+=dx*3.8;player.z+=dz*3.8;bound(player,10.3);effect(id,origin,.35);effect(id,player,.45);}}
   else if(id==='barrier'){barrier=ABILITY_RULES.barrierDuration;blockedFlash=0;effect(id,player,.7);}
   else if(id==='heal'){heal(25);effect(id,player,.8);}
   else if(id==='awakening'){energy=0;awaken=ABILITY_RULES.awakenDuration;heal(ABILITY_RULES.awakenHeal);barrier=Math.max(barrier,ABILITY_RULES.barrierDuration);effect(id,player,1);}
   return true;
 }
 function reward(feedback){energy=Math.min(100,energy+(feedback.isCompletionOnly?20:feedback.isCorrect?35:feedback.score>0?15:0));}
 function receive(amount){if(config().scale===0)return true;if(barrier>0){if(amount>0)blockedFlash=.35;return true;}return damage(amount*config().scale);}
 function canGuardian(kind){return !pending&&guardian.ready(kind);}
 function markGuardian(kind){return guardian.use(kind,config().interval);}
 function resetTransient(){barrier=0;awaken=0;blockedFlash=0;aegis.clearFlash();familiars.clear();effects=[];pending=null;elapsed=0;dash=null;}
 function tick(dt,ratio,basicAction='idle'){
   dt=Math.max(0,Math.min(.05,dt||0));hero.tick(dt);guardian.tick(dt);barrier=Math.max(0,barrier-dt);awaken=Math.max(0,awaken-dt);blockedFlash=Math.max(0,blockedFlash-dt);aegis.tick(dt);
   const nextPhase=Math.max(phase,ratio>.7?1:ratio>.4?2:3);phaseTransition=Math.max(0,phaseTransition-dt);if(nextPhase!==phase){phase=nextPhase;phaseTransition=1.2;}
   if(dash){const amount=Math.min(dt,dash.left);player.x+=dash.dx*10*amount;player.z+=dash.dz*10*amount;bound(player,10.3);dash.left-=amount;if(dash.left<=0)dash=null;}
   let kept=0;for(const e of effects)if((e.remaining-=dt)>0)effects[kept++]=e;effects.length=kept;
   elapsed+=dt;
   if(!pending&&elapsed>=4&&basicAction==='idle'){
     const choices=PHASE_CHOICES[phase-1];
     for(let i=0;i<choices.length;i++){const id=choices[(cycle+i)%choices.length];if(!guardian.ready(id)||((id==='summon'||id==='convergence')&&familiars.count()>=config().cap))continue;cycle=(cycle+i+1)%choices.length;pending={id,left:1,x:boss.x,z:boss.z};elapsed=0;break;}
   }
   // Don't let Celestial Step and the travel animation overwrite each
   // other's position on consecutive ticks. Keep its warning until landing.
   if(pending)pending.left=Math.max(0,pending.left-dt);
   const movingBoss=basicAction==='dash_travel'||basicAction==='blink_travel';
   if(pending&&pending.left===0&&!(pending.id==='step'&&movingBoss)){
     const p=pending;pending=null;markGuardian(p.id);
     if(p.id==='step'){
       const origin={x:boss.x,z:boss.z},a=elapsed+cycle*2;
       boss.x+=Math.sin(a)*1.5;boss.z+=Math.cos(a)*1.5;
       bound(boss,8.8);
       limitGuardianMove(origin,boss,player,true);
       effect('step',origin,.35);effect('step',boss,.45);
     }else effect(p.id,p,1);
     if(p.id==='summon')familiars.spawn(config().cap,{phase});
     if(p.id==='convergence')familiars.spawn(config().cap,{phase:3,one:true});
   }
   if(!familiars.tick(dt))resetTransient();
 }
 // The scene and HUD share a frame. Read the cooldown tables only when
 // refreshing the HUD or taking a standalone snapshot for the menu.
 function view(out={},includeCooldowns=true){
   if(includeCooldowns){
     out.heroCooldowns=hero.view(out.heroCooldowns);
     out.guardianCooldowns=guardian.view(out.guardianCooldowns);
   }
   out.difficulty=difficulty;out.energy=energy;out.barrier=barrier;
   out.awaken=awaken;out.blockedFlash=blockedFlash;
   out.guardianAegis=aegis.view(out.guardianAegis);
   out.shield=out.guardianAegis.active?out.guardianAegis.remaining:0;
   out.phase=phase;out.phaseTransition=phaseTransition;out.dashing=!!dash;
   out.summons=familiars.view(out.summons);
   const visible=out.effects||(out.effects=[]);
   for(let i=0;i<effects.length;i++)visible[i]=Object.assign(visible[i]||{},effects[i]);
   visible.length=effects.length;
   out.specialWarning=pending?Object.assign(out.specialWarning||{},pending):null;
   return out;
 }
 return {use,reward,receive,tick,canGuardian,markGuardian,resetTransient,phase:()=>phase,aegisActive:aegis.active,familiarTarget:()=>familiars.nearest(player),dispelFamiliar:id=>familiars.dispel(id,player),motionPacing:()=>guardianPacing(difficulty,phase),playerPacing:()=>awaken>0?AWAKEN_PACING:NORMAL_PACING,absorbGuardianHit:aegis.absorb,noteImpact(shielded){effect(shielded?'shieldImpact':'impact',boss,.32);},hitScale:()=>awaken>0?ABILITY_RULES.awakenPower:1,setDifficulty(v){if(Object.hasOwn(DIFFICULTIES,v)){difficulty=v;familiars.trim(config().cap);}},view};
}
export function createSkillBar(){
 const root=document.createElement('div');root.className='ba-ability-controls';
 const live=document.createElement('span');live.className='ba-ux-sr';live.setAttribute('role','status');live.setAttribute('aria-live','polite');
 const bar=document.createElement('div');bar.className='ba-skill-bar';bar.setAttribute('aria-label','Special abilities');root.append(bar,live);
 const buttons=HERO_SKILLS.map(s=>{
  const b=document.createElement('button');b.type='button';b.className='ba-skill ba-round-control';b.dataset.skill=s.id;b.setAttribute('aria-keyshortcuts',s.key);
  const timer=document.createElement('span');timer.className='ba-orb-number';timer.setAttribute('aria-hidden','true');timer.hidden=true;
  const activity=document.createElement('span');activity.className='ba-orb-activity';activity.setAttribute('aria-hidden','true');activity.hidden=true;
  const stateLabel=document.createElement('span');stateLabel.className='ba-orb-state';stateLabel.setAttribute('aria-hidden','true');stateLabel.hidden=true;
  b.append(arenaIcon(s.id),timer,activity,stateLabel);bar.append(b);return {s,b,timer,activity,stateLabel,previous:{}};
 });
 let lastNotice='',lastFlash=false,lastReady=false;
 const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 return {root,actionButtons:buttons.map(({s,b})=>({id:s.id,button:b})),setPrimary(button){bar.append(button);},update(v,blocked){
  const energy=Math.max(0,Math.min(100,v.energy)),ready=energy===100&&v.heroCooldowns.awakening<=0,flash=v.blockedFlash>0;
  const notice=flash&&!lastFlash?'Aegis protected your vitality':ready&&!lastReady?'Ascension ready':'';
  if(notice&&notice!==lastNotice){setText(live,notice);lastNotice=notice;}else if(!notice&&lastNotice){setText(live,'');lastNotice='';}
  lastFlash=flash;lastReady=ready;
  for(const {s,b,timer,activity,stateLabel,previous} of buttons){
   const left=Math.max(0,v.heroCooldowns[s.id]||0),locked=s.id==='awakening'&&energy<100,seconds=s.id==='barrier'?v.barrier:s.id==='awakening'?v.awaken:0;
   const cooling=left>0,active=seconds>0;
   const disabled=blocked||cooling||locked,protectedNow=s.id==='barrier'&&flash;
   const amount=cooling?1-left/s.cooldown:locked?energy/100:1;
   const duration=s.id==='barrier'?ABILITY_RULES.barrierDuration:ABILITY_RULES.awakenDuration;
   const ring=Math.round(Math.max(0,Math.min(1,amount))*20);
   const activeRing=active?Math.round(Math.min(1,seconds/duration)*20):0;
   const cooldownSeconds=Math.ceil(left),activeSeconds=Math.ceil(seconds),lockedEnergy=locked?energy:null;
   // Compare what the player can see or hear, including rounded timers.
   if(previous.disabled===disabled&&previous.protectedNow===protectedNow&&
      previous.cooldownSeconds===cooldownSeconds&&previous.activeSeconds===activeSeconds&&
      previous.lockedEnergy===lockedEnergy&&previous.ring===ring&&previous.activeRing===activeRing)continue;
   if(previous.ring!==ring)b.style.setProperty('--ring-angle',ring*18+'deg');
   if(active&&(previous.activeRing!==activeRing||!previous.activeSeconds))b.style.setProperty('--active-angle',activeRing*18+'deg');
   previous.ring=ring;previous.activeRing=activeRing;
   previous.disabled=disabled;previous.protectedNow=protectedNow;
   previous.cooldownSeconds=cooldownSeconds;previous.activeSeconds=activeSeconds;previous.lockedEnergy=lockedEnergy;
   if(b.disabled!==disabled)b.disabled=disabled;
   if(activity.hidden===active)activity.hidden=!active;
   b.classList.toggle('active',active);b.classList.toggle('ready',!disabled);b.classList.toggle('cooling',cooling);b.classList.toggle('locked',locked);b.classList.toggle('protected',protectedNow);
   const number=active?String(activeSeconds):cooling?String(cooldownSeconds):locked?energy+'%':'';
   const labelText=active?'Active':cooling?'':locked?'Energy':'';
   setText(timer,number);if(timer.hidden===!!number)timer.hidden=!number;setText(stateLabel,labelText);if(stateLabel.hidden===!!labelText)stateLabel.hidden=!labelText;b.classList.toggle('energy-display',locked&&!cooling&&!active);
   const status=[active?'Active '+activeSeconds+' seconds':'',cooling?'Cooldown '+cooldownSeconds+' seconds':'',locked?'Study energy '+energy+' percent':'',!cooling&&!locked?'Ready':''].filter(Boolean).join('. ');
   const label=s.name+'. '+s.description+' '+status;
   if(b.getAttribute('aria-label')!==label){b.setAttribute('aria-label',label);b.title=label;}
  }
 }};
}
