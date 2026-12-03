// Local HTML entry compatibility for StudyVerse's static markup + ES module games.
// No source rewriting, network imports, inline scripts or changes to gameplay.
import type {GameModuleFile} from '../types/study';
export type HtmlEntry={body:string;scripts:string[];styles:string[]};
const attr=(tag:string,name:string)=>tag.match(new RegExp('\\s'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'))?.slice(1).find(v=>v!==undefined);
export function parseLocalHtmlEntry(path:string,files:GameModuleFile[]):HtmlEntry{
  const source=files.find(f=>f.path===path)?.content;
  if(source===undefined)throw new Error('HTML entry does not exist.');
  const bodyMatch=source.match(/<body(?:\s[^>]*)?>([\s\S]*?)<\/body\s*>/i);
  if(!bodyMatch)throw new Error('HTML entry must contain a body.');
  const resolve=(value:string|undefined,kind:'script'|'style')=>{
    if(!value||!/^\.?\/?[A-Za-z0-9_./-]+$/.test(value)||value.startsWith('/')||value.includes('//'))throw new Error('Only local relative '+kind+' files are supported.');
    const parts=path.split('/').slice(0,-1);
    for(const part of value.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)throw new Error('HTML reference escapes the project.');parts.pop();}else parts.push(part);}
    const target=parts.join('/');
    if(!(kind==='script'?/\.(js|jsx)$/i:/\.css$/i).test(target)||!files.some(f=>f.path===target))throw new Error('Missing local '+kind+' file: '+target);
    return target;
  };
  const scripts:string[]=[],styles:string[]=[];
  for(const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(attr(match[1],'type')?.toLowerCase()!=='module'||match[2].trim())throw new Error('HTML entries require local external module scripts, not inline scripts.');
    scripts.push(resolve(attr(match[1],'src'),'script'));
  }
  for(const match of source.matchAll(/<link\b([^>]*)>/gi)){
    if(attr(match[1],'rel')?.toLowerCase()==='stylesheet')styles.push(resolve(attr(match[1],'href'),'style'));
  }
  if(!scripts.length)throw new Error('HTML entry requires a local module script.');
  const body=bodyMatch[1].replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<link\b[^>]*>/gi,'');
  if(/<(?:script|iframe|object|embed|base|meta|link|style)\b|\son[a-z]+\s*=/i.test(body))throw new Error('Unsupported executable or embedded HTML markup.');
  return {body,scripts:[...new Set(scripts)],styles:[...new Set(styles)]};
}
export function findHtmlEntry(files:GameModuleFile[]):string|undefined{
  const candidates=files.filter(f=>/(?:^|\/)index\.html?$/i.test(f.path)).sort((a,b)=>a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path));
  return candidates.find(f=>{try{parseLocalHtmlEntry(f.path,files);return true;}catch{return false;}})?.path;
}
