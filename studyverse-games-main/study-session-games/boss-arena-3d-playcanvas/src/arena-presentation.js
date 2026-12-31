// Presentation-only announcements and host-owned finish handoff.
export function createArenaAnnouncements(){
 let phase=0,remaining=0,text='';
 return {update(next,dt){if(next!==phase){phase=next;text=next===1?'Celestial Sanctum':next===2?'Phase II · Awakened Guardian':'Phase III · Celestial Ascension';remaining=2.8;}else remaining=Math.max(0,remaining-dt);},view:()=>({text,visible:remaining>0})};
}
// The guest requests confirmation; the host alone evaluates, records and renders results.
// One automatic attempt per victory, with an explicit retry on cancellation or missing acknowledgement.
export function createFinishHandoff({getState,send,requiresEligibility=true,allowPaused=false}){
 let attempted=false,pendingUntil=0;
 return {
  request(now){
   const s=getState();
   if(!s?.encounter||(requiresEligibility&&!s.encounter.eligible)||(!allowPaused&&s.encounter.paused)||s.encounter.defeatPending||now<pendingUntil)return false;
   attempted=true;pendingUntil=now+1.5;
   let sent=false;
   try{sent=send(s.revision)===true;}catch{/* An explicit retry remains available. */}
   if(!sent)pendingUntil=0;
   return sent;
  },
  resume(){pendingUntil=0;},
  view(now){return {attempted,pending:now<pendingUntil};}
 };
}

// One short presentation cue at a time, measured in active arena seconds.
export function createArenaCue(){
 let text='',until=0,priority=0;
 return {show(message,now,duration=1.8,importance=1){if(now<until&&importance<priority)return;const same=text===message&&now<until;text=message;priority=importance;if(!same)until=now+duration;},view(now){return now<until?text:'';},clear(){text='';until=0;priority=0;}};
}
