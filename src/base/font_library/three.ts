import * as THREE from "three";
import {
  createTextBuffersInstanced,
  type CreateInstancedTextBuffersOptions,
} from "./create-text-buffers-instanced";
import {
  parseBMFont,
  parseMsdfAtlas,
  type BMFontJson,
  type DirectOsf,
} from "./index.ts";

export class Text2DGeometry extends THREE.InstancedBufferGeometry {
  options: CreateInstancedTextBuffersOptions;
  constructor(options: CreateInstancedTextBuffersOptions) {
    super();
    this.options = options;
    this.update()
  }
  update(partialOptions?: Partial<CreateInstancedTextBuffersOptions>){


    if(partialOptions){
      Object.assign(this.options, partialOptions)
    }

    const options = this.options;

    const result = createTextBuffersInstanced(options);

    console.log(result);
    // Shared unit quad: [0, 0] → [1, 1]
    this.setAttribute(
      "corner",
      new THREE.BufferAttribute(
        result.sharedGeometry.vertices,
        2,
      ),
    );

    this.setIndex(
      new THREE.BufferAttribute(
        result.sharedGeometry.indices,
        1,
      ),
    );

    // One vec4 per glyph:
    // x, yTop, width, height
    this.setAttribute(
      "positionSize",
      new THREE.InstancedBufferAttribute(
        result.instances.positionSize,
        4,
      ),
    );

    // One vec4 per glyph:
    // uLeft, vTop, uWidth, vHeight
    this.setAttribute(
      "uvRect",
      new THREE.InstancedBufferAttribute(
        result.instances.uvRect,
        4,
      ),
    );

    // Five interleaved floats per glyph:
    // text, word, line, lineCharacter, lineWord
    const progressBuffer = new THREE.InstancedInterleavedBuffer(
      result.instances.progress,
      5,
    );

    this.setAttribute(
      "progress",
      new THREE.InterleavedBufferAttribute(
        progressBuffer,
        4,
        0,
      ),
    );

    this.setAttribute(
      "lineWordProgress",
      new THREE.InterleavedBufferAttribute(
        progressBuffer,
        1,
        4,
      ),
    );

    this.instanceCount = result.instances.count;

    // Optional bounds for frustum culling.
    this.boundingBox = new THREE.Box3(
      new THREE.Vector3(0, -result.height, 0),
      new THREE.Vector3(result.width, 0, 0),
    );

    this.boundingSphere = new THREE.Sphere();
    this.boundingBox.getBoundingSphere(this.boundingSphere);
  }
}

export function createText2DMaterial(atlas: THREE.Texture){

  return new THREE.RawShaderMaterial({
    uniforms: {
      atlas: { value: atlas },
      uColor: { value: new THREE.Color("#ffffff") },
  },

  vertexShader: /* glsl */ `
    precision highp float;

    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;

    attribute vec2 corner;

    attribute vec4 positionSize;
    attribute vec4 uvRect;

    // text, word, line, line-character
    attribute vec4 progress;

    // Fifth progress component
    attribute float lineWordProgress;

    varying vec2 vUv;
    varying vec4 vUvRect;
    varying vec2 vPlaneUv;

    varying float vTextProgress;
    varying float vWordProgress;
    varying float vLineProgress;
    varying float vLineCharacterProgress;
    varying float vLineWordProgress;

    void main() {

    float fromTop = 1.0 - corner.y;

      vec2 position = vec2(
        positionSize.x + corner.x * positionSize.z,
        positionSize.y - fromTop * positionSize.w
      );

      vUv = vec2(
        ( uvRect.x + corner.x * uvRect.z ),
        1.- ( uvRect.y + fromTop * uvRect.w )
      );

      vUvRect = vec4(
        uvRect.x,
        1.-uvRect.y-uvRect.w,
          uvRect.z,
          uvRect.w
      );

      vPlaneUv = corner;

      vTextProgress = progress.x;
      vWordProgress = progress.y;
      vLineProgress = progress.z;
      vLineCharacterProgress = progress.w;
      vLineWordProgress = lineWordProgress;

      gl_Position =
        projectionMatrix *
        modelViewMatrix *
        vec4(position, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D atlas;
    uniform vec3 uColor;

    varying vec2 vUv;
    varying vec2 vPlaneUv;

    // varying float vTextProgress;
    // varying float vWordProgress;
    // varying float vLineProgress;
    // varying float vLineCharacterProgress;
    // varying float vLineWordProgress;

    void main() {
      vec4 atlasSample = texture2D(atlas, vUv);

      float glyphAlpha = step(0., atlasSample.a);

      float signedDistance = (atlasSample.a) - 0.5;
      float smoothing = 0.0;
      float alpha = smoothstep(-smoothing, smoothing, signedDistance);

      gl_FragColor = vec4(
        uColor,
        alpha 
      );
    }
  `,

    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export type LoadedBMFont = {
  font: DirectOsf;
  atlas: THREE.Texture;
};

export class BMFontLoader extends THREE.Loader<LoadedBMFont> {
  constructor(manager?: THREE.LoadingManager) {
    super(manager);
  }

  load(
    url: string,
    onLoad: (result: LoadedBMFont) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ): void {
    const fontLoader = new THREE.FileLoader(this.manager);
    fontLoader.setPath(this.path);
    fontLoader.setResponseType("json");
    fontLoader.setRequestHeader(this.requestHeader);
    fontLoader.setWithCredentials(this.withCredentials);

    fontLoader.loadAsync(url, onProgress)
      .then(async (fontData) => {
        const metadata = fontData as BMFontJson & {
          glyphs?: unknown[];
        };
        const isMsdfAtlas = Array.isArray(metadata.glyphs);
        const font = isMsdfAtlas
          ? parseMsdfAtlas(metadata as never)
          : parseBMFont(metadata);
        const atlasPage = isMsdfAtlas
          ? `${url.split("/").pop()!.replace(/\.json(?:\?.*)?$/, "")}.png`
          : metadata.pages[0];
        const atlasUrl = this.getAtlasUrl(url, atlasPage);

        const atlasLoader = new THREE.FileLoader(this.manager);
        atlasLoader.setPath(this.path);
        atlasLoader.setResponseType("blob");
        atlasLoader.setRequestHeader(this.requestHeader);
        atlasLoader.setWithCredentials(this.withCredentials);
        const atlasBlob = await atlasLoader.loadAsync(
          atlasUrl,
          onProgress,
        ) as unknown as Blob;

        // ImageBitmap uploads ignore Texture.flipY, so orient it while decoding.
        const image = await createImageBitmap(atlasBlob, {
          imageOrientation: "flipY",
        });
        const atlas = new THREE.Texture(image);

        atlas.flipY = false;
        atlas.colorSpace = THREE.NoColorSpace;
        atlas.minFilter = THREE.LinearFilter;
        atlas.magFilter = THREE.LinearFilter;
        atlas.generateMipmaps = false;
        atlas.needsUpdate = true;

        onLoad({ font, atlas });
      })
      .catch((error: unknown) => {
        onError?.(error);
      });
  }

  private getAtlasUrl(fontUrl: string, page: string): string {
    const fontUrlWithoutQuery = fontUrl.split("?", 1)[0];
    const slash = fontUrlWithoutQuery.lastIndexOf("/");
    return `${slash < 0 ? "" : fontUrlWithoutQuery.slice(0, slash + 1)}${page}`;
  }
}
