import * as T from './vendor/three.module.min.js';
import { launchDuration } from './rocket.mjs';

const { lerp, smoothstep } = T.MathUtils;

export async function loadBrandMark() {
  const mark = new Image();
  mark.src = new URL('./brand-mark.svg', import.meta.url).href;
  return mark.decode().then(() => mark, () => null);
}

function randomSource(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const result = new T.CanvasTexture(canvas);
  result.colorSpace = T.SRGBColorSpace;
  return result;
}

function destination(camera, mark) {
  const group = new T.Group();
  const monogram = texture(512, 512, ink => {
    if (mark) ink.drawImage(mark, 28, 28, 456, 456);
  });
  const globe = new T.Mesh(new T.SphereGeometry(1, 64, 48), new T.ShaderMaterial({
    uniforms: { monogram: { value: monogram }, visibility: { value: 0 }, radius: { value: 1 } },
    vertexShader: `
      varying vec3 surface;
      varying vec3 normalView;
      varying vec3 positionView;
      void main() {
        surface = position;
        normalView = normalMatrix * normal;
        vec4 at = modelViewMatrix * vec4(position, 1.0);
        positionView = at.xyz;
        gl_Position = projectionMatrix * at;
      }
    `,
    fragmentShader: `
      uniform sampler2D monogram;
      uniform float visibility;
      uniform float radius;
      varying vec3 surface;
      varying vec3 normalView;
      varying vec3 positionView;

      float hash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float bottom = mix(mix(hash(cell), hash(cell + vec3(1, 0, 0)), f.x),
          mix(hash(cell + vec3(0, 1, 0)), hash(cell + vec3(1, 1, 0)), f.x), f.y);
        float top = mix(mix(hash(cell + vec3(0, 0, 1)), hash(cell + vec3(1, 0, 1)), f.x),
          mix(hash(cell + vec3(0, 1, 1)), hash(cell + vec3(1, 1, 1)), f.x), f.y);
        return mix(bottom, top, f.z);
      }

      float basin(vec3 p, vec3 center, float extent, float edge) {
        float d = length(p - normalize(center)) / extent + edge;
        float floorDepth = -0.75 * (1.0 - smoothstep(0.52, 0.88, d));
        float crest = smoothstep(0.66, 0.9, d) * (1.0 - smoothstep(0.91, 1.27, d));
        float terraces = (1.0 - smoothstep(0.95, 1.13, d)) * smoothstep(0.38, 0.69, d);
        return (floorDepth + 0.42 * crest - terraces * 0.13) * extent * 0.18;
      }

      vec3 reliefNormal(vec3 n, float height) {
        vec3 x = dFdx(positionView);
        vec3 y = dFdy(positionView);
        vec3 u = cross(y, n);
        vec3 v = cross(n, x);
        float area = dot(x, u);
        return normalize(abs(area) * n - sign(area) * (dFdx(height) * u + dFdy(height) * v));
      }

      void main() {
        vec3 p = normalize(surface);
        float land = noise(p * 4.5 + 6.3);
        float ridge = noise(p * 13.0 + vec3(0.0, land * 2.3, 5.2));
        float chips = noise(p * 49.0);
        float dust = mix(noise(p * 147.0), .5, smoothstep(.5, 1.9, length(fwidth(p)) * 147.0));
        float fault = abs(noise(vec3(p.x * 2.7, p.y * 8.0, p.z * 5.2) + ridge * 0.67) - .49);
        float mineral = (1.0 - smoothstep(.016, .055, fault)) * smoothstep(.37, .66, ridge);
        float edge = (chips - .5) * .17 + (ridge - .5) * .19;
        float impact = basin(p, vec3(-.54, .45, .70), .246, edge)
          + basin(p, vec3(.56, -.38, .68), .278, edge)
          + basin(p, vec3(-.16, -.68, .68), .141, edge)
          + basin(p, vec3(.54, .58, .54), .115, edge)
          + basin(p, vec3(-.78, -.22, .58), .091, edge);
        vec2 signUv = (p.xy - vec2(.015, .02)) / .89 + .5;
        float metal = texture2D(monogram, signUv).a * step(0.0, p.z);
        float height = land * .045 + ridge * .021 + chips * .007 + dust * .0014
          + impact + mineral * .006 + metal * .0045;
        vec3 sphere = normalize(normalView);
        vec3 n = reliefNormal(sphere, height * radius);
        vec3 sun = normalize(vec3(-.72, .46, .52));
        float diffuse = max(0.0, dot(n, sun));
        float sunlit = smoothstep(-.17, .27, dot(sphere, sun));
        vec3 stone = mix(vec3(.021, .024, .031), vec3(.134, .143, .159),
          smoothstep(.27, .73, land * .69 + ridge * .23 + chips * .08));
        stone *= (.78 + chips * .30 + dust * .13) * (1.0 + min(0.0, impact) * 5.0);
        stone += vec3(.14, .073, .021) * mineral * (.32 + chips);
        vec3 brass = mix(vec3(.32, .121, .027), vec3(.84, .52, .16), .30 + chips * .51 + dust * .17);
        float specular = pow(max(0.0, dot(n, normalize(sun + vec3(0, 0, 1)))), 18.0);
        vec3 color = stone * (.24 + 1.0 * diffuse * sunlit)
          + vec3(.22, .094, .028) * pow(1.0 - max(0.0, sphere.z), 3.8) * diffuse;
        vec3 inlay = brass * (.31 + .89 * diffuse * sunlit) + vec3(.83, .47, .12) * specular * .29;
        color = mix(color, inlay, metal);
        gl_FragColor = vec4(color, visibility);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    toneMapped: false,
  }));
  const halo = new T.Mesh(new T.PlaneGeometry(3.35, 3.35), new T.MeshBasicMaterial({
    map: texture(128, 128, ink => {
      const glow = ink.createRadialGradient(64, 64, 19, 64, 64, 62);
      glow.addColorStop(0, '#d788251a');
      glow.addColorStop(.46, '#ffb03616');
      glow.addColorStop(.69, '#e9861b07');
      glow.addColorStop(1, '#e9861b00');
      ink.fillStyle = glow;
      ink.fillRect(0, 0, 128, 128);
    }),
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }));
  halo.position.z = -1.02;
  group.add(halo, globe);
  camera.add(group);
  return { group, globe, halo };
}

function flyby(camera) {
  const random = randomSource(38217);
  const grains = Array.from({ length: 86 }, (_, index) => {
    const distance = random() ** 2;
    const startX = random() * 2.64 - 1.32;
    const startY = random() * 2.64 - 1.32;
    return {
      startX, startY, x: startX, y: startY,
      speed: .18 + distance * 1.32,
      glow: .23 + distance * .67,
      color: new T.Color([0xffc882, 0xbad9ff, 0xfff1d7][index % 3]),
    };
  });
  const positions = new T.BufferAttribute(new Float32Array(grains.length * 6), 3).setUsage(T.DynamicDrawUsage);
  const colors = new T.BufferAttribute(new Float32Array(grains.length * 6), 3).setUsage(T.DynamicDrawUsage);
  const geometry = new T.BufferGeometry().setAttribute('position', positions).setAttribute('color', colors);
  const streaks = new T.LineSegments(geometry, new T.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  }));
  streaks.position.z = -680;
  streaks.frustumCulled = false;
  streaks.renderOrder = -9;
  camera.add(streaks);
  let lastFlight = -1;
  return {
    draw(flight, span, ratio, heading) {
      streaks.visible = flight > 3470 && flight < launchDuration;
      if (flight < lastFlight) {
        grains.forEach(grain => Object.assign(grain, { x: grain.startX, y: grain.startY }));
      }
      const step = Math.min(.09, Math.max(0, (flight - lastFlight) / 1000));
      lastFlight = flight;
      if (!streaks.visible) return;
      streaks.scale.set(span * ratio, span, 1);
      streaks.material.opacity = smoothstep(flight, 3470, 5160) * (1 - smoothstep(flight, 9620, launchDuration));
      const magnitude = Math.max(.001, Math.hypot(heading.x, heading.y));
      const dx = -heading.x / (magnitude * ratio);
      const dy = -heading.y / magnitude;
      grains.forEach((grain, index) => {
        const { speed, glow, color } = grain;
        grain.x = T.MathUtils.euclideanModulo(grain.x + dx * speed * step + 1.32, 2.64) - 1.32;
        grain.y = T.MathUtils.euclideanModulo(grain.y + dy * speed * step + 1.32, 2.64) - 1.32;
        const tail = .015 + speed * speed * .067;
        positions.setXYZ(index * 2, grain.x, grain.y, 0);
        positions.setXYZ(index * 2 + 1, grain.x - dx * tail, grain.y - dy * tail, 0);
        colors.setXYZ(index * 2, color.r * glow, color.g * glow, color.b * glow);
        colors.setXYZ(index * 2 + 1, 0, 0, 0);
      });
      positions.needsUpdate = colors.needsUpdate = true;
    },
  };
}

export function makeSpace(camera, mark) {
  const { group, globe, halo } = destination(camera, mark);
  const glints = flyby(camera);
  return {
    drawPlanet(flight, span, ratio) {
      const approach = smoothstep(flight, 4800, launchDuration);
      const x = lerp(.62, .43, approach);
      const y = lerp(.44, .36, approach);
      group.visible = flight > 4740;
      if (group.visible) {
        group.position.set(span * ratio * x, span * y, -300);
        group.scale.setScalar(Math.min(span, span * ratio) * lerp(.13, .455, approach));
        globe.rotation.set(lerp(.13, .025, approach), lerp(-.42, .04, approach), -.085);
        globe.material.uniforms.radius.value = group.scale.x;
        globe.material.uniforms.visibility.value = halo.material.opacity = smoothstep(flight, 4740, 6330);
      }
      return group.visible ? group : undefined;
    },
    drawStreaks: glints.draw,
  };
}
