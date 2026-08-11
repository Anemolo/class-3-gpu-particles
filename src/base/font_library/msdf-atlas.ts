import type { DirectOsf } from "./types";

type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type MsdfGlyph = {
  unicode: number;
  advance: number;
  planeBounds?: Bounds;
  atlasBounds?: Bounds;
};

export type MsdfAtlasJson = {
  atlas: {
    type: string;
    distanceRange: number;
    distanceRangeMiddle: number;
    size: number;
    width: number;
    height: number;
    yOrigin: "top" | "bottom";
  };
  metrics: {
    emSize: number;
    lineHeight: number;
    ascender: number;
    descender: number;
    underlineY: number;
    underlineThickness: number;
  };
  glyphs: MsdfGlyph[];
  kerning?: Array<{
    unicode1: number;
    unicode2: number;
    advance: number;
  }>;
};

/** Converts official msdf-atlas-gen JSON into the text-buffer data layout. */
export function parseMsdfAtlas(data: MsdfAtlasJson): DirectOsf {
  if (!data?.atlas || !data.metrics || !Array.isArray(data.glyphs)) {
    throw new TypeError("Invalid msdf-atlas-gen JSON.");
  }
  if (data.atlas.yOrigin !== "top") {
    throw new Error('The atlas must be generated with "-yorigin top".');
  }

  const glyphCount = data.glyphs.length;
  const GlyphIdArray = glyphCount < 0xffff ? Uint16Array : Uint32Array;
  const missingGlyphId = GlyphIdArray === Uint16Array ? 0xffff : 0xffffffff;
  const maximumUnicode = data.glyphs.reduce(
    (maximum, glyph) => Math.max(maximum, glyph.unicode),
    0,
  );
  const unicodeToGlyphIdDirect = new GlyphIdArray(maximumUnicode + 1);
  unicodeToGlyphIdDirect.fill(missingGlyphId);
  const glyphLayout = new Float32Array(glyphCount * 4);
  const glyphBounds = new Float32Array(glyphCount * 8);

  data.glyphs.forEach((glyph, glyphId) => {
    unicodeToGlyphIdDirect[glyph.unicode] = glyphId;
    const layoutBase = glyphId * 4;
    glyphLayout[layoutBase] = glyph.unicode;
    glyphLayout[layoutBase + 1] = glyph.advance;

    if (!glyph.planeBounds || !glyph.atlasBounds) return;
    const plane = glyph.planeBounds;
    const atlas = glyph.atlasBounds;
    const boundsBase = glyphId * 8;
    glyphBounds[boundsBase] = plane.left;
    glyphBounds[boundsBase + 1] = -plane.top;
    glyphBounds[boundsBase + 2] = plane.right - plane.left;
    glyphBounds[boundsBase + 3] = plane.bottom - plane.top;
    glyphBounds[boundsBase + 4] = atlas.left;
    glyphBounds[boundsBase + 5] = atlas.top;
    glyphBounds[boundsBase + 6] = atlas.right - atlas.left;
    glyphBounds[boundsBase + 7] = atlas.bottom - atlas.top;
  });

  const kerningDirect = new Float32Array(glyphCount * glyphCount);
  for (const kerning of data.kerning ?? []) {
    if (
      kerning.unicode1 >= unicodeToGlyphIdDirect.length ||
      kerning.unicode2 >= unicodeToGlyphIdDirect.length
    ) continue;
    const left = unicodeToGlyphIdDirect[kerning.unicode1];
    const right = unicodeToGlyphIdDirect[kerning.unicode2];
    if (left !== missingGlyphId && right !== missingGlyphId) {
      kerningDirect[left * glyphCount + right] = kerning.advance;
    }
  }

  return {
    atlasChecksum: new Uint8Array(0),
    font: {
      formatVersion: 1,
      atlas: data.atlas,
      metrics: {
        ...data.metrics,
        ascender: -data.metrics.ascender,
        descender: -data.metrics.descender,
        underlineY: -data.metrics.underlineY,
      },
      glyphCount,
      kerningCount: data.kerning?.length ?? 0,
    },
    glyphLayout,
    glyphBounds,
    unicodeToGlyphIdDirect,
    missingGlyphId,
    kerningDirect,
  };
}
