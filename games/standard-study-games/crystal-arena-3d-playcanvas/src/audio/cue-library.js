// Original offline PCM cue bank. Nonessential audio is optional; graphics remain mandatory.
const RATE=16000,ENTRIES=[{"name":"pickup","offset":0,"length":2560},{"name":"deposit","offset":2560,"length":4000},{"name":"dash","offset":6560,"length":2720},{"name":"blink","offset":9280,"length":4320},{"name":"wave","offset":13600,"length":4800},{"name":"orb","offset":18400,"length":3040},{"name":"impact","offset":21440,"length":2240}],SIZE=47360;
export async function loadCueLibrary(signal){
 const path='assets/arena-cues.bin',api=window.StudyVerseAssets;let data;
 if(api){if(!api.has?.(path)||typeof api.readArrayBuffer!=='function')return null;const meta=api.getMetadata?.(path);if(meta&&meta.byteLength!==SIZE)return null;data=await api.readArrayBuffer(path,{signal,cache:false});}
 else if(!window.GameSDK?.module){const response=await fetch('./'+path,{signal,credentials:'same-origin'});if(!response.ok)return null;data=await response.arrayBuffer();}
 if(signal.aborted||!(data instanceof ArrayBuffer)||data.byteLength!==SIZE)return null;
 const d=new DataView(data);return {rate:RATE,entries:ENTRIES,data:d};
}
