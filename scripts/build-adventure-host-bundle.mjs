import {build} from 'esbuild';
export const ADVENTURE_HOST_ASSET_PATH='assets/studyverse-adventure-host-v1.js';
export async function buildLocalAdventureHostBundle(){
  const result=await build({entryPoints:['src/engine/runtime/adventureStandaloneHost.ts'],bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseAdventureStandalone',target:'es2022',minify:true,write:false,metafile:true,legalComments:'inline',supported:{'inline-script':false},banner:{js:'/* StudyVerse trusted Adventure host v1 */'}});
  const code=result.outputFiles[0].text,bytes=Buffer.byteLength(code,'utf8');
  if(Object.keys(result.metafile.inputs).some(p=>/(?:gameRegistry|frameworkCompiler|multiFileBundler|reactSandboxRuntime|sqliteDatabase|repository|adventureSandboxDocument)\.[cm]?[jt]sx?$/.test(p)))throw Error('Standalone Adventure host unexpectedly includes application/editor dependencies.');
  if(!bytes||bytes>1536*1024||/<\/script/i.test(code)||/<!--STUDYVERSE_/.test(code))throw Error('Invalid standalone Adventure host bundle.');
  console.log('Trusted standalone Adventure host: '+bytes+' bytes.');
  return code;
}
