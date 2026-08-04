import * as THREE from 'three'
import { Pane } from 'tweakpane'

const group = new THREE.Group();
const uTime = new THREE.Uniform(0);

export function init(engine){
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 30);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime, 
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;

      void main() {
        vec3 pos = position;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;

      void main() {
        vec2 uv = vUv;
        vec3 color = vec3(uv.x);

        gl_FragColor = vec4(color, 1.0);
      }
    `
  });

  let plane = new THREE.Mesh(geometry, material);

  // const pane = new Pane();
  //
  // pane.addBinding(material.uniforms.uProgress, "value", {
  //   label: "Progress",
  //   min: 0,
  //   max: 1,
  //   step: 0.01
  // });

  plane.scale.set(20, 20)
  group.add(plane);
  engine.scene.add(group);
}

export function resize(engine){
}

export function tick(engine, time){
  uTime.value = time;
}
