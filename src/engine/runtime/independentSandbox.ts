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
  options: Omit<PreparedIndependentSandboxOptions, 'srcdoc' | 'token'>
): MountedIndependentSandbox {
  const parsed = parseIndependentRunnableApp(raw);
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
