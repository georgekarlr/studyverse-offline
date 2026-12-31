// Keyboard guards shared by the game modules within this standalone folder.
export function gameplayKey(event){
  if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return null;
  const target=event.target,tag=String(target?.tagName||'').toUpperCase();
  if(target?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(tag))return null;
  return typeof event.key==='string'?event.key.toLowerCase():null;
}
export function nativeActivation(event,key){
  const tag=String(event.target?.tagName||'').toUpperCase();
  return (key===' '||key==='enter')&&['BUTTON','A','SUMMARY'].includes(tag);
}
export function restoreGameFocus(previous,fallback){
  const target=previous?.isConnected&&!previous.disabled&&typeof previous.focus==='function'?previous:fallback;
  target?.focus?.({preventScroll:true});
}
