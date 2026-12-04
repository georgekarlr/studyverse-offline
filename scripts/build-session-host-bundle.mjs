import {build} from 'esbuild';
export const SESSION_HOST_ASSET_PATH='assets/studyverse-session-host-v1.js';
export async function buildLocalSessionHostBundle(){
  const result=await build({entryPoints:['src/engine/runtime/sessionStandaloneHost.ts'],bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseSessionStandalone',target:'es2022',minify:true,write:false,legalComments:'inline',supported:{'inline-script':false},banner:{js:'/* StudyVerse trusted session host v1 */'}});
  const code=result.outputFiles[0].text;
  const bytes=Buffer.byteLength(code,'utf8');
  if(!bytes||bytes>1536*1024||/<\/script/i.test(code)||/<!--STUDYVERSE_/.test(code))throw Error('Unsafe or oversized session host bundle.');
  return code;
}
