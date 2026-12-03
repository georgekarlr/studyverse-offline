// Source: studyverse-hyperdrive-worker; shared bounded CSS compiler, SV-GAME-VAR-FALLBACK-PARITY-001
/** Opt-in PRIVATE LOCAL v2 CSS containment candidate. NOT a public player,
 * signer, source download, browser qualification or Game execution policy.
 * Every authored rule is parsed and rebuilt under #game-view; any unsupported
 * feature rejects the WHOLE source rather than silently dropping gameplay CSS.
 */
import * as css from 'css-tree';
import {proveStaticGridRepeatCounts} from './public-styled-css-v2-static-repeat.mjs';

export const LOCAL_STYLED_CSS_V2_CONTRACT=
 'studyverse.local-styled-game-css.v2';
const MAX_INPUT=262144,MAX_OUTPUT=65536,MAX_RULES=512,MAX_MEDIA=24;
const MAX_DECLARATIONS=2400,MAX_SELECTORS=768;
const MAX_SELECTOR_BYTES=192,MAX_VALUE_BYTES=768;
const enc=new TextEncoder();
const length=s=>enc.encode(s).length;
const ROOT='#game-view';
const LEADING='#game-view :where(*){}';
const CONTAIN='#game-view#game-view{isolation:isolate!important;contain:layout style paint!important;position:relative!important}';
const properties=new Set((
 'align-content align-items align-self animation animation-delay animation-direction '+
 'animation-duration animation-fill-mode animation-iteration-count animation-name '+
 'animation-play-state animation-timing-function background background-attachment '+
 'background-clip background-color background-image background-position background-repeat '+
 'background-size backdrop-filter border border-bottom border-bottom-color '+
 'border-bottom-left-radius border-bottom-right-radius border-bottom-style border-bottom-width '+
 'border-color border-left border-left-color border-left-style border-left-width '+
 'border-radius border-right border-right-color border-right-style border-right-width '+
 'border-style border-top border-top-color border-top-left-radius border-top-right-radius '+
 'border-top-style border-top-width border-width bottom box-shadow box-sizing clip clip-path '+
 'color color-scheme column-gap content cursor display fill filter flex flex-basis '+
 'flex-direction flex-grow flex-shrink flex-wrap font font-family font-size '+
 'font-style font-synthesis font-weight gap grid grid-area grid-auto-columns '+
 'grid-auto-flow grid-auto-rows grid-column grid-row grid-template-areas '+
 'grid-template-columns grid-template-rows height inset isolation justify-content '+
 'justify-items left letter-spacing line-height list-style margin margin-bottom '+
 'margin-inline margin-left margin-right margin-top max-height max-width min-height '+
 'min-width opacity outline outline-color outline-offset outline-style outline-width '+
 'overflow overflow-wrap overflow-x overflow-y overscroll-behavior padding '+
 'padding-bottom padding-inline padding-left padding-right padding-top place-items '+
 'pointer-events position right row-gap scroll-behavior scrollbar-color '+
 'text-align text-decoration text-overflow text-shadow text-transform top touch-action '+
 'transform transform-origin transition transition-delay transition-duration '+
 'transition-property transition-timing-function user-select vertical-align '+
 'white-space width will-change z-index -webkit-backdrop-filter -webkit-box-orient '+
 '-webkit-line-clamp -webkit-tap-highlight-color -webkit-user-select'
).split(' '));
const funcs=new Set((
 'rgb rgba hsl hsla hwb var calc min max minmax clamp linear-gradient radial-gradient '+
 'repeating-linear-gradient repeating-radial-gradient conic-gradient cubic-bezier '+
 'steps translate translate3d translatex translatey translatez rotate rotatez '+
 'scale scalex scaley scale3d matrix blur brightness contrast saturate '+
 'grayscale drop-shadow opacity env'
).split(' '));
/** One shared allowlist for the compiler and its private redacted
 * diagnostic. No caller can mutate or enumerate the internal Set.
 */
export function isSupportedLocalStyledCssV2Function(name){
 return typeof name==='string'&&
  /^[a-z][a-z0-9-]{0,63}$/i.test(name)&&funcs.has(name.toLowerCase());
}

/** A function is permitted only within the original safe visual CSS
 * property and a narrow standard grammar. This shares the exact decision
 * with the redacted private function diagnostic; no general wildcard
 * "repeat" or "rect" permission exists.
 */
/** Finite, source-redacted review of a CSS Grid repeat() grammar.
 * Never returns authored track tokens, numerical values or selector source.
 */
