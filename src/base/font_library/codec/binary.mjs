export const OSF_BINARY_MAGIC = "OSFBIN4\0";
export const OSF_BINARY_VERSION = 4;
export const OSF_BINARY_HEADER_BYTES = 120;
export const OSF_ATLAS_CHECKSUM_BYTES = 32;

const ATLAS_ID_TO_TYPE = ["unknown", "msdf", "sdf", "mtsdf"];
const Y_ORIGIN_ID_TO_NAME = ["unknown", "bottom", "top"];
const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

function align4(value) {
  return (value + 3) & ~3;
}

function requiredIntegerBytes(valueCount) {
  return valueCount <= 0x100 ? 1 : valueCount <= 0x10000 ? 2 : 4;
}

function integerArrayType(bytes) {
  return bytes === 1 ? Uint8Array : bytes === 2 ? Uint16Array : Uint32Array;
}

export function decodeBinaryOsf(buffer) {
  if (!IS_LITTLE_ENDIAN) {
    throw new Error("Binary OSF decoding requires a little-endian platform.");
  }
  if (!(buffer instanceof ArrayBuffer)) {
    throw new TypeError("Expected an ArrayBuffer.");
  }
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let magic = "";
  for (let index = 0; index < 8; index += 1) {
    magic += String.fromCharCode(bytes[index]);
  }
  if (magic !== OSF_BINARY_MAGIC) {
    throw new TypeError(`Invalid binary OSF magic: ${magic}.`);
  }

  const formatVersion = view.getUint32(8, true);
  const headerBytes = view.getUint32(12, true);
  const glyphCount = view.getUint32(16, true);
  const kerningCount = view.getUint32(20, true);
  const atlasTypeId = view.getUint32(24, true);
  const yOriginId = view.getUint32(28, true);
  const rightGlyphIdBytes = view.getUint32(76, true);
  const uniqueAdvanceCount = view.getUint32(80, true);
  const advanceIdBytes = view.getUint32(84, true);

  if (formatVersion !== OSF_BINARY_VERSION) {
    throw new RangeError(`Unsupported binary OSF version: ${formatVersion}.`);
  }
  if (headerBytes !== OSF_BINARY_HEADER_BYTES) {
    throw new RangeError(`Unsupported binary header size: ${headerBytes}.`);
  }
  const expectedRightGlyphIdBytes = requiredIntegerBytes(glyphCount);
  if (rightGlyphIdBytes !== expectedRightGlyphIdBytes) {
    throw new RangeError(
      `Expected ${expectedRightGlyphIdBytes}-byte right-glyph IDs for ${glyphCount} glyphs.`,
    );
  }
  if (uniqueAdvanceCount === 0 && kerningCount !== 0) {
    throw new RangeError("Kerning pairs require at least one advance value.");
  }
  if (advanceIdBytes !== requiredIntegerBytes(uniqueAdvanceCount)) {
    throw new RangeError("Invalid kerning-advance-ID element size.");
  }

  const layoutStart = headerBytes;
  const layoutLength = glyphCount * 4;
  const boundsStart = layoutStart + layoutLength * 4;
  const boundsLength = glyphCount * 8;
  const rightIdsStart = boundsStart + boundsLength * 4;
  const advanceIdsStart =
    rightIdsStart + kerningCount * rightGlyphIdBytes;
  const advanceValuesStart = align4(
    advanceIdsStart + kerningCount * advanceIdBytes,
  );
  const expectedBytes = advanceValuesStart + uniqueAdvanceCount * 4;
  if (buffer.byteLength !== expectedBytes) {
    throw new RangeError(
      `Expected ${expectedBytes} bytes, received ${buffer.byteLength}.`,
    );
  }

  const glyphLayout = new Float32Array(buffer, layoutStart, layoutLength);
  const glyphBounds = new Float32Array(buffer, boundsStart, boundsLength);
  const RightGlyphIdArray = integerArrayType(rightGlyphIdBytes);
  const AdvanceIdArray = integerArrayType(advanceIdBytes);
  const kerningRightGlyphIds = new RightGlyphIdArray(
    buffer,
    rightIdsStart,
    kerningCount,
  );
  const kerningAdvanceIds = new AdvanceIdArray(
    buffer,
    advanceIdsStart,
    kerningCount,
  );
  const kerningAdvanceValues = new Float32Array(
    buffer,
    advanceValuesStart,
    uniqueAdvanceCount,
  );

  return {
    atlasChecksum: new Uint8Array(
      buffer,
      88,
      OSF_ATLAS_CHECKSUM_BYTES,
    ),
    font: {
      formatVersion,
      atlas: {
        type: ATLAS_ID_TO_TYPE[atlasTypeId] ?? "unknown",
        distanceRange: view.getFloat32(40, true),
        distanceRangeMiddle: view.getFloat32(44, true),
        size: view.getFloat32(48, true),
        width: view.getUint32(32, true),
        height: view.getUint32(36, true),
        yOrigin: Y_ORIGIN_ID_TO_NAME[yOriginId] ?? "unknown",
      },
      metrics: {
        emSize: view.getFloat32(52, true),
        lineHeight: view.getFloat32(56, true),
        ascender: view.getFloat32(60, true),
        descender: view.getFloat32(64, true),
        underlineY: view.getFloat32(68, true),
        underlineThickness: view.getFloat32(72, true),
      },
      glyphCount,
      kerningCount,
      uniqueAdvanceCount,
    },
    glyphLayout,
    glyphBounds,
    kerningRightGlyphIds,
    kerningAdvanceIds,
    kerningAdvanceValues,
  };
}
