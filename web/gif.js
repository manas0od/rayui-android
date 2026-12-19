// Small GIF encoder for the Animate "Export GIF" button. Frames are RGBA pixel arrays.
// Colours use a fixed 6 x 6 x 6 palette (216 colours): flat UI and simple gradients look fine, photos band a little.
(function () {
  "use strict";
  const LEVELS = [0, 51, 102, 153, 204, 255];
  function paletteBytes() {
    const out = new Uint8Array(256 * 3);
    for (let i = 0; i < 216; i++) {
      out[i * 3] = LEVELS[Math.floor(i / 36)];
      out[i * 3 + 1] = LEVELS[Math.floor(i / 6) % 6];
      out[i * 3 + 2] = LEVELS[i % 6];
    }
    return out;
  }
  // RGBA pixels -> palette indices. Transparent pixels become white (GIF frames here are opaque).
  function indexFrame(rgba) {
    const n = rgba.length / 4, idx = new Uint8Array(n);
    for (let p = 0, q = 0; p < n; p++, q += 4) {
      const a = rgba[q + 3] / 255;
      const r = Math.round((rgba[q] * a + 255 * (1 - a)) / 51);
      const g = Math.round((rgba[q + 1] * a + 255 * (1 - a)) / 51);
      const b = Math.round((rgba[q + 2] * a + 255 * (1 - a)) / 51);
      idx[p] = r * 36 + g * 6 + b;
    }
    return idx;
  }
  // LZW compression as GIF expects it. Returns the data bytes (not yet split into blocks).
  function lzw(indices, minCode) {
    const clear = 1 << minCode, eoi = clear + 1;
    let codeSize = minCode + 1, next = eoi + 1;
    const out = [];
    let buf = 0, bits = 0;
    const emit = (code) => {
      buf |= code << bits; bits += codeSize;
      while (bits >= 8) { out.push(buf & 255); buf >>>= 8; bits -= 8; }
    };
    let dict = new Map();
    emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], key = prefix * 256 + k;
      const found = dict.get(key);
      if (found !== undefined) { prefix = found; continue; }
      emit(prefix);
      if (next < 4096) {
        if (next > (1 << codeSize) - 1 && codeSize < 12) codeSize++; // grow after emitting, before adding (GIF rule)
        dict.set(key, next); next++;
      } else {
        emit(clear); dict = new Map(); codeSize = minCode + 1; next = eoi + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoi);
    if (bits > 0) out.push(buf & 255);
    return out;
  }
  function pushBlocks(bytes, outArr) {
    for (let i = 0; i < bytes.length; i += 255) {
      const chunk = bytes.slice(i, i + 255);
      outArr.push(chunk.length, ...chunk);
    }
    outArr.push(0);
  }
  // frames: array of Uint8ClampedArray (RGBA, w*h*4). delayCs: delay per frame in 1/100 s. loop: repeat forever.
  function encode(frames, w, h, delayCs, loop) {
    const bytes = [];
    const str = (s) => { for (const ch of s) bytes.push(ch.charCodeAt(0)); };
    const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
    str("GIF89a");
    u16(w); u16(h);
    bytes.push(0xf7, 0, 0); // global table of 256 colours, background 0, aspect 0
    for (const v of paletteBytes()) bytes.push(v);
    if (loop) { // NETSCAPE2.0: loop count 0 = forever
      bytes.push(0x21, 0xff, 0x0b); str("NETSCAPE2.0"); bytes.push(0x03, 0x01, 0, 0, 0);
    }
    for (const rgba of frames) {
      bytes.push(0x21, 0xf9, 0x04, 0x04); u16(delayCs); bytes.push(0, 0); // graphic control: keep frame, delay
      bytes.push(0x2c); u16(0); u16(0); u16(w); u16(h); bytes.push(0); // image descriptor, no local table
      bytes.push(8); // LZW minimum code size
      pushBlocks(lzw(indexFrame(rgba), 8), bytes);
    }
    bytes.push(0x3b);
    return new Uint8Array(bytes);
  }
  window.RayGif = { encode };
})();
