import * as T from './vendor/three.module.min.js';

export const launchDuration = 13500;
export const departureStart = 9300;
export const pilotStart = 4250;
export const pilotEnd = 10500;
const cruiseEnd = 10500;
export const reducedLaunchDuration = 570;
const blinkStarts = [2450, 6600];
const blinkCycle = 9700;
const blinkDuration = 176;

function idleBlinkPhase(time) {
  const phase = time % blinkCycle;
  for (const start of blinkStarts) {
    if (phase < start + blinkDuration) return phase - start;
  }
  return phase - blinkCycle - blinkStarts[0];
}

export function crewBlinkDelay(time) {
  return Math.max(0, -idleBlinkPhase(time));
}

function eyelid(phase) {
  const { smoothstep } = T.MathUtils;
  return smoothstep(phase, 0, 62) * (1 - smoothstep(phase, 94, blinkDuration));
}

function nameplate(mark) {
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 512;
  const ink = sheet.getContext('2d');
  if (mark) ink.drawImage(mark, 86, 0, 340, 340);
  ink.fillStyle = '#ffdb84';
  ink.font = 'bold 88px Arial, sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText('ЦЕЛЬ', 256, mark ? 394 : 256);
  const map = new T.CanvasTexture(sheet);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map, transparent: true, alphaTest: .1, toneMapped: false });
}

function vaporTexture() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 64;
  const brush = sheet.getContext('2d');
  const fade = brush.createRadialGradient(32, 32, 1, 32, 32, 32);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(.4, '#fffc');
  fade.addColorStop(1, '#fff0');
  brush.fillStyle = fade;
  brush.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(sheet);
}

