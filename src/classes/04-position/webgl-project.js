import * as THREE from 'three'
import { Pane } from 'tweakpane'

const group = new THREE.Group();
const uTime = new THREE.Uniform(0);
let elements = [];
let planes = [];

export function init(engine){
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 30);


  elements = Array.from(document.querySelectorAll(".webgl-image"));

  planes = elements.map((element, i) => {
    const material = new THREE.MeshBasicMaterial({color: 0x00ff00})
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

  })

}


export function tick(engine, time){
  group.position.y = pixelToView(engine.lenis.scroll, engine.vp);
  uTime.value = time;
}

