// Session-local transaction. Editing is side-effect free; one frame applies,
// another prepares the renderer, and one intervening callback presents it.
// No timers, promises, GPU fences or wall-time simulation catch-up.
export function createSettingsTransition(){
 let phase='closed',original=null,draft=null;
 return {
  begin(values){original={...values};draft={...values};phase='editing';return {...draft};},
  view:()=>draft?{...draft}:null,
  phase:()=>phase,
  edit(patch){if(phase!=='editing')return false;draft={...draft,...patch};return true;},
  request(){if(phase!=='editing')return false;phase='apply';return true;},
  advance({ready,apply,prepare,finish}){if(!ready||phase==='closed'||phase==='editing')return;
   if(phase==='apply'){const changed=Object.keys(draft).filter(k=>!Object.is(draft[k],original[k]));apply({...draft},changed);if(phase==='apply')phase='prepare';}
   else if(phase==='prepare'){prepare();if(phase==='prepare')phase='settle';}
   else if(phase==='settle'){phase='finish';}
   else if(phase==='finish'){phase='closed';original=draft=null;finish();}
  },
  invalidatePreparation(){if(phase==='settle'||phase==='finish')phase='prepare';},
  cancel(){phase='closed';original=draft=null;}
 };
}