export function reviewLocalCssV2RepeatGrammar(node,property){
 if(node?.type!=='Function'||
  String(node.name??'').toLowerCase()!=='repeat')return 'not_repeat';
 if(!['grid-template-columns','grid-template-rows'].includes(property))
  return 'repeat_wrong_property';
 const syntax=css.generate(node);
 if(syntax.length>256)return 'repeat_function_budget';
 const auto=/^repeat\(\s*(auto-fit|auto-fill)\s*,/i.exec(syntax);
 if(auto)return 'repeat_automatic_tracks';
 const numeric=/^repeat\(\s*([0-9]{1,4})\s*,\s*([\s\S]{1,192})\s*\)$/i.exec(syntax);
 if(!numeric){
  const parens=/^repeat\(([\s\S]*)\)$/i.exec(syntax);
  if(!parens)return 'repeat_unparsed_call';
  const separator=parens[1].indexOf(',');
  if(separator<0)return 'repeat_no_track_separator';
  const countToken=parens[1].slice(0,separator).trim();
  if(/^[0-9]{1,4}$/.test(countToken))
   return 'repeat_track_pattern_over_budget';
  if(countToken.length===0)return 'repeat_empty_count';
  return 'repeat_nonliteral_track_count';
 }
 const count=Number(numeric[1]);
 if(count<1||count>64)return 'repeat_numeric_count_outside_budget';
 if(/[\\{};@<>]/.test(numeric[2]))return 'repeat_track_syntax_unsafe';
 return 'repeat_bounded_numeric';
}

/** A function is permitted only within the original safe visual CSS
 * property and a narrow standard grammar. This shares the exact decision
 * with the redacted private function diagnostic; no general wildcard
 * "repeat" or "rect" permission exists.
 */
export function isAllowedLocalStyledCssV2FunctionNode(node,property){
 if(node?.type!=='Function'||typeof property!=='string')return false;
 const name=String(node.name??'').toLowerCase();
 if(isSupportedLocalStyledCssV2Function(name))return true;
 const syntax=css.generate(node);
 if(name==='repeat')
  return reviewLocalCssV2RepeatGrammar(node,property)==='repeat_bounded_numeric';
 if(name==='rect'){
  if(property!=='clip'||syntax.length>160)return false;
  const m=/^rect\(([^()]{1,144})\)$/i.exec(syntax);
  if(!m)return false;
  const args=m[1].includes(',')?m[1].split(/\s*,\s*/):
   m[1].trim().split(/\s+/);
  const unit=/^(?:auto|-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:px|em|rem|%)?)$/i;
  return args.length===4&&args.every(v=>unit.test(v)&&v.length<=32);
 }
 return false;
}

