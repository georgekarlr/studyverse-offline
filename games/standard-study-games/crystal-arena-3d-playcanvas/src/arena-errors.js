const MESSAGES=Object.freeze({
 item:'Crystal Arena requires a valid Multiple Select item.',
 count:'Crystal Arena requires between 2 and 100 answer options.',
 option:'The Multiple Select item contains an invalid or duplicate answer option.',
 question_service:'StudyVerse could not provide the question. Reopen the study item.',
 arena_state:'The arena could not prepare the question layout.',
 webgl:'This game needs WebGL 2 or WebGPU.',
 context:'Graphics were interrupted while preparing the arena.',
 asset_service:'The offline asset service is unavailable. Re-import and save the complete game.',
 asset_missing:'Required offline graphics are missing. Re-import and save the complete game.',
 asset_read:'StudyVerse could not deliver the offline graphics. Re-import and save the complete game.',
 mesh:'The offline 3D models are incomplete or invalid. Re-import the complete game.',
 ui:'The offline interface artwork is incomplete or invalid. Re-import the complete game.',
 material:'The offline material data is incomplete or invalid. Re-import the complete game.',
 controls:'The arena controls could not initialize. Re-import the complete game.',
 render:'PlayCanvas could not draw the arena. Check graphics acceleration.',
 cancelled:'Arena preparation was cancelled.',
 startup:'The arena could not initialize. Reopen the game.'
});
export class ArenaStartupError extends Error{
 constructor(code,detail=null){super(MESSAGES[code]||MESSAGES.startup);this.name='ArenaStartupError';this.code=code;this.detail=detail;}
}
export function fail(code){throw new ArenaStartupError(code);}
export function safeArenaMessage(error,fallback='startup'){
 if(error instanceof ArenaStartupError){
  return MESSAGES[error.code]||MESSAGES.startup;
 }
 return MESSAGES[fallback]||MESSAGES.startup;
}
