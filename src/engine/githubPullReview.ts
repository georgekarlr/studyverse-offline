import type {GameModuleFile} from '../types/study';
export type PullChangeKind='added'|'changed'|'removed'|'unchanged';
export interface PullChange {path:string;kind:PullChangeKind;resource?:boolean}
export interface PullAssetDigest {path:string;sha256:string}

export function reviewGithubPull(local:readonly GameModuleFile[],incoming:readonly GameModuleFile[]):PullChange[]{
  const before=new Map(local.map(f=>[f.path,f.content]));
  const after=new Map(incoming.map(f=>[f.path,f.content]));
  return Array.from(new Set([...before.keys(),...after.keys()])).sort().map(path=>({
    path,kind:!before.has(path)?'added':!after.has(path)?'removed':before.get(path)===after.get(path)?'unchanged':'changed'
  }));
}

async function sha256BytesHex(bytes:Uint8Array):Promise<string>{
  const copy=new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest=await crypto.subtle.digest('SHA-256',copy.buffer);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function reviewGithubPullEntries(params:{
  localFiles:readonly GameModuleFile[];
  incomingFiles:readonly GameModuleFile[];
  localAssets?:readonly PullAssetDigest[];
  incomingAssets?:ReadonlyArray<{path:string;bytes:Uint8Array}>;
}):Promise<PullChange[]>{
  const fileChanges=reviewGithubPull(params.localFiles,params.incomingFiles);
  const localAssets=params.localAssets??[];
  const incomingAssets=params.incomingAssets??[];
  if(!localAssets.length&&!incomingAssets.length)return fileChanges;
  const beforeAssets=new Map(localAssets.map(a=>[a.path,a.sha256]));
  const afterAssets=new Map<string,string>();
  for(const asset of incomingAssets){
    afterAssets.set(asset.path,await sha256BytesHex(asset.bytes));
  }
  const assetChanges:PullChange[]=Array.from(new Set([...beforeAssets.keys(),...afterAssets.keys()]))
    .sort()
    .map(path=>({
      path,
      kind:!beforeAssets.has(path)?'added':!afterAssets.has(path)?'removed':beforeAssets.get(path)===afterAssets.get(path)?'unchanged':'changed',
      resource:true,
    }));
  return [...fileChanges,...assetChanges].sort((a,b)=>a.path.localeCompare(b.path));
}
