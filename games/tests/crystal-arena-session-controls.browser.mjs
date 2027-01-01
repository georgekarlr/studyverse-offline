// Run with a local Playwright installation: node tests/crystal-arena-session-controls.browser.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium}=await import(process.env.CRYSTAL_PLAYWRIGHT||'playwright');
const root=new URL('../study-session-games/crystal-arena-3d-playcanvas/',import.meta.url);
const css=['base.css','hud.css','controls-layout.css'].map(p=>readFileSync(new URL('src/styles/'+p,root),'utf8')).join('\n');
const source=readFileSync(new URL('src/ui/session-markup.js',root),'utf8');
const html=JSON.parse(source.slice(source.indexOf('template.innerHTML=')+19,source.indexOf(';return template.content')));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})});
let cases=0;
try{
 const page=await browser.newPage();
 for(const [width,height] of [[320,568],[360,640],[390,844],[480,800],[568,320],[667,375],[844,390],[768,1024],[1024,768],[1366,768],[1920,1080]])for(const size of ['compact','standard','large'])for(const carry of [false,true]){
  await page.setViewportSize({width,height});
  await page.setContent('<style>'+css+'</style>'+html);
  const result=await page.evaluate(({size,carry})=>{
   const root=document.querySelector('.ca-game');root.classList.add('ca-art-ready');root.dataset.controlSize=size;
   root.querySelector('[data-ui=return]').hidden=!carry;root.querySelector('[data-ui=return]').textContent='AA';
   root.querySelector('[data-session-progress]').textContent='Question 100 / 100 · multiple select · Pass 10 · 100s';
   root.querySelector('[data-interaction]').hidden=false;root.querySelector('[data-interaction]').textContent='Interact · Activate Energy Crystal';
   root.querySelector('.ca-status').textContent='Carrying AA · approach a holder.';
   for(const b of root.querySelectorAll('.ca-abilities button'))b.disabled=false;
   const selectors=['.ca-joystick','[data-ui=dash]','[data-ui=blink]','[data-ui=attack]','[data-ui=interact]','[data-ui=question]','[data-ui=info]','[data-ui=settings]',...(carry?['[data-ui=return]']:[])];
   const controls=selectors.map(s=>{const el=root.querySelector(s),r=el.getBoundingClientRect();return {s,x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};});
   return {controls,w:root.clientWidth,h:root.clientHeight};
  },{size,carry});
  const tag=width+'x'+height+' '+size+' carry='+carry;
  for(const a of result.controls){assert(a.w>=44&&a.h>=44,tag+' undersized '+a.s);assert(a.x>=0&&a.y>=0&&a.right<=result.w+.01&&a.bottom<=result.h+.01,tag+' out of bounds '+a.s);assert(a.hit,tag+' blocked '+a.s);}
  for(let i=0;i<result.controls.length;i++)for(let j=i+1;j<result.controls.length;j++){const a=result.controls[i],b=result.controls[j];assert(Math.min(a.right,b.right)-Math.max(a.x,b.x)<=.01||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<=.01,tag+' overlap '+a.s+' '+b.s);}
  const [joystick,dash,blink,attack,interact]=result.controls;
  const expected=height<=420?{compact:92,standard:100,large:108}[size]:{compact:Math.min(116,Math.max(88,width*.22)),standard:Math.min(148,Math.max(96,width*.24)),large:Math.min(168,Math.max(110,width*.28))}[size];
  const safeLimit=Math.min(expected,(width-16)*.45,(height-16)*.4);
  assert(Math.abs(joystick.w-safeLimit)<1&&Math.abs(joystick.w-joystick.h)<1,tag+' enlarged circular joystick: '+joystick.w+' × '+joystick.h+' expected '+safeLimit);
  assert(dash.x<blink.x&&interact.x<attack.x&&dash.y<interact.y&&blink.y<attack.y,tag+' action order');assert(blink.x-dash.right>=9.9&&attack.x-interact.right>=9.9,tag+' horizontal action gap');cases++;
 }
 console.log('Crystal Arena Session control layout: '+cases+' viewport/preference cases passed');
}finally{await browser.close();}
