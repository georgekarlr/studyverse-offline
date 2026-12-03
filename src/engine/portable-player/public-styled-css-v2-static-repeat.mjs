// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / scripts/game-review/public-styled-css-v2-static-repeat.mjs
/** Pure private local-only CSS v2 static Grid repeat count proof.
 * No creator CSS, variable identifier or literal count leaves the module.
 * No user JS is evaluated. Proof mutations affect only the parsed AST copy.
 * The caller's existing visual CSS/selector/network grammar remains required.
 */
import * as css from 'css-tree';

export const STATIC_GRID_REPEAT_CONTRACT=
 'studyverse.local-styled-css-v2-static-repeat.v1';
const MAX_TARGETS=256;
const MAX_DEFINITIONS=3000;
const MAX_WALK_NODES=10000;
const ALLOWED_VARIABLE=/^--[a-z][a-z0-9-]{0,63}$/i;
const ROOT_SELECTORS=new Set([':root','html','body','html body']);
const maxCount=n=>Math.min(10000,Math.max(0,n));

function literalCount(node){
 if(!node)return null;
 const value=node.type==='Raw'?String(node.value??''):
  css.generate(node);
 const raw=value.trim();
 if(!/^(?:0|[1-9]\d{0,3})$/.test(raw))return null;
 const num=Number(raw);
 return num>=1&&num<=64?num:-1;
}
function allSelectorsContainRoot(rule){
 if(rule?.prelude?.type!=='SelectorList')return false;
 let root=false;
 rule.prelude.children.forEach(sel=>{
  if(ROOT_SELECTORS.has(css.generate(sel).trim().toLowerCase()))
   root=true;
 });
 return root;
}
function getFirstArgument(fn){
 let child=null;
 fn.children?.forEach(n=>{if(child===null)child=n});
 return child;
}
function sourceRedactedSummary(targets,resolved,failures,defsChecked,overBudget){
 const reasons=Object.freeze([...failures.entries()]
  .sort(([a],[b])=>a.localeCompare(b))
  .map(([category,count])=>Object.freeze({
   category,count:maxCount(count)
  })));
 return Object.freeze({
  contract:STATIC_GRID_REPEAT_CONTRACT,
  status:overBudget?'static_repeat_review_budget_exceeded':
   failures.size?'static_repeat_unproven':
   targets?'static_repeat_proven':'no_variable_repeat',
  variable_repeat_occurrences:maxCount(targets),
  proven_occurrences:maxCount(resolved),
  unproven_occurrences:maxCount(targets-resolved),
  inspected_variable_definitions:maxCount(defsChecked),
  reason_categories:reasons,
  diagnostic_only:true,
  author_script_executed:false,
  browser_runtime_qualified:false,
  public_game_play_authorized:false
 });
}

/** Inert proof for exact var(--name) first repeat() argument.
 * When apply=true, and ONLY if every relevant occurrence passes,
 * replace only the in-memory parsed Function(var) first-child AST node
 * with a Number. Never mutate original source CSS or stream source out.
 */
export function proveStaticGridRepeatCounts(ast,{apply=false}={}){
 if(ast?.type!=='StyleSheet'||typeof apply!=='boolean')
  return sourceRedactedSummary(0,0,new Map([
   ['static_repeat_invalid_ast',1]
  ]),0,false);
 const definitions=new Map(),rootUnconditional=new Set();
 const requests=[],failures=new Map();
 let defsCount=0,walked=0,tooMany=false;
 const fail=code=>failures.set(code,(failures.get(code)??0)+1);
 try{
  // Capture every definition regardless of selector/media context. This
  // forbids a different value in ANY cascade path from being ignored.
  css.walk(ast,node=>{
   if(++walked>MAX_WALK_NODES){tooMany=true;return}
   if(node.type!=='Declaration'||typeof node.property!=='string'||
    !ALLOWED_VARIABLE.test(node.property))return;
   if(++defsCount>MAX_DEFINITIONS){tooMany=true;return}
   const key=node.property;
   let list=definitions.get(key);
   if(!list){list=[];definitions.set(key,list)}
   list.push(literalCount(node.value));
  });
  function findRootDefinitions(list,insideConditional=false){
   if(!list||tooMany)return;
   list.forEach(node=>{
    if(node.type==='Rule'){
     if(!insideConditional&&allSelectorsContainRoot(node)){
      node.block?.children?.forEach(decl=>{
       if(decl.type==='Declaration'&&
        ALLOWED_VARIABLE.test(String(decl.property??'')))
        rootUnconditional.add(String(decl.property));
      });
     }
    }else if(node.type==='Atrule'){
     findRootDefinitions(node.block?.children,true);
    }
   });
  }
  findRootDefinitions(ast.children);
  // Identify only the actual first argument of repeat; ignore inert CSS
  // comments/quoted text and leave numeric repeats to existing grammar.
  css.walk(ast,node=>{
   if(node.type!=='Declaration'||!node.value||
    node.value.type!=='Value'||tooMany)return;
   css.walk(node.value,part=>{
    if(part.type!=='Function'||String(part.name).toLowerCase()!=='repeat'||
     tooMany)return;
    const first=getFirstArgument(part);
    if(first?.type!=='Function'||String(first.name).toLowerCase()!=='var')
     return;
    if(requests.length>=MAX_TARGETS){tooMany=true;return}
    const v=css.generate(first);
    const match=/^var\(\s*(--[a-z][a-z0-9-]{0,63})\s*\)$/i.exec(v);
    requests.push({first,property:String(node.property),key:match?.[1]??null});
   });
  });
 }catch{
  return sourceRedactedSummary(requests.length,0,new Map([
   ['static_repeat_invalid_ast',1]
  ]),defsCount,true);
 }
 if(tooMany)return sourceRedactedSummary(requests.length,0,new Map([
  ['static_repeat_review_budget_exceeded',1]
 ]),defsCount,true);
 let resolved=0;
 const eligible=[];
 for(const request of requests){
  if(!['grid-template-columns','grid-template-rows'].includes(request.property)){
   fail('static_repeat_wrong_property');continue;
  }
  if(!request.key){fail('static_repeat_computed_or_fallback_count');continue}
  const definitionsForCount=definitions.get(request.key);
  if(!definitionsForCount?.length){
   fail('static_repeat_variable_undefined');continue;
  }
  if(!rootUnconditional.has(request.key)){
   fail('static_repeat_root_definition_missing');continue;
  }
  if(definitionsForCount.some(n=>n===null)){
   fail('static_repeat_definition_not_bounded_integer');continue;
  }
  if(definitionsForCount.some(n=>n===-1)){
   fail('static_repeat_out_of_range');continue;
  }
  const unique=new Set(definitionsForCount);
  if(unique.size!==1){
   fail('static_repeat_conflicting_definitions');continue;
  }
  const [literal]=unique;
  if(!(Number.isInteger(literal)&&literal>=1&&literal<=64)){
   fail('static_repeat_out_of_range');continue;
  }
  eligible.push({first:request.first,count:literal});
  resolved++;
 }
 // No partial AST modifications on failed proofs: fail the WHOLE stylesheet.
 if(apply&&failures.size===0){
  for(const {first,count} of eligible){
   first.type='Number';first.value=String(count);
   delete first.name;delete first.children;
  }
 }
 return sourceRedactedSummary(requests.length,resolved,failures,
  defsCount,false);
}
