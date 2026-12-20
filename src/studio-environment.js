import { BackSide, BoxGeometry, Color, Float32BufferAttribute, MathUtils, Mesh, MeshBasicMaterial, Scene, SphereGeometry } from 'three';

export function makeStudioEnvironment(definition, pmrem) {
  const world = new Scene();
  const globe = new SphereGeometry(60, 32, 16);
  const vertices = globe.getAttribute('position');
  const rgb = [];
  for (let index = 0; index < vertices.count; index++) {
    const y = vertices.getY(index) / 60;
    const t = y < 0 ? Math.min(1, -y / .6) : Math.min(1, y / .65);
    const outer = y < 0 ? definition.sky.bottom : definition.sky.top;
    rgb.push(...definition.sky.horizon.map((channel, i) => MathUtils.lerp(channel, outer[i], t)));
  }
  globe.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  world.add(new Mesh(globe, new MeshBasicMaterial({ side: BackSide, vertexColors: true, toneMapped: false })));
  for (const { pos, size, color, intensity } of definition.lights) {
    const light = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({
      color: new Color(...color).multiplyScalar(intensity), toneMapped: false,
    }));
    light.position.set(...pos);
    world.add(light);
  }
  try { return pmrem.fromScene(world, .025); }
  finally { world.traverse(({ geometry, material }) => { geometry?.dispose(); material?.dispose(); }); }
}
