import {BINARY_WIRE_LIMITS,type BinaryWorkBudget} from './binary-validation-budget.ts';
/** Marketplace static SVG candidate. Intentionally smaller than general SVG.
 * Never rewrite a stored object: accept only the client's sanitizer fixed
 * point AND a bounded, well-formed, passive markup subset. */
const SVG_NS='http://www.w3.org/2000/svg';
const MAX_NODES=32768,MAX_DEPTH=64,MAX_ATTRIBUTES=64,MAX_IDS=8192;
function invalid():never{throw new Error('Invalid or unsupported static SVG asset.');}
function clientSanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) {
    throw new Error('Invalid SVG document: must contain a root <svg> element.');
  }
  let clean = trimmed
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\?xml-stylesheet[\s\S]*?\?>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject\b[^>]*\/>/gi, '')
    .replace(/<(?:iframe|embed|object|audio|video)\b[^>]*>[\s\S]*?<\/\w+>/gi, '')
    .replace(/<(?:iframe|embed|object)\b[^>]*\/>/gi, '')
    // Strip inline event handlers like onclick= / onload=
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip javascript:/vbscript:/data:text/html and external network href/src/xlink:href
    .replace(
      /\s+(?:href|xlink:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      (_match, dq: string | undefined, sq: string | undefined) => {
        const val = (dq ?? sq ?? '').trim();
        if (
          /^(?:javascript|vbscript):/i.test(val) ||
          /^data:\s*text\/html/i.test(val) ||
          /^(?:https?:)?\/\//i.test(val)
        ) {
          return '';
        }
        return ` href="${val.replace(/"/g, '&quot;')}"`;
      }
    )
    // Neutralize external URLs or javascript expressions inside style blocks/attrs
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/@import\b[^;]*;/gi, '')
    .replace(/url\(\s*(['"]?)(?:https?:\/\/|\/\/|javascript:|vbscript:|data:text\/html)[^)]*\1\s*\)/gi, 'none');

  if (!/<svg[\s>]/i.test(clean)) {
    throw new Error('Sanitized SVG no longer contains a valid root <svg> element.');
  }
  return clean;
}

const elements=new Set(['svg','g','defs','title','desc','path','rect','circle','ellipse','line','polyline','polygon',
 'linearGradient','radialGradient','stop','text','tspan']);
const common=new Set(['id','transform','fill','stroke','fill-opacity','stroke-opacity','opacity','stroke-width',
 'stroke-linecap','stroke-linejoin','stroke-miterlimit','stroke-dasharray','stroke-dashoffset','fill-rule',
 'display','visibility','color','vector-effect','font-family','font-size','font-weight','font-style',
 'text-anchor','dominant-baseline','letter-spacing','word-spacing']);
const specific:Readonly<Record<string,ReadonlySet<string>>>={
 svg:new Set(['xmlns','viewBox','width','height','x','y','preserveAspectRatio','version']),
 path:new Set(['d','pathLength']),rect:new Set(['x','y','width','height','rx','ry']),
 circle:new Set(['cx','cy','r']),ellipse:new Set(['cx','cy','rx','ry']),
 line:new Set(['x1','y1','x2','y2']),polyline:new Set(['points']),polygon:new Set(['points']),
 linearGradient:new Set(['x1','y1','x2','y2','gradientUnits','gradientTransform','spreadMethod']),
 radialGradient:new Set(['cx','cy','r','fx','fy','fr','gradientUnits','gradientTransform','spreadMethod']),
 stop:new Set(['offset','stop-color','stop-opacity']),text:new Set(['x','y','dx','dy','rotate','textLength','lengthAdjust']),
 tspan:new Set(['x','y','dx','dy','rotate','textLength','lengthAdjust']),
};
const paints=new Set(['fill','stroke','color','stop-color']);
const numericFields=new Set(['x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','fx','fy','fr','width','height',
 'dx','dy','rotate','textLength','pathLength','offset','stroke-width','stroke-dashoffset','stroke-miterlimit',
 'fill-opacity','stroke-opacity','stop-opacity','opacity','font-size','letter-spacing','word-spacing']);
function xmlCharacter(n:number):boolean{
 return n===9||n===10||n===13||(n>=32&&n<=0xd7ff)||(n>=0xe000&&n<=0xfffd)||(n>=0x10000&&n<=0x10ffff);
}
function decodeEntities(value:string):string{
 let result='',at=0;
 while(at<value.length){
  const next=value.indexOf('&',at);
  if(next<0){result+=value.slice(at);break;}
  result+=value.slice(at,next);
  const end=value.indexOf(';',next+1);
  if(end<0||end-next>16)invalid();
  const entity=value.slice(next+1,end);
  const predefined:Readonly<Record<string,string>>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  if(Object.hasOwn(predefined,entity))result+=predefined[entity];
  else{
   if(!/^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(entity))invalid();
   const n=entity.startsWith('#x')?Number.parseInt(entity.slice(2),16):Number(entity.slice(1));
   if(!xmlCharacter(n))invalid();
   result+=String.fromCodePoint(n);
  }
  at=end+1;
 }
 return result;
}
const idPattern=/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;
const numberPattern='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
const numericList=new RegExp('^'+numberPattern+'(?:%|px|pt|pc|mm|cm|in|em|ex)?(?:[ ,\\t\\r\\n]+'+numberPattern+'(?:%|px|pt|pc|mm|cm|in|em|ex)?)*$');
const finiteNumbers=new RegExp(numberPattern,'g');
function checkNumbers(value:string):void{
 for(const match of value.matchAll(finiteNumbers)){
  const n=Number(match[0]);
  if(!Number.isFinite(n)||Math.abs(n)>1000000)invalid();
 }
}
function checkAttribute(tag:string,key:string,value:string,ids:Map<string,string>,references:Set<string>):void{
 if(!common.has(key)&&!specific[tag]?.has(key))invalid();
 if(key==='xmlns'){if(tag!=='svg'||value!==SVG_NS)invalid();return;}
 if(key==='id'){
  if(!idPattern.test(value)||ids.has(value)||ids.size>=MAX_IDS)invalid();
  ids.set(value,tag);return;
 }
 if(paints.has(key)){
  const ref=/^url\(#([A-Za-z_][A-Za-z0-9_.-]{0,127})\)$/.exec(value);
  if(ref&&(key==='fill'||key==='stroke')){references.add(ref[1]);if(references.size>MAX_IDS)invalid();return;}
  if(!/^(?:#[0-9a-fA-F]{3,8}|[A-Za-z]+|(?:rgb|rgba|hsl|hsla)\([0-9.,%+\- \t]+\))$/.test(value))invalid();
  checkNumbers(value);return;
 }
 if(numericFields.has(key)||key==='viewBox'||key==='points'||key==='stroke-dasharray'){
  if(key==='stroke-dasharray'&&value==='none')return;
  if(!numericList.test(value))invalid();
  checkNumbers(value);return;
 }
 if(key==='d'){
  if(!/^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\- \t\r\n]+$/.test(value))invalid();
  checkNumbers(value);return;
 }
 if(key==='transform'||key==='gradientTransform'){
  if(!/^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9eE.,+\- \t\r\n]+\)[ ,\t\r\n]*)+$/.test(value))invalid();
  checkNumbers(value);return;
 }
 // Remaining presentation attributes are plain tokens, never CSS rules,
 // escaping, URI functions, or namespace-bearing attribute names.
 if(!/^[A-Za-z0-9_,. \t+\-]+$/.test(value)||value.length>256)invalid();
}
function inspectStaticMarkup(text:string,budget:BinaryWorkBudget):void{
 const stack:string[]=[],ids=new Map<string,string>(),references=new Set<string>();
 let at=0,nodes=0,root=false,closed=false;
 const declaration=/^<\?xml\s+version=(?:"1\.0"|'1\.0')(?:\s+encoding=(?:"UTF-8"|'UTF-8'|"utf-8"|'utf-8'))?(?:\s+standalone=(?:"(?:yes|no)"|'(?:yes|no)'))?\s*\?>/.exec(text);
 if(declaration)at=declaration[0].length;
 const space=()=>{const before=at;while(at<text.length&&/[ \t\r\n]/.test(text[at]))at++;return at>before;};
 const name=()=>{
  const start=at;
  while(at<text.length&&/[A-Za-z0-9_-]/.test(text[at]))at++;
  const value=text.slice(start,at);
  if(!/^[A-Za-z][A-Za-z0-9_-]*$/.test(value))invalid();
  return value;
 };
 while(at<text.length){
  if(text[at]!=='<'){
   const next=text.indexOf('<',at),end=next<0?text.length:next;
   const raw=text.slice(at,end),value=decodeEntities(raw);
   if(raw.includes(']]>')||(value.trim()&&!['text','tspan','title','desc'].includes(stack.at(-1)??'')))invalid();
   at=end;continue;
  }
  if(text.startsWith('<!--',at)){
   const end=text.indexOf('-->',at+4);
   if(end<0||text.slice(at+4,end).includes('--')||text[end-1]==='-')invalid();
   at=end+3;continue;
  }
  at++;
  if(text[at]==='/'){
   at++;const tag=name();space();
   if(text[at++]!=='>'||stack.pop()!==tag)invalid();
   if(!stack.length)closed=true;
   continue;
  }
  const tag=name();
  if(closed||!elements.has(tag)||++nodes>MAX_NODES||stack.length>=MAX_DEPTH)invalid();
  budget.charge('structuralRecords',1);
  const parent=stack.at(-1);
  if(!root){if(tag!=='svg'||parent!==undefined)invalid();root=true;}
  else if(!parent||tag==='svg'||(tag==='stop'&&!['linearGradient','radialGradient'].includes(parent))||
   (['linearGradient','radialGradient'].includes(parent)&&tag!=='stop'&&tag!=='title'&&tag!=='desc')||
   ['path','rect','circle','ellipse','line','polyline','polygon','stop','title','desc'].includes(parent))invalid();
  const seen=new Set<string>();
  let selfClosing=false;
  while(at<text.length){
   const separated=space();
   if(text[at]==='>'){at++;break;}
   if(text.startsWith('/>',at)){at+=2;selfClosing=true;break;}
   if(!separated||seen.size>=MAX_ATTRIBUTES)invalid();
   const key=name();
   if(seen.has(key))invalid();
   budget.charge('structuralRecords',1);
   seen.add(key);space();
   if(text[at++]!=='=')invalid();
   space();const quote=text[at++];
   if(quote!=='"'&&quote!=="'")invalid();
   const end=text.indexOf(quote,at);
   if(end<0)invalid();
   const raw=text.slice(at,end);
   if(raw.includes('<'))invalid();
   const value=decodeEntities(raw).replace(/[\t\r\n]/g,' ');
   // Gradients cannot themselves refer to a gradient through inheritance.
   if((tag==='linearGradient'||tag==='radialGradient'||tag==='stop')&&/^url\(/.test(value))invalid();
   checkAttribute(tag,key,value,ids,references);
   at=end+1;
  }
  if(tag==='svg'&&!seen.has('xmlns'))invalid();
  if(!selfClosing)stack.push(tag);
  else if(!stack.length)closed=true;
 }
 if(!root||!closed||stack.length)invalid();
 for(const id of references)if(!['linearGradient','radialGradient'].includes(ids.get(id)??''))invalid();
}
export function inspectStaticSvg(text:string,raw:Uint8Array,budget:BinaryWorkBudget):void{
 // TextDecoder strips an initial BOM; the client re-encodes sanitized
 // content and compares its digest, so check the original UTF-8 bytes too.
 if(raw.length>BINARY_WIRE_LIMITS.svg||new TextEncoder().encode(text).byteLength!==raw.byteLength||
  clientSanitizeSvgMarkup(text)!==text)invalid();
 for(const c of text)if(!xmlCharacter(c.codePointAt(0)!))invalid();
 inspectStaticMarkup(text,budget);
}
