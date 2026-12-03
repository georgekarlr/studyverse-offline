// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/private-css.mjs
/** Creator-private local CSS profile; NEVER attach raw saved CSS. */
const encoder = new TextEncoder();
const invalid = () => { throw Error('Unsupported creator-private stylesheet'); };
const length = /^(?:0|-?[0-9]{1,4}(?:\.[0-9]{1,2})?(?:px|%|vh|vw|rem|em))$/;
const color = /^(?:#[0-9a-f]{3}(?:[0-9a-f]{3})?|transparent|white|black|red|blue|green|gray|navy)$/;
const lengthProps = new Set(['width','height','min-height','max-height',
  'min-width','max-width','top','left','bottom','right','margin','padding',
  'gap','border-radius','font-size','letter-spacing']);
const allowed = Object.freeze({
  position:['static','relative','absolute'],
  display:['block','inline-block','flex','grid','none'],
  overflow:['hidden','auto','visible'],
  'overflow-x':['hidden','auto','visible'],
  'overflow-y':['hidden','auto','visible'],
  'align-items':['start','end','center','stretch','flex-start','flex-end'],
  'justify-content':['start','end','center','space-between','space-around','flex-start','flex-end'],
  'flex-direction':['column','row','column-reverse','row-reverse'],
  'flex-wrap':['wrap','nowrap'], 'text-align':['left','right','center'],
  'box-sizing':['border-box','content-box'],
  'font-weight':['normal','bold','400','500','600','700'],
  'pointer-events':['none','auto'], 'color-scheme':['dark','light']
});
function safeValue(property,value) {
  if (lengthProps.has(property) && length.test(value)) return value;
  if (Object.hasOwn(allowed,property)&&allowed[property].includes(value)) return value;
  if (['color','background-color'].includes(property) && color.test(value)) return value;
  if (property==='line-height' && (length.test(value)||/^[1-3](?:\.[0-9]{1,2})?$/.test(value))) return value;
  if (property==='opacity' && /^(?:0(?:\.[0-9]{1,3})?|1(?:\.0{1,3})?)$/.test(value)) return value;
  return invalid();
}
const compound = '(?:[a-z][a-z0-9-]{0,31})?(?:\\.[a-z][a-z0-9_-]{0,63}){1,2}|[a-z][a-z0-9-]{0,31}';
const local = new RegExp('^(?:'+compound+')(?: +(?:'+compound+'))?$');

/** Only flat, finite local element/class rules are admitted; reject ALL
 * unsupported source, never silently strip an unsafe rule or declaration.
 */
export function compilePrivateCss(style) {
  if (style==='') return '';
  if (typeof style!=='string'||!style.trim()||
      encoder.encode(style).byteLength>24576||
      /[@\\<>!]|\/\*|\*\//.test(style)) return invalid();
  let offset=0,count=0,declarations=0;
  const output=[];
  const rule=/\s*([^{}]{1,320})\{([^{}]{1,2048})\}\s*/g;
  for (const match of style.matchAll(rule)) {
    if(match.index!==offset||++count>48)return invalid();
    offset=match.index+match[0].length;
    const selectors=match[1].split(',').map(x=>x.trim());
    if(!selectors.length||selectors.length>6||selectors.some(x=>!local.test(x)))return invalid();
    const raw=match[2].split(';').map(x=>x.trim());
    if(raw.at(-1)==='')raw.pop();
    if(!raw.length||raw.some(x=>!x)||(declarations+=raw.length)>128)return invalid();
    const found=new Set();
    const props=raw.map(line=>{
      const pair=/^([a-z][a-z-]{0,35})\s*:\s*(.{1,120})$/.exec(line);
      if(!pair||found.has(pair[1]))return invalid();
      found.add(pair[1]);
      return pair[1]+':'+safeValue(pair[1],pair[2].trim());
    });
    output.push(selectors.map(x=>'#game-view '+x).join(',')+'{'+props.join(';')+'}');
  }
  if(count===0||offset!==style.length)return invalid();
  return output.join('\n')+
    '\n#game-view#game-view{position:relative!important;isolation:isolate!important;contain:layout style paint!important}';
}
