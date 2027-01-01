import { RunnableLaunch } from './runnableLaunch';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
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

export function mountImportedAdventureSandbox(host:HTMLElement,raw:string,options:Omit<PreparedAdventureSandboxOptions,'srcdoc'|'token'>, launch = new RunnableLaunch()):MountedAdventureSandbox{
  const parsed = launch.read(raw, parseAdventureRunnableApp);
  const m = parsed.manifest;
  if(options.adventure.stateVersion!==m.state_version||JSON.stringify(validateAdventureSupportedTypes(options.adventure.supportedTypes))!==JSON.stringify(m.supported_types))throw Error('Imported Adventure manifest does not match launch configuration.');
  const token=crypto.randomUUID();
  return mountPreparedAdventureSandbox(host,{...options,token,srcdoc:instantiateAdventureGuest(parsed.guestDocument,token)});
}

/** Validated binary package, mounted with the existing controller and scoped broker. */
export function mountPackagedAdventureSandbox(host:HTMLElement,p:OpenedRunnablePackage,options:Omit<PreparedAdventureSandboxOptions,'srcdoc'|'token'>):MountedAdventureSandbox{
 const m=p.metadata;
 if(m.category!=='study_adventure'||m.framework!=='vanilla')throw new Error('Wrong runnable package category.');
 if(options.adventure.stateVersion!==m.stateVersion||JSON.stringify(validateAdventureSupportedTypes(options.adventure.supportedTypes))!==JSON.stringify(m.supportedTypes))throw new Error('Adventure package configuration changed.');
 const token=crypto.randomUUID();
 return mountPreparedAdventureSandbox(host,{...options,assetSource:p.assetSource,token,srcdoc:instantiateAdventureGuest(p.guestDocument,token)});
}
