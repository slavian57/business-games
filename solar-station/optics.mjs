import { Box3, Ray, Sphere, Vector3 } from './vendor/three.module.min.js';

export const point = (x, y, z) => new Vector3(x, y, z);
export const source = point(-9.95, 2.4, -5.82);
export const size = { x: 11.1, z: 8.73, mirrorWidth: 1.7, mirrorHeight: 1.25, stationRadius: .65 };
export const mirrorLimit = Math.PI * .48;
export const mirrors = [
  { name: 'RACI', at: point(-7.88, 2.56, -4.7) },
  { name: 'Kanban', at: point(-4.15, 2.98, -6.94) },
  { name: 'PDCA', at: point(3.56, 3.64, -6.81) },
  { name: 'Scrum', at: point(-4.03, 2.57, -2.13) },
  { name: '5 Why', at: point(1.64, 3.29, -3.27) },
  { name: 'AAR', at: point(6.32, 3.7, 1.37), reversible: true },
  { name: 'Agile', at: point(-8.05, 2.23, 2.63) },
  { name: 'Эйзенхауэр', at: point(-5.84, 3.2, 5.57) },
  { name: 'Belbin', at: point(-.7, 3.61, 5.98), reversible: true },
];

export const stations = [
  { name: 'SMART', at: point(-.33, 3.14, -7.91), color: '#ffc978', route: [0, 1] },
  { name: 'SBI', at: point(8.65, 2.39, -3.09), color: '#77e1e3', route: [0, 1, 2] },
  { name: 'GROW', at: point(7.32, 2.53, 5.66), color: '#c6a9ff', route: [0, 3, 4, 5], amber: 5 },
  { name: 'ADKAR', at: point(-2.25, 2.64, 7.72), color: '#aee6a0', route: [0, 6, 7, 8], amber: 8 },
  { name: 'SCARF', at: point(-9.57, 3.23, -.15), color: '#ff9d87', route: [0, 6] },
];

export function relayProgress({ route, amber }, { reflected, faces }, limit = reflected.length) {
  let count = 0;
  for (let i = 0; i < limit; i += 1) {
    const id = reflected[i];
    if (id === route[count] && (id !== amber || faces[i] === 'amber')) count += 1;
  }
  return count;
}

export function isCoded(beam) {
  if (beam.station < 0) return false;
  const receiver = stations[beam.station];
  return relayProgress(receiver, beam) === receiver.route.length;
}

export const shields = [
  { name: 'экран', at: point(-5.6, 1.28, -4.65), size: point(1.47, 2.56, .29) },
  { name: 'экран', at: point(-3.9, 1.37, 1.71), size: point(2.4, 2.74, .36) },
  { name: 'экран', at: point(2.32, 1.55, -1.60), size: point(2.30, 3.10, .36) },
  { name: 'экран', at: point(8.18, 1.36, .12), size: point(2.02, 2.72, .36) },
  { name: 'экран', at: point(2.93, 1.29, 4.19), size: point(2.32, 2.58, .36) },
];

const deck = { name: 'площадка', at: point(0, -.2, 0), size: point(size.x * 2, .4, size.z * 2) };
const rocket = { name: 'ракета', at: point(0, 3, 0), size: point(1.96, 5.6, 1.96) };
const obstacles = [...shields, deck, rocket].map(({ name, at, size }) => ({ name, box: new Box3().setFromCenterAndSize(at, size) }));
const stationVolumes = stations.map(({ at }) => new Sphere(at, size.stationRadius));

export function initialAngles() {
  return [
    [.025, -.027], [-2.9, .06], [2.4, .45], [-.10, .06],
    [2.8, -.1], [1.64, .4], [.04, -.12], [-.6, .7], [1.53, .42],
  ].map(([yaw, pitch]) => ({ yaw, pitch }));
}

export function trace(angles) {
  const ray = new Ray(source.clone(), mirrors[0].at.clone().sub(source).normalize());
  const path = [source];
  const reflected = [];
  const faces = [];
  const pointOnPlane = new Vector3();
  const normal = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const bestNormal = new Vector3();

  for (let bounce = 0; bounce <= mirrors.length; bounce += 1) {
    let length = 20;
    let reflector = -1;
    let station = -1;
    let blocker = '';

    for (const { name, box } of obstacles) {
      if (!ray.intersectBox(box, pointOnPlane)) continue;
      const distance = pointOnPlane.distanceTo(ray.origin);
      if (distance > .025 && distance < length) {
        length = distance;
        blocker = name;
      }
    }
    for (let index = 0; index < mirrors.length; index += 1) {
      const { at } = mirrors[index];
      const { yaw, pitch } = angles[index];
      const sy = Math.sin(yaw);
      const cy = Math.cos(yaw);
      const cp = Math.cos(pitch);
      normal.set(sy * cp, Math.sin(pitch), cy * cp);
      const incidence = normal.dot(ray.direction);
      if (Math.abs(incidence) < 1e-5) continue;
      const distance = pointOnPlane.subVectors(at, ray.origin).dot(normal) / incidence;
      if (distance <= .025 || distance >= length) continue;
      ray.at(distance, pointOnPlane).sub(at);
      right.set(cy, 0, -sy);
      up.crossVectors(normal, right);
      if (Math.abs(pointOnPlane.dot(right)) > size.mirrorWidth / 2 || Math.abs(pointOnPlane.dot(up)) > size.mirrorHeight / 2) continue;
      length = distance;
      reflector = index;
      bestNormal.copy(normal);
    }
    for (let index = 0; index < stations.length; index += 1) {
      if (!ray.intersectSphere(stationVolumes[index], pointOnPlane)) continue;
      const distance = pointOnPlane.distanceTo(ray.origin);
      if (distance > .025 && distance < length) {
        length = distance;
        station = index;
      }
    }
    const tip = ray.at(length, new Vector3());
    path.push(tip);
    if (station >= 0) return { path, reflected, faces, station, blocker: '' };
    if (reflector < 0) return { path, reflected, faces, station: -1, blocker };
    reflected.push(reflector);
    faces.push(ray.direction.dot(bestNormal) < 0 ? 'amber' : 'blue');
    ray.origin.copy(tip);
    ray.direction.reflect(bestNormal);
  }
  return { path, reflected, faces, station: -1, blocker: '' };
}
