import {lazy,Suspense,useState} from 'react';
import type {GameModuleRecord} from '../../types/study';
import type {GameIntegrationType} from '../../engine/gameIntegrationTypes';
import {sameProjectSaveToken,type ProjectAssetSaveToken,type StudyRepository} from '../../persistence/repository';
import {marketplaceUiEnabled} from '../../marketplace/releasePolicy';
import {isReservedMarketplaceModuleId} from '../../marketplace/managedLifecycle';

const PublicationDialog=lazy(()=>import('./PublicationDialog').then(m=>({default:m.PublicationDialog})));
type Props={repo:StudyRepository;owner:string;category:GameIntegrationType;projectId?:string;
 expected:ProjectAssetSaveToken|null;disabled:boolean;onPublished?:()=>void};

/** Shared editor entry point. Only an unchanged saved editable project may
 * be prepared; no implicit save, no publishing unsaved buffers or imported games. */
export function EditorPublicationAction({repo,owner,category,projectId,expected,disabled,onPublished}:Props){
 const [selected,setSelected]=useState<GameModuleRecord|null>(null);
 const [error,setError]=useState('');
 if(!marketplaceUiEnabled())return null;
 const unavailable=disabled||!projectId||!expected||expected.moduleId!==projectId;
 function open(){
  setError('');
  try{
   if(unavailable||!projectId||!expected)throw new Error('Save the project before preparing a publication.');
   const module=repo.listGameModules({integrationType:category}).find(m=>m.id===projectId);
   if(!module||module.is_builtin||module.is_compiled_app||module.portable_package||module.framework!=='vanilla'||isReservedMarketplaceModuleId(module.id))
    throw new Error('Choose a saved editable Vanilla game.');
   if(!sameProjectSaveToken(repo.verifyDisplayedModuleToken(module),expected))
    throw new Error('The saved project changed. Reopen it before preparing a publication.');
   setSelected(module);
  }catch(e){setError(e instanceof Error?e.message:'Unable to open publication preparation.');}
 }
 return <>
  <button type="button" className="holo-btn-primary rounded-xl px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
   disabled={unavailable} title={unavailable?'Save all project changes first':'Prepare and Live Test a saved runnable'} onClick={open}>Submit to Marketplace</button>
  {error&&<span role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</span>}
  {selected&&<Suspense fallback={<p role="status" className="text-xs">Opening publication workspace…</p>}>
   <PublicationDialog key={owner+':'+selected.id} owner={owner} repo={repo} module={selected}
    onClose={()=>setSelected(null)} onPublished={onPublished}/>
  </Suspense>}
 </>;
}
