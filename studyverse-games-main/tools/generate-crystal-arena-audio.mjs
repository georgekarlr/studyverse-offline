// Original sound-effect bank, generated offline with no external dependencies.
import {writeFileSync} from 'node:fs';
const cues={
  "pickup": [
    0.16,
    660,
    990,
    0.12
  ],
  "deposit": [
    0.25,
    523,
    1046,
    0.13
  ],
  "dash": [
    0.17,
    310,
    620,
    0.1
  ],
  "blink": [
    0.27,
    880,
    330,
    0.12
  ],
  "wave": [
    0.3,
    175,
    125,
    0.1
  ],
  "orb": [
    0.19,
    270,
    460,
    0.09
  ],
  "impact": [
    0.14,
    155,
    95,
    0.1
  ]
};
function makeAudio(cues){const rate=16000,entries=[],samples=[];for(const [name,[duration,a,b,gain]] of Object.entries(cues)){const n=Math.round(duration*rate),offset=samples.length;let phase=0;for(let i=0;i<n;i++){const t=i/n,f=a*Math.pow(b/a,t);phase+=2*Math.PI*f/rate;const env=Math.min(1,i/Math.max(1,.012*rate))*Math.pow(1-t,1.7),v=(Math.sin(phase)+.22*Math.sin(phase*2)+.08*Math.sin(phase*3))*gain*env;samples.push(Math.max(-32767,Math.min(32767,Math.round(v*32767))));}entries.push({name,offset,length:n});}const buffer=new Uint8Array(samples.length*2),d=new DataView(buffer.buffer);samples.forEach((n,i)=>d.setInt16(i*2,n,true));return {rate,entries,buffer};}
writeFileSync(new URL('../standard-study-games/crystal-arena-3d-playcanvas/assets/arena-cues.bin',import.meta.url),makeAudio(cues).buffer);
