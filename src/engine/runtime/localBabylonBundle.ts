import {createLocalEngineCapability,type LocalEngineBundle} from './localEngineBundle';
export const LOCAL_BABYLON_VERSION='9.32.0';
export const LOCAL_BABYLON_PATH='/assets/studyverse-babylon-9.32.0.js';
export type LocalBabylonBundle=LocalEngineBundle<typeof LOCAL_BABYLON_VERSION>;
const capability=createLocalEngineCapability({version:LOCAL_BABYLON_VERSION,path:LOCAL_BABYLON_PATH,globalName:'StudyVerseBabylonModule',moduleId:'__builtin:@babylonjs/core',label:'Babylon.js'});
export const loadLocalBabylonBundle=capability.load;
export const localBabylonModuleFactory=capability.factory;
