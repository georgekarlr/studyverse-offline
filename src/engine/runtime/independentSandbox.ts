import { RunnableLaunch } from './runnableLaunch';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import { parseIndependentRunnableApp } from './independentRunnableImport';
import { instantiateIndependentGuest } from './independentRunnableContract';
import { validateIndependentSupportedTypes } from './independentAuthoring';
import {
  buildIndependentSandboxDocument,
  type IndependentSourceOptions,
} from './independentSandboxDocument';
import {
  mountPreparedIndependentSandbox,
  type MountedIndependentSandbox,
  type PreparedIndependentSandboxOptions,
} from './preparedIndependentSandbox';

export type { MountedIndependentSandbox } from './preparedIndependentSandbox';

export interface IndependentSandboxOptions
  extends Omit<PreparedIndependentSandboxOptions, 'srcdoc' | 'token'> {
  readonly source: IndependentSourceOptions;
}

export function mountIndependentSandbox(
  host: HTMLElement,
  options: IndependentSandboxOptions
): MountedIndependentSandbox {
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
  return mountPreparedIndependentSandbox(host, {
    ...rest,
    token,
    srcdoc: buildIndependentSandboxDocument(effectiveSource, token, Boolean(rest.onConsole)),
  });
}

export function mountImportedIndependentSandbox(
  host: HTMLElement,
  raw: string,
  options: Omit<PreparedIndependentSandboxOptions, 'srcdoc' | 'token'>, launch = new RunnableLaunch()
): MountedIndependentSandbox {
  const parsed = launch.read(raw, parseIndependentRunnableApp);
  const m = parsed.manifest;
  validateIndependentSupportedTypes(m.supported_types);
  if (options.independent.stateVersion !== m.state_version) {
    throw Error('Imported Independent game manifest does not match launch configuration.');
  }
  const token = crypto.randomUUID();
  return mountPreparedIndependentSandbox(host, {
    ...options,
    token,
    srcdoc: instantiateIndependentGuest(parsed.guestDocument, token),
  });
}

/** Validated binary package, mounted with the existing controller and scoped broker. */
export function mountPackagedIndependentSandbox(host:HTMLElement,p:OpenedRunnablePackage,options:Omit<PreparedIndependentSandboxOptions,'srcdoc'|'token'>):MountedIndependentSandbox{
 const m=p.metadata;
 if(m.category!=='independent'||m.framework!=='vanilla')throw new Error('Wrong runnable package category.');
 if(options.independent.stateVersion!==m.stateVersion)throw new Error('Independent package save schema changed.');
 validateIndependentSupportedTypes(m.supportedTypes);
 const token=crypto.randomUUID();
 return mountPreparedIndependentSandbox(host,{...options,assetSource:p.assetSource,token,srcdoc:instantiateIndependentGuest(p.guestDocument,token)});
}
