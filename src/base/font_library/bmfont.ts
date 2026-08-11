import type { DirectOsf } from "./types";

type BMFontChar = {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  xoffset: number;
  yoffset: number;
  xadvance: number;
};

type BMFontKerning = {
  first: number;
  second: number;
  amount: number;
};

export type BMFontJson = {
  info: { size: number };
  common: {
    lineHeight: number;
    base: number;
    scaleW: number;
    scaleH: number;
    pages: number;
  };
  distanceField?: {
    fieldType?: string;
    distanceRange?: number;
  };
  pages: string[];
  chars: BMFontChar[];
  kernings?: BMFontKerning[];
};

/** Converts standard BMFont JSON into the data layout used by the text buffers. */
export function parseBMFont(data: BMFontJson): DirectOsf {
  if (!data?.info || !data.common || !Array.isArray(data.chars)) {
    throw new TypeError("Invalid BMFont JSON.");
  }
  if (data.common.pages !== 1 || data.pages?.length !== 1) {
    throw new Error("Only single-page BMFont atlases are supported.");
  }

  const emSize = Math.abs(data.info.size);
  if (!emSize) {
    throw new Error("BMFont info.size must be non-zero.");
  }

  const glyphCount = data.chars.length;
  const GlyphIdArray = glyphCount < 0xffff ? Uint16Array : Uint32Array;
  const missingGlyphId = GlyphIdArray === Uint16Array ? 0xffff : 0xffffffff;
  const maximumUnicode = data.chars.reduce(
    (maximum, glyph) => Math.max(maximum, glyph.id),
    0,
  );
  const unicodeToGlyphIdDirect = new GlyphIdArray(maximumUnicode + 1);
  unicodeToGlyphIdDirect.fill(missingGlyphId);

  const glyphLayout = new Float32Array(glyphCount * 4);
  const glyphBounds = new Float32Array(glyphCount * 8);

  data.chars.forEach((glyph, glyphId) => {
    unicodeToGlyphIdDirect[glyph.id] = glyphId;

    const layoutBase = glyphId * 4;
    glyphLayout[layoutBase] = glyph.id;
    glyphLayout[layoutBase + 1] = glyph.xadvance / emSize;

    const boundsBase = glyphId * 8;
    glyphBounds[boundsBase] = glyph.xoffset / emSize;
    glyphBounds[boundsBase + 1] =
      (data.common.base - glyph.yoffset) / emSize;
    glyphBounds[boundsBase + 2] = glyph.width / emSize;
    glyphBounds[boundsBase + 3] = glyph.height / emSize;
    glyphBounds[boundsBase + 4] = glyph.x;
    glyphBounds[boundsBase + 5] = glyph.y;
    glyphBounds[boundsBase + 6] = glyph.width;
    glyphBounds[boundsBase + 7] = glyph.height;
  });

  const kerningDirect = new Float32Array(glyphCount * glyphCount);
  for (const kerning of data.kernings ?? []) {
    if (
      kerning.first >= unicodeToGlyphIdDirect.length ||
      kerning.second >= unicodeToGlyphIdDirect.length
    ) {
      continue;
    }
    const left = unicodeToGlyphIdDirect[kerning.first];
    const right = unicodeToGlyphIdDirect[kerning.second];
    if (left !== missingGlyphId && right !== missingGlyphId) {
      kerningDirect[left * glyphCount + right] = kerning.amount / emSize;
    }
  }

  return {
    atlasChecksum: new Uint8Array(0),
    font: {
      formatVersion: 1,
      atlas: {
        type: data.distanceField?.fieldType ?? "bitmap",
        distanceRange: data.distanceField?.distanceRange ?? 0,
        distanceRangeMiddle: 0,
        size: emSize,
        width: data.common.scaleW,
        height: data.common.scaleH,
        yOrigin: "top",
      },
      metrics: {
        emSize: 1,
        lineHeight: data.common.lineHeight / emSize,
        ascender: data.common.base / emSize,
        descender: (data.common.base - data.common.lineHeight) / emSize,
        underlineY: 0,
        underlineThickness: 0,
      },
      glyphCount,
      kerningCount: data.kernings?.length ?? 0,
    },
    glyphLayout,
    glyphBounds,
    unicodeToGlyphIdDirect,
    missingGlyphId,
    kerningDirect,
  };
}
