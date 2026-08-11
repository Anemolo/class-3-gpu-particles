import type { DirectOsf } from "./types";

export type CreateNonInstancedTextBuffersOptions = {
  font: DirectOsf;
  scratch?: NonInstancedTextScratch;
  letterSpacing?: number;
  lineHeight?: number;
  size?: number;
  align?: "left" | "center" | "right";
  tabSize?: number;
  text: string;
  width?: number;
  wordSpacing?: number;
};

export type NonInstancedTextScratch = {
  capacity: number;
  glyphIds: Uint16Array | Uint32Array;
  glyphX: Float32Array;
  wordStarts: Uint32Array;
  wordWidths: Float32Array;
  wordGaps: Float32Array;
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

export function createNonInstancedTextScratch(
  font: DirectOsf,
  initialCapacity = 0,
): NonInstancedTextScratch {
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
    lineStarts: new Uint32Array(capacity),
    lineEnds: new Uint32Array(capacity),
    lineWidths: new Float32Array(capacity),
    lineWordStarts: new Uint32Array(capacity + 1),
  };
}

function ensureScratchCapacity(
  scratch: NonInstancedTextScratch,
  font: DirectOsf,
  requiredCapacity: number,
) {
  if (scratch.capacity >= requiredCapacity) {
    return scratch;
  }

  const expanded = createNonInstancedTextScratch(
    font,
    nextPowerOfTwo(requiredCapacity),
  );
  scratch.capacity = expanded.capacity;
  scratch.glyphIds = expanded.glyphIds;
  scratch.glyphX = expanded.glyphX;
  scratch.wordStarts = expanded.wordStarts;
  scratch.wordWidths = expanded.wordWidths;
  scratch.wordGaps = expanded.wordGaps;
  scratch.lineStarts = expanded.lineStarts;
  scratch.lineEnds = expanded.lineEnds;
  scratch.lineWidths = expanded.lineWidths;
  scratch.lineWordStarts = expanded.lineWordStarts;
  return scratch;
}

