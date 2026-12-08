import type {GameModuleRecord} from '../../types/study';
import {isExactBossArena3dSource} from './bossArena3dStarter';
import {BOSS_ARENA_REQUIREMENTS,validateSessionRequirements,type SessionRequirements} from './sessionRequirements';

type SourceIdentity={framework:string;entryFile?:string;files?:readonly {path:string;content:string}[];sessionRequirements?:SessionRequirements};
/** Explicit declaration wins; exact legacy source identity is the only fallback. */
export function getSessionSourceRequirements(source:SourceIdentity):SessionRequirements|undefined{
  return validateSessionRequirements(source.sessionRequirements)??(isExactBossArena3dSource(source)?BOSS_ARENA_REQUIREMENTS:undefined);
}
export function getSessionRecordRequirements(module:GameModuleRecord|undefined):SessionRequirements|undefined{
  if(module?.game_type!=='study_session')return undefined;
  return module.is_compiled_app?validateSessionRequirements(module.session_requirements)
    :getSessionSourceRequirements({framework:module.framework,entryFile:module.entry_file,files:module.files,sessionRequirements:module.session_requirements});
}
