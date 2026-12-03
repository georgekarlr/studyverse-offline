import {createLocalEngineCapability,type LocalEngineBundle} from './localEngineBundle';
export const LOCAL_THREE_VERSION='0.183.2';
export const LOCAL_THREE_PATH='/assets/studyverse-three-0.183.2.js';
export type LocalThreeBundle=LocalEngineBundle<typeof LOCAL_THREE_VERSION>;
const capability=createLocalEngineCapability({version:LOCAL_THREE_VERSION,path:LOCAL_THREE_PATH,globalName:'StudyVerseThreeModule',moduleId:'__builtin:three',label:'Three.js'});
export const loadLocalThreeBundle=capability.load;
export const localThreeModuleFactory=capability.factory;
