// Presentation only: avoid redundant DOM writes, keep accessible names and native controls.
export function setDisabled(node,value){if(node.disabled!==value)node.disabled=value;}
export function setText(node,value){const text=String(value??'');if(node&&node.textContent!==text)node.textContent=text;}
export function setMeter(node,value,max){if(!node)return;const limit=Math.max(1,Number(max)||1),v=Math.max(0,Math.min(limit,Number(value)||0));if(node.max!==limit)node.max=limit;if(node.value!==v)node.value=v;}
export function setTone(node,tone){if(node&&node.dataset.tone!==tone)node.dataset.tone=tone;}
export function setPressed(node,pressed){const value=String(Boolean(pressed));if(node&&node.getAttribute('aria-pressed')!==value)node.setAttribute('aria-pressed',value);}
