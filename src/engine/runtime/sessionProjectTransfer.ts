import { encodeAssetBackupEntries, decodeAssetBackupEntries } from './assetBackupEntries';
import { prepareUniversalSessionDraft, UNIVERSAL_SESSION_DRAFT_BUDGET } from './assets/universalSessionDraft';
import type { PreparedCandidateAsset } from './assetPreflight';
import { parseEditableModuleJsonImport, type EditableModuleJsonExportPayload, type ParsedEditableModuleJson } from '../sharedIdeTransfers';
import type { GameIdePolicy } from '../gameIdePolicy';

export const MAX_SESSION_PROJECT_TRANSFER_BYTES=96*1024*1024;
const budget={...UNIVERSAL_SESSION_DRAFT_BUDGET,maxTotalBytes:64*1024*1024};
function assertSize(raw:string):void {
  if(raw.length>MAX_SESSION_PROJECT_TRANSFER_BYTES||new TextEncoder().encode(raw).byteLength>MAX_SESSION_PROJECT_TRANSFER_BYTES)throw Error('Project JSON exceeds the 96 MiB transfer limit.');
}
export async function encodeSessionProjectTransfer(payload:EditableModuleJsonExportPayload,assets:readonly PreparedCandidateAsset[]){
  if(payload.game_type!=='study_session'||payload.framework!=='vanilla'||!assets.length)throw Error('Choose an editable Vanilla Session asset project.');
  const paths=[...payload.files.map(f=>f.path),payload.entry_file];
  const entries=await encodeAssetBackupEntries(assets,paths,budget);
  // Legacy importers reject the top-level assets field rather than silently omitting binary data.
  const result={...payload,asset_format_version:1 as const,assets:entries};
  assertSize(JSON.stringify(result,null,2));
  return result;
}
export async function parseSessionProjectTransfer(raw:string,policy:GameIdePolicy):Promise<{ok:true;parsed:ParsedEditableModuleJson}|{ok:false;error:string}>{
  try{
    assertSize(raw);
    const value:unknown=JSON.parse(raw);
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid module JSON.');
    const data=value as Record<string,unknown>;
    if(!Object.hasOwn(data,'asset_format_version'))return parseEditableModuleJsonImport(raw,policy);
    if(data.asset_format_version!==1||data.game_type!=='study_session'||policy.id!=='study_session'||data.framework!=='vanilla'||!Array.isArray(data.assets)||!data.assets.length||Object.hasOwn(data,'binary_assets'))throw Error('Unsupported asset project transfer. Open Study Session Games and choose a compatible asset project.');
    const {assets,asset_format_version,...source}=data;
    const parsed=parseEditableModuleJsonImport(JSON.stringify(source),policy);
    if(!parsed.ok)return parsed;
    const paths=[...parsed.parsed.files.map(f=>f.path),parsed.parsed.entryFile];
    const decoded=await decodeAssetBackupEntries(assets,paths,budget);
    await prepareUniversalSessionDraft(decoded.map(a=>({path:a.descriptor.path,bytes:a.bytes})),paths);
    return {ok:true,parsed:{...parsed.parsed,assets:decoded}};
  }catch(error){return {ok:false,error:error instanceof Error?error.message:'Unable to read asset project.'};}
}
