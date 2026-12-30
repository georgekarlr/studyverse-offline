import {build} from 'esbuild';
import {SESSION_PROTOCOL_VERSION} from '../src/engine/runtime/sessionProtocol.js';
export {SESSION_HOST_ASSET_PATH} from '../src/engine/runtime/sessionProtocol.js';
export async function buildLocalSessionHostBundle(){
  const result=await build({entryPoints:['src/engine/runtime/sessionStandaloneHost.ts'],bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseSessionStandalone',target:'es2022',minify:true,write:false,metafile:true,legalComments:'inline',supported:{'inline-script':false},banner:{js:'/* StudyVerse trusted session host v'+SESSION_PROTOCOL_VERSION+' */'}});
  const code=result.outputFiles[0].text;
  const bytes=Buffer.byteLength(code,'utf8');
  const inputs=Object.keys(result.metafile.inputs);
  if(inputs.some(p=>/(?:gameRegistry|frameworkCompiler|multiFileBundler|reactSandboxRuntime|sqliteDatabase|repository|sessionSandboxDocument)\.[cm]?[jt]sx?$/.test(p)))throw Error('Standalone host unexpectedly includes application/editor dependencies.');
  if(!bytes||bytes>1536*1024)throw Error('Session host bundle size outside limit: '+bytes+' bytes.');
  if(/<\/script/i.test(code))throw Error('Session host bundle contains a raw script closing delimiter.');
  if(/<!--STUDYVERSE_/.test(code))throw Error('Session host bundle contains a reserved HTML marker.');
  console.log('Trusted standalone session host: '+bytes+' bytes; '+inputs.length+' inputs.');
  return code;
}
