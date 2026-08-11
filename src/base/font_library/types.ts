export type DecodedOsf = {
  atlasChecksum: Uint8Array;
  font: {
    formatVersion: number;
    atlas: {
      type: string;
      distanceRange: number;
      distanceRangeMiddle: number;
      size: number;
      width: number;
      height: number;
      yOrigin: string;
    };
    metrics: {
      emSize: number;
      lineHeight: number;
      ascender: number;
      descender: number;
      underlineY: number;
      underlineThickness: number;
    };
    glyphCount: number;
    kerningCount: number;
  };
  glyphLayout: Float32Array;
  glyphBounds: Float32Array;
  kerningRightGlyphIds: Uint8Array | Uint16Array | Uint32Array;
  kerningAdvances?: Float32Array;
  kerningAdvanceIds?: Uint8Array | Uint16Array | Uint32Array;
  kerningAdvanceValues?: Float32Array;
};

export type DirectOsf = Pick<
  DecodedOsf,
  "atlasChecksum" | "font" | "glyphLayout" | "glyphBounds"
> & {
  unicodeToGlyphIdDirect: Uint16Array | Uint32Array;
  missingGlyphId: number;
  kerningDirect: Float32Array;
};