const pseudos=new Set((
 'root hover active focus focus-visible focus-within disabled enabled checked '+
 'first-child last-child only-child nth-child nth-of-type first-of-type '+
 'last-of-type not before after'
).split(' '));
const pseudoElements=new Set(['before','after']);
const safeAttribute=/^\[(?:hidden|disabled|role|title|aria-[a-z-]{1,35}|data-[a-z0-9-]{1,35})(?:=(?:"[^"\\]{0,64}"|'[^'\\]{0,64}'|[a-z0-9_-]{1,64}))?\]$/i;
const validMedia=/^[a-z0-9:().\/%,+ \t-]+$/i;
const validSelectorChars=/^[a-z0-9_#.:,>%+*~ \t()[\]='" -]+$/i;
const dangerous=/(?:url\s*\(|image-set\s*\(|expression\s*\(|-moz-binding|@import\b|behavior\s*:|javascript\s*:|data\s*:)/i;
const invalidCode=(code,detail=null)=>{
 const error=new Error(code);
 if(detail!==null)error.valueRejection=detail;
 throw error;
};
// Same text gates as before, with finite classification only. No CSS source,
// arbitrary identifier, selector or token is included in a diagnostic.
function blockedValueText(value){
 if(!value)return 'empty';
 if(length(value)>MAX_VALUE_BYTES)return 'value_budget';
 if(dangerous.test(value))return 'remote_pattern';
 if(/[\\]/.test(value))return 'escape';
 if(/[{};@<>]/.test(value))return 'delimiter';
 return null;
}
function rejectValue(stage,category,property,parentFunction=null,textCategory=null){
 invalidCode('remote_or_raw_css_value',Object.freeze({
  stage,category,property:properties.has(property)?property:'custom_property',
  parent_function:parentFunction,
  text_category:textCategory
 }));
}
const safeReasons=new Set([
 'unsupported_selector','unsupported_rule_block','unsupported_css_ast',
 'unsupported_declaration','declaration_budget_exceeded','unsupported_property',
 'unsupported_value','remote_or_raw_css_value','unsupported_function',
 'fixed_overlay_forbidden','z_index_outside_local_budget',
 'unsupported_environment_function','rule_budget_exceeded',
 'selector_budget_exceeded','media_budget_exceeded',
 'unsupported_media_query','unsupported_at_rule'
]);
const rejected=(reason,detail=null)=>Object.freeze({
 contract:LOCAL_STYLED_CSS_V2_CONTRACT,status:'unsupported',reason,
 ...(detail!==null?{value_rejection:detail}:{}),
 scopedCss:null,probes:null,rule_count:0,media_rule_count:0,
 selector_count:0,declaration_count:0,custom_property_count:0,
 scoped_css_sha256_hex:null,scoped_css_size_bytes:0,
 isolated_runtime_qualified:false,public_game_play_authorized:false
});
function validateSelector(node){
 if(node?.type!=='Selector')invalidCode('unsupported_selector');
 const value=css.generate(node);
 if(!value||length(value)>MAX_SELECTOR_BYTES||!validSelectorChars.test(value)||
  /\\|:(?:has|is|where|host|host-context|visited|link|target|scope|global|slotted|part)\b/i.test(value)||
  /#game-view\b/i.test(value))invalidCode('unsupported_selector');
 css.walk(node,part=>{
  if(part.type==='PseudoClassSelector'&&!pseudos.has(String(part.name).toLowerCase()))
   invalidCode('unsupported_selector');
  if(part.type==='PseudoElementSelector'&&
   !pseudoElements.has(String(part.name).toLowerCase()))
   invalidCode('unsupported_selector');
  if(part.type==='AttributeSelector'&&!safeAttribute.test(css.generate(part)))
   invalidCode('unsupported_selector');
 });
 // Rebase document-level CSS roots into the isolated game subtree, and
 // scope every independent comma-separated selector, never the list as one.
 let scoped;
 if(/^(?:(?:html\s+body)|html|body|:root)(?=$|[\s>])/i.test(value)){
  scoped=value.replace(/^(?:(?:html\s+body)|html|body|:root)(?=$|[\s>])/i,ROOT);
 }else scoped=ROOT+' '+value;
 if(!scoped.startsWith(ROOT)||/\\/.test(scoped))invalidCode('unsupported_selector');
 return {original:value,scoped};
}
/** css-tree 3.1 deliberately represents a var() fallback as Raw with
 * parseCustomProperty=false. Normalize only a single finite layout literal;
 * do not trust Raw text, broaden the general grammar, or admit a new function.
 * The caller still walks the reconstructed AST and applies all existing
 * property/value/containment checks to the regenerated declaration. */
function normalizeLiteralVariableFallback(part,property){
 if(part?.type!=='Function'||String(part.name).toLowerCase()!=='var'||
  property==='position'||property==='z-index')return;
 const children=part.children?.toArray();
 if(!children||children.length!==3)return;
 const [name,separator,raw]=children;
 if(name.type!=='Identifier'||!/^--[a-z][a-z0-9-]{0,63}$/i.test(name.name)||
  separator.type!=='Operator'||separator.value!==','||raw.type!=='Raw'||
  typeof raw.value!=='string'||blockedValueText(raw.value))return;
 const literal=raw.value.trim();
 // The layout-specific tokens used by local Game safe-area and vehicle
 // positioning fallbacks. No strings, arbitrary identifiers, functions,
 // escaped values, URLs, delimiters or new CSS capabilities.
 if(!/^(?:auto|0|[+-]?(?:\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})(?:px|em|rem|ch|ex|vw|vh|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh|%))$/i.test(literal))return;
 let parsed,failed=false;
 try{
  parsed=css.parse(literal,{context:'value',parseValue:true,
   onParseError:()=>{failed=true}});
 }catch{return}
 if(failed||parsed?.type!=='Value')return;
 const tokens=parsed.children?.toArray();
 if(!tokens||tokens.length!==1||
  !['Identifier','Number','Dimension','Percentage'].includes(tokens[0].type))return;
 if(tokens[0].type==='Identifier'&&String(tokens[0].name).toLowerCase()!=='auto')return;
 if(blockedValueText(css.generate(parsed)))return;
 // Same Value node shape css-tree uses for parsed custom-property fallbacks.
 raw.type='Value';
 raw.children=parsed.children;
 delete raw.value;
}
function validateDeclaration(node){
 if(node?.type!=='Declaration'||typeof node.property!=='string'||
  (node.important!==null&&node.important!==undefined&&
   node.important!==false&&node.important!==true))
  invalidCode('unsupported_declaration');
 // Priority is safe only after ALL property/value/selector checks. The
 // trusted root's double-ID containment rule remains last and !important.
 const important=node.important===true;
 const property=node.property;
 const custom=/^--[a-z][a-z0-9-]{0,63}$/i.test(property);
 if(!custom&&!properties.has(property))invalidCode('unsupported_property');
 if(!custom&&property!==property.toLowerCase())invalidCode('unsupported_property');
 // css-tree intentionally leaves some custom property values as Raw.
 // Reparse only these values under the same strict AST/value policy instead of
 // accepting opaque Raw strings in the browser stylesheet.
 let valueNode=node.value;
 if(custom&&valueNode?.type==='Raw'){
  const original=String(valueNode.value??'');
  const blocked=blockedValueText(original);
  if(blocked)rejectValue('custom_property_raw_text',blocked,property);
  try{valueNode=css.parse(original,{context:'value',parseValue:true})}
  catch{invalidCode('unsupported_value')}
 }
 if(valueNode?.type!=='Value')invalidCode('unsupported_value');
 const parents=[];
 css.walk(valueNode,{
  enter(part){
   if(part.type==='Url'||part.type==='Raw'||part.type==='Atrule'){
    const parent=parents[parents.length-1]??null;
    const category=part.type==='Url'?'url_node':part.type==='Raw'?'raw_node':'at_rule_node';
    const textCategory=part.type==='Raw'?
     blockedValueText(String(part.value??''))??'no_text_gate_match':null;
    rejectValue('parsed_value_ast',category,property,parent,textCategory);
   }
   if(part.type==='Function'){
    normalizeLiteralVariableFallback(part,property);
    if(!isAllowedLocalStyledCssV2FunctionNode(part,property))
     invalidCode('unsupported_function');
    const name=String(part.name??'').toLowerCase();
    parents.push(name==='var'||name==='env'?name:'other_allowed_function');
   }
  },
  leave(part){if(part.type==='Function')parents.pop();}
 });
 const value=css.generate(valueNode);
 const blocked=blockedValueText(value);
 if(blocked)rejectValue('generated_value_text',blocked,property);
 if(property==='position'&&value.trim().toLowerCase()==='fixed')
  invalidCode('fixed_overlay_forbidden');
 if(property==='z-index'&&(!/^-?\d{1,2}$/.test(value.trim())||
  Math.abs(Number(value.trim()))>20))invalidCode('z_index_outside_local_budget');
 // CSS-only safe-area env() is allowed; no environment variables beyond
 // the four ordinary insets may be referenced by authored styles.
 if(/\benv\s*\(/i.test(value)&&
  !/env\(\s*safe-area-inset-(?:top|right|bottom|left)(?:\s*,[^()]{1,50})?\s*\)/i.test(value))
  invalidCode('unsupported_environment_function');
 return {property,value,custom,important};
}
function validateBlock(block,stats,probes){
 if(block?.type!=='Block')invalidCode('unsupported_rule_block');
 const decls=[];
 block.children?.forEach(node=>{
  // AST comments are inert and must not be mistaken for declarations.
  // Other node types (including nested at-rules) remain hard failures.
  if(node.type==='Comment')return;
  if(++stats.declarations>MAX_DECLARATIONS)
   invalidCode('declaration_budget_exceeded');
  const {property,value,custom,important}=validateDeclaration(node);
  if(custom)stats.custom++;
  decls.push(property+':'+value+(important?'!important':''));
 });
 if(!decls.length)invalidCode('unsupported_rule_block');
 return decls.join(';');
}
function processRule(node,stats,probes){
 if(++stats.rules>MAX_RULES)invalidCode('rule_budget_exceeded');
 if(node.prelude?.type!=='SelectorList')invalidCode('unsupported_selector');
 const sels=[];
 node.prelude.children.forEach(child=>{
  if(++stats.selectors>MAX_SELECTORS)invalidCode('selector_budget_exceeded');
  sels.push(validateSelector(child));
 });
 if(!sels.length)invalidCode('unsupported_selector');
 const values=validateBlock(node.block,stats,probes);
 const props=values.split(';').map(x=>x.slice(0,x.indexOf(':')));
 for(const sel of sels)for(const prop of props)
  if(probes.length<MAX_SELECTORS*12)probes.push(sel.original+'\t'+prop);
 return sels.map(x=>x.scoped).join(',')+'{'+values+'}';
}
function processNodes(list,stats,probes,insideMedia=false){
 if(!list)invalidCode('unsupported_css_ast');
 const out=[];
 list.forEach(node=>{
  if(node.type==='Comment')return;
  if(node.type==='Rule'){
   out.push(processRule(node,stats,probes));return;
  }
  if(node.type==='Atrule'&&!insideMedia&&String(node.name).toLowerCase()==='media'){
   if(++stats.media>MAX_MEDIA)invalidCode('media_budget_exceeded');
   const media=node.prelude?css.generate(node.prelude):'';
   if(!media||length(media)>256||!validMedia.test(media)||
    dangerous.test(media)||/\\/.test(media))
    invalidCode('unsupported_media_query');
   const rules=processNodes(node.block?.children,stats,probes,true);
   if(!rules.length)invalidCode('unsupported_media_query');
   out.push('@media '+media+'{'+rules.join('')+'}');return;
  }
  invalidCode('unsupported_at_rule');
 });
 return out;
}
export function scopeStyledGameCssV2Core(style,diagnoseValueRejection=false){
 // Parse first: comments and quoted text do not confer CSS network powers.
 // Every executable declaration / at-rule / selector is checked separately
 // below, including URL nodes, non-allowlisted functions and CSS escapes.
 if(typeof style!=='string'||!style.trim()||length(style)>MAX_INPUT)
  return rejected('outside_css_budget_or_remote_capability');
 let parseFailed=false,ast;
 try{
  ast=css.parse(style,{parseValue:true,parseRulePrelude:true,
   onParseError:()=>{parseFailed=true}});
 }catch{return rejected('css_parse_failed')}
 if(parseFailed||ast?.type!=='StyleSheet')return rejected('css_parse_failed');
 // Only a fully source-proven, unconditional and globally invariant 1..64
 // Grid count may replace the AST's var() count. No partial transformations.
 const staticRepeat=proveStaticGridRepeatCounts(ast,{apply:true});
 if(staticRepeat.status==='static_repeat_unproven'||
  staticRepeat.status==='static_repeat_review_budget_exceeded')
  return rejected('static_repeat_count_unproven');
 const stats={rules:0,media:0,selectors:0,declarations:0,custom:0};
 const probes=[];
 let rules;
 try{rules=processNodes(ast.children,stats,probes)}
 catch(e){return rejected(safeReasons.has(e?.message)?e.message:'unsupported_css_construct',
  diagnoseValueRejection&&e?.message==='remote_or_raw_css_value'?e.valueRejection??null:null)}
 if(!rules.length)return rejected('empty_css_after_validation');
 const scopedCss=LEADING+'\n'+rules.join('\n')+'\n'+CONTAIN;
 if(length(scopedCss)>MAX_OUTPUT)return rejected('scoped_css_budget_exceeded');
 return Object.freeze({
  contract:LOCAL_STYLED_CSS_V2_CONTRACT,
  status:'bounded_scoped_css_v2',reason:null,
  scopedCss,probes:Object.freeze(probes),
  rule_count:stats.rules,media_rule_count:stats.media,
  selector_count:stats.selectors,declaration_count:stats.declarations,
  custom_property_count:stats.custom,
  // Filled by the Node-only compatibility wrapper; retain the original
  // public operator result's property order and exact scalar contract.
  scoped_css_sha256_hex:null,
  scoped_css_size_bytes:length(scopedCss),
  isolated_runtime_qualified:false,public_game_play_authorized:false
 });
}
export function verifiedLocalCssProbeV2(profile,probe){
 if(profile?.status!=='bounded_scoped_css_v2'||!Array.isArray(profile.probes)||
  !probe||typeof probe!=='object'||Array.isArray(probe)||
  Object.keys(probe).sort().join(',')!=='expected,property,selector')
  return null;
 const {selector,property,expected}=probe;
 if(typeof selector!=='string'||!selector.trim()||
  length(selector)>MAX_SELECTOR_BYTES||/\\|[<>@;{}]/.test(selector)||
  typeof property!=='string'||!(properties.has(property)||
   /^--[a-z][a-z0-9-]{0,63}$/i.test(property))||
  typeof expected!=='string'||!expected.trim()||length(expected)>256||
  /[\u0000-\u001f\u007f]/.test(expected)||
  !profile.probes.includes(selector+'\t'+property))return null;
 return Object.freeze({selector,property,expected});
}
