import {useEffect,useState} from 'react';
import {GeneralModulePlayer} from '../games/GeneralModuleGames';
import {SessionLiveTestStage} from './SessionLiveTestStage';
import {AdventureLiveTest} from './AdventureLiveTest';
import {IndependentLiveTest} from './IndependentLiveTest';
import {CANONICAL_SEED_FIXTURE} from '../../data/seedStudySet';
import {sha256Blob} from '../../marketplace/preparedRuntime';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import {inspectPreparedArtifact} from '../../marketplace/runtimeValidation';
import type {PublicationDraft} from '../../marketplace/publicationDrafts';
import type {GameModuleRecord} from '../../types/study';

type Status='starting'|'ready'|'failed';
const EMPTY_SOURCE={framework:'vanilla' as const,sourceCode:''};

/** Preview the exact sealed runnable as input to the real imported-runtime
 * sandbox, not the editable project or a regenerated standalone document.
 * Sample sessions and preview saves never enter the account study ledger.
 */
export function PublicationLiveTest({draft,onStatus}:{draft:PublicationDraft;onStatus:(status:Status)=>void}){
 const [loaded,setLoaded]=useState<{html?:string;package?:OpenedRunnablePackage;module:GameModuleRecord}|null>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;const controller=new AbortController();setLoaded(null);setError('');onStatus('starting');
  void (async()=>{
   if(await sha256Blob(draft.prepared.bytes)!==draft.prepared.sha256||draft.prepared.byteLength!==draft.prepared.bytes.size)
    throw new Error('Prepared runtime integrity changed.');
   const artifact=await inspectPreparedArtifact(draft.prepared.bytes,draft.descriptor,draft.prepared.sha256,controller.signal);
   const {manifest}=artifact,html=artifact.kind==='html'?artifact.html:undefined;
   const preparedPackage=artifact.kind==='package'?artifact.package:undefined;
   const module:GameModuleRecord={id:'publication-preview',name:manifest.name,bundle_name:manifest.bundle_name,
    description:manifest.description,game_type:draft.descriptor.category,framework:'vanilla',
    supported_types:[...manifest.supported_types],installed:true,is_builtin:false,is_compiled_app:true,
    compiled_html:html,source_code:'',state_version:manifest.state_version,
    session_requirements:manifest.session_requirements,created_at:'',updated_at:''};
   if(active)setLoaded({html,package:preparedPackage,module});
  })().catch(e=>{if(active){setError(e instanceof Error?e.message:'Unable to prepare Live Test.');onStatus('failed');}});
  return()=>{active=false;controller.abort();};
 },[draft.generation,draft.prepared,draft.descriptor,onStatus]);
 if(error)return <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>;
 if(!loaded)return <p role="status" className="p-3 text-sm">Preparing exact runnable preview…</p>;
 const {html,module,package:preparedPackage}=loaded;
 if(module.game_type==='study_session')return <SessionLiveTestStage source={EMPTY_SOURCE} preparedHtml={html} preparedPackage={preparedPackage}
  supportedTypes={module.supported_types} moduleName={module.name} sessionRequirements={module.session_requirements}
  runRequest={0} expanded={false} minimized={false} stageSize={null} onPreviewStatus={onStatus}/>;
 if(module.game_type==='study_adventure')return <AdventureLiveTest source={EMPTY_SOURCE} preparedHtml={html} preparedPackage={preparedPackage}
  supportedTypes={module.supported_types} moduleName={module.name} stateVersion={module.state_version??1}
  initialConfig={{mode:'docked'}} onPreviewStatus={onStatus}/>;
 if(module.game_type==='independent')return <IndependentLiveTest source={EMPTY_SOURCE} preparedHtml={html} preparedPackage={preparedPackage}
  moduleName={module.name} stateVersion={module.state_version??1} initialConfig={{mode:'docked'}} onPreviewStatus={onStatus}/>;
 const item=CANONICAL_SEED_FIXTURE.items.find(x=>x.item_type===module.supported_types[0]);
 if(!item)return <p role="alert">No compatible sample item is available.</p>;
 return <GeneralModulePlayer item={item} itemKey={draft.prepared.sha256} module={module} mode="preview" preparedPackage={preparedPackage}
  onDiagnosticsChange={snapshot=>onStatus(snapshot.launchPhase==='active'?'ready':snapshot.launchPhase==='failed'?'failed':'starting')}/>;
}
