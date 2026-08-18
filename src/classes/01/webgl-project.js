import * as THREE from 'three'
import gsap from 'gsap'
import ScrollTrigger from 'gsap/ScrollTrigger'
import {BMFontLoader, Text2DGeometry, createText2DMaterial} from "../../base/font_library/three"

let uTime = new THREE.Uniform(0)

const geometry = new THREE.PlaneGeometry();
const material = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true });


  const particleCount = 3000;

  const particles = [];


const temp = new THREE.Vector3();
function createRandomPosition(engine){
  temp.x = engine.interaction.mouse.x * engine.vp.scene.width -  engine.vp.scene.width/2;
  temp.y = -engine.interaction.mouse.y * engine.vp.scene.height +  engine.vp.scene.height/2;
  temp.x += Math.random() - 0.5;
  temp.y += Math.random() - 0.5;
  return temp; 
}


export function init(engine, loadData){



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
}

export function resize(engine){


}

export function tick(engine, time){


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


