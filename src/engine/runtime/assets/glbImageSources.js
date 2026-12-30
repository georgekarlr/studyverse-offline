// Shared by import sizing and the PlayCanvas buffer hook. Keep this function
// self-contained so the guest can use it without shipping a second parser.
export function glbImageSources(doc, buffer) {
  const images = doc.images ?? [], textures = doc.textures ?? [];
  const slots = images.map((_, source) => ({ source, used: false, srgb: false, samplers: 0, mipmaps: false }));
  if (!textures.length) return slots;
  for (const texture of textures) slots[texture.source].used = true;
  for (const material of doc.materials ?? []) {
    const color = material.pbrMetallicRoughness?.baseColorTexture;
    const light = material.emissiveTexture;
    if (color) slots[textures[color.index].source].srgb = true;
    if (light) slots[textures[light.index].source].srgb = true;
  }
  // At most eight validated images. Identical spans are free. Compare
  // distinct spans exactly, including unaligned starts and trailing bytes.
  let data;
  for (let i = 1; i < images.length; i++) {
    const image = images[i], slot = slots[i];
    if (!slot.used || image.extras != null) continue;
    const a = doc.bufferViews[image.bufferView];
    for (let j = 0; j < i; j++) {
      const other = images[j], target = slots[j];
      if (!target.used || target.source !== j || slot.srgb !== target.srgb ||
          other.extras != null || image.mimeType !== other.mimeType || image.name !== other.name) continue;
      const b = doc.bufferViews[other.bufferView];
      if (a.buffer !== b.buffer || a.byteLength !== b.byteLength) continue;
      const x = a.byteOffset ?? 0, y = b.byteOffset ?? 0;
      if (x !== y) {
        const length = a.byteLength;
        if (buffer[x + length - 1] !== buffer[y + length - 1]) continue;
        data ??= new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
        let k = 0;
        while (k + 4 <= length && data.getUint32(x + k) === data.getUint32(y + k)) k += 4;
        while (k < length && buffer[x + k] === buffer[y + k]) k++;
        if (k !== length) continue;
      }
      slot.source = j;
      break;
    }
  }
  // PlayCanvas clones a texture for each distinct sampler on an image.
  // Clones inherit the source's mip chain, including on mixed-filter aliases.
  const unique = new Set();
  for (const texture of textures) {
    const slot = slots[slots[texture.source].source];
    const sampler = doc.samplers?.[texture.sampler];
    const min = sampler?.minFilter ?? 9987;
    const key = [slot.source, min, sampler?.magFilter ?? 9729,
      sampler?.wrapS ?? 10497, sampler?.wrapT ?? 10497].join();
    if (unique.has(key)) continue;
    unique.add(key);
    slot.samplers++;
    if (min !== 9728 && min !== 9729) slot.mipmaps = true;
  }
  return slots;
}
