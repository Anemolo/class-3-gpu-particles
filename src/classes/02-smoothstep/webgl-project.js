import * as THREE from 'three'
import { Pane } from 'tweakpane'

const group = new THREE.Group();
const uTime = new THREE.Uniform(0);

export function init(engine){
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 30);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime, 
      uProgress: new THREE.Uniform(0)
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 uDebug;
      uniform float uProgress;

      void main() {
        vec3 pos = position;
        vUv = uv;
        // float gradient = smoothstep(0.  + gradient * 0.3, 0.8 + gradient * 0.2 , 0.5);
        float gradient = step(uProgress , uv.x);
        // gradient = smoothstep(0. , 1. ,uv.x);

        // Wrong
        // gradient = smoothstep(uProgress , 1. ,uv.x);
        // gradient = smoothstep(0. , uProgress ,uv.x);
        // gradient = smoothstep(uProgress , uProgress ,uv.x); // same as step


        // gradient = smoothstep(vUv.x , 1. , uProgress);
        // gradient = smoothstep(0. , vUv.x , uProgress);
        // gradient = smoothstep(uv.x * .5 , uv.x * 0.5 + 0.5 , uProgress);

        // Do your reflection with this line: 
        gradient = smoothstep(uv.y * .52 + 0., uv.y * 0.2 + 0.3 , uProgress);

        gradient = smoothstep(uv.y * .5 , uv.y * 0.5 + 0.5 , uProgress);

        pos.z += gradient * 10.;
         uDebug.x = gradient;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProgress;
      varying vec4 uDebug;

      void main() {
        vec3 color = vec3(vUv.x);

        color = vec3(uDebug.x);
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });

  let plane = new THREE.Mesh(geometry, material);

  const pane = new Pane();

  pane.addBinding(material.uniforms.uProgress, "value", {
    label: "Progress",
    min: 0,
    max: 1,
    step: 0.01
  });

  plane.scale.set(20, 20)
  group.add(plane);
  engine.scene.add(group);
}

export function resize(engine){
}

export function tick(engine, time){
  uTime.value = time;
}

