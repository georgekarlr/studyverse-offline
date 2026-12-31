// Common safe startup contract; each independently imported game owns its copy.
import * as runtimeSdk from 'studyverse/sdk';
export function failAt(code,stage,message){const error=new Error(message);error.startup={code,stage,message};return error;}
export function describe(error,stage){
 if(error?.startup)return error.startup;
 const kind=['TypeError','ReferenceError','SyntaxError','RangeError'].includes(error?.name)?error.name:'Error';
 const messages={decode:'Offline graphics could not be loaded or validated.',init:'Graphics initialization failed.',compile:'Graphics shader setup failed.',upload:'Graphics resource setup failed.',render:'The game could not draw the scene.',startup:'The game interface could not initialize.',question:'The study item could not be loaded.'};
 return {code:'unknown_error',stage:['decode','init','compile','upload','render'].includes(stage)?stage:'init',message:(messages[stage]||messages.startup)+' ('+kind+'). Return to Study Standard or retry.'};
}
export function reportFailure(error,stage,rendererSupport){
 const failure=describe(error,stage);
 runtimeSdk.reportGraphicsDiagnostic({code:failure.code,stage:failure.stage,severity:'error',...(rendererSupport?{rendererSupport}:{}),safeNote:failure.message});
 console.error(failure.message);
 return failure.message;
}
export function showStartupFailure(root,message){
 if(!root)return;
 const notice=root.querySelector('[data-startup-notice]');
 if(notice){notice.hidden=false;notice.textContent=message;notice.setAttribute('role','alert');}
 root.classList.remove('graphics-ready');root.classList.add('graphics-unavailable');
 root.querySelectorAll('.game-controls button,.cc-controls button').forEach(button=>button.disabled=true);
}
