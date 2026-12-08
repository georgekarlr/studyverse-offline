import type {GameModuleRecord} from '../../types/study';
import {normalizeProjectFiles,projectUsesLocalThree,projectUsesLocalBabylon} from '../multiFileBundler';
import {assertSessionSourceFiles} from './sessionSourceValidation';
import {parseSessionRequirements} from './sessionCompatibility';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {encodeAssetBackupEntries} from './assetBackupEntries';
import type {PreparedCandidateAsset} from './assetPreflight';
import {inspectSessionAssetEntries,SESSION_ASSET_LIMITS} from './sessionAssetInspection.js';
import {decodeStaticPng} from './staticPngDecode.js';

type InspectedEntries=Awaited<ReturnType<typeof inspectSessionAssetEntries>>;
export interface PreparedSessionAssetCandidate {
 readonly moduleId:string;
 readonly sourceIdentity:string;
 readonly assetRevision:string|null;
 readonly renderer:'native'|'three'|'babylon';
 readonly entries:InspectedEntries;
}
const verified=new WeakSet<PreparedSessionAssetCandidate>();
function snapshot(module:GameModuleRecord){
 if(module.game_type!=='study_session'||module.is_builtin||module.id==='standard'||module.framework!=='vanilla'||module.is_compiled_app||module.compiled_html!==undefined||module.portable_package!==undefined)throw Error('Choose an editable Vanilla Session Game candidate.');
 const project=normalizeProjectFiles(module.framework,module.files,module.entry_file,module.source_code);
 const sourceCode=project.files.find(f=>f.path===project.entryFile)?.content??'';
 assertSessionSourceFiles(module.framework,project.files,project.entryFile,sourceCode);
 const types=validateSessionSupportedTypes(module.supported_types),requirements=parseSessionRequirements(module.session_requirements);
 const source={framework:module.framework,files:project.files,entryFile:project.entryFile,sourceCode};
 const three=projectUsesLocalThree(source),babylon=projectUsesLocalBabylon(source);
 if(three&&babylon)throw Error('Choose one local 3D engine.');
 const renderer=three?'three' as const:babylon?'babylon' as const:'native' as const;
 // Include exact source and canonical compatibility metadata, not a filename heuristic.
 return {paths:project.files.map(f=>f.path),renderer,identity:JSON.stringify([module.id,module.game_type,module.framework,project.entryFile,project.files,types,requirements,renderer])};
}
function checkRevision(revision:string|null){
 if(revision!==null&&(typeof revision!=='string'||!revision||revision.length>256||/[\u0000-\u001f\u007f]/u.test(revision)))throw Error('Invalid asset revision.');
}
/** Staged candidate only; does not persist, install or grant guest access. */
export async function prepareSessionAssetCandidate(module:GameModuleRecord,assets:readonly PreparedCandidateAsset[],assetRevision:string|null=null,decoder:typeof decodeStaticPng=decodeStaticPng):Promise<PreparedSessionAssetCandidate>{
 checkRevision(assetRevision);
 const source=snapshot(module),moduleId=module.id;
 const entries=await encodeAssetBackupEntries(assets,source.paths,SESSION_ASSET_LIMITS.assets);
 const inspected=await inspectSessionAssetEntries(entries,decoder);
 const candidate=Object.freeze({moduleId,sourceIdentity:source.identity,assetRevision,renderer:source.renderer,entries:inspected});
 verified.add(candidate);return candidate;
}
export function assertSessionAssetCandidate(module:GameModuleRecord,candidate:PreparedSessionAssetCandidate,assetRevision:string|null):void{
 checkRevision(assetRevision);
 const source=snapshot(module);
 if(!verified.has(candidate)||candidate.moduleId!==module.id||candidate.sourceIdentity!==source.identity||candidate.assetRevision!==assetRevision||candidate.renderer!==source.renderer)throw Error('Session asset candidate belongs to another project revision. Prepare it again.');
}