function addCabin(rocket, rimMaterial, hullMaterial) {
  const lit = color => new T.MeshBasicMaterial({ color, toneMapped: false });
  const backing = new T.CircleGeometry(.405, 40);
  const wall = new T.CylinderGeometry(.447, .47, .21, 40, 1, true).rotateX(Math.PI / 2);
  const rim = new T.TorusGeometry(.416, .033, 8, 40);
  const glass = new T.MeshBasicMaterial({ color: 0x9fe5ee, transparent: true, opacity: .14, depthWrite: false, toneMapped: false });
  const reflection = new T.RingGeometry(.358, .377, 28, 1, .77, 1.49);
  const cabinWall = lit(0x123644);
  const glassEdge = new T.MeshBasicMaterial({ color: 0xd5f9ef, transparent: true, opacity: .65, depthWrite: false, toneMapped: false });
  const oval = new T.SphereGeometry(1, 24, 16);
  const seat = lit(0x306171);
  const helmet = new T.MeshStandardMaterial({ color: 0xf4ead8, roughness: .48, emissive: 0x566776, emissiveIntensity: .58 });
  const face = lit(0xe4a36f);
  const shadow = lit(0x322c34);
  const seal = lit(0x276478);
  const ochre = lit(0xf1ad42);
  let animate;

  for (const [angle, size] of [[.58, 1], [-.78, .57], [1.94, .57]]) {
    const port = new T.Group();
    const mainWindow = size === 1;
    const offset = mainWindow ? .817 : .827;
    port.position.set(Math.sin(angle) * offset, mainWindow ? 4.66 : 4.52, Math.cos(angle) * offset);
    port.rotation.set(-.14, angle, 0, 'YXZ');
    port.scale.set(mainWindow ? 1.16 : size, mainWindow ? 1.19 : size, size);
    rocket.add(port);

    function piece(geometry, material, x, y, z) {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      port.add(mesh);
      return mesh;
    }

    piece(wall, hullMaterial, 0, 0, .084);
    piece(backing, cabinWall, 0, 0, .106);
    piece(rim, rimMaterial, 0, 0, .187);
    piece(backing, glass, 0, 0, .254);
    piece(reflection, glassEdge, 0, 0, .256);

    if (mainWindow) {
      function figure(material, x, y, z, width, height, depth, parent = port) {
        const mesh = new T.Mesh(oval, material);
        mesh.position.set(x, y, z);
        mesh.scale.set(width, height, depth);
        parent.add(mesh);
        return mesh;
      }

      figure(seat, 0, -.024, .128, .226, .278, .024);
      figure(helmet, -.014, -.168, .17, .204, .133, .036);
      figure(seal, .002, -.102, .20, .101, .043, .019);
      figure(ochre, .071, -.169, .203, .033, .018, .007);
      figure(shadow, 0, -.270, .195, .226, .058, .034);
      const restingHand = figure(helmet, -.117, -.236, .218, .048, .038, .017);
      figure(ochre, .020, -.260, .227, .025, .010, .007);

      const head = new T.Group();
      head.position.set(.007, .046, .204);
      port.add(head);
      figure(helmet, .009, .019, -.032, .173, .174, .042, head);
      figure(seal, .020, 0, .001, .132, .114, .021, head);
      figure(face, .024, 0, .018, .104, .093, .015, head);
      const eyes = [
        figure(shadow, -.014, .030, .032, .017, .021, .006, head),
        figure(shadow, .060, .030, .032, .017, .021, .006, head),
      ];
      const brows = [
        figure(shadow, -.015, .062, .037, .033, .010, .008, head),
        figure(shadow, .063, .062, .037, .033, .010, .008, head),
      ];
      brows[0].rotation.z = -.47;
      brows[1].rotation.z = .47;
      const mouth = figure(shadow, .025, -.032, .032, .021, .007, .005, head);

      const mask = new T.Group();
      const maskRubber = lit(0x293d42);
      const maskMetal = lit(0x789794);
      const lens = lit(0xb3eef0);
      head.add(mask);
      figure(maskRubber, .020, .002, .037, .118, .100, .020, mask);
      for (const x of [-.027, .070]) {
        figure(maskMetal, x, .033, .053, .049, .043, .014, mask);
        figure(lens, x, .034, .065, .035, .030, .009, mask);
        figure(seal, x + .008, .024, .073, .021, .011, .004, mask);
      }
      for (const x of [-.067, .108]) {
        figure(maskMetal, x, -.049, .057, .045, .032, .022, mask);
        figure(shadow, x, -.049, .076, .031, .022, .009, mask);
      }
      figure(maskRubber, .021, -.055, .061, .043, .034, .022, mask);
      figure(maskMetal, .021, -.055, .081, .027, .012, .008, mask);

      const upperArm = .108;
      const forearm = .139;

      function makeArm(side) {
        const arm = new T.Group();
        const elbow = new T.Group();
        const wrist = new T.Group();
        arm.position.set(.141 * side, -.139, .219);
        arm.scale.x = side;
        elbow.position.y = -upperArm;
        wrist.position.y = -forearm;
        port.add(arm);
        arm.add(elbow);
        elbow.add(wrist);
        figure(helmet, 0, -.052, 0, .048, .084, .019, arm);
        figure(helmet, 0, -.059, 0, .037, .087, .016, elbow);
        figure(helmet, 0, -.124, .006, .039, .026, .016, elbow);
        figure(helmet, 0, 0, .005, .033, .027, .018, wrist);
        const palm = figure(helmet, 0, -.040, .008, .041, .057, .018, wrist);
        const thumb = figure(helmet, -.036, -.025, .008, .019, .032, .014, wrist);
        thumb.rotation.z = -.55;
        return { arm, elbow, wrist, palm, thumb };
      }

      function aimArm({ arm, elbow, wrist }, x, y, angle) {
        const bend = T.MathUtils.clamp((x * x + y * y - upperArm ** 2 - forearm ** 2) / (2 * upperArm * forearm), -1, 1);
        elbow.rotation.z = Math.acos(bend);
        arm.rotation.z = Math.atan2(x, -y) - Math.atan2(forearm * Math.sin(elbow.rotation.z), upperArm + forearm * bend);
        wrist.rotation.z = angle - arm.rotation.z - elbow.rotation.z;
      }

      const rightArm = makeArm(1);
      const leftArm = makeArm(-1);
      const fist = new T.Group();
      rightArm.wrist.add(fist);
      figure(helmet, 0, -.039, .015, .062, .048, .030, fist);
      for (const x of [-.035, -.012, .012, .035]) {
        figure(helmet, x, -.060, .034, .018, .025, .018, fist);
      }
      figure(helmet, -.033, -.026, .044, .032, .020, .018, fist).rotation.z = -.36;

      animate = (elapsed, time, reduced, anger, angerAge, heat) => {
        const { lerp, smoothstep } = T.MathUtils;
        const heatAge = heat ? time - heat.started : 0;
        let alarm = 0;
        if (heat) {
          alarm = reduced ? Number(heat.level > .025)
            : smoothstep(heat.level, .025, .19) * smoothstep(heatAge, 0, 265);
        }
        const masked = alarm > .04;
        mask.visible = masked;
        mask.position.y = lerp(-.066, 0, alarm);
        mask.scale.setScalar(lerp(.77, 1, alarm));
        const closing = reduced ? 0 : elapsed < 0
          ? eyelid(idleBlinkPhase(time))
          : Math.max(eyelid(elapsed - 470), eyelid(elapsed - 2610), eyelid(elapsed - 6350));
        const annoyed = anger > .08 && !masked;
        for (const eye of eyes) {
          eye.visible = !masked;
          eye.scale.y = lerp(.021, .0025, Math.max(closing * (1 - anger), anger * .46));
        }
        for (const brow of brows) brow.visible = annoyed;
        mouth.visible = !masked;
        mouth.scale.set(lerp(.021, .029, anger), lerp(.007, .011, anger), .005);
        mouth.rotation.z = anger * -.17;
        rightArm.palm.visible = rightArm.thumb.visible = !annoyed;
        fist.visible = annoyed;

        const greeting = reduced ? 0 : smoothstep(elapsed, 1280, 1830) * (1 - smoothstep(elapsed, 3050, 3470));
        const swing = Math.sin((elapsed - 1820) / 625 * Math.PI * 2);
        // Aim the wrist inside the pane throughout the lift and return.
        const shake = reduced ? 0 : Math.sin(angerAge * .025);
        const x = lerp(lerp(.058, .093 + .068 * swing, greeting), .087 + .020 * shake, anger);
        const y = lerp(lerp(-.135, .177 - .023 * swing, greeting), .156 + .027 * shake, anger);
        const angle = lerp(lerp(-1.07, Math.PI + .38 * swing, greeting), -Math.PI + .20 * shake, anger);
        const rightWave = reduced ? 0 : Math.sin(heatAge * .017);
        const leftWave = reduced ? 0 : Math.sin(heatAge * .017 + Math.PI * .83);
        aimArm(rightArm, lerp(x, .071 + .054 * rightWave, alarm), lerp(y, .152 + .062 * rightWave, alarm), lerp(angle, -Math.PI + .65 * rightWave, alarm));
        leftArm.arm.visible = masked;
        restingHand.visible = !masked;
        if (masked) {
          aimArm(leftArm, lerp(.04, .075 + .048 * leftWave, alarm), lerp(-.13, .169 + .059 * leftWave, alarm), lerp(-1.07, -Math.PI + .65 * leftWave, alarm));
        }
        head.rotation.z = lerp(greeting * (.10 + .025 * swing) - anger * .09, .09 * leftWave, alarm);
        head.position.x = lerp(.007 - greeting * .043 - anger * .028, .007 - .024 * rightWave, alarm);
      };
    }
  }
  return animate;
}

