// Reusable, session-local settings navigation. Buttons keep native keyboard behavior.
import {node,action} from './arena-ux.js';
export function createArenaMenuSections(){
 const root=node('div','ba-menu-sections'),nav=node('div','ba-menu-nav'),content=node('div','ba-menu-content');
 nav.setAttribute('role','group');nav.setAttribute('aria-label','Settings categories');root.append(nav,content);
 const entries=new Map();let active='';
 function select(id){if(!entries.has(id))return;active=id;for(const [key,{button,section}] of entries){const selected=key===id;button.setAttribute('aria-pressed',String(selected));section.hidden=!selected;}}
 function add(id,title){
  const section=node('section','ba-settings-group'),heading=node('h3','',title),button=action(title,()=>select(id),'ba-menu-tab');
  section.setAttribute('aria-label',title);section.append(heading);nav.append(button);content.append(section);entries.set(id,{button,section});
  select(active||id);return section;
 }
 return {root,add,select};
}
