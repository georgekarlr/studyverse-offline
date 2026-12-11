import {parseAdventureRunnableApp} from './adventureRunnableImport';
import {instantiateAdventureGuest} from './adventureRunnableContract';
import {validateAdventureSupportedTypes} from './adventureAuthoring';
import {
  buildAdventureSandboxDocument,
  type AdventureSourceOptions,
} from './adventureSandboxDocument';
import {
  mountPreparedAdventureSandbox,
  type MountedAdventureSandbox,
  type PreparedAdventureSandboxOptions,
} from './preparedAdventureSandbox';

export type { MountedAdventureSandbox } from './preparedAdventureSandbox';

export interface AdventureSandboxOptions
  extends Omit<PreparedAdventureSandboxOptions, 'srcdoc' | 'token'> {
  readonly source: AdventureSourceOptions;
}

export function mountAdventureSandbox(
  host: HTMLElement,
  options: AdventureSandboxOptions
): MountedAdventureSandbox {
  const { source, ...rest } = options;
  const token = crypto.randomUUID();
  const assetManifest = source.assetManifest ?? rest.assetSource?.list();
  const v2RangeSupported = Boolean(rest.assetSource?.supportsRanges);
  const runtimePolicy = v2RangeSupported
    ? { ...source.runtimePolicy, v2RangeSupported: true }
    : source.runtimePolicy;
  const effectiveSource = {
    ...source,
    ...(assetManifest ? { assetManifest } : {}),
    ...(runtimePolicy ? { runtimePolicy } : {}),
  };
  return mountPreparedAdventureSandbox(host, {
    ...rest,
    token,
    srcdoc: buildAdventureSandboxDocument(effectiveSource, token, Boolean(rest.onConsole)),
  });
}

export function mountImportedAdventureSandbox(host:HTMLElement,raw:string,options:Omit<PreparedAdventureSandboxOptions,'srcdoc'|'token'>):MountedAdventureSandbox{
  const parsed=parseAdventureRunnableApp(raw),m=parsed.manifest;
  if(options.adventure.stateVersion!==m.state_version||JSON.stringify(validateAdventureSupportedTypes(options.adventure.supportedTypes))!==JSON.stringify(m.supported_types))throw Error('Imported Adventure manifest does not match launch configuration.');
  const token=crypto.randomUUID();
  return mountPreparedAdventureSandbox(host,{...options,token,srcdoc:instantiateAdventureGuest(parsed.guestDocument,token)});
}
