// Original line artwork. Store only the path data and reuse it across controls.
const shapes={
  guard:'M12 2 21 6v5c0 5-4 9-9 11-5-2-9-6-9-11V6Z M8 12l3 3 5-6',
  blink:'M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z M4 3v4M2 5h4',
  dash:'M4 5l7 7-7 7 M12 5l7 7-7 7',
  attack:'M8 14 17 3l4-1-1 5-10 9 M5 11l8 8M8 16l-5 5M2 19l3 3',
  boss:'M3 6l5 5 4-8 4 8 5-5-2 11H5ZM6 21h12',
  tower:'M6 21h12M8 21l1-9h6l1 9M6 9l3 3h6l3-3M12 1l3 4-3 4-3-4Z',
  hero:'M3 10l5-6h8l5 6-3 9-4 2v-6l4-4-6 2-6-2 4 4v6l-4-2Z',
  pause:'M8 5v14M16 5v14'
};
export function glyph(key){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',shapes[key]);svg.append(path);
  return svg;
}
