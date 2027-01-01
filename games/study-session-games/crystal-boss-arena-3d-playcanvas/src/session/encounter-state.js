// Abstract fantasy encounter state. Study outcomes are supplied only by the host.
export const QUESTION_CHARGE_REQUIRED=5;
export function createEncounter(){
  let health=100,guardian=180,power=1,charge=0,phase='arena',feedbackApplied=false,beat=0,relaxed=false;
  let eligible=false,perfect=false;
  const maximum=180;
  const view=()=>({health,guardian,maximum,power,charge,phase,beat,relaxed,eligible,perfect});
  function configure(next){
    eligible=next?.eligible===true;perfect=eligible&&next?.perfect===true;
    if(!eligible)guardian=Math.max(1,guardian);
  }
  function hit(scale=1,{shielded=false}={}){
    if(phase!=='arena')return false;
    beat++;
    // Aegis absorbs the action without vitality loss or question charge.
    // Return success so the existing blocked-impact presentation can play.
    if(shielded)return true;
    guardian=Math.max(eligible?0:1,guardian-7*power*Math.max(.25,Math.min(2,Number.isFinite(scale)?scale:1)));
    if(eligible&&guardian===0){phase='victory';return true;}
    if(!eligible&&++charge>=QUESTION_CHARGE_REQUIRED){charge=0;phase='question';feedbackApplied=false;}
    return true;
  }
  function outcome(result){
    if(phase!=='question'||feedbackApplied||!result)return false;
    feedbackApplied=true;phase='feedback';
    if(result.isCompletionOnly)health=Math.min(100,health+5);
    else if(result.isCorrect){power=Math.min(3,power+.12);health=Math.min(100,health+15);}
    else if(result.score>0){health=Math.min(100,health+5*result.score);guardian=Math.min(maximum,guardian+5);}
    else guardian=Math.min(maximum,guardian+10);
    return true;
  }
  function advance(){if(phase!=='feedback')return false;phase='arena';return true;}
  function drain(dt,extra=0){
    if(phase!=='arena'||relaxed)return;
    health=Math.max(0,health-Math.max(0,extra));
    if(health===0)phase='defeat';
  }
  function finishPerfect(){if(phase==='arena'&&eligible&&perfect){guardian=0;phase='victory';return true;}return false;}
  function restoreAnswer(){
    if(phase!=='arena'||eligible)return false;
    phase='feedback';feedbackApplied=true;return true;
  }
  return {view,restoreAnswer,phase:()=>phase,guardianRatio:()=>guardian/maximum,configure,hit,outcome,advance,drain,finishPerfect,heal(amount){if(phase==='arena')health=Math.min(100,health+Math.max(0,amount));},
    setRelaxed(v){relaxed=Boolean(v);}};
}
