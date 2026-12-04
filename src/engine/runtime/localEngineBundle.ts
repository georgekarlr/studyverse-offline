// Host-only capability; neither the host nor a legacy game evaluates the engine.
export interface LocalEngineBundle<V extends string>{readonly version:V;readonly script:string}
interface EngineConfig<V extends string>{version:V;path:string;globalName:string;moduleId:string;label:string}
const MAX_BUNDLE_BYTES=1536*1024;
export function createLocalEngineCapability<V extends string>(config:EngineConfig<V>){
  const verified=new WeakSet<LocalEngineBundle<V>>();
  let pending:Promise<LocalEngineBundle<V>>|undefined;
  async function read():Promise<LocalEngineBundle<V>>{
    const response=await fetch(config.path,{credentials:'same-origin',redirect:'error'});
    if(!response.ok)throw Error('Local '+config.label+' engine is unavailable.');
    const reader=response.body?.getReader();
    if(!reader)throw Error('Local '+config.label+' engine could not be read.');
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let length=0,script='';
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        length+=value.byteLength;
        if(length>MAX_BUNDLE_BYTES)throw Error('Local '+config.label+' engine exceeds the bundle limit.');
        script+=decoder.decode(value,{stream:true});
      }
      script+=decoder.decode();
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(!script.startsWith('/*')||!script.includes(config.globalName)||/<\/script/i.test(script)||/<!--STUDYVERSE_/.test(script))throw Error('Invalid local '+config.label+' engine.');
    const bundle=Object.freeze({version:config.version,script});verified.add(bundle);return bundle;
  }
  function load(){if(!pending)pending=read().catch(error=>{pending=undefined;throw error;});return pending;}
  function scriptFor(bundle:LocalEngineBundle<V>){
    if(!verified.has(bundle)||bundle.version!==config.version)throw Error('Prepare the local '+config.label+' engine before compiling.');
    return bundle.script;
  }
  function factory(bundle:LocalEngineBundle<V>){
    return JSON.stringify(config.moduleId)+':function(module){\n'+scriptFor(bundle)+'\nmodule.exports=Object.freeze('+config.globalName+');\n}';
  }
  return {load,factory,scriptFor};
}
