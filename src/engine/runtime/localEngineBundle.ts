// Host-only capability; neither the host nor a legacy game evaluates the engine.
export interface LocalEngineBundle<V extends string> {
  readonly version: V;
  readonly script: string;
}

interface EngineConfig<V extends string> {
  version: V;
  path: string;
  globalName: string;
  moduleId: string;
  label: string;
  maxBytes?: number;
  /** Parse a verified package once before publishing its immutable handle. */
  prepare?(bundle:{version:V;script:string}):void;
}

export const PLAYCANVAS_BUILTIN_ID = '__builtin:playcanvas';

export function engineFactoryPrefix(moduleId: string): string {
  return JSON.stringify(moduleId) + ':function(module,exports,__require){\n';
}

const DEFAULT_MAX_BUNDLE_BYTES = 8 * 1024 * 1024;

export function createLocalEngineCapability<V extends string>(config: EngineConfig<V>) {
  const maxBytes = config.maxBytes ?? DEFAULT_MAX_BUNDLE_BYTES;
  const verified = new WeakSet<LocalEngineBundle<V>>();
  let pending: Promise<LocalEngineBundle<V>> | undefined;

  async function read(): Promise<LocalEngineBundle<V>> {
    let response: Response;
    try {
      response = await fetch(config.path, { credentials: 'same-origin', redirect: 'error' });
    } catch {
      throw Error(
        `Local ${config.label} package is unavailable offline. Reconnect and complete Offline Preparation in Settings.`
      );
    }
    if (!response.ok) {
      throw Error(
        `Local ${config.label} package is unavailable (status ${response.status}). Reconnect and retry Offline Preparation in Settings.`
      );
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      throw Error(`Invalid local ${config.label} package: unexpected HTML fallback instead of cached JS.`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw Error('Local ' + config.label + ' engine could not be read.');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let length = 0;
    let script = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > maxBytes) throw Error('Local ' + config.label + ' engine exceeds the bundle limit.');
        script += decoder.decode(value, { stream: true });
      }
      script += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (
      !script.startsWith('/*') ||
      !script.includes(config.globalName) ||
      /<\/script/i.test(script) ||
      /<!--STUDYVERSE_/.test(script)
    ) {
      throw Error('Invalid local ' + config.label + ' engine.');
    }
    const bundle = { version: config.version, script };
    config.prepare?.(bundle);
    Object.freeze(bundle);
    verified.add(bundle);
    return bundle;
  }

  function load() {
    if (!pending) {
      pending = read().catch((error) => {
        pending = undefined;
        throw error;
      });
    }
    return pending;
  }

  function scriptFor(bundle: LocalEngineBundle<V>) {
    if (!verified.has(bundle) || bundle.version !== config.version) {
      throw Error('Prepare the local ' + config.label + ' engine before compiling.');
    }
    return bundle.script;
  }

  function factory(bundle: LocalEngineBundle<V>, managed = true, select?: (script:string)=>string) {
    if (config.prepare && !select) throw Error('Select the required local engine modules.');
    const exported = managed && config.moduleId === PLAYCANVAS_BUILTIN_ID
      ? `(__require("__builtin:studyverse/sdk"),__connectPlayCanvas(${config.globalName}))`
      : config.globalName;
    return (
      engineFactoryPrefix(config.moduleId) +
      (select ? select(scriptFor(bundle)) : scriptFor(bundle)) +
      '\nmodule.exports=Object.freeze(' +
      exported +
      ');\n}'
    );
  }

  return { load, factory, scriptFor, owns: (bundle: LocalEngineBundle<V>) => verified.has(bundle) };
}
