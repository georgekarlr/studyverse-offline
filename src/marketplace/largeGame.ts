import { sha256 } from '@noble/hashes/sha256';

// A single-use worker reads the immutable Blob, never a complete game buffer.
self.onmessage = async ({data}: MessageEvent<Blob>) => {
  try {
    if (!(data instanceof Blob)) throw Error();
    const hash = sha256.create();
    const step = 1024 * 1024;
    for (let offset = 0; offset < data.size; offset += step) {
      hash.update(new Uint8Array(await data.slice(offset, offset + step).arrayBuffer()));
    }
    self.postMessage(Array.from(hash.digest(), v => v.toString(16).padStart(2, '0')).join(''));
  } catch {
    self.postMessage(null);
  }
};
