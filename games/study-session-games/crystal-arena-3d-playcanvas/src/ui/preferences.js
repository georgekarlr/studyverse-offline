// Session-local presentation preferences; no study or encounter rules.
export function createUiPreferences(root){
 let size='standard',text='standard',contrast=false;
 function set(patch){
  if(['compact','standard','large'].includes(patch.size))size=patch.size;
  if(['standard','large'].includes(patch.text))text=patch.text;
  if(typeof patch.contrast==='boolean')contrast=patch.contrast;
  root.dataset.controlSize=size;root.dataset.readingSize=text;root.dataset.contrast=String(contrast);
 }
 set({});
 return {set,view:()=>({size,text,contrast})};
}
