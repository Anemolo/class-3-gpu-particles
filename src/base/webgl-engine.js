import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Pane } from 'tweakpane'

import {lenis} from "./lenis.js";
import gsap from 'gsap'
import {debounce, waitForAssets} from "./utils"

export function setupEngine(project){
  const wrapper = document.getElementById("canvas-wrapper");
  const canvas = document.getElementById("canvas")

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000)
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas, alpha: true })

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  camera.position.set(0, 0, 50)

  const vp = {
    canvas: {
      width: wrapper.offsetWidth,
      height: wrapper.offsetHeight,
      dpr: Math.min(window.devicePixelRatio, 2)
    },
    scene: {
      width: 1,
      height: 1
    },
    screen: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    resized: true,
  }

  const interaction = {
    mouse: { 
      x: -100,
      y: -100,
    }

  }



  const engine = {
    renderer, scene, camera, vp, canvas, wrapper, lenis, interaction
  }

  function onResize() {
    vp.screen.width = window.innerWidth;
    vp.screen.height = window.innerHeight;
    vp.resized = true;
  }

  function onPointerMove(ev){

    interaction.mouse.x = ev.clientX / vp.screen.width;
    interaction.mouse.y = ev.clientY / vp.screen.height;

  }

  const debouncedOnResize = debounce(onResize);

  function getViewSizeAtDepth(
    camera,
    depth 
  ) {
    const height =
      2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;

    const width = height * camera.aspect;

    return { width, height };
  }


  function tick(time){

    if(vp.resized){


      vp.canvas.width = wrapper.offsetWidth;
      vp.canvas.height = wrapper.offsetHeight;

      let pixelRatio = Math.min(window.devicePixelRatio, 2);

      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(vp.canvas.width, vp.canvas.height, false);

      let aspect = vp.canvas.width / vp.canvas.height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();


      const viewSize = getViewSizeAtDepth(camera, camera.position.z);

      vp.scene.width = viewSize.width;
      vp.scene.height = viewSize.height;

      project.resize(engine);

      vp.resized = false;

    }

    lenis.raf(time * 1000); // Convert time from seconds to milliseconds
    project.tick(engine, time);
    renderer.render(scene, camera)
  }


  // Start 
  async function start(){
    const waiting = waitForAssets();
    const projectWaiting = project.load ? project.load() : Promise.resolve();

    await waiting;
    const projectData = await projectWaiting;

    project.init(engine, projectData);
    window.addEventListener('resize', debouncedOnResize);
    window.addEventListener('pointermove', onPointerMove);
    gsap.ticker.add(tick)
  }
  return start;
}



