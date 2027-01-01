import { BUFFER_DYNAMIC, VertexBuffer, VertexFormat } from 'playcanvas';

// The harbor contains one opaque, identity-transform mesh per effect.
// Its instances share the authored material and use world-space translations.
export function createEffectBatch(device, node, capacity) {
  const mesh = node.render.meshInstances[0];
  const format = VertexFormat.getDefaultInstancingFormat(device);
  const buffer = new VertexBuffer(device, format, capacity, { usage: BUFFER_DYNAMIC });
  const transforms = new Float32Array(buffer.lock());
  for (let i = 0; i < transforms.length; i += 16) {
    transforms[i] = transforms[i + 5] = transforms[i + 10] = transforms[i + 15] = 1;
  }
  mesh.setInstancing(buffer);
  mesh.visible = false;
  let count = 0;
  return {
    capacity,
    add(x, y, z) {
      const offset = count++ * 16;
      transforms[offset + 12] = x;
      transforms[offset + 13] = y;
      transforms[offset + 14] = z;
    },
    flush() {
      mesh.visible = count > 0;
      mesh.instancingCount = count;
      if (count) buffer.unlock(0, count * 16 * Float32Array.BYTES_PER_ELEMENT);
      count = 0;
    },
    dispose() {
      mesh.setInstancing(null);
      buffer.destroy();
    },
  };
}