export function makeRocket(world, mark) {
  const group = new T.Group();
  world.add(group);
  const shell = new T.MeshStandardMaterial({ color: 0x272727, metalness: .26, roughness: .43, emissive: 0xe75a21, emissiveIntensity: 0 });
  const heatSpot = new T.Vector3();
  shell.onBeforeCompile = shader => {
    shader.uniforms.heatSpot = { value: heatSpot };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHullPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHullPosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHullPosition;\nuniform vec3 heatSpot;')
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 fromSpot = vHullPosition - heatSpot;
        float distanceAlongHull = abs(fromSpot.y);
        float aroundHull = dot(fromSpot.xz, fromSpot.xz);
        float nearSpot = exp(-1.6 * distanceAlongHull - 1.85 * aroundHull);
        float warmBand = 0.26 * exp(-0.9 * distanceAlongHull);
        totalEmissiveRadiance *= nearSpot + warmBand;
      `);
  };
  const graphite = new T.MeshStandardMaterial({ color: 0x191919, metalness: .28, roughness: .53 });
  const gold = new T.MeshStandardMaterial({ color: 0xeba000, emissive: 0x7d4600, emissiveIntensity: .35, metalness: .3, roughness: .44 });

  function form(profile, material, parent = group) {
    const surface = new T.Mesh(new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 40), material);
    surface.castShadow = true;
    parent.add(surface);
    return surface;
  }

  const pickables = [form([[0, .39], [.56, .39], [.79, 1.18], [.87, 2.19], [.87, 4.12], [.81, 4.63], [.72, 4.96], [.58, 5.50], [.46, 5.76], [.33, 5.96], [.19, 6.08], [0, 6.13]], shell)];
  form([[0, .27], [.48, .27], [.58, .36], [.46, .71], [0, .71]], graphite);
  form([[.798, 1.23], [.826, 1.24], [.855, 1.52], [.823, 1.59]], gold);
  form([[.858, 3.93], [.882, 3.94], [.882, 4.1], [.875, 4.12]], gold);
  form([[.49, 5.70], [.468, 5.77], [.341, 5.974], [.196, 6.094], [0, 6.145]], gold);
  const animateCrew = addCabin(group, gold, graphite);

  const signage = nameplate(mark);
  const decal = new T.CylinderGeometry(.875, .875, 1.45, 28, 1, true, -.9, 1.8);
  const profile = new T.Shape().moveTo(.69, .66)
    .quadraticCurveTo(1.08, .5, 1.43, .49)
    .quadraticCurveTo(1.54, .49, 1.50, .64)
    .quadraticCurveTo(1.32, 1.36, .92, 1.99)
    .quadraticCurveTo(.82, 2.12, .76, 1.96)
    .lineTo(.64, 1.52).closePath();
  const fin = new T.ExtrudeGeometry(profile, { depth: .11, bevelEnabled: true, bevelSize: .039, bevelThickness: .027, bevelSegments: 2 });
  for (const angle of [.36, 2.45, 4.54]) {
    const blade = new T.Mesh(fin, graphite);
    blade.rotation.y = angle + .27;
    blade.castShadow = true;
    group.add(blade);
    pickables.push(blade);
    const plate = new T.Mesh(decal, signage);
    plate.position.y = 3.05;
    plate.rotation.y = angle;
    group.add(plate);
  }

  const flames = new T.Group();
  flames.position.y = .3;
  group.add(flames);
  for (const [radius, color, opacity] of [[.62, 0xff6a28, .32], [.42, 0xffae5f, .73], [.25, 0xfff0bd, .96]]) {
    const warm = new T.MeshBasicMaterial({ color, opacity, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
    const plume = form([[0, -4.15], [.22 * radius, -3.2], [.69 * radius, -1.6], [radius, -.58], [.69 * radius, .19], [0, .2]], warm, flames);
    plume.castShadow = false;
  }
  const ignition = new T.Mesh(
    new T.TorusGeometry(.44, .077, 9, 28),
    new T.MeshBasicMaterial({ color: 0xffd982, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }),
  );
  ignition.rotation.x = Math.PI / 2;
  ignition.position.y = .38;
  group.add(ignition);
  const glow = new T.PointLight(0xff9c51, 0, 11);
  world.add(glow);

  const vapor = vaporTexture();
  const clouds = Array.from({ length: 28 }, (_, index) => {
    const cloud = new T.Sprite(new T.SpriteMaterial({ color: index % 4 ? 0xbfc4b9 : 0xe6b786, map: vapor, depthWrite: false, opacity: 0, toneMapped: false }));
    world.add(cloud);
    return cloud;
  });
  const upright = new T.Vector3(0, 1, 0);
  const baseHeight = .40;
  const baseOffset = new T.Vector3();
  const smokeOrigin = new T.Vector3();

  return {
    pickables,
    top(vector) {
      return group.localToWorld(vector.set(0, 6.32, 0));
    },
    draw(elapsed, reduced, clock, rock, azimuth, heat) {
      const time = elapsed / 1000;
      const traveling = T.MathUtils.clamp((elapsed - 830) / (cruiseEnd - 830), 0, 1);
      const arc = Math.max(0, (traveling - .18) / .82);
      const height = reduced ? 0 : 374 * (.072 * traveling + .928 * traveling ** 2.13);
      group.visible = elapsed < (reduced ? reducedLaunchDuration : launchDuration);
      group.scale.setScalar(1);
      group.position.set(reduced ? 0 : 164 * arc ** 2.18, height, reduced ? 0 : -54 * arc ** 2);
      group.rotation.set(0, 0, reduced ? 0 : -1.02 * arc ** .7);
      if (elapsed < 0 && rock && !reduced) {
        const sin = Math.sin(azimuth);
        const cos = Math.cos(azimuth);
        group.rotation.set(cos * rock.y - sin * rock.x, 0, -cos * rock.x - sin * rock.y);
        baseOffset.set(0, baseHeight, 0).applyQuaternion(group.quaternion);
        group.position.set(-baseOffset.x, baseHeight - baseOffset.y, -baseOffset.z);
      }
      if (group.visible) animateCrew(elapsed, clock, reduced, rock?.anger ?? 0, rock?.angerAge ?? 0, heat);
      const burn = time > 0 ? T.MathUtils.clamp((time - .36) * 2.3, 0, 1) * (1 - .66 * traveling ** 3) : 0;
      const gentle = Math.max(0, Math.sin(Math.max(0, Math.min(1, time / .57)) * Math.PI));
      shell.emissiveIntensity = heat ? heat.level * .87 : 0;
      if (heat) {
        const { x, y, z } = heat.at;
        const radius = Math.max(.40, .9 - Math.max(0, y - 4.2) * .28);
        const radialScale = Math.min(1, radius / Math.max(.01, Math.hypot(x, z)));
        heatSpot.set(x * radialScale, Math.max(.65, y), z * radialScale);
        group.localToWorld(smokeOrigin.copy(heatSpot));
        glow.color.setHex(0xff7540);
        glow.position.copy(smokeOrigin);
        glow.intensity = 12 * heat.level;
      } else {
        glow.color.setHex(0xff9c51);
        glow.intensity = reduced ? 14 * gentle : 86 * burn;
        glow.position.set(group.position.x, .64 + height * .78, 0);
      }
      flames.visible = !reduced && burn > 0;
      flames.scale.set(.73 + .29 * burn, .25 + burn * (.71 + .15 * Math.sin(time * 57) + .25 * arc), .73 + .29 * burn);
      ignition.visible = flames.visible;
      ignition.material.opacity = burn * .86;
      clouds.forEach((cloud, index) => {
        if (heat) {
          const age = (clock - heat.started) / 1000 - index * .10;
          const life = reduced ? .08 + index * .052 : (age / 1.75) % 1;
          cloud.visible = index < 15 && (reduced || age >= 0);
          if (!cloud.visible) return;
          const curl = index * 2.4 + life * 3.5;
          const spread = life * .92;
          cloud.material.color.setHex(index % 3 ? 0x574e4c : 0xb8a9a0);
          cloud.position.set(
            smokeOrigin.x + life * 1.2 + Math.cos(curl) * spread,
            smokeOrigin.y + life * (5.45 + index % 4 * .35),
            smokeOrigin.z + life * 1.4 + Math.sin(curl) * spread,
          );
          cloud.scale.setScalar(.64 + life * (2.1 + index % 3 * .28));
          cloud.material.opacity = heat.level * .94 * Math.min(1, life * 9) * (1 - life) ** .82;
          return;
        }
        const life = (time - .43 - .048 * index) / 2.32;
        cloud.visible = !reduced && life > 0 && life < 1;
        if (!cloud.visible) return;
        const direction = index * 2.399963;
        const spread = life * (3.45 + index % 6 * .59);
        cloud.position.set(Math.cos(direction) * spread, .31 + life * (1.3 + index % 6 * .4), Math.sin(direction) * spread);
        cloud.scale.setScalar(.85 + life * (3.19 + index % 4 * .42));
        cloud.material.color.setHex(index % 4 ? 0xbfc4b9 : 0xe6b786);
        cloud.material.opacity = Math.min(1, life * 10) * (1 - life) ** 1.45 * .59;
      });
      return group.position;
    },
    heading(vector) {
      return vector.copy(upright).applyQuaternion(group.quaternion);
    },
    align(direction) {
      group.quaternion.setFromUnitVectors(upright, direction.normalize());
    },
    recede(destination, progress) {
      group.position.lerp(destination, T.MathUtils.smoothstep(progress, 0, 1));
      group.scale.setScalar((1 - progress ** 1.1) ** 2.1);
    },
  };
}
