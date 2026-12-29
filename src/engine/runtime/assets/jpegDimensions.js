// Also embedded in the guest as a standalone function. Keep this scanner
// independent of module state. Only frame headers contain the image size.
export function jpegDimensions(bytes, resizeHint = false) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let pos = 2;
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (pos + 2 > bytes.length) break;
    const length = (bytes[pos] << 8) | bytes[pos + 1];
    if (length < 2 || pos + length > bytes.length) break;
    // EXIF orientation may swap the axes. Let the browser measure those
    // images before resizing, while still validating their stored size.
    if (resizeHint && marker === 0xe1 && length >= 8 &&
        bytes[pos+2] === 69 && bytes[pos+3] === 120 && bytes[pos+4] === 105 && bytes[pos+5] === 102) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 7) break;
      const height = (bytes[pos + 3] << 8) | bytes[pos + 4];
      const width = (bytes[pos + 5] << 8) | bytes[pos + 6];
      return width && height ? { width, height } : null;
    }
    pos += length;
  }
  return null;
}
