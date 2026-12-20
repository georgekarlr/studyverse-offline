/** Shared by the setup UI, recovery validator and the sandbox message receiver. */
export const advancedOptions = {
  fps: ['30', '45', '60', '90', '120', 'unlimited'],
  scale: ['50', '55', '60', '65', '70', '75', '80', '85', '90', '95', '100'],
  dynamic: ['on', 'off'],
  texture: ['low', 'medium', 'high', 'ultra'],
  shadows: ['off', 'low', 'medium', 'high'],
  antiAliasing: ['off', 'low', 'high'],
} as const;

export type GraphicsControl = keyof typeof advancedOptions;
export type GraphicsOverrides = {
  [K in GraphicsControl]?: typeof advancedOptions[K][number];
};
export type GraphicsSupport = Partial<Record<GraphicsControl, boolean>>;
export const graphicsControls = Object.keys(advancedOptions) as GraphicsControl[];

export function validOverrides(value: unknown): value is GraphicsOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, option]) =>
    Object.prototype.hasOwnProperty.call(advancedOptions, key) &&
    typeof option === 'string' &&
    (advancedOptions[key as GraphicsControl] as readonly string[]).includes(option)
  );
}

export function sameOverrides(a?: GraphicsOverrides, b?: GraphicsOverrides) {
  return graphicsControls.every(key => a?.[key] === b?.[key]);
}

// The game may only report support for controls known to the platform.
export function readGraphicsSupport(value: unknown): GraphicsSupport {
  const result: GraphicsSupport = {};
  if (value && typeof value === 'object') {
    for (const key of graphicsControls) result[key] = (value as GraphicsSupport)[key] === true;
  }
  return result;
}
