// Shared nonlethal arcade recovery. Reset deposited choices, not study submission.
export const RECOVERY=Object.freeze({protection:1,stagger:.18});
export function createRecovery({player,crystals,mobility,resetPlaced=true}){
 let left=0,events=[];
 function tick(dt){left=Math.max(0,left-dt);}
 function contact(kind){
  if((kind!=='wave'&&kind!=='orb')||left>0||player.protected)return false;
  // Atomically reform all deposited answers and discard stale cast feedback.
  const resetCount=crystals.resetDeposits(resetPlaced);left=RECOVERY.protection;
  const returned=true;mobility.returnToStart(RECOVERY.stagger);
  const event={kind,returned,resetCount};events.push(event);if(events.length>8)events.shift();return event;
 }
 return {tick,contact,remaining:()=>left,drain(){const result=events;events=[];return result;}};
}
