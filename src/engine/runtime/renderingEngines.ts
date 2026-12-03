import type { GameFrameworkId } from '../../types/study';

// Rendering engine is orthogonal to the source framework and study integration type.
// Metadata only: this module must not import or initialize any graphics library.
export const RENDERING_ENGINE_IDS = ['legacy', 'webgl', 'three', 'babylon'] as const;
export type RenderingEngineId = (typeof RENDERING_ENGINE_IDS)[number];

export interface RenderingEngineDescriptor {
  readonly id: RenderingEngineId;
  readonly label: string;
  readonly frameworks: readonly GameFrameworkId[];
  readonly ready: boolean;
}

const WEB_FRAMEWORKS = Object.freeze(['vanilla', 'react', 'canvas2d', 'web_components'] as const);
const THREE_D_FRAMEWORKS = Object.freeze(['vanilla', 'react', 'web_components'] as const);

export const RENDERING_ENGINES: readonly RenderingEngineDescriptor[] = Object.freeze([
  Object.freeze({ id: 'legacy', label: 'Existing web rendering', frameworks: WEB_FRAMEWORKS, ready: true }),
  Object.freeze({ id: 'webgl', label: 'Native WebGL', frameworks: THREE_D_FRAMEWORKS, ready: false }),
  Object.freeze({ id: 'three', label: 'Three.js', frameworks: THREE_D_FRAMEWORKS, ready: false }),
  Object.freeze({ id: 'babylon', label: 'Babylon.js', frameworks: THREE_D_FRAMEWORKS, ready: false }),
]);

export function resolveRenderingEngine(value: unknown): RenderingEngineDescriptor {
  const id = value === undefined ? 'legacy' : value;
  const descriptor = RENDERING_ENGINES.find((engine) => engine.id === id);
  if (!descriptor) throw new Error('Unsupported rendering engine. Use a compatible StudyVerse version.');
  return descriptor;
}

export function getReadyRenderingEngines(framework: GameFrameworkId): readonly RenderingEngineDescriptor[] {
  return RENDERING_ENGINES.filter((engine) => engine.ready && engine.frameworks.includes(framework));
}

export function requireReadyRenderingEngine(value: unknown, framework: GameFrameworkId): RenderingEngineDescriptor {
  const engine = resolveRenderingEngine(value);
  if (!engine.ready) throw new Error('This rendering engine is not available yet.');
  if (!engine.frameworks.includes(framework)) throw new Error('This rendering engine is incompatible with the selected framework.');
  return engine;
}
