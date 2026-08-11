import type { DirectOsf } from "./types";

export const GLYPH_UNIT_QUAD = new Float32Array([
  0, 0,
  0, 1,
  1, 0,
  1, 1,
]);

export const GLYPH_UNIT_QUAD_INDICES = new Uint16Array([
  0, 2, 1,
  1, 2, 3,
]);

export type CreateInstancedTextBuffersOptions = {
  font: DirectOsf;
  scratch?: InstancedTextScratch;
  letterSpacing?: number;
  lineHeight?: number;
  size?: number;
  align?: "left" | "center" | "right";
  tabSize?: number;
  text: string;
  width?: number;
  wordSpacing?: number;
  yOrigin?: "lineTop" | "ascender" | "descender" | "middle";
};

export type InstancedTextScratch = {
  capacity: number;
  glyphIds: Uint16Array | Uint32Array;
  glyphX: Float32Array;
  wordStarts: Uint32Array;
  wordWidths: Float32Array;
  wordGaps: Float32Array;
  forcedLineBreaks: Uint32Array;
  lineStarts: Uint32Array;
  lineEnds: Uint32Array;
  lineWidths: Float32Array;
  lineWordStarts: Uint32Array;
};

function nextPowerOfTwo(value: number) {
  let capacity = 1;
  while (capacity < value) {
    capacity *= 2;
  }
  return capacity;
}

export function createInstancedTextScratch(
  font: DirectOsf,
  initialCapacity = 0,
): InstancedTextScratch {
  const capacity = nextPowerOfTwo(Math.max(1, initialCapacity));
  const GlyphIdArray =
    font.font.glyphCount < 0xffff ? Uint16Array : Uint32Array;

  return {
    capacity,
    glyphIds: new GlyphIdArray(capacity),
    glyphX: new Float32Array(capacity),
    wordStarts: new Uint32Array(capacity + 1),
    wordWidths: new Float32Array(capacity),
    wordGaps: new Float32Array(capacity),
    forcedLineBreaks: new Uint32Array(capacity + 1),
    lineStarts: new Uint32Array(capacity + 1),
    lineEnds: new Uint32Array(capacity + 1),
    lineWidths: new Float32Array(capacity + 1),
    lineWordStarts: new Uint32Array(capacity + 2),
  };
}

function ensureScratchCapacity(
  scratch: InstancedTextScratch,
  font: DirectOsf,
  requiredCapacity: number,
) {
  if (scratch.capacity >= requiredCapacity) {
    return scratch;
  }

  const expanded = createInstancedTextScratch(
    font,
    nextPowerOfTwo(requiredCapacity),
  );
  scratch.capacity = expanded.capacity;
  scratch.glyphIds = expanded.glyphIds;
  scratch.glyphX = expanded.glyphX;
  scratch.wordStarts = expanded.wordStarts;
  scratch.wordWidths = expanded.wordWidths;
  scratch.wordGaps = expanded.wordGaps;
  scratch.forcedLineBreaks = expanded.forcedLineBreaks;
  scratch.lineStarts = expanded.lineStarts;
  scratch.lineEnds = expanded.lineEnds;
  scratch.lineWidths = expanded.lineWidths;
  scratch.lineWordStarts = expanded.lineWordStarts;
  return scratch;
}

