// model-to-sdf.js
//
// Usage:
// node model-to-sdf.js model.glb output.json 64
//
// Install:
// npm i three three-mesh-bvh

import fs from 'node:fs';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { MeshBVH } from 'three-mesh-bvh';

const input = process.argv[2];
const output = process.argv[3] ?? 'volume.json';
const resolution = Number(process.argv[4] ?? 64 * 2);

globalThis.self = globalThis;

if (!input) {
  console.error(
    'Usage: node model-to-sdf.js model.glb output.json 64'
  );

  process.exit(1);
}

// ------------------------------------------------------------
// Configuration
// ------------------------------------------------------------

// SDF texture always represents:
//
// -1 -> +1
//
// on X/Y/Z.
const VOLUME_MIN = -1;
const VOLUME_MAX = 1;

// Largest model dimension after normalization.
//
// 1.6 means:
//
// model:  -0.8 -> +0.8
// volume: -1.0 -> +1.0
//
// leaving 0.2 padding on each side.
const MODEL_SIZE = 1.6;

// Used when deduplicating intersections that correspond
// to essentially the same surface crossing.
const HIT_EPSILON = 1e-5;

// Slight ray offset to avoid starting exactly on a triangle.
const RAY_EPSILON = 1e-6;

// ------------------------------------------------------------
// Load GLB
// ------------------------------------------------------------

async function loadGLB(filename) {
  const file = fs.readFileSync(filename);

  const arrayBuffer = file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength
  );

  const loader = new GLTFLoader();

  return new Promise((resolve, reject) => {
    loader.parse(
      arrayBuffer,
      '',
      resolve,
      reject
    );
  });
}

// ------------------------------------------------------------
// Merge all meshes into one geometry.
// World transforms are baked into the positions.
// ------------------------------------------------------------

function getMergedGeometry(root) {
  root.updateMatrixWorld(true);

  const geometries = [];

  root.traverse((object) => {
    if (!object.isMesh) return;

    const geometry =
      object.geometry.clone();

    geometry.applyMatrix4(
      object.matrixWorld
    );

    const clean =
      new THREE.BufferGeometry();

    clean.setAttribute(
      'position',
      geometry.attributes.position.clone()
    );

    if (geometry.index) {
      clean.setIndex(
        geometry.index.clone()
      );
    }

    geometries.push(clean);
  });

  if (geometries.length === 0) {
    throw new Error(
      'No meshes found in model.'
    );
  }

  const merged =
    mergeGeometries(
      geometries,
      false
    );

  if (!merged) {
    throw new Error(
      'Failed to merge geometries.'
    );
  }

  return merged;
}

// ------------------------------------------------------------
// Normalize model
//
// 1. Center at origin.
// 2. Find largest bounding-box dimension.
// 3. Uniformly scale all dimensions based on that.
// 4. Largest dimension becomes MODEL_SIZE.
//
// Example:
//
// original size:
// [10, 5, 2]
//
// normalized:
// [1.6, 0.8, 0.32]
//
// So proportions stay intact.
// ------------------------------------------------------------

function normalizeGeometry(geometry) {
  geometry.computeBoundingBox();

  const bounds =
    geometry.boundingBox;

  const size =
    new THREE.Vector3();

  const center =
    new THREE.Vector3();

  bounds.getSize(size);
  bounds.getCenter(center);

  const maxSize =
    Math.max(
      size.x,
      size.y,
      size.z
    );

  if (maxSize <= 0) {
    throw new Error(
      'Model bounds have zero size.'
    );
  }

  // Center at origin.
  geometry.translate(
    -center.x,
    -center.y,
    -center.z
  );

  // Uniform scale.
  const scale =
    MODEL_SIZE / maxSize;

  geometry.scale(
    scale,
    scale,
    scale
  );

  geometry.computeBoundingBox();

  const normalizedSize =
    new THREE.Vector3();

  geometry.boundingBox.getSize(
    normalizedSize
  );

  console.log(
    'Original size:',
    size.toArray()
  );

  console.log(
    'Normalized size:',
    normalizedSize.toArray()
  );

  console.log(
    'Normalized bounds:',
    geometry.boundingBox.min.toArray(),
    geometry.boundingBox.max.toArray()
  );
}

