import * as THREE from 'three'
import gsap from 'gsap'
import ScrollTrigger from 'gsap/ScrollTrigger'
import {BMFontLoader, Text2DGeometry, createText2DMaterial} from "./base/font_library/three"

let uTime = new THREE.Uniform(0)
let planes = [];

let slideData = [];

let slideIndex = -1;
let scrollGroup = new THREE.Object3D();

export async function load(){
  const loader = new BMFontLoader();

  const { font, atlas } = await loader.loadAsync(
    "/fonts/chelsea/chelsea.json",
  );

  return {
    font, atlas
  }
};

export function init(engine, loadData){

  let slides = Array.from(document.querySelectorAll('.slide'));


  slideData = slides.map(( slide, i ) =>{
    let imageEle = slide.querySelector('img');
    let textEle = slide.querySelector('p');

    const slideGroup = new THREE.Object3D();
    slideGroup.position.z = i * 0.001;

    const texture = new THREE.Texture(imageEle);

    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    console.log("Running")
    // background
    const geometry = new THREE.PlaneGeometry(1,1);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime, 
      uProgress: new THREE.Uniform(i === 0 ? 0.3 : 0.),
      uScaleProgress: new THREE.Uniform(i === 0 ? 0.3 : 0.),
        tMap: new THREE.Uniform(texture),
        uPlaneSize: new THREE.Uniform(new THREE.Vector2(1, 1)),
        uImageSize: new THREE.Uniform(new THREE.Vector2(
          imageEle.naturalWidth,
          imageEle.naturalHeight
        ))
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 uDebug;
      uniform float uProgress;

      void main() {
        vec3 pos = position;
        vUv = uv;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProgress;
      uniform float uScaleProgress;
      varying vec4 uDebug;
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
        vec3 color = vec3(vUv.x);
        vec2 correctedUv = getCoverUv(( vUv - 0.5 ) * (.5 + uScaleProgress * 0.5) + 0.5 , uPlaneSize, uImageSize);
        vec4 tex = texture2D(tMap, correctedUv);

        vec2 scale = vec2(
          min(uPlaneSize.x / uPlaneSize.y, 1.0),
          min(uPlaneSize.y / uPlaneSize.x, 1.0)
        );

        vec2 fit = (vUv - 0.5) * scale;
        color = vec3(tex.rgb);

        
        float angle = atan(fit.y, fit.x);

        float edge = sin(angle * 8. + uTime + uProgress * 3.14 * 4.) * 0.5 + 0.5;

        float alpha = step(0.8 * ( 1. - uProgress ), length(fit ));
        alpha = step(max(0., ( 0.8 - edge * 0.1 ) * (1.- uProgress )), length(fit));
        // alpha = 1.;
        // color = vec3(fit.x);
        gl_FragColor = vec4(color, alpha);
      }
    `
  });

    const mesh = new THREE.Mesh(geometry, material);

    const textGeometry = new Text2DGeometry({
      font: loadData.font,
      text: textEle.innerText,
      size: 48,
      width: 600,
      lineHeight: 1.2,
      letterSpacing: -0.01, // quick fix
      align: "left",
    });

    const textMaterial = createText2DMaterial(loadData.atlas);
    textMaterial.uniforms.uColor.value = new THREE.Color( i % 2 === 0 ? 0xffffff : "#00228C");
    textMaterial.uniforms.uProgress = new THREE.Uniform(0);
    textMaterial.uniforms.uTime = uTime;

  textMaterial.fragmentShader= /* glsl */ `
    precision highp float;

    uniform sampler2D atlas;
    uniform vec3 uColor;
    uniform float uTime;

    varying vec2 vUv;
    varying vec2 vPlaneUv;
    varying vec4 vUvRect;
    uniform float uProgress;


    varying float vTextProgress;
     varying float vLineProgress;
     varying float vLineCharacterProgress;
    // varying float vLineWordProgress;
    float median(float r, float g, float b)
    {
        return max(min(r, g), min(max(r, g), b));
    }
vec2 g( vec2 n ) { return sin(n.x*n.y*vec2(12,17)+vec2(1,2)); }

float noise(vec2 p)
{
    const float kF = 2.0;  // make 6 to see worms
    
    vec2 i = floor(p);
	vec2 f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(sin(kF*dot(p,g(i+vec2(0,0)))),
               	   sin(kF*dot(p,g(i+vec2(1,0)))),f.x),
               mix(sin(kF*dot(p,g(i+vec2(0,1)))),
               	   sin(kF*dot(p,g(i+vec2(1,1)))),f.x),f.y);
}
    void main() {

      float glyphProgress = smoothstep((1.- vTextProgress ) * 0.8 , (1.- vTextProgress ) * 0.8 + 0.2, 1. - uProgress);

      vec2 uv = vUv;
      uv.x += sin(uTime + vPlaneUv.y * vPlaneUv.y + vTextProgress ) * vUvRect.z * 0.2;
      uv.y += cos(uTime + vPlaneUv.x * vPlaneUv.x + vTextProgress ) * vUvRect.w * 0.2;

      uv.y += -vUvRect.w * glyphProgress * 0.5;

      uv += -vUvRect.xy - vUvRect.zw*0.5;
      uv *= 1. + glyphProgress;
      uv += +vUvRect.xy + vUvRect.zw*0.5;

      uv.x = clamp(uv.x, vUvRect.x, vUvRect.x + vUvRect.z);
      uv.y = clamp(uv.y, vUvRect.y, vUvRect.y + vUvRect.w);


      // uv.x += sin(uTime) * 0.01;
      vec4 atlasSample = texture2D(atlas, uv);

      float glyphAlpha = step(0., atlasSample.a);

      vec3 c = vec3(atlasSample.rgb);
      c = vec3(atlasSample.a);

      float signedDistance = atlasSample.a - 0.5;
      float smoothing = 0.0;
      float alpha = smoothstep(
          - smoothing ,
          + smoothing ,
          signedDistance
      );

      float offset = noise(vPlaneUv* 2. - uTime + vTextProgress * 3.14) * 0.2;
      // alpha = step(0., signedDistance);
       alpha += smoothstep(
          - smoothing + offset ,
          + smoothing + offset,
          signedDistance
      ) * 0.2;
      
      // alpha *= 1.- smoothstep(vPlaneUv.y* 0.2 + 0.6, vPlaneUv.y * 0.2 + 0.8 , glyphProgress );

      vec3 color = uColor;
      float reveal = step(glyphProgress, noise(vPlaneUv * 2.) * 0.5 + 0.5);
      alpha *= reveal;

      // color = vec3(step(0.5, atlasSample.a));
      // alpha = 1.;

      gl_FragColor = vec4(
        color,
        alpha 
      );
    }
`

    const textMesh = new THREE.Mesh(textGeometry, textMaterial);

    slideGroup.add(mesh);
    slideGroup.add(textMesh);

    scrollGroup.add(slideGroup);

    engine.scene.add(scrollGroup);
    // if(i !== slideIndex){
    //   mesh.visible = false;
    //   textMesh.visible = false;
    // }

    return {
      elements: {
        image: imageEle,
        text: textEle,
      },
      meshes: {
        image: mesh,
        text: textMesh
      }
    };
  })


  window.addEventListener('click', ()=>{
    let nextSlideIndex = slideIndex + 1.;
    if(nextSlideIndex > 4) return


    const currentSlide = slideData[slideIndex];
    const nextSlide = slideData[nextSlideIndex];

    if(currentSlide){
      // currentSlide.meshes.image.visible = false;
      // currentSlide.meshes.text.visible = false;
    }

    const t1 = gsap.timeline();

    t1.fromTo(nextSlide.meshes.text.material.uniforms.uProgress, {value: 0}, {
      duration: 3,
      value: 1,
      ease: 'none'
    }, 0);

    t1.to(nextSlide.meshes.image.material.uniforms.uProgress,  {
      duration: 1,
      value: 1,
      ease: 'power2.out'
    }, 0);

    t1.to(nextSlide.meshes.image.material.uniforms.uScaleProgress,  {
      duration: 1.5,
      value: 1,
      ease: 'power2.out'
    }, 0);

    nextSlide.meshes.image.visible = true;
    nextSlide.meshes.text.visible = true;

    slideIndex += 1.;

  })
}

// Mapping works by finding values we know we have in common
function pixelToView(value, vp){
  return (value / vp.canvas.width) * vp.scene.width;
}

function elementToMesh(engine, element, plane){

    let rect = element.getBoundingClientRect()

    plane.scale.x = pixelToView(rect.width, engine.vp)
    plane.scale.y = pixelToView(rect.height, engine.vp)

    plane.position.x = pixelToView(rect.x, engine.vp) - engine.vp.scene.width/2 + plane.scale.x/2
    plane.position.y = -(pixelToView(rect.y + engine.lenis.scroll, engine.vp) - engine.vp.scene.height/2 + plane.scale.y/2)
    
    if(plane.material.uniforms.uPlaneSize)
      plane.material.uniforms.uPlaneSize.value.set(engine.vp.scene.width, engine.vp.scene.height)
}

export function resize(engine){

  slideData.forEach(( data, i )=>{
    elementToMesh(engine, data.elements.image, data.meshes.image);

    // Text
    const textEle = data.elements.text;
    const textMesh = data.meshes.text;

    const rect = textEle.getBoundingClientRect();

    let fontSize = pixelToView(32, engine.vp);
    let lineHeight = 1.2;

    textMesh.geometry.update({
      size: fontSize,
      lineHeight: lineHeight,
      width: pixelToView(rect.width, engine.vp)
    })
    // textMesh.scale.x = pixelToView(rect.width, engine.vp);
    // textMesh.scale.y = pixelToView(rect.height, engine.vp);

    textMesh.position.x = pixelToView(rect.x, engine.vp) - engine.vp.scene.width/2 ;
    textMesh.position.y = - ( pixelToView(rect.y+ engine.lenis.scroll, engine.vp) - engine.vp.scene.height/2);

    // textMesh.position.y +=  (fontSize ) * 0.2;

  })

  // Circle of text 
  planes.forEach(plane =>{
    plane.scale.set(engine.vp.scene.width * 0.5, engine.vp.scene.height * 0.5, 1.);

  })
}

export function tick(engine, time){

  scrollGroup.position.y = pixelToView(engine.lenis.scroll, engine.vp);
  uTime.value = time;

}