export function createTextBuffersInstanced({
  font,
  scratch: providedScratch,
  letterSpacing = 0,
  lineHeight = 1.4,
  size = 16,
  align = "left",
  tabSize = 4,
  text,
  width = 200,
  wordSpacing = 0,
  yOrigin = "ascender",
}: CreateInstancedTextBuffersOptions) {
  const { atlas, metrics, glyphCount } = font.font;
  const scale = size / metrics.emSize;
  const capacity = text.length;
  const scratch = ensureScratchCapacity(
    providedScratch ?? createInstancedTextScratch(font, capacity),
    font,
    capacity,
  );
  const glyphIdsStorage = scratch.glyphIds;
  const glyphXStorage = scratch.glyphX;
  const wordStartsStorage = scratch.wordStarts;
  const wordWidths = scratch.wordWidths;
  const wordGaps = scratch.wordGaps;
  const forcedLineBreaks = scratch.forcedLineBreaks;
  forcedLineBreaks.fill(0, 0, capacity + 1);

  let renderedGlyphCount = 0;
  let wordCount = 0;
  let currentWordStart = 0;
  let currentWordWidth = 0;
  let previousGlyphId = -1;
  let previousWasCarriageReturn = false;
  const spaceGlyphId =
    32 < font.unicodeToGlyphIdDirect.length
      ? font.unicodeToGlyphIdDirect[32]
      : font.missingGlyphId;
  const spaceAdvance =
    spaceGlyphId === font.missingGlyphId
      ? 0
      : font.glyphLayout[spaceGlyphId * 4 + 1] * scale;

  for (const character of text) {
    const unicode = character.codePointAt(0)!;
    if (unicode === 10 || unicode === 13) {
      if (unicode === 10 && previousWasCarriageReturn) {
        previousWasCarriageReturn = false;
        continue;
      }
      if (currentWordStart < renderedGlyphCount) {
        wordStartsStorage[wordCount] = currentWordStart;
        wordWidths[wordCount] = currentWordWidth;
        wordGaps[wordCount] = 0;
        wordCount += 1;
        currentWordStart = renderedGlyphCount;
        currentWordWidth = 0;
      }
      forcedLineBreaks[renderedGlyphCount] += 1;
      previousGlyphId = -1;
      previousWasCarriageReturn = unicode === 13;
      continue;
    }
    previousWasCarriageReturn = false;
    const isTab = unicode === 9;
    if (isTab) {
      const gap = spaceAdvance * tabSize + wordSpacing;
      if (currentWordStart < renderedGlyphCount) {
        wordStartsStorage[wordCount] = currentWordStart;
        wordWidths[wordCount] = currentWordWidth;
        wordGaps[wordCount] = gap;
        wordCount += 1;
        currentWordStart = renderedGlyphCount;
        currentWordWidth = 0;
      } else if (wordCount > 0 && forcedLineBreaks[renderedGlyphCount] === 0) {
        wordGaps[wordCount - 1] += gap;
      }
      previousGlyphId = -1;
      continue;
    }
    if (unicode >= font.unicodeToGlyphIdDirect.length) {
      continue;
    }

    const glyphId = font.unicodeToGlyphIdDirect[unicode];
    if (glyphId === font.missingGlyphId) {
      continue;
    }

    const layoutBase = glyphId * 4;
    const advance = font.glyphLayout[layoutBase + 1] * scale;

    if (font.glyphLayout[layoutBase] === 32) {
      const gap = advance + wordSpacing;
      if (currentWordStart < renderedGlyphCount) {
        wordStartsStorage[wordCount] = currentWordStart;
        wordWidths[wordCount] = currentWordWidth;
        wordGaps[wordCount] = gap;
        wordCount += 1;
        currentWordStart = renderedGlyphCount;
        currentWordWidth = 0;
      } else if (wordCount > 0 && forcedLineBreaks[renderedGlyphCount] === 0) {
        wordGaps[wordCount - 1] += gap;
      }
      previousGlyphId = -1;
      continue;
    }

    const kerning =
      previousGlyphId < 0
        ? 0
        : font.kerningDirect[
            previousGlyphId * glyphCount + glyphId
          ] * scale;
    const spacing = previousGlyphId < 0 ? 0 : letterSpacing;
    glyphIdsStorage[renderedGlyphCount] = glyphId;
    glyphXStorage[renderedGlyphCount] = currentWordWidth + kerning + spacing;
    renderedGlyphCount += 1;
    currentWordWidth += kerning + spacing + advance;
    previousGlyphId = glyphId;
  }

  if (currentWordStart < renderedGlyphCount) {
    wordStartsStorage[wordCount] = currentWordStart;
    wordWidths[wordCount] = currentWordWidth;
    wordGaps[wordCount] = 0;
    wordCount += 1;
  }
  wordStartsStorage[wordCount] = renderedGlyphCount;

  const lineStartsStorage = scratch.lineStarts;
  const lineEndsStorage = scratch.lineEnds;
  const lineWidthsStorage = scratch.lineWidths;
  const lineWordStarts = scratch.lineWordStarts;
  let lineCount = 0;
  let currentLineStart = 0;
  let currentLineWidth = 0;
  let currentLineWordStart = 0;

  const finishLine = (glyphEnd: number, nextWordIndex: number) => {
    lineStartsStorage[lineCount] = currentLineStart;
    lineEndsStorage[lineCount] = glyphEnd;
    lineWidthsStorage[lineCount] = currentLineWidth;
    lineWordStarts[lineCount] = currentLineWordStart;
    lineCount += 1;
    currentLineStart = glyphEnd;
    currentLineWidth = 0;
    currentLineWordStart = nextWordIndex;
  };

  for (let wordIndex = 0; wordIndex < wordCount; wordIndex += 1) {
    const wordStart = wordStartsStorage[wordIndex];
    const wordEnd = wordStartsStorage[wordIndex + 1];
    const wordWidth = wordWidths[wordIndex];

    for (let breakIndex = 0; breakIndex < forcedLineBreaks[wordStart]; breakIndex += 1) {
      finishLine(wordStart, wordIndex);
    }

    if (
      wordIndex > currentLineWordStart &&
      currentLineWidth + wordWidth > width
    ) {
      finishLine(wordStart, wordIndex);
    }

    for (let glyphIndex = wordStart; glyphIndex < wordEnd; glyphIndex += 1) {
      glyphXStorage[glyphIndex] += currentLineWidth;
    }
    currentLineWidth += wordWidth + wordGaps[wordIndex];
  }

  for (let breakIndex = 0; breakIndex < forcedLineBreaks[renderedGlyphCount]; breakIndex += 1) {
    finishLine(renderedGlyphCount, wordCount);
  }

  lineStartsStorage[lineCount] = currentLineStart;
  lineEndsStorage[lineCount] = renderedGlyphCount;
  lineWidthsStorage[lineCount] = currentLineWidth;
  lineWordStarts[lineCount] = currentLineWordStart;
  lineCount += 1;
  lineWordStarts[lineCount] = wordCount;

  const glyphIds = glyphIdsStorage.subarray(0, renderedGlyphCount);
  const glyphX = glyphXStorage.subarray(0, renderedGlyphCount);
  const lineStarts = lineStartsStorage.subarray(0, lineCount);
  const lineEnds = lineEndsStorage.subarray(0, lineCount);
  const lineWidths = lineWidthsStorage.subarray(0, lineCount);
  const wordStarts = wordStartsStorage.subarray(0, wordCount + 1);

  // x, yTop, width, height
  const positionSize = new Float32Array(renderedGlyphCount * 4);
  // uLeft, vTop, uWidth, vHeight
  const uvRect = new Float32Array(renderedGlyphCount * 4);
  // text, word, line, lineCharacter, lineWord
  const progress = new Float32Array(renderedGlyphCount * 5);
  const middleOffset =
    (-metrics.emSize + (metrics.lineHeight - metrics.emSize)) *
      scale *
      0.5 -
    lineHeight * size * 0.5 +
    metrics.emSize *
      (metrics.emSize / metrics.lineHeight) *
      scale *
      0.5;
  const verticalFontOffset =
    yOrigin === "ascender"
      ? -metrics.ascender * scale
      : yOrigin === "descender"
        ? -metrics.descender * scale
        : yOrigin === "lineTop"
          ? middleOffset - lineHeight * size * 0.5
          : middleOffset;

  for (let lineIndex = 0; lineIndex < lineCount; lineIndex += 1) {
    const lineStart = lineStarts[lineIndex];
    const lineEnd = lineEnds[lineIndex];
    const lineWidth = lineWidths[lineIndex];
    const firstWord = lineWordStarts[lineIndex];
    const lastWord = lineWordStarts[lineIndex + 1];
    const alignmentOffset =
      align === "center"
        ? -lineWidth * 0.5
        : align === "right"
          ? -lineWidth
          : 0;
    const lineY = -lineIndex * lineHeight * size + verticalFontOffset;

    for (let wordIndex = firstWord; wordIndex < lastWord; wordIndex += 1) {
      const wordStart = wordStarts[wordIndex];
      const wordEnd = wordStarts[wordIndex + 1];

      for (let glyphIndex = wordStart; glyphIndex < wordEnd; glyphIndex += 1) {
        const glyphId = glyphIds[glyphIndex];
        const boundsBase = glyphId * 8;
        const instanceOffset = glyphIndex * 4;
        positionSize[instanceOffset] =
          glyphX[glyphIndex] +
          alignmentOffset +
          font.glyphBounds[boundsBase] * scale;
        positionSize[instanceOffset + 1] =
          lineY + font.glyphBounds[boundsBase + 1] * scale;
        positionSize[instanceOffset + 2] =
          font.glyphBounds[boundsBase + 2] * scale;
        positionSize[instanceOffset + 3] =
          font.glyphBounds[boundsBase + 3] * scale;

        uvRect[instanceOffset] =
          font.glyphBounds[boundsBase + 4] / atlas.width;
        uvRect[instanceOffset + 1] =
          font.glyphBounds[boundsBase + 5] / atlas.height;
        uvRect[instanceOffset + 2] =
          font.glyphBounds[boundsBase + 6] / atlas.width;
        uvRect[instanceOffset + 3] =
          font.glyphBounds[boundsBase + 7] / atlas.height;

        const progressOffset = glyphIndex * 5;
        progress[progressOffset] =
          renderedGlyphCount <= 1
            ? 0
            : glyphIndex / (renderedGlyphCount - 1);
        progress[progressOffset + 1] =
          wordCount <= 1 ? 0 : wordIndex / (wordCount - 1);
        progress[progressOffset + 2] =
          lineCount <= 1 ? 0 : lineIndex / (lineCount - 1);
        progress[progressOffset + 3] =
          lineEnd - lineStart <= 1
            ? 0
            : (glyphIndex - lineStart) / (lineEnd - lineStart - 1);
        progress[progressOffset + 4] =
          lastWord - firstWord <= 1
            ? 0
            : (wordIndex - firstWord) / (lastWord - firstWord - 1);
      }
    }
  }

  return {
    layout: {
      glyphIds,
      glyphX,
      lineStarts,
      lineEnds,
      lineWidths,
      wordStarts,
    },
    instances: {
      positionSize,
      uvRect,
      progress,
      count: renderedGlyphCount,
    },
    sharedGeometry: {
      vertices: GLYPH_UNIT_QUAD,
      indices: GLYPH_UNIT_QUAD_INDICES,
    },
    width,
    height: lineCount * lineHeight * size,
  };
}

