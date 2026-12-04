/** Guest-only Web Components adapter. The iframe remains the security
 * boundary; Shadow DOM provides presentation scoping, not extra privileges. */
export const SESSION_ELEMENT_GUEST_SOURCE=String.raw`
function mountSessionElement(container,ctx,entry){
  const ElementClass=entry.StudySessionElement;
  if(typeof ElementClass!=='function'||!(ElementClass.prototype instanceof HTMLElement))throw Error('Export a named StudySessionElement class extending HTMLElement.');
  // One registry and one instance per opaque guest document.
  const tag='study-session-game';
  if(customElements.get(tag))throw Error('The session element tag is reserved by StudyVerse.');
  customElements.define(tag,ElementClass);
  const element=document.createElement(tag);
  if(!(element instanceof ElementClass))throw Error('Unable to construct the session element.');
  Object.defineProperty(element,'ctx',{value:ctx,writable:false,configurable:false,enumerable:false});
  element.style.display='block';
  container.append(element);
  return ()=>element.remove();
}
`;
