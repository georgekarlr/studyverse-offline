import { parseRunnableAppHtml } from '../engine/runnableAppBuilder';
import { parseSessionRunnableApp, verifyParsedSessionRunnableAssets } from '../engine/runtime/sessionRunnableImport';
import { parseAdventureRunnableApp } from '../engine/runtime/adventureRunnableImport';
import { parseIndependentRunnableApp } from '../engine/runtime/independentRunnableImport';
import type { GameIntegrationType } from '../engine/gameIntegrationTypes';
import type { StudyItemType } from '../types/study';
import { MARKETPLACE_MAX_HTML_BYTES } from './api';

export interface RunnableDescriptor {
 readonly category: GameIntegrationType;
 readonly framework: 'vanilla';
 readonly supportedTypes: readonly StudyItemType[];
}

/** Reuse the actual existing category parsers and Session asset decoder.
 * Never mount the submitted standalone host during import or validation.
 */
export async function inspectManagedRunnable(bytes: Blob, expected: RunnableDescriptor): Promise<{html:string;descriptor:RunnableDescriptor}> {
 if (bytes.size < 1 || bytes.size > MARKETPLACE_MAX_HTML_BYTES) throw new Error('Unsupported runnable size.');
 const html = new TextDecoder('utf-8',{fatal:true}).decode(await bytes.arrayBuffer());
 let manifest: {framework:'vanilla';supported_types:StudyItemType[]};
 switch (expected.category) {
  case 'standard_study': {
   const parsed=parseRunnableAppHtml(html);
   if (!parsed.ok) throw new Error('Invalid Standard Study runnable.');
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
 return {html,descriptor:{category:expected.category,framework:manifest.framework,supportedTypes:[...manifest.supported_types]}};
}
