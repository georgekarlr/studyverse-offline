import {Sound,SoundInstance} from 'playcanvas';
import {loadCueLibrary} from './cue-library.js';

// Keep the packed mono bank. PlayCanvas owns the context and all playback.
export function createArenaAudio(signal,application){
  let manager,bank,enabled=true,volume=.55,paused=true,closed=false,unavailable=false;
  const voices=new Set(),sounds=new Map();
  void loadCueLibrary(signal).then(value=>{
    if(!closed){bank=value;unavailable=!bank;}
  }).catch(()=>{unavailable=true;});
  function unlock(){
    if(closed||!enabled||unavailable)return;
    try{
      manager=application()?.soundManager;
      if(!manager)return;
      const context=manager.context;
      if(!context){unavailable=true;return;}
      if(context.state!=='running')void context.resume().catch(()=>{});
    }catch{unavailable=true;}
  }
  function stop(){
    for(const voice of voices)voice.stop();
    voices.clear();
  }
  function pause(value){
    paused=!!value;
    if(paused)stop();
  }
  function set(patch){
    if(typeof patch.enabled==='boolean')enabled=patch.enabled;
    if(Number.isFinite(patch.volume))volume=Math.max(0,Math.min(1,patch.volume));
    if(!enabled)stop();
    else{
      unlock();
      for(const voice of voices)voice.volume=volume;
    }
  }
  function release(voice){voices.delete(voice);}
  function play(name){
    if(closed||paused||!enabled||unavailable||!bank||voices.size>=6)return;
    try{
      if(manager?.context?.state!=='running')return;
      let sound=sounds.get(name);
      if(!sound){
        const entry=bank.entries.find(v=>v.name===name);
        if(!entry)return;
        const buffer=manager.context.createBuffer(1,entry.length,bank.rate);
        const channel=buffer.getChannelData(0);
        for(let i=0;i<entry.length;i++)channel[i]=bank.data.getInt16((entry.offset+i)*2,true)/32768;
        sound=new Sound(buffer);
        sounds.set(name,sound);
      }
      const voice=new SoundInstance(manager,sound,{volume,onStop:release});
      if(voice.play())voices.add(voice);
    }catch{unavailable=true;}
  }
  function dispose(){closed=true;stop();sounds.clear();bank=manager=null;}
  return {unlock,pause,set,play,view:()=>({enabled,volume,available:!unavailable}),dispose};
}
