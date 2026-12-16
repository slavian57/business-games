import * as T from './vendor/three.module.min.js';
import { source, mirrors, stations, shields, size, point } from './optics.mjs';
import { departureStart, launchDuration, makeRocket, pilotEnd, reducedLaunchDuration } from './rocket.mjs?v=current';
import { loadBrandMark, makeSpace } from './space.mjs';

const yAxis = point(0, 1, 0);
const solid = (color, roughness = .73, metalness = .17) => new T.MeshStandardMaterial({ color, roughness, metalness });
const light = (color, extra) => new T.MeshBasicMaterial({ color, toneMapped: false, ...extra });
const iron = solid(0x26373e);
const slate = solid(0x485e66);
const steel = solid(0x7d9291);
const brass = solid(0xa8714a);
const glass = solid(0x7aaab8, .26, .44);
const amberGlass = solid(0xd99f66, .32, .36);
const amber = light(0xffcb82);
const currentShape = new T.SphereGeometry(1, 12, 8);

function model(parent, geometry, material, at, shadow = false) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.copy(at);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function group(parent) {
  const root = new T.Group();
  parent.add(root);
  return root;
}

function block(parent, material, at, width, height, depth, shadow = false) {
  return model(parent, new T.BoxGeometry(width, height, depth), material, at, shadow);
}

function cylinder(parent, material, at, top, base, height, sides = 20) {
  return model(parent, new T.CylinderGeometry(top, base, height, sides), material, at, true);
}

function segment(parent, material, from, to, radius) {
  const vector = to.clone().sub(from);
  const mesh = model(parent, new T.CylinderGeometry(radius, radius, vector.length(), 8), material, from.clone().lerp(to, .5));
  mesh.quaternion.setFromUnitVectors(yAxis, vector.normalize());
  return mesh;
}

function outline(x, z, cut) {
  return [[-x + cut, -z], [x - cut, -z], [x, -z + cut], [x, z - cut], [x - cut, z], [-x + cut, z], [-x, z - cut], [-x, -z + cut]];
}

function platform(world, material, x, z, bottom, depth) {
  const perimeter = outline(x, z, 1.33).map(([x, z]) => new T.Vector2(x, -z));
  const board = model(world, new T.ExtrudeGeometry(new T.Shape(perimeter), { depth, bevelEnabled: false }), material, point(0, bottom, 0), true);
  board.rotation.x = -Math.PI / 2;
}

function deck(world) {
  platform(world, iron, size.x + .05, size.z + .07, -1.02, .87);
  platform(world, solid(0x93654e), size.x + .17, size.z + .19, -.58, .08);
  platform(world, solid(0x546a70), size.x, size.z, -.22, .225);
  const panels = [solid(0x668187), solid(0x6a8083), solid(0x69878a)];
  for (let x = -4; x <= 4; x += 1) {
    for (let z = -3; z <= 3; z += 1) {
      if (Math.abs(x) === 4 && Math.abs(z) === 3) continue;
      block(world, panels[Math.abs(x * 13 + z * 7) % panels.length], point(x * 2.37, .007, z * 2.31), 2.344, .018, 2.286);
    }
  }
  const rim = outline(size.x - .21, size.z - .21, 1.27).map(([x, z]) => point(x, .029, z));
  world.add(new T.LineLoop(new T.BufferGeometry().setFromPoints(rim), new T.LineBasicMaterial({ color: 0xb6c4a9, opacity: .7, transparent: true })));
  for (const z of [-8.41, 8.41]) {
    segment(world, steel, point(-9.2, .37, z), point(9.2, .37, z), .036);
    for (let x = -8.97; x < 9.1; x += 1.98) block(world, iron, point(x, .18, z), .067, .38, .067);
  }
  for (const x of [-10.48, 10.48]) {
    for (const z of [-6.87, -3.1, 0, 3.1, 6.87]) {
      block(world, iron, point(x, .086, z), .35, .15, .37);
      block(world, amber, point(x, .165, z), .22, .024, .20);
    }
  }
  for (const [x, z] of [[-8.5, -7.5], [8, -6.9], [9.6, 6.5], [-8.7, 6.8], [-.5, -6.2]]) {
    block(world, iron, point(x, .26, z), 1.08, .51, .71, true);
    block(world, slate, point(x, .548, z), 1.15, .08, .79);
    for (let bar = -2; bar <= 2; bar += 1) block(world, steel, point(x + bar * .16, .602, z), .063, .017, .51);
  }
  const pickables = [];
  for (const { at, size: wall } of shields) {
    pickables.push(block(world, iron, at, wall.x, wall.y, wall.z, true));
    block(world, brass, at.clone().add(point(0, wall.y / 2 + .01, 0)), wall.x + .04, .09, wall.z + .06);
    for (const side of [-1, 1]) {
      for (let gap = -.32; gap <= .33; gap += .32) {
        block(world, slate, at.clone().add(point(wall.x * gap, 0, side * wall.z / 2)), .045, wall.y * .72, .038);
      }
    }
  }
  cylinder(world, iron, point(0, .13, 0), 2.06, 2.23, .23, 40);
  cylinder(world, solid(0x637b7d), point(0, .271, 0), 1.92, 2.04, .1, 40);
  const pad = model(world, new T.RingGeometry(1.7, 1.83, 64), light(0xadb3a0, { side: T.DoubleSide }), point(0, .326, 0));
  pad.rotation.x = -Math.PI / 2;
  return { pickables, pad };
}

