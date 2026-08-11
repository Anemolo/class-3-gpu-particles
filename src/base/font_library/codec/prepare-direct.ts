import type { DecodedOsf, DirectOsf } from "../types";

export function createDirectOsf(
  decoded: DecodedOsf,
): DirectOsf {
  const { glyphCount } = decoded.font;
  let maximumUnicode = 0;

  for (let glyphId = 0; glyphId < glyphCount; glyphId += 1) {
    const unicode = decoded.glyphLayout[glyphId * 4];
    if (unicode > maximumUnicode) {
      maximumUnicode = unicode;
    }
  }

  const GlyphIdArray = glyphCount < 0xffff ? Uint16Array : Uint32Array;
  const missingGlyphId =
    GlyphIdArray === Uint16Array ? 0xffff : 0xffffffff;
  const unicodeToGlyphIdDirect = new GlyphIdArray(maximumUnicode + 1);
  unicodeToGlyphIdDirect.fill(missingGlyphId);

  for (let glyphId = 0; glyphId < glyphCount; glyphId += 1) {
    const unicode = decoded.glyphLayout[glyphId * 4];
    unicodeToGlyphIdDirect[unicode] = glyphId;
  }

  const kerningDirect = new Float32Array(glyphCount * glyphCount);

  for (let leftGlyphId = 0; leftGlyphId < glyphCount; leftGlyphId += 1) {
    const layoutBase = leftGlyphId * 4;
    const start = decoded.glyphLayout[layoutBase + 2];
    const count = decoded.glyphLayout[layoutBase + 3];
    const end = start + count;
    const kerningRow = leftGlyphId * glyphCount;

    for (let index = start; index < end; index += 1) {
      const rightGlyphId = decoded.kerningRightGlyphIds[index];
      kerningDirect[kerningRow + rightGlyphId] =
        decoded.kerningAdvances
          ? decoded.kerningAdvances[index]
          : decoded.kerningAdvanceValues![decoded.kerningAdvanceIds![index]];
    }
  }

  return {
    atlasChecksum: decoded.atlasChecksum,
    font: decoded.font,
    glyphLayout: decoded.glyphLayout,
    glyphBounds: decoded.glyphBounds,
    unicodeToGlyphIdDirect,
    missingGlyphId,
    kerningDirect,
  };
}
