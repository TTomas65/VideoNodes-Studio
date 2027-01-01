// The light around a scene, which is what metal and glass reflect: small studios built from
// glowing panels, so nothing has to be downloaded.
import * as THREE from 'three188';
import { RoomEnvironment } from 'three188/addons/environments/RoomEnvironment.js';

// [colour, strength, position, width, height]
const studios = {
  studio: { sky: '#20232b', panels: [['#ffffff', 5, [0, 8, 2], 10, 4], ['#ffffff', 3, [-9, 1, 3], 2.5, 12], ['#dfe8ff', 2, [9, 2, -2], 3, 10],
    ['#ffffff', 2.2, [-3.5, 2.5, 11], 3, 2.5], ['#ffffff', 0.9, [1.5, 0.2, 11], 5, 1.2], ['#aebcff', 1.4, [4.5, -2.5, 10], 4, 2],
    ['#8d93a3', 0.5, [0, -9, 0], 18, 18], ['#b9c0d4', 0.55, [0, 0, 13], 22, 14]] },
  softbox: { sky: '#121318', panels: [['#ffffff', 6, [-6, 4, 7], 6, 7], ['#ffffff', 2.5, [7, 1, 5], 3, 9], ['#ffffff', 4, [0, 9, -4], 12, 2]] },
  white: { sky: '#c9ccd4', panels: [['#ffffff', 2.4, [0, 9, 0], 16, 16], ['#ffffff', 1.4, [-9, 0, 3], 8, 14], ['#ffffff', 1.4, [9, 0, 3], 8, 14]] },
  warm: { sky: '#241a14', panels: [['#ffd9a8', 5, [-7, 5, 5], 6, 6], ['#ff9d5c', 2.5, [8, 0, -3], 4, 10], ['#fff2e0', 2, [0, 9, 0], 10, 5]] },
  cool: { sky: '#101a2a', panels: [['#cfe4ff', 5, [6, 6, 5], 7, 5], ['#5b8cff', 3, [-9, 0, -2], 3, 12], ['#eef6ff', 2, [0, 9, 0], 10, 5]] },
  sunset: { sky: '#3a2140', panels: [['#ff7a3d', 7, [-8, -0.5, -6], 10, 2.5], ['#ffb35c', 3, [9, 1, 2], 3, 8], ['#7b5cff', 1.6, [0, 9, 0], 14, 14],
    ['#ff4f8b', 1.4, [0, 2, -11], 16, 3]] },
  neon: { sky: '#07070d', panels: [['#00e5ff', 6, [-8, 1, 2], 0.8, 12], ['#ff2bd6', 6, [8, 1, 2], 0.8, 12], ['#7c4dff', 4, [0, 8, -3], 12, 0.8],
    ['#ffffff', 1.5, [0, 6, 8], 4, 1]] },
  night: { sky: '#04060c', panels: [['#a9c4ff', 3, [-6, 7, 3], 3, 3], ['#ffd08a', 1.5, [9, -2, -4], 1.5, 4], ['#27345c', 1, [0, 9, -6], 16, 6]] },
};

function studioScene({ sky, panels }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  const plane = new THREE.PlaneGeometry(1, 1);
  for (const [color, strength, position, width, height] of panels) {
    const surface = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(plane, surface);
    mesh.position.set(...position);
    mesh.scale.set(width, height, 1);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  return scene;
}

export function makeEnvironments(renderer) {
  const made = new Map();
  return (name) => {
    if (!made.has(name)) {
      const generator = new THREE.PMREMGenerator(renderer);
      const scene = name === 'room' ? new RoomEnvironment() : studioScene(studios[name] ?? studios.studio);
      made.set(name, generator.fromScene(scene, 0.03).texture);
      generator.dispose();
    }
    return made.get(name);
  };
}
