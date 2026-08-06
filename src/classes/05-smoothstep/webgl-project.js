import * as THREE from 'three'
import { Pane } from 'tweakpane'

const group = new THREE.Group();
const uTime = new THREE.Uniform(0);
let elements = [];
let planes = [];

  const pane = new Pane();
export function init(engine){
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 30);


  elements = Array.from(document.querySelectorAll(".webgl-image"));

  planes = elements.map((element, i) => {
    element.style.opacity = 0;
    const image = element.querySelector('img');
    const texture = new THREE.Texture(image);

    // texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;


  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime, 
        tMap: new THREE.Uniform(texture),
        uProgress: new THREE.Uniform(0.5),
        uPlaneSize: new THREE.Uniform(new THREE.Vector2(1, 1)),
        uImageSize: new THREE.Uniform(new THREE.Vector2(
          image.naturalWidth,
          image.naturalHeight
        ))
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
        // gradient = smoothstep(uv.y * .52 + 0., uv.y * 0.2 + 0.3 , uProgress);

        // Final gradient
        // gradient = smoothstep(uv.y * .5 , uv.y * 0.5 + 0.5 , uProgress);

        pos.z += gradient * 10.;
        uDebug.x = gradient;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform sampler2D tMap;
      uniform vec2 uPlaneSize;
      uniform vec2 uImageSize;
      varying vec4 uDebug;

      vec2 getCoverUv(vec2 uv, vec2 planeSize, vec2 imageSize) {
        float planeAspect = planeSize.x / planeSize.y;
        float imageAspect = imageSize.x / imageSize.y;

        vec2 scale = vec2(
          min(planeAspect / imageAspect, 1.0),
          min(imageAspect / planeAspect, 1.0)
        );

        return (uv - 0.5) * scale + 0.5;
      }

      void main() {
        vec3 color = vec3(vUv.x);
        vec2 correctedUv = getCoverUv(vUv, uPlaneSize, uImageSize);
        vec4 tex = texture2D(tMap, correctedUv);

        color = vec3(tex.rgb);
        color = vec3(uDebug.x);
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });


  pane.addBinding(material.uniforms.uProgress, "value", {
    label: "Progress",
    min: 0,
    max: 1,
    step: 0.01
  });
    let plane = new THREE.Mesh(geometry, material);

    group.add(plane);
    return plane;
  })
  

  engine.scene.add(group);
}

function pixelToView(value, vp){
  return (value / vp.canvas.width) * vp.scene.width;
}
export function resize(engine){
  planes.forEach( (plane, i)=>{
    const element = elements[i];

    let rect = element.getBoundingClientRect()

    plane.scale.x = pixelToView(rect.width, engine.vp)
    plane.scale.y = pixelToView(rect.height, engine.vp)

    plane.position.x = pixelToView(rect.x, engine.vp) - engine.vp.scene.width/2 + plane.scale.x/2
    plane.position.y = -(pixelToView(rect.y + engine.lenis.scroll, engine.vp) - engine.vp.scene.height/2 + plane.scale.y/2)
    plane.material.uniforms.uPlaneSize.value.set(rect.width, rect.height)

  })

}


export function tick(engine, time){
  group.position.y = pixelToView(engine.lenis.scroll, engine.vp);
  uTime.value = time;
}