function mirror(world, { at, reversible }, index) {
  const { x, y, z } = at;
  const base = cylinder(world, iron, point(x, .13, z), .63, .73, .22, 8);
  cylinder(world, brass, point(x, .267, z), .48, .57, .1, 8);
  const stem = cylinder(world, slate, point(x, y * .5, z), .145, .23, y - .14, 12);
  const frame = new T.Group();
  frame.position.copy(at);
  world.add(frame);
  const plate = block(frame, iron, point(0, 0, 0), size.mirrorWidth + .13, size.mirrorHeight + .12, .17, true);
  for (const face of [-1, 1]) {
    block(frame, steel, point(0, 0, face * .09), size.mirrorWidth + .06, size.mirrorHeight + .055, .028);
    block(frame, reversible && face > 0 ? amberGlass : glass, point(0, 0, face * .11), size.mirrorWidth, size.mirrorHeight, .024);
    block(frame, slate, point(0, 0, face * .126), .037, size.mirrorHeight, .016);
  }
  const ring = model(world, new T.RingGeometry(.76, .815, 36), amber, point(x, .035, z));
  ring.rotation.x = -Math.PI / 2;
  for (const object of [base, stem, plate]) object.userData.mirror = index;
  return { frame, ring, pickables: [base, stem, plate] };
}

function receiver(world, { at, color }) {
  const { x, y, z } = at;
  const enamel = solid(color, .53, .28);
  const active = light(color);
  block(world, iron, point(x, .18, z), 1.84, .34, 1.57, true);
  block(world, slate, point(x, .47, z), 1.45, .34, 1.27, true);
  const indicator = block(world, enamel, point(x, .65, z), 1.4, .045, 1.21);
  for (const offset of [-.49, .49]) {
    segment(world, steel, point(x + offset, .65, z), point(x + offset * .65, y - .31, z), .086);
  }
  const core = model(world, new T.IcosahedronGeometry(size.stationRadius, 2), enamel, at);
  for (const rotation of [0, Math.PI / 2]) {
    const band = model(world, new T.TorusGeometry(size.stationRadius + .04, .028, 6, 24), enamel, at);
    band.rotation.y = rotation;
  }
  const from = point(x, .085, z);
  const to = from.clone().setY(0).setLength(1.9).setY(.085);
  segment(world, iron, from, to, .082);
  const cable = segment(world, light(color, { transparent: true, opacity: .69 }), from.clone().setY(.16), to.clone().setY(.16), .055);
  const currentCore = light(new T.Color(color).lerp(new T.Color(0xfff8df), .78));
  const currentHalo = light(color, { transparent: true, opacity: .46, blending: T.AdditiveBlending, depthWrite: false });
  const direction = to.clone().sub(from);
  const travelTime = 500 + direction.length() * 145;
  direction.normalize();
  const currents = Array.from({ length: 2 }, () => {
    const pulse = group(world);
    pulse.quaternion.setFromUnitVectors(yAxis, direction);
    model(pulse, currentShape, currentCore, point(0, .13, 0)).scale.set(.116, .35, .116);
    model(pulse, currentShape, currentHalo, point(0, -.13, 0)).scale.set(.20, .64, .20);
    return pulse;
  });
  const wave = model(world, new T.RingGeometry(.93, 1, 48), light(color, { opacity: 0, transparent: true, depthWrite: false, side: T.DoubleSide }), point(x, .69, z));
  wave.rotation.x = -Math.PI / 2;
  const burst = new T.PointLight(color, 0, 6);
  burst.position.copy(at);
  world.add(burst);
  return { core, indicator, enamel, active, cable, currents, from, to, travelTime, wave, burst };
}

