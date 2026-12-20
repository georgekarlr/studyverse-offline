import { UNIVERSAL_ASSET_MAX_FILE_BYTES, UNIVERSAL_ASSET_MAX_IMAGE_PIXELS } from './assetFormatRegistry';

export const textureSourcePattern = /\.(?:bmp|tga)$/i;

function invalid(): never {
  throw new Error('Use a 24-bit or 32-bit uncompressed BMP or true-color TGA texture.');
}

function readLayout(bytes: Uint8Array, bmp: boolean) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  if (bmp) {
    if (bytes.length < 54 || u16(0) !== 0x4d42 || u32(14) < 40 || u16(26) !== 1 ||
        u32(30) !== 0 || u32(10) < 14 + u32(14)) invalid();
    const height = view.getInt32(22, true);
    // Windows BI_RGB leaves the fourth byte unused.
    return { width: view.getInt32(18, true), height: Math.abs(height), top: height < 0,
      right: false, offset: u32(10), channels: u16(28) / 8, alpha: false, rle: false };
  }
  if (bytes.length < 18 || bytes[1] !== 0 || ![2, 10].includes(bytes[2]) || (bytes[17] & 192)) invalid();
  const bits = bytes[17] & 15;
  if (bits !== 0 && !(bits === 8 && bytes[16] === 32)) invalid();
  return { width: u16(12), height: u16(14), top: !!(bytes[17] & 32), right: !!(bytes[17] & 16),
    offset: 18 + bytes[0], channels: bytes[16] / 8, alpha: bits === 8, rle: bytes[2] === 10 };
}

// Normalize orientation and BGR ordering directly into one canvas image buffer.
export async function convertTextureToPng(path: string, bytes: Uint8Array): Promise<Blob> {
  if (!textureSourcePattern.test(path) || bytes.length > UNIVERSAL_ASSET_MAX_FILE_BYTES) invalid();
  const bmp = /\.bmp$/i.test(path);
  const { width, height, top, right, offset, channels, alpha, rle } = readLayout(bytes, bmp);
  if (channels !== 3 && channels !== 4) invalid();
  const pixels = width * height;
  if (width < 1 || height < 1 || width > 4096 || height > 4096 || pixels > UNIVERSAL_ASSET_MAX_IMAGE_PIXELS)
    throw new Error('Texture dimensions exceed 4096 by 4096 pixels.');
  const padding = bmp ? (4 - width * channels % 4) % 4 : 0;
  const minBytes = rle ? Math.ceil(pixels / 128) * (channels + 1) : pixels * channels + padding * height;
  if (offset + minBytes > bytes.length) invalid();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This device cannot convert textures. Import a PNG instead.');
    const image = ctx.createImageData(width, height);
    const out = image.data;
    let cursor = offset, remaining = 0, repeat = false, source = offset;
    for (let y = 0; y < height; y++) {
      if (y && y % 256 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
      let dest = ((top ? y : height - 1 - y) * width + (right ? width - 1 : 0)) * 4;
      for (let x = 0; x < width; x++) {
        if (rle && !remaining) {
          if (cursor >= bytes.length) invalid();
          const packet = bytes[cursor++];
          remaining = (packet & 127) + 1;
          if (remaining > pixels - y * width - x) invalid();
          repeat = !!(packet & 128);
          source = cursor;
          if (repeat) cursor += channels;
        }
        if (!repeat) {
          source = cursor;
          cursor += channels;
        }
        if (cursor > bytes.length) invalid();
        if (rle) remaining--;
        out[dest] = bytes[source + 2];
        out[dest + 1] = bytes[source + 1];
        out[dest + 2] = bytes[source];
        out[dest + 3] = alpha ? bytes[source + 3] : 255;
        dest += right ? -4 : 4;
      }
      cursor += padding;
    }
    ctx.putImageData(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not convert texture to PNG.')), 'image/png');
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
