import * as THREE from 'three'
import gsap from 'gsap'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import {noise} from "./shader/noise";

let controls;
let gpuCompute;
let positionVariable;
let uMouse = new THREE.Uniform(new THREE.Vector2());
let mesh;

export async function load() {

  const json = await fetch('/volume-mini.json').then(r => r.json());

  const [width, height, depth] = json.userData.size;
  const data = new Float32Array(json.data);

  const sdfTexture = new THREE.Data3DTexture(
    data,
    width,
    height,
    depth
  );

  sdfTexture.format = THREE.RedFormat;
  sdfTexture.type = THREE.FloatType;

  sdfTexture.minFilter = THREE.LinearFilter;
  sdfTexture.magFilter = THREE.LinearFilter;

  sdfTexture.wrapS = THREE.ClampToEdgeWrapping;
  sdfTexture.wrapT = THREE.ClampToEdgeWrapping;
  sdfTexture.wrapR = THREE.ClampToEdgeWrapping;

  sdfTexture.unpackAlignment = 1;

  sdfTexture.needsUpdate = true;

  return {
    sdfTexture
  }
};



const positionShader = `
uniform float time;
uniform vec2 uMouse;

precision highp sampler3D;
uniform sampler3D tVolume;

${noise}

float sdf(vec3 p){
  return texture(tVolume, ( p -0.5 ) * 0.02 + 0.5).r;
}

vec3 sdfNormal(vec3 p) {
    float e = 2.0 / 128.0;

    return normalize(vec3(
        sdf(p + vec3(e, 0.0, 0.0)) - sdf(p - vec3(e, 0.0, 0.0)),
        sdf(p + vec3(0.0, e, 0.0)) - sdf(p - vec3(0.0, e, 0.0)),
        sdf(p + vec3(0.0, 0.0, e)) - sdf(p - vec3(0.0, 0.0, e))
    ));
}

void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;

    vec4 position = texture2D(tPosition, uv);
    position.xyz +=  curlNoise(position.xyz * 0.03) * 0.08;

    float d = sdf(position.xyz);
    vec3 n = sdfNormal(position.xyz);

    position.xyz -= d * n * 1.1;
  

    vec2 toMouse = position.xy - uMouse;
    float len = length(toMouse);
    len = smoothstep(10., 0., len);
    
    position.xy += normalize(position.xy - uMouse) * 0.63 * len;

    position.w += -0.01;
    if(position.w < 0.){
      position = vec4( snoiseVec3(position.xyz)* 20., 1.)   ;
      position.w = 1.;
      // position.xy += uMouse;
    }

    gl_FragColor = vec4(position);
}

`
function fillPositions(texture) {
  const data = texture.image.data

  for (let i = 0; i < data.length; i += 4) {
    data[i + 0] = (Math.random() - 0.5) * 40.01 // x
    data[i + 1] = (Math.random() - 0.5) * 40.01 // y
    data[i + 2] = (Math.random() - 0.5) * 40.01 // z
    data[i + 3] = Math.random() ;
  }
}
export function init(engine, loadData) {

  controls = new OrbitControls(engine.camera, engine.renderer.domElement);

  controls.enableDamping = true;
  controls.dampingFactor = 0.05;

  controls.enableZoom = true;
  controls.enablePan = true;
  controls.enableRotate = true;


  const size = 256;
  gpuCompute = new GPUComputationRenderer(
    size,
    size,
    engine.renderer
  );

  const positionTexture = gpuCompute.createTexture();

  fillPositions(positionTexture);
  

  positionVariable = gpuCompute.addVariable(
    'tPosition',
    positionShader,
    positionTexture
  );

  positionVariable.material.uniforms.uMouse = uMouse;
  positionVariable.material.uniforms.tVolume = new THREE.Uniform(loadData.sdfTexture);

  gpuCompute.setVariableDependencies(positionVariable, [
    positionVariable,
  ])

  const error = gpuCompute.init()

  if (error !== null) {
    console.error(error)
  }

  const count = size * size;
  const geometry = new THREE.BoxGeometry(0.25,0.25,0.25);

  // one vec2 per instance
  const references = new Float32Array(count * 2)

  for (let i = 0; i < count; i++) {
    const x = i % size
    const y = Math.floor(i / size)

    references[i * 2 + 0] = (x + 0.5) / size
    references[i * 2 + 1] = (y + 0.5) / size
  }

  geometry.setAttribute(
    'reference',
    new THREE.InstancedBufferAttribute(references, 2)
  )

  console.log(gpuCompute.getCurrentRenderTarget(positionVariable))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uPositionTexture: new THREE.Uniform(gpuCompute.getCurrentRenderTarget(positionVariable).texture),
    },
    vertexShader: `
    attribute vec2 reference;

    uniform sampler2D uPositionTexture;
    varying vec2 vUv;
    varying vec3 vNormal;

    vec2 rotate(vec2 v, float a) {
      float s = sin(a);
      float c = cos(a);
      mat2 m = mat2(c, s, -s, c);
      return m * v;
    }

    void main() {
        vec4 instanceData =
            texture2D(uPositionTexture, reference);

        vNormal = normal;

        vec3 transformed = position;
        transformed *= 1. - abs(instanceData.w * 2. - 1.);
        transformed.xy = rotate(transformed.xy, instanceData.w * 3.14 * 2. + instanceData.x);
        // transformed.xz = rotate(transformed.xy, instanceData.w * 3.14 * 2. + instanceData.y);

        // move whole plane to this simulated position
        transformed += instanceData.xyz;

        vUv = uv;
        gl_Position =
            projectionMatrix *
            modelViewMatrix *
            vec4(transformed, 1.0);
    }

    `,
    fragmentShader: /* glsl */`
    varying vec2 vUv;
    varying vec3 vNormal;
    void main(){

      vec3 color = vec3(vNormal * 0.5 + 0.5);

      gl_FragColor = vec4(color, 1. );
    }
    `,
    // depthWrite: false,
  // blending: THREE.AdditiveBlending,
  })

  mesh = new THREE.InstancedMesh(
    geometry,
    material,
    count
  )
  mesh.renderOrder = 10000;

  engine.scene.add(mesh);

}

export function resize(engine) {

}

export function tick(engine, time) {
    // starMesh.rotation.x += 0.01;
    // starMesh2.rotation.x += 0.01;
    uMouse.value.x = engine.interaction.mouse.x * engine.vp.scene.width -  engine.vp.scene.width/2;
    uMouse.value.y = -engine.interaction.mouse.y * engine.vp.scene.height +  engine.vp.scene.height/2;
    gpuCompute.compute();

    // positionVariable= mesh.material.uniforms.uPositionTexture.value = gpuCompute.getCurrentRenderTarget(positionVariable).texture;

  controls.update();


}