export function createTextBuffersNonInstanced(
  {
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
  }: CreateNonInstancedTextBuffersOptions,
) {
  const { atlas, metrics, glyphCount } = font.font;
  const scale = size / metrics.emSize;

  // UTF-16 length is a safe maximum without allocating a character array.
  const maximumGlyphCount = text.length;
  const scratch = ensureScratchCapacity(
    providedScratch ?? createNonInstancedTextScratch(font, maximumGlyphCount),
    font,
    maximumGlyphCount,
  );
  const glyphIdsStorage = scratch.glyphIds;
  const glyphXStorage = scratch.glyphX;
  const wordStartsStorage = scratch.wordStarts;
  const wordWidths = scratch.wordWidths;
  const wordGaps = scratch.wordGaps;

  let renderedGlyphCount = 0;
  let wordCount = 0;
  let currentWordStart = 0;
  let currentWordWidth = 0;
  let previousGlyphId = -1;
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
      } else if (wordCount > 0) {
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
    const isWhitespace = font.glyphLayout[layoutBase] === 32;

    if (isWhitespace) {
      const gap = advance + wordSpacing;
      if (currentWordStart < renderedGlyphCount) {
        wordStartsStorage[wordCount] = currentWordStart;
        wordWidths[wordCount] = currentWordWidth;
        wordGaps[wordCount] = gap;
        wordCount += 1;
        currentWordStart = renderedGlyphCount;
        currentWordWidth = 0;
      } else if (wordCount > 0) {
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

  for (let wordIndex = 0; wordIndex < wordCount; wordIndex += 1) {
    const wordStart = wordStartsStorage[wordIndex];
    const wordEnd = wordStartsStorage[wordIndex + 1];
    const wordWidth = wordWidths[wordIndex];

    if (
      wordIndex > currentLineWordStart &&
      currentLineWidth + wordWidth > width
    ) {
      lineStartsStorage[lineCount] = currentLineStart;
      lineEndsStorage[lineCount] = wordStart;
      lineWidthsStorage[lineCount] = currentLineWidth;
      lineWordStarts[lineCount] = currentLineWordStart;
      lineCount += 1;
      currentLineStart = wordStart;
      currentLineWidth = 0;
      currentLineWordStart = wordIndex;
    }

    for (let glyphIndex = wordStart; glyphIndex < wordEnd; glyphIndex += 1) {
      glyphXStorage[glyphIndex] += currentLineWidth;
    }
    currentLineWidth += wordWidth + wordGaps[wordIndex];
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
  // Includes a final sentinel so word end = wordStarts[word + 1].
  const wordStarts = wordStartsStorage.subarray(0, wordCount + 1);

  const IndexArray =
    renderedGlyphCount * 4 <= 0x10000 ? Uint16Array : Uint32Array;
  const buffers = {
    index: new IndexArray(renderedGlyphCount * 6),
    position: new Float32Array(renderedGlyphCount * 12),
    uv: new Float32Array(renderedGlyphCount * 8),
    uvMask: new Float32Array(renderedGlyphCount * 16),
    inTextProgress: new Float32Array(renderedGlyphCount * 12),
    inLineProgress: new Float32Array(renderedGlyphCount * 12),
  };

  const verticalFontOffset =
    (-metrics.emSize + (metrics.lineHeight - metrics.emSize)) *
      scale *
      0.5 -
    lineHeight * size * 0.5 +
    metrics.emSize *
      (metrics.emSize / metrics.lineHeight) *
      scale *
      0.5;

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
    const lineY =
      -lineIndex * lineHeight * size + verticalFontOffset;

    for (let wordIndex = firstWord; wordIndex < lastWord; wordIndex += 1) {
      const wordStart = wordStarts[wordIndex];
      const wordEnd = wordStarts[wordIndex + 1];

      for (let glyphIndex = wordStart; glyphIndex < wordEnd; glyphIndex += 1) {
        const glyphId = glyphIds[glyphIndex];
        const boundsBase = glyphId * 8;
        const planeLeft = font.glyphBounds[boundsBase];
        const planeTop = font.glyphBounds[boundsBase + 1];
        const glyphWidth = font.glyphBounds[boundsBase + 2] * scale;
        const glyphHeight = font.glyphBounds[boundsBase + 3] * scale;

        const x =
          glyphX[glyphIndex] + alignmentOffset + planeLeft * scale;
        const y = lineY + planeTop * scale;

        const positionOffset = glyphIndex * 12;
        const xRight = x + glyphWidth;
        const yBottom = y - glyphHeight;
        buffers.position[positionOffset] = x;
        buffers.position[positionOffset + 1] = yBottom;
        buffers.position[positionOffset + 2] = 0;
        buffers.position[positionOffset + 3] = x;
        buffers.position[positionOffset + 4] = y;
        buffers.position[positionOffset + 5] = 0;
        buffers.position[positionOffset + 6] = xRight;
        buffers.position[positionOffset + 7] = yBottom;
        buffers.position[positionOffset + 8] = 0;
        buffers.position[positionOffset + 9] = xRight;
        buffers.position[positionOffset + 10] = y;
        buffers.position[positionOffset + 11] = 0;

        const vertexOffset = glyphIndex * 4;
        const indexOffset = glyphIndex * 6;
        buffers.index[indexOffset] = vertexOffset;
        buffers.index[indexOffset + 1] = vertexOffset + 2;
        buffers.index[indexOffset + 2] = vertexOffset + 1;
        buffers.index[indexOffset + 3] = vertexOffset + 1;
        buffers.index[indexOffset + 4] = vertexOffset + 2;
        buffers.index[indexOffset + 5] = vertexOffset + 3;

        const textProgress =
          renderedGlyphCount <= 1
            ? 0
            : glyphIndex / (renderedGlyphCount - 1);
        const wordProgress =
          wordCount <= 1 ? 0 : wordIndex / (wordCount - 1);
        const lineProgress =
          lineCount <= 1 ? 0 : lineIndex / (lineCount - 1);
        const lineWordProgress =
          lastWord - firstWord <= 1
            ? 0
            : (wordIndex - firstWord) / (lastWord - firstWord - 1);
        const lineCharProgress =
          lineEnd - lineStart <= 1
            ? 0
            : (glyphIndex - lineStart) / (lineEnd - lineStart - 1);

        for (let vertex = 0; vertex < 4; vertex += 1) {
          const progressOffset = positionOffset + vertex * 3;
          buffers.inTextProgress[progressOffset] = textProgress;
          buffers.inTextProgress[progressOffset + 1] = wordProgress;
          buffers.inTextProgress[progressOffset + 2] = lineProgress;
          buffers.inLineProgress[progressOffset] = lineCharProgress;
          buffers.inLineProgress[progressOffset + 1] = lineWordProgress;
          buffers.inLineProgress[progressOffset + 2] = 0;
        }

        const atlasLeft = font.glyphBounds[boundsBase + 4];
        const atlasTop = font.glyphBounds[boundsBase + 5];
        const atlasWidth = font.glyphBounds[boundsBase + 6];
        const atlasHeight = font.glyphBounds[boundsBase + 7];
        const u = atlasLeft / atlas.width;
        const uRight = (atlasLeft + atlasWidth) / atlas.width;
        const v = atlasTop / atlas.height;
        const vBottom = (atlasTop - atlasHeight) / atlas.height;
        const uvOffset = glyphIndex * 8;
        buffers.uv[uvOffset] = u;
        buffers.uv[uvOffset + 1] = vBottom;
        buffers.uv[uvOffset + 2] = u;
        buffers.uv[uvOffset + 3] = v;
        buffers.uv[uvOffset + 4] = uRight;
        buffers.uv[uvOffset + 5] = vBottom;
        buffers.uv[uvOffset + 6] = uRight;
        buffers.uv[uvOffset + 7] = v;

        const maskOffset = glyphIndex * 16;
        for (let vertex = 0; vertex < 4; vertex += 1) {
          const vertexMaskOffset = maskOffset + vertex * 4;
          buffers.uvMask[vertexMaskOffset] = u;
          buffers.uvMask[vertexMaskOffset + 1] = uRight;
          buffers.uvMask[vertexMaskOffset + 2] = v;
          buffers.uvMask[vertexMaskOffset + 3] = v + (v - vBottom);
        }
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
    buffers,
    width,
    height: lineCount * lineHeight * size,
  };
}
