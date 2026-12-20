import type { FrameReport, RuntimeDiagnosticsSnapshot } from '../../engine/runtime/graphicsDiagnostics';
import {
  type ConservativeRuntimeBudget,
  PROJECT_DECODED_IMAGE_WARN_BYTES, SINGLE_IMAGE_DECODED_WARN_BYTES,
} from '../../engine/runtime/universal/resourceBudget';

// Compare several recent reports against a creator-selected goal. These are
// diagnostic hints, never changes to the game or its publishing requirements.
export function performanceAdvice(
  d:RuntimeDiagnosticsSnapshot, history:readonly FrameReport[], target:number,
  budget:ConservativeRuntimeBudget, live:boolean,
) {
  const advice:string[]=[];
  const frameMs=1000/target;
  const assets=d.assetProfile;
  const recent=history.slice(-5);
  const enough=live && recent.length===5 && recent.every((r,i)=>!i || r.at-recent[i-1].at<=3500);
  const frequent=(key:'p95'|'cpu'|'gpu'|'fps', predicate:(value:number)=>boolean) =>
    enough && recent.filter(r=>r[key]!==null && predicate(r[key])).length>=3;
  const slow=frequent('fps',v=>v<target*0.9);
  const spikes=frequent('p95',v=>v>frameMs*1.5);
  const cpu=frequent('cpu',v=>v>frameMs);
  const gpu=frequent('gpu',v=>v>frameMs);

  if (d.launchPhase==='failed' || d.recoveryStatus==='failed') {
    advice.push(d.lastError?.remediation ?? 'Check the latest runtime event before running this scene again.');
  } else if (d.recoveryStatus==='restoring') {
    advice.push('Wait for graphics recovery before comparing results.');
  } else if (d.rendererSupport==='unsupported') {
    advice.push('The graphics probe did not find support. Check the required renderer and offer a fallback for this device.');
  }
  if (cpu) advice.push('CPU submission often exceeds the frame budget. Reuse objects and reduce work in the update loop.');
  if (gpu) advice.push('GPU time often exceeds the frame budget. Try a lower render scale or fewer shadow passes.');
  if (slow && !cpu && !gpu) advice.push('Frame rate often falls below '+(target*0.9)+' FPS. Check the game’s frame limit and display refresh rate before reducing detail.');
  if (spikes) advice.push('P95 repeatedly exceeds '+(frameMs*1.5).toFixed(1)+' ms. Spread loading and decoding across frames and compare the same scene again.');
  if (d.encodedCachedBytes>budget.encodedCacheBudgetBytes) advice.push('The encoded cache exceeds the suggested budget. Release unused assets and unpin inactive areas.');
  if (d.memoryPressure) advice.push('The runtime is limiting prefetch. Release unused GPU references and unpin resources you no longer need.');
  else if (d.decodedEstimatedBytes>budget.decodedBudgetBytes || (d.gpuEstimatedBytes ?? 0)>budget.workingSetBudgetBytes)
    advice.push('Tracked resources exceed the suggested working set. Dispose of unused models and textures when changing scenes.');
  if (assets) {
    if (assets.largestImageEstimate>SINGLE_IMAGE_DECODED_WARN_BYTES || assets.maxDimension>budget.recommendedMaxTextureSize)
      advice.push('A large image may be expensive to decode. Provide a lower-resolution version for smaller screens.');
    else if (assets.imageEstimate>PROJECT_DECODED_IMAGE_WARN_BYTES)
      advice.push('Loading all images together could use substantial memory. Load textures only for the current area.');
    if (assets.totalBytes>budget.workingSetBudgetBytes)
      advice.push('Project assets exceed the suggested working set. Stream areas in stages instead of loading the whole project at launch.');
  }
  const onTarget=enough && recent.every(r=>r.fps!==null && r.fps>=target*0.9 && r.p95!==null && r.p95<=frameMs*1.5);
  return {advice, onTarget, enough};
}
