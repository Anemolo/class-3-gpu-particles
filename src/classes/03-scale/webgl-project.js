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


  })

}


export function tick(engine, time){
  uTime.value = time;
}

