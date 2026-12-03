// Compatibility exports for existing Three.js callers.
import type {GameModuleRecord} from '../../types/study';
import {localEngineForModule,prepareLocalEngineSource,type LocalEngineSourceProject} from './localEngineProject';
export {buildPreparedRunnableApp,createThreeStarter} from './localEngineProject';
export type ThreeSourceProject=LocalEngineSourceProject;
export function moduleUsesLocalThree(module:GameModuleRecord){return localEngineForModule(module)==='three';}
export async function prepareThreeSource(project:ThreeSourceProject){return (await prepareLocalEngineSource(project)).threeBundle;}
