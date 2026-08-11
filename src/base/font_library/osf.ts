import { decodeBinaryOsf } from "./codec/binary.mjs";
import { createDirectOsf } from "./codec/prepare-direct";
import type { DirectOsf } from "./types";

export type OsfAtlasSource = Blob | ArrayBuffer | Uint8Array;

function bytesFromSource(source: ArrayBuffer | Uint8Array) {
  return source instanceof Uint8Array
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
}

async function atlasBytes(source: OsfAtlasSource) {
  return source instanceof Blob
    ? new Uint8Array(await source.arrayBuffer())
    : bytesFromSource(source);
}

async function sha256(source: Uint8Array) {
  const input = source.byteOffset === 0 &&
    source.byteLength === source.buffer.byteLength
    ? source.buffer
    : source.slice().buffer;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", input));
}

function decode(buffer: ArrayBuffer): DirectOsf {
  return createDirectOsf(decodeBinaryOsf(buffer));
}

async function verifyAtlas(
  font: DirectOsf,
  source: OsfAtlasSource,
): Promise<void> {
  const actual = await sha256(await atlasBytes(source));
  const expected = font.atlasChecksum;
  let difference = actual.length ^ expected.length;
  const length = Math.min(actual.length, expected.length);
  for (let index = 0; index < length; index += 1) {
    difference |= actual[index] ^ expected[index];
  }
  if (difference !== 0) {
    throw new Error(
      "Atlas verification failed: the image does not match this OSF font.",
    );
  }
}

export const OSF = Object.freeze({
  decode,
  verifyAtlas,
});
