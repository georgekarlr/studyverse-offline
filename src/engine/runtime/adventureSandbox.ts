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
  return mountPreparedAdventureSandbox(host, {
    ...rest,
    token,
    srcdoc: buildAdventureSandboxDocument(source, token, Boolean(rest.onConsole)),
  });
}