function environment(world) {
  const background = document.createElement('canvas');
  background.width = 3;
  background.height = 256;
  const paint = background.getContext('2d');
  const fade = paint.createLinearGradient(0, 0, 0, 256);
  fade.addColorStop(0, '#38515c');
  fade.addColorStop(.59, '#233946');
  fade.addColorStop(1, '#122630');
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 3, 256);
  world.background = new T.CanvasTexture(background);
  world.background.colorSpace = T.SRGBColorSpace;
  const floor = model(world, new T.PlaneGeometry(90, 90), new T.ShadowMaterial({ opacity: .28 }), point(0, -1.09, 0));
  floor.rotation.x = -Math.PI / 2;
  const marks = [];
  for (let x = -23; x < 24; x += 2.4) {
    for (let z = -23; z < 24; z += 2.4) {
      marks.push(x - .082, -1.04, z, x + .082, -1.04, z, x, -1.04, z - .082, x, -1.04, z + .082);
    }
  }
  world.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(marks, 3)), new T.LineBasicMaterial({ color: 0x7aa8a6, transparent: true, opacity: .26 })));
}

function orbitSky() {
  const image = document.createElement('canvas');
  image.width = 1536;
  image.height = 960;
  let ink = image.getContext('2d');
  const night = ink.createLinearGradient(0, 0, 420, 960);
  night.addColorStop(0, '#050914');
  night.addColorStop(.58, '#111d3b');
  night.addColorStop(1, '#283052');
  ink.fillStyle = night;
  ink.fillRect(0, 0, image.width, image.height);
  let seed = 629513;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 515; i += 1) {
    const x = random() * image.width;
    const y = random() * image.height;
    const size = i % 27 === 0 ? 1.8 : .3 + random() * .84;
    ink.fillStyle = `rgba(${i % 3 === 0 ? '171,200,255' : '235,231,211'},${.22 + random() * .72})`;
    ink.beginPath();
    ink.arc(x, y, size, 0, Math.PI * 2);
    ink.fill();
  }
  const horizon = document.createElement('canvas');
  horizon.width = image.width;
  horizon.height = image.height;
  ink = horizon.getContext('2d');
  const px = 478;
  const py = 1394;
  const radius = 875;
  const air = ink.createRadialGradient(px, py, radius - 7, px, py, radius + 51);
  air.addColorStop(0, '#bdefff');
  air.addColorStop(.21, '#64aaffbb');
  air.addColorStop(.58, '#556bdd3a');
  air.addColorStop(1, '#4446b700');
  ink.fillStyle = air;
  ink.fillRect(0, 0, image.width, image.height);
  ink.save();
  ink.beginPath();
  ink.arc(px, py, radius, 0, Math.PI * 2);
  ink.clip();
  const earth = ink.createLinearGradient(160, 510, 1170, 1010);
  earth.addColorStop(0, '#5d92b8');
  earth.addColorStop(.36, '#24597c');
  earth.addColorStop(.71, '#17354f');
  earth.addColorStop(1, '#0d162a');
  ink.fillStyle = earth;
  ink.fillRect(0, 0, image.width, image.height);
  for (let i = 0; i < 146; i += 1) {
    const x = random() * image.width;
    const y = 520 + random() * 480;
    const spread = 12 + random() * 140;
    ink.save();
    ink.translate(x, y);
    ink.rotate(-.30 + random() * .52);
    ink.scale(1, .16 + random() * .29);
    const haze = ink.createRadialGradient(0, 0, 0, 0, 0, spread);
    haze.addColorStop(0, i % 4 === 0 ? '#c1e0e94f' : i % 3 === 0 ? '#5d947f48' : '#9baacc4a');
    haze.addColorStop(1, '#a3b8c700');
    ink.fillStyle = haze;
    ink.fillRect(-spread, -spread, spread * 2, spread * 2);
    ink.restore();
  }
  ink.restore();
  ink.beginPath();
  ink.arc(px, py, radius, -2.13, -.34);
  ink.lineWidth = 3;
  ink.strokeStyle = '#b7e9ffc7';
  ink.stroke();
  const plane = new T.PlaneGeometry(2, 2);
  const [sky, earthLimb] = [image, horizon].map((image, index) => {
    const map = new T.CanvasTexture(image);
    map.colorSpace = T.SRGBColorSpace;
    const layer = new T.Mesh(plane, light(0xffffff, { map, transparent: true, opacity: 0, depthWrite: false }));
    layer.frustumCulled = false;
    layer.renderOrder = index ? -8 : -10;
    return layer;
  });
  sky.add(earthLimb);
  return { sky, earthLimb };
}

