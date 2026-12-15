import type {RuntimeFingerprint} from './domain';
import {sha256Blob} from './preparedRuntime';
import {isSupportedRuntime,preparedRuntimeFormat} from './runtimeLimits';
import {openRunnablePackage,openPreparedRunnablePackage,RUNNABLE_PACKAGE_MAGIC,type OpenedRunnablePackage} from './runnablePackage';
import { parseRunnableAppHtml } from '../engine/runnableAppBuilder';
import { validateRunnableTextureApp } from '../engine/runnableTextureApp';
import { parseSessionRunnableApp, verifyParsedSessionRunnableAssets } from '../engine/runtime/sessionRunnableImport';
import { parseAdventureRunnableApp } from '../engine/runtime/adventureRunnableImport';
import { parseIndependentRunnableApp } from '../engine/runtime/independentRunnableImport';
import type { GameIntegrationType } from '../engine/gameIntegrationTypes';
import type { StudyItemType, SessionRequirements } from '../types/study';
import { MARKETPLACE_MAX_HTML_BYTES } from './api';

export interface RunnableDescriptor {
 readonly category: GameIntegrationType;
 readonly framework: 'vanilla';
 readonly supportedTypes: readonly StudyItemType[];
}

export interface RunnableManifestMetadata {
 readonly name:string;
 readonly bundle_name:string|null;
 readonly description:string;
 readonly framework:'vanilla';
 readonly supported_types:readonly StudyItemType[];
 readonly state_version?:number;
 readonly session_requirements?:SessionRequirements;
}

/** Reuse the actual existing category parsers and Session asset decoder.
 * Never mount the submitted standalone host during import or validation.
 */
export async function inspectManagedRunnable(bytes: Blob, expected: RunnableDescriptor): Promise<{html:string;descriptor:RunnableDescriptor;manifest:RunnableManifestMetadata}> {
 if (bytes.size < 1 || bytes.size > MARKETPLACE_MAX_HTML_BYTES) throw new Error('Unsupported runnable size.');
 const html = new TextDecoder('utf-8',{fatal:true}).decode(await bytes.arrayBuffer());
 let manifest: RunnableManifestMetadata;
 switch (expected.category) {
  case 'standard_study': {
   const parsed=parseRunnableAppHtml(html);
   if (!parsed.ok) throw new Error('Invalid Standard Study runnable.');
   await validateRunnableTextureApp(html);
   manifest=parsed.manifest;break;
  }
  case 'study_session': {
   const parsed=parseSessionRunnableApp(html);
   if(parsed.assets?.length)await verifyParsedSessionRunnableAssets(parsed.assets);
   manifest=parsed.manifest;break;
  }
  case 'study_adventure': manifest=parseAdventureRunnableApp(html).manifest;break;
  case 'independent': manifest=parseIndependentRunnableApp(html).manifest;break;
  default: throw new Error('Unsupported game category.');
 }
 if(manifest.framework!==expected.framework || [...manifest.supported_types].sort().join(',')!==[...expected.supportedTypes].sort().join(','))
  throw new Error('Runnable does not match its marketplace metadata.');
 return {html,manifest,descriptor:{category:expected.category,framework:manifest.framework,supportedTypes:[...manifest.supported_types]}};
}

/** Package-aware inspection is deliberately separate from the existing
 * HTML-only upload/installation validator until the backend format contract
 * and protected storage limits are ready. No magic sniffing bypass of HTML limits. */
export type InspectedPreparedArtifact=
 |{kind:'html';html:string;manifest:RunnableManifestMetadata;descriptor:RunnableDescriptor}
 |{kind:'package';package:OpenedRunnablePackage;manifest:RunnableManifestMetadata;descriptor:RunnableDescriptor};
export async function inspectPreparedArtifact(bytes:Blob,expected:RunnableDescriptor,revision:string,signal?:AbortSignal,reusePrepared=true):Promise<InspectedPreparedArtifact>{
 const prefix=new TextDecoder().decode(await bytes.slice(0,8).arrayBuffer());
 if(prefix!==RUNNABLE_PACKAGE_MAGIC)return {kind:'html',...await inspectManagedRunnable(bytes,expected)};
 const p=await (reusePrepared?openPreparedRunnablePackage:openRunnablePackage)(bytes,revision,signal),m=p.metadata;
 if(m.category!==expected.category||m.framework!==expected.framework||
  [...m.supportedTypes].sort().join(',')!==[...expected.supportedTypes].sort().join(','))
  throw new Error('Runnable package does not match its marketplace metadata.');
 const manifest:RunnableManifestMetadata={name:m.name,bundle_name:m.bundleName,description:m.description,framework:m.framework,
  supported_types:m.supportedTypes,state_version:m.stateVersion,...(m.sessionRequirements?{session_requirements:m.sessionRequirements}:{})};
 return {kind:'package',package:p,manifest,descriptor:{category:m.category,framework:m.framework,supportedTypes:m.supportedTypes}};
}

/** Both the wire ceiling and the actual byte format are gated. Small binary
 * packages cannot masquerade as HTML to bypass the release boundary.
 * Verify the entire immutable Blob on every inspection, including playback:
 * package-internal hashes alone cannot authenticate the outer header. */
export async function inspectInstallableRuntime(bytes:Blob,expected:RunnableDescriptor,runtime:RuntimeFingerprint,signal?:AbortSignal):Promise<InspectedPreparedArtifact>{
 if(!isSupportedRuntime(runtime)||bytes.size!==runtime.byteLength||await preparedRuntimeFormat(bytes)!==(runtime.format??'html-v1'))
  throw new Error('The runtime format or size does not match the authorized fingerprint.');
 if(await sha256Blob(bytes,signal)!==runtime.sha256)
  throw new Error('The runtime integrity does not match the authorized fingerprint.');
 if((runtime.format??'html-v1')==='html-v1')return {kind:'html',...await inspectManagedRunnable(bytes,expected)};
 return inspectPreparedArtifact(bytes,expected,runtime.sha256,signal,false);
}
