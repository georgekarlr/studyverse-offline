const icons=Object.freeze(["dash","blink","barrier","heal","awakening","attack","camera","menu","info","study","finish"]);
export function arenaIcon(id){const i=icons.indexOf(id),n=document.createElement('span');n.className='ba-icon'+(i>=0&&i<6?' ba-gem-icon':'');n.setAttribute('aria-hidden','true');n.style.setProperty('--ba-art-y',((i<0?8:i)/14*100)+'%');return n;}
export function iconButton(button,id,label){button.replaceChildren(arenaIcon(id));button.classList.add('ba-round-control');button.dataset.control=id;button.setAttribute('aria-label',label);button.title=label;return button;}