export async function createScene(canvas) {
  const mark = await loadBrandMark();
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const world = new T.Scene();
  environment(world);
  const sun = new T.DirectionalLight(0xffd3aa, 2.0);
  sun.position.set(-6, 15, -7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -19;
  sun.shadow.camera.right = sun.shadow.camera.top = 19;
  sun.shadow.camera.far = 50;
  sun.shadow.normalBias = .034;
  const fill = new T.DirectionalLight(0xc0e6f4, 1.25);
  fill.position.set(6, 8, 11);
  world.add(sun, fill, new T.HemisphereLight(0xbde2e4, 0x45535d, 1.46));
  const { pad, pickables } = deck(world);
  const rocketRoot = group(world);
  const rocket = makeRocket(rocketRoot, mark);
  for (const mesh of rocket.pickables) {
    mesh.userData.rocket = true;
    pickables.push(mesh);
  }
  const departure = model(world, new T.RingGeometry(.93, 1, 72), light(0xffc478, { transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), point(0, .13, 0));
  departure.rotation.x = -Math.PI / 2;
  const panels = mirrors.map((entry, index) => {
    const root = group(world);
    return { root, ...mirror(root, entry, index) };
  });
  panels.forEach(panel => pickables.push(...panel.pickables));
  const outputs = stations.map(entry => {
    const root = group(world);
    return { root, ...receiver(root, entry) };
  });

  const emitter = new T.Group();
  emitter.position.set(source.x, 0, source.z);
  const heading = mirrors[0].at.clone().sub(source);
  emitter.rotation.y = -Math.atan2(heading.z, heading.x);
  world.add(emitter);
  block(emitter, iron, point(-.15, .24, 0), 1.45, .47, 1.6, true);
  block(emitter, slate, point(-.25, 1.23, 0), .90, 1.58, 1.14, true);
  const lamp = cylinder(emitter, iron, point(-.22, source.y, 0), .45, .45, .65);
  lamp.rotation.z = Math.PI / 2;
  cylinder(emitter, amber, point(.11, source.y, 0), .29, .29, .067).rotation.z = Math.PI / 2;

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 1450);
  const { sky, earthLimb } = orbitSky();
  sky.position.z = -1320;
  camera.add(sky);
  world.add(camera);
  let space;
  const subject = point(0, 1.08, 0);
  const zoomPlane = new T.Plane(yAxis, -1.08);
  const anchor = new T.Vector3();
  const raycaster = new T.Raycaster();
  const cursor = new T.Vector2();
  const projection = new T.Vector3();
  const euler = new T.Euler(0, 0, 0, 'YXZ');
  const vector = new T.Vector3();
  const cameraShift = new T.Vector3();
  const cameraInverse = new T.Quaternion();
  const course = new T.Vector3();
  const towardPlanet = new T.Vector3();
  const guide = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xaaf7e7, dashSize: .31, gapSize: .225, opacity: .82, transparent: true, depthWrite: false, toneMapped: false }));
  guide.visible = false;
  world.add(guide);
  const layers = [[.016, light(0xfff1cb)], [.049, light(0xffad48, { transparent: true, opacity: .58, blending: T.AdditiveBlending, depthWrite: false })], [.087, light(0xff903b, { transparent: true, opacity: .19, blending: T.AdditiveBlending, depthWrite: false })]];
  const beamSegments = Array.from({ length: mirrors.length + 1 }, () => {
    const group = new T.Group();
    for (const [radius, material] of layers) model(group, new T.CylinderGeometry(radius, radius, 1, 8), material, point(0, 0, 0));
    world.add(group);
    return group;
  });
  const packet = new T.Group();
  world.add(packet);
  const packetCore = model(packet, new T.OctahedronGeometry(.22), light(0xfff6dc), point(0, 0, 0));
  const packetHalo = model(packet, new T.SphereGeometry(.43, 16, 10), light(0xffd294, {
    transparent: true, opacity: .46, depthWrite: false, blending: T.AdditiveBlending,
  }), point(0, 0, 0));
  const packetLight = new T.PointLight(0xffcb82, 0, 4.1);
  world.add(packetLight);
  let boxWidth = 0;
  let boxHeight = 0;
  let lastBeam;
  let lastShadow = -Infinity;
  let rocketWasTilting = false;
  const lessonObjects = { source: emitter, mirror: panels[0].root, station: outputs[0].root, rocket: rocketRoot };
  const lessonBackground = new T.Color(0x424242);
  const grayMaterials = new WeakMap();

  function gray(material) {
    if (!grayMaterials.has(material)) {
      const faded = material.clone();
      if (faded.blending === T.AdditiveBlending) faded.blending = T.NormalBlending;
      faded.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `
          #include <colorspace_fragment>
          float luma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor.rgb = vec3(mix(luma, 0.47, 0.42));
        `);
      };
      grayMaterials.set(material, faded);
    }
    return grayMaterials.get(material);
  }

  function renderLesson(lesson) {
    const focus = lessonObjects[lesson];
    const original = [];
    const background = world.background;
    const guideVisible = guide.visible;
    // Keep silhouettes and occlusion from the live scene while drawing its surroundings in gray.
    function mute(object) {
      if (!object.visible || object === focus || (lesson === 'source' && object === beamSegments[0])) return;
      if (object.material) {
        original.push([object, object.material]);
        object.material = gray(object.material);
      }
      for (const child of object.children) mute(child);
    }
    guide.visible = false;
    world.background = lessonBackground;
    try {
      mute(world);
      renderer.render(world, camera);
    } finally {
      for (const [object, material] of original) object.material = material;
      world.background = background;
      guide.visible = guideVisible;
    }
  }

  return {
    guide(index) {
      guide.visible = index >= 0;
      if (!guide.visible) return;
      const { at, route } = stations[index];
      guide.geometry.dispose();
      guide.geometry = new T.BufferGeometry().setFromPoints([source, ...route.map(id => mirrors[id].at), at]);
      guide.computeLineDistances();
    },
    render({ width, height, view, time, angles, selected, beam, packet: signal, stored, flight: elapsed, pilot, reduced, atPad, updateShadow, lesson, rock, heat }) {
      const still = reduced && !atPad && elapsed >= reducedLaunchDuration;
      const flight = still ? launchDuration : elapsed;
      const ratio = width / height;
      let span = Math.max(17, 26.4 / ratio) / (2 * view.zoom);
      let azimuth = view.azimuth;
      let elevation = view.elevation;
      const pose = rocket.draw(flight, reduced && !still, time, rock, view.azimuth, heat);
      subject.set(view.x, view.y ?? 1.08, view.z);
      const cinematic = flight >= 0 && !atPad && (!reduced || still);
      if (cinematic && !space) space = makeSpace(camera, mark);
      sky.visible = cinematic && flight > 2700;
      let approach = 0;
      let drift = 0;
      if (cinematic) {
        const chase = T.MathUtils.smoothstep(flight, 770, 2450);
        drift = T.MathUtils.smoothstep(flight, 4170, departureStart);
        approach = T.MathUtils.smoothstep(flight, 6350, departureStart);
        const atmosphere = T.MathUtils.smoothstep(flight, 2700, 4370);
        const tight = Math.max(6.6, 8.5 / ratio);
        span = T.MathUtils.lerp(T.MathUtils.lerp(span, tight, chase), Math.max(16, 11.6 / ratio), drift);
        subject.set(
          T.MathUtils.lerp(view.x, pose.x, chase),
          T.MathUtils.lerp(1.08, pose.y + 2.7, chase),
          T.MathUtils.lerp(view.z, pose.z, chase),
        );
        azimuth = T.MathUtils.lerp(view.azimuth, .79 + drift * .11, chase);
        elevation = T.MathUtils.lerp(view.elevation, .23 - drift * .16, chase);
        sky.material.opacity = earthLimb.material.opacity = atmosphere;
      }
      camera.left = -span * ratio;
      camera.right = span * ratio;
      camera.top = span;
      camera.bottom = -span;
      const skyHalfHeight = Math.max(span * (1.02 + drift * .68), span * ratio / 1.6 * 1.02);
      sky.scale.set(skyHalfHeight * 1.6, skyHalfHeight, 1);
      sky.position.y = -span * drift * .68;
      sky.position.x = -span * ratio * drift * .08;
      sky.scale.x += Math.abs(sky.position.x);
      const planet = space?.drawPlanet(cinematic ? flight : -1, span, ratio);
      const ignition = (flight - 790) / 985;
      departure.visible = !reduced && ignition > 0 && ignition < 1;
      if (departure.visible) {
        departure.scale.setScalar(1.7 + 7.7 * (1 - (1 - ignition) ** 2));
        departure.material.opacity = .66 * (1 - ignition) ** 1.5;
      }
      camera.position.setFromSphericalCoords(41, Math.PI / 2 - elevation, azimuth).add(subject);
      camera.lookAt(subject);
      if (cinematic) {
        cameraShift.set(span * ratio * drift * (.36 - approach * .30), span * drift * (.36 - approach * .20), 0);
        camera.position.add(cameraShift.applyQuaternion(camera.quaternion));
        cameraInverse.copy(camera.quaternion).invert();
        rocket.heading(course).applyQuaternion(cameraInverse);
        const steering = 1 - T.MathUtils.smoothstep(flight, pilotEnd - 250, launchDuration - 450);
        pose.add(vector.set(pilot.x * span * ratio, pilot.y * span, 0)
          .multiplyScalar(steering).applyQuaternion(camera.quaternion));
        if (planet && flight > departureStart) {
          const progress = T.MathUtils.clamp((flight - departureStart) / (launchDuration - departureStart), 0, 1);
          const radius = planet.scale.x;
          // Pull the rocket toward the lower limb along the camera's line of sight.
          vector.copy(planet.position);
          vector.x -= radius * .59;
          vector.y -= radius * .78;
          vector.z += radius * 2;
          vector.applyQuaternion(camera.quaternion).add(camera.position);
          towardPlanet.subVectors(vector, pose).applyQuaternion(cameraInverse);
          const align = T.MathUtils.smoothstep(flight, departureStart, pilotEnd + 500);
          const planar = Math.max(.001, Math.hypot(towardPlanet.x, towardPlanet.y));
          course.x = T.MathUtils.lerp(course.x, towardPlanet.x / planar * .86, align);
          course.y = T.MathUtils.lerp(course.y, towardPlanet.y / planar * .86, align);
          course.z = T.MathUtils.lerp(course.z, -.42, align);
          rocket.recede(vector, progress);
        }
        course.x += pilot.vx * steering;
        course.y += pilot.vy * steering * 1.05;
        rocket.align(vector.copy(course).applyQuaternion(camera.quaternion));
      }
      space?.drawStreaks(cinematic ? flight : -1, span, ratio, course);
      camera.updateProjectionMatrix();
      if (width !== boxWidth || height !== boxHeight) {
        boxWidth = width;
        boxHeight = height;
        renderer.setSize(width, height, false);
      }
      panels.forEach(({ frame, ring }, id) => {
        frame.quaternion.setFromEuler(euler.set(-angles[id].pitch, angles[id].yaw, 0));
        ring.visible = id === selected || beam.reflected.includes(id);
      });
      if (lastBeam !== beam) {
        lastBeam = beam;
        beamSegments.forEach((group, index) => {
          const end = beam.path[index + 1];
          group.visible = Boolean(end);
          if (!end) return;
          const start = beam.path[index];
          vector.subVectors(end, start);
          group.position.copy(start).lerp(end, .5);
          group.scale.y = vector.length();
          group.quaternion.setFromUnitVectors(yAxis, vector.normalize());
        });
      }
      packet.visible = Boolean(signal);
      packetLight.intensity = 0;
      if (signal) {
        packet.position.copy(signal.from).lerp(signal.to, signal.progress);
        packet.scale.setScalar(signal.scale * (width <= 440 ? 1.4 : 1));
        packetCore.rotation.y = reduced ? 0 : time * .004;
        packetCore.material.color.set(signal.color);
        packetHalo.material.color.set(signal.color);
        packetHalo.material.opacity = signal.opacity * .48;
        packetCore.visible = signal.opacity > .37;
        packetLight.color.set(signal.color);
        packetLight.position.copy(packet.position);
        packetLight.intensity = signal.opacity * 15;
      }
      let all = true;
      outputs.forEach((output, index) => {
        const chargedAt = stored[index];
        const charged = chargedAt >= 0;
        all &&= charged;
        const age = time - chargedAt;
        const lit = charged || beam.station === index;
        output.core.material = lit ? output.active : output.enamel;
        output.indicator.material = charged ? output.active : output.enamel;
        output.cable.visible = charged;
        for (let pulseIndex = 0; pulseIndex < output.currents.length; pulseIndex += 1) {
          const pulse = output.currents[pulseIndex];
          const phase = age / output.travelTime - pulseIndex * .5;
          pulse.visible = charged && phase >= 0 && !reduced && !lesson;
          if (!pulse.visible) continue;
          const progress = phase % 1;
          const edge = Math.min(1, progress * 10, (1 - progress) * 10);
          pulse.position.copy(output.from).lerp(output.to, progress).setY(.26);
          pulse.scale.setScalar(edge);
        }
        output.wave.visible = charged && age < 660 && !reduced;
        if (output.wave.visible) {
          const rest = 1 - age / 660;
          output.wave.scale.setScalar(.78 + 2.35 * (1 - rest ** 2));
          output.wave.material.opacity = .68 * rest;
        }
        output.burst.intensity = charged ? Math.max(0, 1 - age / (reduced ? 290 : 690)) ** 2 * (reduced ? 13 : 33) : 0;
      });
      pad.material.color.setHex(all ? 0xffce84 : 0xadb3a0);
      const rocketTilts = Boolean(rock && (rock.x || rock.y));
      if (updateShadow || (rocketWasTilting && !rocketTilts) || ((rocketTilts || (flight >= 0 && flight < 3200)) && time - lastShadow > 88)) {
        renderer.shadowMap.needsUpdate = true;
        lastShadow = time;
      }
      rocketWasTilting = rocketTilts;
      if (lesson) renderLesson(lesson);
      else renderer.render(world, camera);
      if (planet && flight >= launchDuration) {
        return {
          x: width / 2 + planet.position.x * height / (2 * span),
          y: height / 2 - planet.position.y * height / (2 * span),
          diameter: planet.scale.x * height / span,
        };
      }
    },
    project(at, above = 1) {
      projection.copy(at);
      projection.y += above;
      projection.project(camera);
      return { x: (projection.x + 1) * boxWidth / 2, y: (1 - projection.y) * boxHeight / 2 };
    },
    rocketTop() {
      return this.project(rocket.top(vector), 0);
    },
    zoomAnchor(x, y) {
      cursor.set(x * 2 - 1, 1 - y * 2);
      raycaster.setFromCamera(cursor, camera);
      return raycaster.ray.intersectPlane(zoomPlane, anchor);
    },
    pick(x, y) {
      cursor.set(x / boxWidth * 2 - 1, 1 - y / boxHeight * 2);
      raycaster.setFromCamera(cursor, camera);
      const target = raycaster.intersectObjects(pickables, false)[0]?.object.userData;
      return target?.rocket ? 'rocket' : target?.mirror ?? -1;
    },
  };
}
