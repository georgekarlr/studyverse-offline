import { build } from 'esbuild';

export const INDEPENDENT_HOST_ASSET_PATH = 'assets/studyverse-independent-host-v1.js';

export async function buildLocalIndependentHostBundle() {
  const result = await build({
    entryPoints: ['src/engine/runtime/independentStandaloneHost.ts'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'StudyVerseIndependentStandalone',
    target: 'es2022',
    minify: true,
    write: false,
    metafile: true,
    legalComments: 'inline',
    supported: { 'inline-script': false },
    banner: { js: '/* StudyVerse trusted Independent game host v1 */' },
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (
    Object.keys(result.metafile.inputs).some((p) =>
      /(?:gameRegistry|frameworkCompiler|multiFileBundler|reactSandboxRuntime|sqliteDatabase|repository|independentSandboxDocument|evaluator|studySessionHelpers)\.[cm]?[jt]sx?$/.test(
        p
      )
    )
  ) {
    throw Error(
      'Standalone Independent host unexpectedly includes application/editor/study dependencies.'
    );
  }
  if (!bytes || bytes > 1536 * 1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error('Invalid standalone Independent host bundle.');
  }
  console.log('Trusted standalone Independent host: ' + bytes + ' bytes.');
  return code;
}
