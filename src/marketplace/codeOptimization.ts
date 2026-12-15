import {minify_sync} from 'terser';
import {parse,generate,walk} from 'css-tree';
import type {RunnableCodeOptimizer} from '../engine/runtime/runnableCodeOptimizer';

const encoder=new TextEncoder();
const PER_ENTRY=512*1024,PER_PREPARATION=2*1024*1024;
const WRAPPER='function __sv_format_factory(module,exports,__require){';
const sourceDirective=/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*source(?:Mapping)?URL\s*=/i;
function bytes(text:string){return encoder.encode(text).byteLength;}
function smaller(original:string,candidate:string){return bytes(candidate)<bytes(original)?candidate:original;}

/** Parser/printer only. No compression transforms, mangling, property
 * renaming, dead-code elimination, transpilation or source maps. Not an
 * equivalence proof (e.g. function source reflection can observe formatting).
 * Preserve unchanged code on unsupported syntax, larger output or limits.
 * The exact resulting artifact must pass existing validation and Live Test.
 */
export function createMarketplaceCodeOptimizer():RunnableCodeOptimizer{
 let remaining=PER_PREPARATION;
 function eligible(text:string):boolean{
  const n=bytes(text);
  if(n>PER_ENTRY||n>remaining||sourceDirective.test(text))return false;
  remaining-=n;return true;
 }
 return {
  javascript(body){
   if(!eligible(body))return body;
   try{
    const result=minify_sync(WRAPPER+body+'}',{
     compress:false,mangle:false,keep_fnames:true,keep_classnames:true,sourceMap:false,
     ecma:2022,format:{comments:'some',inline_script:true,keep_numbers:true,keep_quoted_props:true,semicolons:true},
    });
    const text=result.code;
    // Require the exact wrapper boundary; never splice arbitrary printer output.
    if(typeof text!=='string'||!text.startsWith(WRAPPER)||!text.endsWith('}'))return body;
    const candidate=text.slice(WRAPPER.length,-1);
    if(/<\/script/i.test(candidate)||sourceDirective.test(candidate))return body;
    return smaller(body,candidate);
   }catch{return body;}
  },
  css(stylesheet){
   if(!eligible(stylesheet)||/\/\*!|@license|@preserve/i.test(stylesheet))return stylesheet;
   try{
    const ast=parse(stylesheet,{context:'stylesheet',parseCustomProperty:false});
    let unsafe=false;
    walk(ast,node=>{
     // Custom properties and unknown/raw syntax can depend on token whitespace.
     // Keep these sheets byte-identical instead of guessing.
     if(node.type==='Raw'||(node.type==='Declaration'&&node.property.startsWith('--')))unsafe=true;
    });
    if(unsafe)return stylesheet;
    const candidate=generate(ast);
    if(/<\/style/i.test(candidate)||sourceDirective.test(candidate))return stylesheet;
    // Require stable parser/printer output on a second parse.
    if(generate(parse(candidate,{context:'stylesheet',parseCustomProperty:false}))!==candidate)return stylesheet;
    return smaller(stylesheet,candidate);
   }catch{return stylesheet;}
  },
 };
}
