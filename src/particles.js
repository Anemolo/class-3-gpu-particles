import * as THREE from 'three'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import {noise} from "./shader/noise";

const SIZE = 128

// show the effect
// show the event with the gradient
// Create the renderer
// Create the textures for the data
// Add the shaders
// Add the dependecies to the shaders

// Show them the CPU version
// Show them the GPU version

// Homework Modify the particles movement
// Homework video for the mouse effect.

// Background has alpha transparency
// Text has alpha transparency but no depthTest and DepthWrite
// My planes had no-transparency, but they had depthtest and depthWrite
// Result => Text rendered behind the background becase of render order,
// But the background was not rendered in the places where the rectangles where drawn
// So the text peaked through

const geometry = new THREE.PlaneGeometry();
const material = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true });

const temp = new THREE.Vector3();

function createRandomPosition(engine){
  temp.x = engine.interaction.mouse.x * engine.vp.scene.width -  engine.vp.scene.width/2;
  temp.y = -engine.interaction.mouse.y * engine.vp.scene.height +  engine.vp.scene.height/2;
  temp.x += Math.random() - 0.5;
  temp.y += Math.random() - 0.5;
  return temp; 
}

export function initParticlesCpu(engine){

  const particleCount = 3000;

  const particles = [];


  for(let i =0; i < particleCount; i++){
    const mesh = new THREE.Mesh(geometry, material);
    engine.scene.add(mesh);
    const initialPos = createRandomPosition(engine);

    mesh.scale.setScalar( Math.random());
    mesh.position.x = initialPos.x;
    mesh.position.y = initialPos.y;
    mesh.position.z = 1;
    mesh.renderOrder = 100;

    const particleData = {
      mesh,
      life: 100 * Math.random(),
    };

    particles.push(particleData);
  }

  function updateParticles(engine){

    particles.forEach(particle =>{

      if(particle.life <= 0){

        const initialPos = createRandomPosition(engine);

        particle.mesh.position.x = initialPos.x;
        particle.mesh.position.y = initialPos.y;

        particle.life = 100;
      } else {
        particle.life -= 1; 
      }

      particle.mesh.position.x += 0.1 * ( Math.random() - 0.5 );
      particle.mesh.position.y += 0.1 * ( Math.random() - 0.5 );

      particle.mesh.scale.setScalar(1.-Math.abs( ( particle.life / 100 ) * 2. - 1. ))

    })

  }


  return updateParticles;
}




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

    vec3 uvw =
      position.xyz * 0.5 + 0.5;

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

export function initParticlesWebgl(engine, sdfTexture){

  const size = 256;
  const gpuCompute = new GPUComputationRenderer(
    size,
    size,
    engine.renderer
  );

  const positionTexture = gpuCompute.createTexture();

  fillPositions(positionTexture);
  

  const positionVariable = gpuCompute.addVariable(
    'tPosition',
    positionShader,
    positionTexture
  );

  let uMouse = new THREE.Uniform(new THREE.Vector2());
  positionVariable.material.uniforms.uMouse = uMouse;
  positionVariable.material.uniforms.tVolume = new THREE.Uniform(sdfTexture);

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

  const mesh = new THREE.InstancedMesh(
    geometry,
    material,
    count
  )
  mesh.renderOrder = 10000;

  engine.scene.add(mesh);


  function updateParticles(){

    // starMesh.rotation.x += 0.01;
    // starMesh2.rotation.x += 0.01;
    uMouse.value.x = engine.interaction.mouse.x * engine.vp.scene.width -  engine.vp.scene.width/2;
    uMouse.value.y = -engine.interaction.mouse.y * engine.vp.scene.height +  engine.vp.scene.height/2;
    gpuCompute.compute();

    material.uniforms.uPositionTexture.value = gpuCompute.getCurrentRenderTarget(positionVariable).texture;

  }

  return updateParticles
}


