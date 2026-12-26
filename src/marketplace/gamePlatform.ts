import type {RuntimeFingerprint,RuntimeFormat} from './domain';

// A target describes the player required by this release, independent of the
// publisher's operating system. Add a format mapping when a new player ships.
export const WEB_TARGET='web' as const;
const targetByFormat={
 'html-v1':WEB_TARGET,
 'binary-v1':WEB_TARGET,
} as const satisfies Record<RuntimeFormat,string>;
export type GameTargetPlatform=typeof targetByFormat[RuntimeFormat];

export const platformDetails={
 web:{
  label:'Web / PWA',
  player:'StudyVerse Offline in a compatible browser or installed web app',
  desktop:'Windows, macOS, Linux and ChromeOS',
  mobile:'Android, iOS and iPadOS',
 },
} as const satisfies Record<GameTargetPlatform,{label:string;player:string;desktop:string;mobile:string}>;

export function runtimeTarget(runtime:RuntimeFingerprint):GameTargetPlatform{
 const format=runtime.format===undefined?'html-v1':runtime.format;
 if(!Object.hasOwn(targetByFormat,format))throw new Error('Unsupported game format.');
 return targetByFormat[format];
}

// Older cached lists and transfer journals predate the explicit target field.
export function releaseTarget(runtime:RuntimeFingerprint|null|undefined,declared?:unknown):GameTargetPlatform|undefined{
 const expected=runtime?runtimeTarget(runtime):undefined;
 if(declared===undefined)return expected;
 if(declared!==WEB_TARGET||(expected!==undefined&&expected!==declared)){
  throw new Error('This release requires an unsupported game platform.');
 }
 return declared;
}

// Cached cards can outlive a client rollback. An unknown future platform
// should hide its badge without preventing the rest of the library rendering.
export function cachedTarget(runtime:RuntimeFingerprint|null|undefined,declared?:unknown){
 try{return releaseTarget(runtime,declared);}catch{return undefined;}
}
