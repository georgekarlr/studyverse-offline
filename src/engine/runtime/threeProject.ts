// Compatibility exports for existing Three.js callers.
import type {GameModuleRecord} from '../../types/study';
import {localEngineForModule,prepareLocalEngineSource,type LocalEngineSourceProject} from './localEngineProject';
export {buildPreparedRunnableApp,createThreeStarter} from './localEngineProject';
export type ThreeSourceProject=LocalEngineSourceProject;
export function moduleUsesLocalThree(module:GameModuleRecord){
  const engine = localEngineForModule(module);
  return engine === 'three' || engine === 'three/webgpu';
}
export async function prepareThreeSource(project:ThreeSourceProject){return (await prepareLocalEngineSource(project)).threeBundle;}
