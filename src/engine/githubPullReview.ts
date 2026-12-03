import type {GameModuleFile} from '../types/study';
export type PullChangeKind='added'|'changed'|'removed'|'unchanged';
export interface PullChange {path:string;kind:PullChangeKind}
export function reviewGithubPull(local:readonly GameModuleFile[],incoming:readonly GameModuleFile[]):PullChange[]{
 const before=new Map(local.map(f=>[f.path,f.content]));
 const after=new Map(incoming.map(f=>[f.path,f.content]));
 return Array.from(new Set([...before.keys(),...after.keys()])).sort().map(path=>({
  path,kind:!before.has(path)?'added':!after.has(path)?'removed':before.get(path)===after.get(path)?'unchanged':'changed'
 }));
}