// ------------------------------------------------------------
// Count unique surface crossings.
//
// Raw raycasting can occasionally give two intersections
// at effectively the same location, especially around shared
// triangle edges.
//
// We sort by distance and merge hits that are almost identical.
// ------------------------------------------------------------

function countUniqueIntersections(
  intersections
) {
  if (intersections.length === 0) {
    return 0;
  }

  intersections.sort(
    (a, b) =>
      a.distance - b.distance
  );

  let count = 1;

  let lastDistance =
    intersections[0].distance;

  for (
    let i = 1;
    i < intersections.length;
    i++
  ) {
    const distance =
      intersections[i].distance;

    if (
      Math.abs(
        distance - lastDistance
      ) > HIT_EPSILON
    ) {
      count++;

      lastDistance =
        distance;
    }
  }

  return count;
}

// ------------------------------------------------------------
// Generate the signed distance field.
//
// Negative = inside
// Positive = outside
// Zero     = surface
// ------------------------------------------------------------

function generateSDF(
  geometry,
  resolution
) {
  console.log(
    'Building BVH...'
  );

  const bvh =
    new MeshBVH(
      geometry
    );

  const voxelCount =
    resolution *
    resolution *
    resolution;

  const data =
    new Float32Array(
      voxelCount
    );

  const point =
    new THREE.Vector3();

  const closestResult = {};

  // Deliberately non-axis-aligned.
  //
  // This reduces the odds of rays repeatedly lining up
  // with edges / vertices in regular meshes.
  const rayDirection =
    new THREE.Vector3(
      1.0,
      0.371390676,
      0.694210421
    ).normalize();

  const ray =
    new THREE.Ray();

  const volumeSize =
    VOLUME_MAX -
    VOLUME_MIN;

  const step =
    volumeSize /
    resolution;

  let index = 0;

  for (
    let z = 0;
    z < resolution;
    z++
  ) {
    const pz =
      VOLUME_MIN +
      (z + 0.5) *
      step;

    for (
      let y = 0;
      y < resolution;
      y++
    ) {
      const py =
        VOLUME_MIN +
        (y + 0.5) *
        step;

      for (
        let x = 0;
        x < resolution;
        x++
      ) {
        const px =
          VOLUME_MIN +
          (x + 0.5) *
          step;

        point.set(
          px,
          py,
          pz
        );

        // ----------------------------------------
        // Unsigned distance
        // ----------------------------------------

        const closest =
          bvh.closestPointToPoint(
            point,
            closestResult
          );

        if (!closest) {
          data[index++] = 0;

          continue;
        }

        const distance =
          closest.distance;

        // ----------------------------------------
        // Inside / outside test
        // ----------------------------------------

        ray.origin
          .copy(point)
          .addScaledVector(
            rayDirection,
            RAY_EPSILON
          );

        ray.direction.copy(
          rayDirection
        );

        const intersections =
          bvh.raycast(
            ray,
            THREE.DoubleSide
          );

        const crossingCount =
          countUniqueIntersections(
            intersections
          );

        const inside =
          crossingCount % 2 === 1;

        data[index++] =
          inside
            ? -distance
            : distance;
      }
    }

    const progress =
      Math.round(
        ((z + 1) /
          resolution) *
          100
      );

    console.log(
      `${progress}%`
    );
  }

  return data;
}

// ------------------------------------------------------------
// Main
// ------------------------------------------------------------

const gltf =
  await loadGLB(input);

console.log(
  'Preparing geometry...'
);

const geometry =
  getMergedGeometry(
    gltf.scene
  );

const triangleCount =
  geometry.index
    ? geometry.index.count / 3
    : geometry.attributes.position.count / 3;

console.log(
  `Triangles: ${triangleCount}`
);

console.log(
  'Normalizing geometry...'
);

normalizeGeometry(
  geometry
);

console.log(
  `Generating ${resolution}³ SDF...`
);

const data =
  generateSDF(
    geometry,
    resolution
  );

console.log(
  'Writing JSON...'
);

const json = {
  data: Array.from(data),

  userData: {
    size: [
      resolution,
      resolution,
      resolution
    ]
  }
};

fs.writeFileSync(
  output,
  JSON.stringify(json)
);

console.log(
  `Done: ${output}`
);
