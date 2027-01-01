import {reportGraphicsDiagnostic} from 'studyverse/sdk';
// Only allowlisted messages reach the player UI.
const MESSAGES=Object.freeze({
 item:'Crystal Boss Arena requires a valid supported study question.',
 count:'This question exceeds the supported arena capacity.',
 option:'This question contains an invalid or duplicate identity.',
 question_service:'StudyVerse could not provide the question. Reopen the study item.',
 arena_state:'The arena could not prepare the question layout.',
 device:'The arena needs WebGL 2 or WebGPU. Enable graphics acceleration and reopen the session.',
 context:'Graphics could not be restored. Reopen the session to resume.',
 asset_service:'The offline asset service is unavailable. Re-import and save the complete game.',
 asset_missing:'Required game assets are missing. Re-import and save the complete game.',
 asset_read:'StudyVerse could not deliver the offline graphics. Re-import and save the complete game.',
 mesh:'The offline 3D models are incomplete or invalid. Re-import the complete game.',
 ui:'The offline interface artwork is incomplete or invalid. Re-import the complete game.',
 material:'The offline material data is incomplete or invalid. Re-import the complete game.',
 controls:'The arena controls could not initialize. Re-import the complete game.',
 render:'The arena could not draw the scene. Reopen the study session.',
 cancelled:'Arena preparation was cancelled.',
 startup:'The arena could not initialize. Reopen the game.'
});
export class ArenaStartupError extends Error{
 constructor(code){super(MESSAGES[code]||MESSAGES.startup);this.name='ArenaStartupError';this.code=code;}
}
export function fail(code){throw new ArenaStartupError(code);}
// Keep raw exceptions, game paths and study data out of host diagnostics.
export function reportArenaFailure(error,stage){
 const reason=error instanceof ArenaStartupError?error.code:null;
 if(reason==='cancelled')return;
 let code='unknown_error';
 if(reason==='asset_missing')code='asset_missing';
 else if(reason==='asset_read'||reason==='asset_service')code='managed_asset_read_failed';
 else if(['mesh','material','ui'].includes(reason))code='asset_integrity';
 else if(stage==='render')code='runtime_interrupted';
 reportGraphicsDiagnostic({code,stage,severity:'error'});
}
export function safeArenaMessage(error,fallback='startup'){
 if(error instanceof ArenaStartupError){
  return MESSAGES[error.code]||MESSAGES.startup;
 }
 return MESSAGES[fallback]||MESSAGES.startup;
}
