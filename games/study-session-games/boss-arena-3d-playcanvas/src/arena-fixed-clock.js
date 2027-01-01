// Keep simulation at 60 Hz. Only the fractional interpolation time carries
// over. A late frame must never replay old steps with a new input direction.
export function createArenaFixedClock(){
 const step=1/60,maxFrame=3*step,epsilon=1e-9;
 let accumulator=0,discarded=0,steps=0;
 function reset(){accumulator=discarded=steps=0;}
 function advance(seconds,active,update,canContinue){
  if(!active||!Number.isFinite(seconds)||seconds<0){reset();return;}
  steps=0;
  const elapsed=Math.min(seconds,maxFrame);
  discarded=seconds-elapsed;
  accumulator+=elapsed;
  while(accumulator+epsilon>=step){
   // Always allow the two ticks required for 30 FPS. If the CPU budget
   // runs out, account for the missed tick now instead of speeding up later.
   if(steps>=2&&canContinue&&!canContinue()){
    discarded+=step;
    accumulator=Math.max(0,accumulator-step);
    break;
   }
   accumulator=Math.max(0,accumulator-step);
   steps++;
   if(update(step)===false){accumulator=0;break;}
  }
 }
 return {reset,advance,alpha:()=>accumulator/step,discarded:()=>discarded,steps:()=>steps,debt:()=>accumulator};
}
