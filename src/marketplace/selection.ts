import type {GameModuleRecord} from '../types/study';
/** Shape of a repository-issued, metadata-only selection. Not authorization.
 * Setup can check category/queue compatibility without loading runnable bytes.
 * The launch boundary must still resolve the active generation and validate bytes.
 */
export function isManagedSelectionProjection(m:GameModuleRecord|undefined|null):boolean{
 return !!m&&/^marketplace_[0-9a-f-]{36}$/i.test(m.id)&&m.installed&&!m.is_builtin&&!!m.is_compiled_app&&
   m.framework==='vanilla'&&m.compiled_html===undefined&&m.portable_package===undefined&&m.source_code===''&&
   m.files===undefined&&m.entry_file===undefined;
}
