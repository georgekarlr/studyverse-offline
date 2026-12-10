export interface SandboxCspOptions {
  readonly allowWasm?: boolean;
  readonly allowWorkerBlob?: boolean;
}

export function buildSandboxCspPolicy(options: SandboxCspOptions = {}): string {
  const scriptSrc = options.allowWasm
    ? "'unsafe-inline' 'wasm-unsafe-eval'"
    : "'unsafe-inline'";
  const workerSrc = options.allowWorkerBlob ? ' worker-src blob:;' : '';
  return `default-src 'none'; script-src ${scriptSrc};${workerSrc} style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; connect-src 'none'; media-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none';`;
}

export const SANDBOX_CSP_POLICY = buildSandboxCspPolicy();
