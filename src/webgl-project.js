import * as THREE from 'three'
import gsap from 'gsap'
import ScrollTrigger from 'gsap/ScrollTrigger'

let elements = [];
let planes = [];
let group = new THREE.Object3D();
let uTime = new THREE.Uniform(0)

export function init(engine){


  elements = Array.from(document.querySelectorAll(".webgl-image"));

  const geometry = new THREE.PlaneGeometry(1, 1, 20, 20);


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
        uProgress: new THREE.Uniform(0),
        tMap: new THREE.Uniform(texture),
        uPlaneSize: new THREE.Uniform(new THREE.Vector2(1, 1)),
        uImageSize: new THREE.Uniform(new THREE.Vector2(
          image.naturalWidth,
          image.naturalHeight
        ))
      },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
      #pragma engine threejs
      varying vec2 vUv;
      uniform float uProgress;
      varying vec4 vDebug;
      uniform float uTime;

      void main() {
        vUv = uv;
        vec3 pos = position;


        // float gradient = 1.- ( cos(( uv.y * 3.14/2. ) * (length(uv - 0.5) * 2.  + 0.5)) * 0.5 + 0.5 );
        float gradient = uv.y * uv.y;
        float progress = uProgress;
        float activation = smoothstep(0.  + gradient * 0.3, 0.8 + gradient * 0.2 , progress);
        pos.z += 20. - 20. * activation;
        // pos.y += sin(uv.x * 3.14) * 0.2 * sin(activation * 3.14);
        vDebug.x = gradient;
        vDebug.y = activation;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
      `,
      fragmentShader: /* glsl */ `
      #pragma engine threejs
      uniform float uProgress;
      varying vec2 vUv;
      varying vec4 vDebug;
      uniform sampler2D tMap;
      uniform vec2 uPlaneSize;
      uniform vec2 uImageSize;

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
        vec2 correctedUv = getCoverUv(vUv, uPlaneSize, uImageSize);
        vec4 tex = texture2D(tMap, correctedUv);
        float activation = step(uProgress, vUv.y);

        vec3 color = vec3(0.);
        color = tex.rgb;
        // color = vec3(length(vUv - 0.5));
        // color = vec3(vDebug.x);

        gl_FragColor = vec4(color, 1.);
      }
`,
    })
    const plane = new THREE.Mesh(geometry, material)

    if(i === 0){
      gsap.set(material.uniforms.uProgress, {
          value: 1,
          ease: 'none',
        })
    } else {
    gsap.fromTo(material.uniforms.uProgress,{
      value: 0,
    }, {
      value: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: element,
        start: 'top bottom',
        end: 'bottom 50%',
        scrub: true
      }
    })
    }

    group.add(plane);
    return plane;
  })


  engine.scene.add(group)
}

// Mapping works by finding values we know we have in common
function pixelToView(value, vp){
  return (value / vp.canvas.width) * vp.scene.width;
}
export function resize(engine){
  planes.forEach( (plane, i)=>{
    const element = elements[i];

    let rect = element.getBoundingClientRect()

    plane.scale.x = pixelToView(rect.width, engine.vp)
    plane.scale.y = pixelToView(rect.height, engine.vp)
    plane.material.uniforms.uPlaneSize.value.set(rect.width, rect.height)

    plane.position.x = pixelToView(rect.x, engine.vp) - engine.vp.scene.width/2 + plane.scale.x/2
    plane.position.y = -pixelToView(rect.y + engine.lenis.scroll, engine.vp) + engine.vp.scene.height/2 - plane.scale.y/2

  })

}

export function tick(engine, time){

  group.position.y = pixelToView(engine.lenis.scroll, engine.vp);
  uTime.value = time;

}
