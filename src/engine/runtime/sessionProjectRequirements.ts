import type {GameModuleRecord} from '../../types/study';
import {isExactBossArena3dSource} from './bossArena3dStarter';
import {BOSS_ARENA_REQUIREMENTS,type SessionRequirements} from './sessionRequirements';

type SourceIdentity={framework:string;entryFile?:string;files?:readonly {path:string;content:string}[]};
/** Compatibility for the original bundled starter. Explicit persisted declarations
 * will be added separately; do not infer requirements from arbitrary source or names. */
export function getSessionSourceRequirements(source:SourceIdentity):SessionRequirements|undefined{
  return isExactBossArena3dSource(source)?BOSS_ARENA_REQUIREMENTS:undefined;
}
export function getSessionRecordRequirements(module:GameModuleRecord|undefined):SessionRequirements|undefined{
  return module?.game_type==='study_session'&&!module.is_compiled_app
    ?getSessionSourceRequirements({framework:module.framework,entryFile:module.entry_file,files:module.files})
    :undefined;
}
