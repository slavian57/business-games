import { soundboard } from './sound.mjs';

const get = key => document.querySelector(`[data-${key}]`);
const loading = get('loading');
const radians = Math.PI / 180;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const achievement = { key: 'portfolio.games.solar-station.orbit.expiresAt', days: 30 };
const lessonKey = 'portfolio.games.solar-station.lesson.v1';
const rocketTiltLimit = .16;
const pilotReactionMs = 1600;
const rocketHeatDelay = 1000;
const rocketCoolingMs = 1600;
const aimKeys = {
  KeyW: [0, 1], KeyA: [-1, 0], KeyS: [0, -1], KeyD: [1, 0],
  ArrowUp: [0, 1], ArrowLeft: [-1, 0], ArrowDown: [0, -1], ArrowRight: [1, 0],
};

try {
  const [optics, { createScene }, flight] = await Promise.all([import('./optics.mjs'), import('./scene.mjs?v=current'), import('./rocket.mjs?v=current')]);
  mount(optics, await createScene(get('canvas')), flight);
} catch (error) {
  loading.textContent = 'Не удалось открыть площадку. Обновите страницу или попробуйте браузер с поддержкой WebGL 2.';
  console.error(error);
}

function mount({ source, mirrors, stations, initialAngles, mirrorLimit, trace, relayProgress, isCoded }, scene, { launchDuration, reducedLaunchDuration, pilotStart, pilotEnd, crewBlinkDelay }) {
  const stage = get('stage');
  const canvas = get('canvas');
  const live = get('status');
  const counter = get('score');
  const beamText = get('beam');
  const reset = get('reset');
  const award = get('award');
  const awardNote = get('award-note');
  const awardHistory = get('award-history');
  const portfolioLink = get('planet');
  const pilotHint = get('pilot-hint');
  const fireButton = get('pulse');
  const fireText = fireButton.querySelector('span');
  const guideButton = get('show-guide');
  const flipButton = get('flip');
  const returnButton = get('return');
  const sight = get('sight');
  const lessonPanel = get('lesson-panel');
  const lessonOpen = get('lesson-open');
  const lessonTitle = get('lesson-title');
  const lessonNext = get('lesson-next');
  const lessonBack = get('lesson-back');
  const rocketAction = get('rocket-action');
  const rocketReaction = get('rocket-reaction');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sound = soundboard(get('sound'), reduced);
  const touch = matchMedia('(pointer: coarse)');
  const degree = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  const home = { azimuth: .36, elevation: .72, zoom: 1, x: 0, z: 0 };
  const view = { ...home };
  const lessons = [
    { id: 'source', title: 'Источник луча', copy: 'Источник посылает луч в первое зеркало. Оттуда луч пойдёт туда, куда направлено зеркало.', x: source.x + .55, y: 1.85, z: source.z + .2, zoom: 1.85 },
    { id: 'mirror', title: 'Зеркало RACI', copy: 'Тяните зеркало в стороны, чтобы повернуть, или вверх и вниз, чтобы наклонить. Луч меняет направление вместе с ним.', x: mirrors[0].at.x, y: 2, z: mirrors[0].at.z, zoom: 1.8 },
    { id: 'station', title: 'Станция SMART', copy: 'Выберите станцию в списке, чтобы увидеть её код — порядок зеркал. Когда луч дойдёт по этому маршруту, нажмите «Подать импульс» или пробел.', x: stations[0].at.x, y: 2.6, z: stations[0].at.z, zoom: 1.75 },
    { id: 'rocket', title: 'Ракета «Цель»', copy: 'Станции заряжаются по одной. Когда все пять передадут заряд, ракета взлетит.', x: 0, y: 3.2, z: 0, zoom: 1.5 },
  ];
  const smart = stations[0];
  const lessonRoute = { path: [source, ...smart.route.map(index => mirrors[index].at), smart.at], reflected: smart.route, station: -1 };
  const lessonView = { ...home, y: 1.08 };
  const lessonControls = [get('labels'), get('controls'), get('camera')];
  let lessonIndex = -1;
  let lessonFrom;
  let lessonStart;
  let previewAngles;
  let previewBeam;
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const keys = new Map();
  const pilot = { x: 0, y: 0, vx: 0, vy: 0, time: 0, active: false };
  const rock = { x: 0, y: 0, startX: 0, startY: 0, kick: 0, released: -Infinity, reacted: -Infinity, reactionStart: 0, anger: 0, angerAge: 0 };
  const heat = { contact: null, at: null, started: 0, lastHeated: -Infinity, strength: 0, level: 0 };
  let nextKick = 1;
  let fine = false;
  let lastKeyTime = 0;
  let angles = initialAngles();
  let stored = stations.map(() => -1);
  let selected = 1;
  let hovered = -1;
  let target = 0;
  let guide = true;
  let beam = trace(angles);
  let shot;
  let impact;
  let drag;
  let frame = 0;
  let crewWake = 0;
  let crewWakeAt = Infinity;
  let stageVisible = false;
  let virtual = 0;
  let lost = false;
  let dirty = true;
  let shadow = true;
  let liftoff = -1;
  let beforeFlight;
  let atPad = true;
  let practiceFlight = false;
  let flightBeat = 0;
  let mode = 'aiming';

  const rows = stations.map(({ name, color }, id) => {
    const node = document.createElement('li');
    node.className = 'station-row';
    node.style.setProperty('--station', color);
    node.innerHTML = `<button type="button" aria-pressed="false" aria-label="Контур ${name}" aria-describedby="station-state-${id}"><span class="indicator" aria-hidden="true"></span><strong>${name}</strong><span id="station-state-${id}" class="station-state">Ждёт луча</span></button>`;
    node.firstElementChild.addEventListener('click', () => selectStation(id));
    get('stations').append(node);
    return node;
  });

  const labels = [...mirrors, ...stations].map(({ name, color, at }, index) => {
    const marker = document.createElement(color ? 'span' : 'button');
    marker.className = 'label';
    marker.textContent = name;
    if (color) {
      marker.dataset.role = 'station';
      marker.style.setProperty('--station', color);
      marker.setAttribute('aria-hidden', 'true');
    } else {
      marker.type = 'button';
      marker.dataset.role = 'mirror';
      marker.dataset.mirror = index;
      marker.setAttribute('aria-label', `Зеркало ${name}`);
      marker.setAttribute('aria-keyshortcuts', `${index + 1} W A S D ArrowLeft ArrowRight ArrowUp ArrowDown${mirrors[index].reversible ? ' F' : ''}`);
      marker.title = `${index + 1}. ${name}. WASD или стрелки поворачивают зеркало.`;
      const shortcut = document.createElement('span');
      shortcut.className = 'mirror-key';
      shortcut.textContent = index + 1;
      shortcut.setAttribute('aria-hidden', 'true');
      marker.prepend(shortcut);
      marker.addEventListener('focus', () => select(index));
      marker.addEventListener('click', event => { if (!event.detail) select(index); });
    }
    get('labels').append(marker);
    return { marker, at, name, station: Boolean(color) };
  });

  let code = [];

  function showLesson(index) {
    const opening = lessonIndex < 0;
    if (opening && (mode !== 'aiming' || shot || lost || drag)) return;
    const lesson = lessons[index];
    if (opening) {
      Object.assign(lessonView, view);
      lessonView.y = 1.08;
      lessonControls.forEach(control => { control.inert = true; });
      keys.clear();
      hover(-1);
      previewAngles = initialAngles();
      previewBeam = trace(previewAngles);
    }
    releaseLessonDrag();
    resetRock();
    lessonFrom = { ...lessonView };
    lessonStart = performance.now() + virtual;
    lessonIndex = index;
    document.body.dataset.tutorial = '';
    stage.dataset.lesson = lesson.id;
    labels[0].marker.toggleAttribute('data-lesson-focus', lesson.id === 'mirror');
    labels[mirrors.length].marker.toggleAttribute('data-lesson-focus', lesson.id === 'station');
    get('lesson-count').textContent = `Шаг ${index + 1} из ${lessons.length}`;
    lessonTitle.textContent = lesson.title;
    get('lesson-copy').textContent = lesson.copy;
    get('lesson-route').hidden = lesson.id !== 'station';
    get('lesson-keys').hidden = lesson.id !== 'mirror';
    get('lesson-warning').hidden = lesson.id !== 'rocket';
    lessonBack.disabled = index === 0;
    lessonNext.textContent = index === lessons.length - 1 ? 'Начать игру' : 'Далее';
    lessonPanel.hidden = false;
    if (opening) lessonTitle.focus({ preventScroll: true });
    else if (index === 0 && !lessonPanel.contains(document.activeElement)) lessonNext.focus({ preventScroll: true });
    request();
  }

  function releaseLessonDrag() {
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    drag = undefined;
  }

  function closeLesson() {
    releaseLessonDrag();
    resetRock();
    lessonIndex = -1;
    lessonPanel.hidden = true;
    delete document.body.dataset.tutorial;
    delete stage.dataset.lesson;
    labels[0].marker.removeAttribute('data-lesson-focus');
    labels[mirrors.length].marker.removeAttribute('data-lesson-focus');
    lessonControls.forEach(control => { control.inert = false; });
    try { localStorage.setItem(lessonKey, 'seen'); } catch { /* The guide can still be dismissed. */ }
    shadow = true;
    focusMirror(selected);
    request();
  }

  function tiltLesson(yaw, pitch) {
    const angle = previewAngles[0];
    angle.yaw = wrap(angle.yaw + yaw);
    angle.pitch = Math.max(-mirrorLimit, Math.min(mirrorLimit, angle.pitch + pitch));
    previewBeam = trace(previewAngles);
    shadow = true;
    request();
  }

  function showGuide() {
    guideButton.setAttribute('aria-pressed', String(guide));
    guideButton.textContent = guide ? 'Скрыть схему' : 'Показать схему';
    scene.guide(guide && mode === 'aiming' ? target : -1);
    request();
  }

  function selectStation(index) {
    if (mode !== 'aiming' || shot) return;
    target = index;
    const station = stations[index];
    get('target').textContent = `Код ${station.name}`;
    code = station.route.map(id => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = mirrors[id].name;
      if (id === station.amber) {
        const face = document.createElement('span');
        face.textContent = 'янтарная';
        button.append(face);
        button.dataset.amber = '';
      }
      button.addEventListener('click', () => focusMirror(id));
      item.append(button);
      return item;
    });
    get('code').replaceChildren(...code);
    rows.forEach((row, id) => row.firstElementChild.setAttribute('aria-pressed', String(id === target)));
    showGuide();
    showCode();
  }

  function select(index) {
    if (mode !== 'aiming' || shot) return;
    selected = index;
    get('focus').textContent = mirrors[index].name;
    flipButton.hidden = !mirrors[index].reversible;
    const { yaw, pitch } = angles[index];
    const heading = (Math.round(yaw / radians * 10) + 3600) % 3600 / 10;
    get('angles').textContent = `Поворот ${degree.format(heading)}° · наклон ${degree.format(Math.round(pitch / radians * 10) / 10 || 0)}°`;
    for (let id = 0; id < mirrors.length; id += 1) labels[id].marker.toggleAttribute('data-selected', id === selected);
    showCode();
    request();
  }

  function focusMirror(index) {
    if (mode !== 'aiming' || shot) return;
    const marker = labels[index].marker;
    marker.hidden = false;
    select(index);
    marker.focus({ preventScroll: true });
  }

  function tilt(index, yaw, pitch) {
    if (reset.disabled) live.textContent = '';
    angles[index].yaw = wrap(yaw);
    angles[index].pitch = Math.max(-mirrorLimit, Math.min(mirrorLimit, pitch));
    dirty = true;
    shadow = !drag;
    reset.disabled = false;
    select(index);
  }

  function flip() {
    if (mode !== 'aiming' || shot || !mirrors[selected].reversible) return;
    const { yaw, pitch } = angles[selected];
    keys.clear();
    tilt(selected, yaw + Math.PI, -pitch);
  }

  function showCode() {
    const station = stations[target];
    const face = beam.faces[beam.reflected.indexOf(selected)];
    const faceReadout = get('face');
    faceReadout.hidden = !mirrors[selected].reversible || !face;
    faceReadout.textContent = face === 'amber' ? 'Луч на янтарной грани' : 'Луч на синей грани';
    const passed = relayProgress(station, beam, shot?.passed);
    const reached = relayProgress({ route: station.route }, beam);
    const wrongFace = reached > passed && station.route[passed] === station.amber;
    let amberHint = '';
    if (wrongFace) {
      const amber = mirrors[station.amber].name;
      const choice = touch.matches ? amber : `${amber} (${station.amber + 1})`;
      const action = touch.matches ? 'нажмите «Сменить грань».' : 'нажмите F, чтобы открыть янтарную грань.';
      amberHint = selected === station.amber
        ? `Луч на синей грани. ${action[0].toUpperCase()}${action.slice(1)}`
        : `Выберите ${choice} и ${action}`;
    }
    get('code-count').textContent = `${passed} из ${station.route.length} зеркал`;
    code.forEach(({ firstElementChild: button }, step) => {
      const id = station.route[step];
      button.toggleAttribute('data-passed', step < passed);
      button.toggleAttribute('data-current', id === selected);
      button.setAttribute('aria-label', `${mirrors[id].name}${id === station.amber ? ', янтарная грань' : ''}, ${step < passed ? 'луч прошёл' : 'луч ещё не прошёл'}`);
      button.disabled = Boolean(shot);
    });
    const tip = get('tip');
    sight.hidden = true;
    if (shot) {
      tip.textContent = 'Импульс собирает код по дороге.';
    } else if (stored[target] >= 0) {
      tip.textContent = 'Заряд получен. Выберите другую станцию.';
    } else if (beam.station === target && isCoded(beam)) {
      tip.textContent = 'Код собран. Подайте импульс.';
    } else if (beam.station === target) {
      const missing = station.route[passed];
      tip.textContent = amberHint || `Луч дошёл до ${station.name}. Для кода нужен ${mirrors[missing].name}.`;
    } else {
      let pivot = station.route[Math.max(0, reached - 1)];
      let next = mirrors[station.route[reached]] ?? station;
      let edge = false;
      if (!wrongFace) {
        for (let i = 1; i < reached; i += 1) {
          const current = station.route[i];
          const hit = beam.path[beam.reflected.indexOf(current) + 1];
          if (hit.distanceTo(mirrors[current].at) < .34) continue;
          pivot = station.route[i - 1];
          next = mirrors[current];
          edge = true;
          break;
        }
      }
      tip.textContent = amberHint || (edge ? `Луч задевает край ${next.name}. Наведите ${mirrors[pivot].name} ближе к центру.` : `Наведите зеркало ${mirrors[pivot].name} на ${next.name}.`);
      const bounce = beam.reflected.indexOf(pivot);
      if (bounce >= 0 && !wrongFace) {
        const hit = beam.path[bounce + 1];
        const normal = hit.clone().sub(beam.path[bounce]).normalize().sub(next.at.clone().sub(hit).normalize()).normalize();
        let yaw = wrap(Math.atan2(normal.x, normal.z) - angles[pivot].yaw);
        if (Math.abs(yaw) > Math.PI / 2) {
          yaw = wrap(yaw + Math.PI);
          normal.y *= -1;
        }
        const pitch = Math.asin(normal.y) - angles[pivot].pitch;
        sight.hidden = false;
        get('sight-name').textContent = selected === pivot ? `Доводка ${mirrors[pivot].name}` : `Выберите ${mirrors[pivot].name} · ${pivot + 1}`;
        const nudge = (axis, positive, negative) => Math.abs(axis) < .12 * radians ? '' : `${axis > 0 ? positive : negative} ${degree.format(Math.abs(axis / radians))}°`;
        const corrections = (touch.matches ? [nudge(yaw, 'Вправо', 'Влево'), nudge(pitch, 'Вверх', 'Вниз')] : [nudge(yaw, 'D', 'A'), nudge(pitch, 'W', 'S')]).filter(Boolean);
        get('sight-keys').textContent = corrections.join(' · ') || 'Луч рядом с центром';
        sight.style.setProperty('--error-x', `${Math.max(-13, Math.min(13, yaw * 97))}px`);
        sight.style.setProperty('--error-y', `${Math.max(-13, Math.min(13, -pitch * 97))}px`);
      }
    }
  }

  function showEnergy() {
    const count = stored.filter(time => time >= 0).length;
    counter.textContent = `${count} / ${stations.length}`;
    counter.setAttribute('aria-label', `Заряжено ${count} из ${stations.length}`);
    for (let id = 0; id < rows.length; id += 1) {
      const active = beam.station === id && mode === 'aiming';
      const charged = stored[id] >= 0;
      rows[id].firstElementChild.disabled = Boolean(shot) || mode !== 'aiming';
      rows[id].toggleAttribute('data-active', active);
      rows[id].toggleAttribute('data-charged', charged);
      rows[id].querySelector('.station-state').textContent = charged ? 'Заряжена' : active ? (shot ? 'Импульс в пути' : isCoded(beam) ? 'Код собран' : 'Код неполный') : 'Ждёт луча';
      const marker = labels[mirrors.length + id].marker;
      marker.toggleAttribute('data-active', active);
      marker.toggleAttribute('data-charged', charged);
    }
  }

  function followBeam() {
    beam = trace(angles);
    dirty = false;
    refreshBeam();
  }

  function refreshBeam() {
    const name = stations[beam.station]?.name;
    const last = mirrors[beam.reflected.at(-1)]?.name;
    const ready = isCoded(beam) && stored[beam.station] < 0;
    stage.toggleAttribute('data-sending', Boolean(shot));
    if (shot) showPulseProgress();
    else beamText.textContent = name ? `${name} · ${ready ? 'импульс готов' : stored[beam.station] >= 0 ? 'заряжена' : 'неполный код'}` : beam.blocker ? `Луч перекрыт · ${beam.blocker}` : last ? `После ${last} луч идёт мимо` : 'Луч вне зеркал';
    fireButton.disabled = Boolean(shot) || mode !== 'aiming';
    lessonOpen.disabled = fireButton.disabled;
    flipButton.disabled = Boolean(shot) || mode !== 'aiming';
    fireButton.toggleAttribute('data-ready', ready && !shot && mode === 'aiming');
    fireText.textContent = shot ? 'Импульс в пути' : 'Подать импульс';
    for (let index = 0; index < mirrors.length; index += 1) {
      labels[index].marker.toggleAttribute('data-lit', beam.reflected.includes(index));
    }
    showEnergy();
    showCode();
  }

  function showPulseProgress() {
    const goal = stations[beam.station];
    beamText.textContent = goal ? `Импульс · ${goal.name} · ${relayProgress(goal, beam, shot.passed)}/${goal.route.length}` : 'Импульс в пути';
  }

  function fire() {
    if (lessonIndex >= 0 || mode !== 'aiming' || shot || lost || drag?.mirror >= 0) return;
    sound.unlock();
    keys.clear();
    if (dirty) followBeam();
    if (beam.station !== target && isCoded(beam)) selectStation(beam.station);
    const distances = [0];
    for (let i = 1; i < beam.path.length; i += 1) {
      distances.push(distances.at(-1) + beam.path[i].distanceTo(beam.path[i - 1]));
    }
    const total = distances.at(-1);
    const duration = reduced.matches ? 235 : Math.max(420, Math.min(1150, total * 48));
    shot = { distances, start: performance.now() + virtual, duration, passed: 0 };
    impact = undefined;
    reset.disabled = false;
    sound.pulse(distances.slice(1, -1).map(distance => distance / total), duration / 1000);
    live.textContent = 'Импульс отправлен.';
    refreshBeam();
    request();
  }

  function movePulse(time) {
    const elapsed = time - shot.start;
    if (elapsed >= shot.duration) {
      shot = undefined;
      stage.removeAttribute('data-sending');
      const id = beam.station;
      if (isCoded(beam) && stored[id] < 0) {
        transfer(id, time);
      } else {
        const active = stations[id];
        if (active && stored[id] >= 0) {
          live.textContent = `${active.name} уже заряжена. Направьте луч к другой станции.`;
        } else {
          const missing = active?.route.slice(relayProgress(active, beam)).map(index => index === active.amber ? `янтарная грань ${mirrors[index].name}` : mirrors[index].name);
          live.textContent = active ? `${active.name} отклонила импульс. ${missing.length === 1 ? 'Пропущено звено' : 'Пропущены звенья'} ${missing.join(', ')}.` : beam.blocker ? `Импульс остановился на препятствии (${beam.blocker}).` : 'Импульс ушёл мимо станции.';
          sound.reject();
          impact = { at: beam.path.at(-1), time };
        }
      }
      if (mode === 'aiming') refreshBeam();
      return;
    }
    const { distances } = shot;
    const traveled = Math.max(0, elapsed / shot.duration) * distances.at(-1);
    const index = distances.findIndex(distance => distance > traveled);
    const hops = index - 1;
    if (shot.passed !== hops) {
      shot.passed = hops;
      showPulseProgress();
      showCode();
    }
    request();
    if (reduced.matches || index < 1) return;
    return {
      from: beam.path[hops], to: beam.path[index], progress: (traveled - distances[hops]) / (distances[index] - distances[hops]),
      color: hops ? (stations[beam.station]?.color ?? '#aaece5') : '#fff1be', scale: 1, opacity: 1,
    };
  }

  function transfer(id, time) {
    stored[id] = time;
    sound.charge(id);
    const next = stored.findIndex(charge => charge < 0);
    if (next < 0) {
      launch(time);
      return;
    }
    live.textContent = `${stations[id].name} передала заряд ракете. Теперь направьте луч к другой станции.`;
    if (stored.filter(charge => charge >= 0).length === 1) guide = false;
    selectStation(next);
    showEnergy();
  }

  function launch(time, practice = false) {
    shot = impact = undefined;
    if (dirty) followBeam();
    drag = undefined;
    resetRock();
    stage.removeAttribute('data-sending');
    stage.removeAttribute('data-panning');
    stage.removeAttribute('data-orbiting');
    mode = 'launching';
    practiceFlight = practice;
    liftoff = time;
    keys.clear();
    Object.assign(pilot, { x: 0, y: 0, vx: 0, vy: 0, time, active: false });
    beforeFlight = { ...view };
    atPad = reduced.matches;
    flightBeat = 0;
    stage.dataset.flight = mode;
    stage.toggleAttribute('data-flight-view', !atPad);
    get('phase').textContent = 'Запуск «Цели»';
    beamText.textContent = 'Полный заряд';
    live.setAttribute('data-complete', '');
    live.textContent = 'Пять станций передали заряд. «Цель» взлетает.';
    scene.guide(-1);
    get('decoder').hidden = true;
    flipButton.hidden = true;
    fireButton.disabled = true;
    lessonOpen.disabled = true;
    fireButton.removeAttribute('data-ready');
    fireText.textContent = 'Полный заряд';
    reset.disabled = false;
    viewButtons.forEach(button => { button.disabled = true; });
    sound.launch(!reduced.matches);
    showEnergy();
    request();
  }

  function projectLabels(width, height, zoom) {
    const occupied = [];
    const emphasis = lessonIndex === 1 ? 0 : lessonIndex === 2 ? mirrors.length : lessonIndex < 0 ? selected : -1;
    const order = emphasis < 0 ? labels : [labels[emphasis], ...labels.filter((_, index) => index !== emphasis)];
    for (const { marker, at, name, station } of order) {
      let { x, y } = scene.project(at, station ? .92 : .99);
      const half = (width < 440 ? 3.2 : 3.7) * name.length + (station ? 12 : 14);
      marker.hidden = zoom > 1.05 && marker !== labels[emphasis]?.marker && (x < -half || x > width + half || y < -16 || y > height + 16);
      if (marker.hidden) continue;
      x = Math.max(half + 4, Math.min(width - half - 4, x));
      const top = 38;
      const bottom = height - 58;
      y = Math.max(top, Math.min(bottom, y));
      const clear = row => row >= top && row <= bottom && occupied.every(item => Math.abs(x - item.x) >= item.half + half + 4 || Math.abs(row - item.y) >= 24);
      y = [y, y - 25, y + 25, y - 50, y + 50, y - 75].find(clear) ?? y;
      occupied.push({ x, y, half });
      marker.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  function request() {
    if (!frame && !lost) frame = requestAnimationFrame(time => draw(time + virtual));
  }

  function clearCrewWake() {
    clearTimeout(crewWake);
    crewWake = 0;
    crewWakeAt = Infinity;
  }

  function syncCrewWake() {
    clearCrewWake();
    if (stageVisible && !document.hidden) request();
  }

  function scheduleCrew(time) {
    if (reduced.matches || !stageVisible || document.hidden) {
      if (crewWake) clearCrewWake();
      return;
    }
    const wireWait = atPad && lessonIndex < 0 && stored.some(stamp => stamp >= 0) ? 22 : Infinity;
    const blinkWait = mode === 'aiming' ? crewBlinkDelay(time) : Infinity;
    const wait = Math.min(wireWait, blinkWait);
    if (!Number.isFinite(wait)) {
      if (crewWake) clearCrewWake();
      return;
    }
    if (!wait) request();
    else {
      const wakeAt = performance.now() + wait;
      if (wakeAt >= crewWakeAt) return;
      clearCrewWake();
      crewWakeAt = wakeAt;
      crewWake = setTimeout(() => {
        crewWake = 0;
        crewWakeAt = Infinity;
        request();
      }, wait);
    }
  }

  function steer(time) {
    const elapsed = Math.min(.09, Math.max(0, (time - pilot.time) / 1000));
    pilot.time = time;
    let horizontal = 0;
    let vertical = 0;
    for (const key of keys.keys()) {
      horizontal += aimKeys[key][0];
      vertical += aimKeys[key][1];
    }
    const scale = 1 / Math.max(1, Math.hypot(horizontal, vertical));
    const response = 1 - Math.exp(-elapsed * 10);
    pilot.vx += ((pilot.active ? horizontal * scale * .74 : 0) - pilot.vx) * response;
    pilot.vy += ((pilot.active ? vertical * scale * .82 : 0) - pilot.vy) * response;
    pilot.x = Math.min(.37, Math.max(-.49, pilot.x + pilot.vx * elapsed));
    pilot.y = Math.min(.38, Math.max(-.25, pilot.y + pilot.vy * elapsed));
  }

  function canRock() {
    return !lost && mode === 'aiming' && (lessonIndex < 0 || lessons[lessonIndex].id === 'rocket');
  }

  function resetRock() {
    Object.assign(rock, { x: 0, y: 0, released: -Infinity, reacted: -Infinity, anger: 0 });
    stage.removeAttribute('data-rocking');
    rocketReaction.hidden = true;
    shadow = true;
  }

  function annoyPilot(time) {
    if (time - rock.reacted >= pilotReactionMs) rock.reactionStart = time;
    rock.reacted = time;
    request();
  }

  function settleRocket(kick = 0) {
    const time = performance.now() + virtual;
    Object.assign(rock, { startX: rock.x, startY: rock.y, kick, released: time });
    if (kick) annoyPilot(time);
    request();
  }

  function tapRocket() {
    settleRocket(nextKick * .18);
    nextKick *= -1;
  }

  function tiltRocket(x, y) {
    const length = Math.hypot(x, y);
    const scale = length > rocketTiltLimit ? rocketTiltLimit / length : 1;
    rock.x = x * scale;
    rock.y = y * scale;
  }

  function updateRock(time) {
    rocketAction.hidden = !canRock();
    if (rocketAction.hidden) return;
    const seconds = Math.max(0, (time - rock.released) / 1000);
    const returning = !reduced.matches && !drag?.rocket && seconds < 1.12;
    if (returning) {
      const falloff = Math.exp(-5.3 * seconds);
      const swing = Math.sin(seconds * 19);
      const spring = (Math.cos(seconds * 19) + .28 * swing) * falloff;
      tiltRocket(rock.startX * spring + rock.kick * swing * falloff, rock.startY * spring);
    } else if (reduced.matches || !drag?.rocket) {
      rock.x = rock.y = 0;
    }
    const remaining = pilotReactionMs - (time - rock.reacted);
    rock.angerAge = Math.max(0, time - rock.reactionStart);
    rock.anger = remaining > 0 ? (reduced.matches ? 1 : Math.min(1, rock.angerAge / 160, remaining / 295)) : 0;
    if (returning || remaining > 0) request();
    return rock;
  }

  function clearHeat() {
    Object.assign(heat, { contact: null, at: null, lastHeated: -Infinity, strength: 0, level: 0 });
  }

  function updateHeat(time) {
    if (mode !== 'aiming' || lessonIndex >= 0) {
      if (heat.contact !== null || heat.at) clearHeat();
      return;
    }
    const hitting = beam.blocker === 'ракета';
    if (hitting) {
      heat.contact ??= time;
      const age = time - heat.contact - rocketHeatDelay;
      if (age >= 0) {
        if (!heat.at) heat.started = heat.contact + rocketHeatDelay;
        heat.at = beam.path.at(-1);
        heat.strength = .24 + .76 * Math.min(1, age / 850);
        heat.lastHeated = time;
      }
    } else {
      heat.contact = null;
    }
    const cooling = Math.max(0, 1 - (time - heat.lastHeated) / rocketCoolingMs);
    heat.level = heat.strength * cooling ** 2;
    if (hitting || heat.level > 0) request();
    if (heat.level > 0) return heat;
    heat.at = null;
  }

  function draw(time) {
    frame = 0;
    if (lost || !stage.clientWidth || !stage.clientHeight) return;
    if (keys.size && mode === 'aiming' && !shot && !drag) moveKeys(time);
    if (dirty) followBeam();
    let packet = shot ? movePulse(time) : undefined;
    if (impact) {
      const age = (time - impact.time) / 350;
      if (age >= 1) impact = undefined;
      else if (!reduced.matches) {
        packet = { from: impact.at, to: impact.at, progress: 0, color: '#ff977f', scale: .58 + age * 1.7, opacity: 1 - age };
        request();
      }
    }
    let flight = -1;
    if (liftoff >= 0) {
      const length = reduced.matches ? reducedLaunchDuration : launchDuration;
      flight = mode === 'launched' ? length : Math.min(time - liftoff, length);
      if (mode === 'launching') {
        if (reduced.matches && !atPad) {
          atPad = true;
          stage.removeAttribute('data-flight-view');
        }
        if (!reduced.matches) {
          const mix = Math.min(1, flight / 670);
          const ease = 1 - (1 - mix) ** 2;
          view.azimuth = beforeFlight.azimuth + wrap(home.azimuth - beforeFlight.azimuth) * ease;
          view.elevation = beforeFlight.elevation + (home.elevation - beforeFlight.elevation) * ease;
          view.zoom = beforeFlight.zoom + (home.zoom - beforeFlight.zoom) * ease;
          view.x = beforeFlight.x * (1 - ease);
          view.z = beforeFlight.z * (1 - ease);
          const beat = flight >= 6400 ? 3 : flight >= 4370 ? 2 : flight >= 1020 ? 1 : 0;
          if (beat !== flightBeat) {
            flightBeat = beat;
            get('phase').textContent = ['Старт', 'Набор высоты', 'Выход в космос', 'Курс на ВЕ'][beat];
          }
        }
        if (flight < length) request();
        else {
          mode = 'launched';
          atPad = false;
          stage.dataset.flight = mode;
          stage.setAttribute('data-flight-view', '');
          get('phase').textContent = 'Ракета взлетела';
          live.textContent = reduced.matches ? '«Цель» взлетела. Все пять станций передали заряд.' : '«Цель» скрылась вдали у планеты ВЕ.';
          if (!practiceFlight) {
            const saved = GameContent.award(achievement);
            award.hidden = false;
            awardNote.textContent = saved ? `Медаль сохранена на ${achievement.days} дней.` : 'Медаль заработана. Браузер не сохранил её в истории.';
            awardHistory.hidden = !saved;
          }
          returnButton.hidden = false;
          viewButtons.forEach(button => { button.disabled = false; });
        }
      }
    }
    const canPilot = mode === 'launching' && !reduced.matches && flight >= pilotStart && flight < pilotEnd;
    if (pilot.active && !canPilot) {
      keys.clear();
      if (mode === 'launching' && !reduced.matches && !touch.matches) live.textContent = 'Автопилот ведёт «Цель» к планете ВЕ.';
    }
    if (!pilot.active && canPilot && !touch.matches) live.textContent = 'Управляйте ракетой клавишами WASD или стрелками.';
    pilot.active = canPilot;
    pilotHint.hidden = !canPilot || touch.matches;
    if (mode === 'launching' && !reduced.matches) steer(time);
    if (stored.some(stamp => stamp >= 0 && time - stamp < (reduced.matches ? 294 : 690))) request();
    const lesson = lessons[lessonIndex];
    if (lesson) {
      const progress = reduced.matches ? 1 : Math.max(0, Math.min(1, (time - lessonStart) / 370));
      const ease = 1 - (1 - progress) ** 3;
      for (const key of ['x', 'y', 'z', 'zoom', 'elevation']) {
        const to = lesson[key] ?? home[key];
        lessonView[key] = lessonFrom[key] + (to - lessonFrom[key]) * ease;
      }
      lessonView.azimuth = lessonFrom.azimuth + wrap(home.azimuth - lessonFrom.azimuth) * ease;
      if (progress < 1) request();
    }
    const demo = lesson?.id === 'mirror';
    const renderView = lesson ? lessonView : view;
    const rocketPose = updateRock(time);
    const rocketHeat = updateHeat(time);
    const planet = scene.render({
      width: stage.clientWidth, height: stage.clientHeight, view: renderView, time, angles: demo ? previewAngles : angles,
      selected: demo ? 0 : selected, beam: demo ? previewBeam : lesson?.id === 'station' ? lessonRoute : beam, packet: lesson ? undefined : packet,
      stored, flight, pilot, reduced: reduced.matches, atPad, updateShadow: shadow, lesson: lesson?.id, rock: rocketPose, heat: rocketHeat,
    });
    let reactionVisible = false;
    if (rocketPose?.anger > 0) {
      const { x, y } = scene.rocketTop();
      if (x >= 0 && x <= stage.clientWidth && y >= -10 && y <= stage.clientHeight) {
        const left = Math.min(stage.clientWidth - 46, x + 12);
        rocketReaction.style.transform = `translate(${left}px, ${Math.max(7, y - 41)}px)`;
        rocketReaction.style.opacity = Math.min(1, rocketPose.anger * 2.4);
        reactionVisible = true;
      }
    }
    rocketReaction.hidden = !reactionVisible;
    portfolioLink.hidden = !planet;
    if (planet) {
      portfolioLink.style.setProperty('--planet-x', `${planet.x}px`);
      portfolioLink.style.setProperty('--planet-y', `${planet.y}px`);
      portfolioLink.style.setProperty('--planet-diameter', `${planet.diameter}px`);
    }
    shadow = false;
    if (mode === 'aiming') projectLabels(stage.clientWidth, stage.clientHeight, renderView.zoom);
    scheduleCrew(time);
  }

  function restart() {
    const focus = document.activeElement === reset;
    angles = initialAngles();
    stored = stations.map(() => -1);
    beam = trace(angles);
    keys.clear();
    shot = impact = undefined;
    liftoff = -1;
    mode = 'aiming';
    award.hidden = true;
    pilot.active = false;
    pilotHint.hidden = true;
    atPad = true;
    drag = undefined;
    resetRock();
    clearHeat();
    stage.removeAttribute('data-panning');
    stage.removeAttribute('data-orbiting');
    dirty = shadow = true;
    delete stage.dataset.flight;
    stage.removeAttribute('data-flight-view');
    returnButton.hidden = true;
    portfolioLink.hidden = true;
    get('phase').textContent = 'Площадка';
    live.removeAttribute('data-complete');
    live.textContent = 'Начните с Kanban. Первые два зеркала уже поймали луч.';
    Object.assign(view, home);
    viewButtons.forEach(button => { button.disabled = false; });
    get('decoder').hidden = false;
    fireButton.disabled = false;
    reset.disabled = true;
    sound.stop();
    guide = true;
    selectStation(0);
    select(1);
    if (focus) focusMirror(1);
  }

  function moveKeys(time) {
    time = Math.max(lastKeyTime, time);
    let yaw = 0;
    let pitch = 0;
    for (const [direction, from] of keys) {
      const duration = Math.max(0, time - Math.max(lastKeyTime, from + 165)) / 1000;
      const speed = fine ? 8 * radians : 1.08;
      yaw += aimKeys[direction][0] * speed * duration;
      pitch += aimKeys[direction][1] * speed * duration;
    }
    lastKeyTime = time;
    if (yaw || pitch) {
      const angle = angles[selected];
      tilt(selected, angle.yaw + yaw, angle.pitch + pitch);
    }
    request();
  }

  window.addEventListener('keydown', event => {
    if (lost || event.ctrlKey || event.metaKey || event.altKey) return;
    const element = event.target instanceof Element ? event.target : null;
    if (element?.closest('input, textarea, select, [contenteditable]')) return;
    const key = event.code || event.key;
    if (lessonIndex >= 0) {
      if (key === 'Escape') {
        event.preventDefault();
        closeLesson();
      } else if (lessonIndex === 1 && Object.hasOwn(aimKeys, key)) {
        event.preventDefault();
        const [yaw, pitch] = aimKeys[key];
        tiltLesson(yaw * 2.5 * radians, pitch * 2.5 * radians);
      }
      return;
    }
    if (mode === 'launching' && !reduced.matches && Object.hasOwn(aimKeys, key)) {
      event.preventDefault();
      if (pilot.active && !event.repeat) {
        const now = performance.now() + virtual;
        steer(now);
        keys.set(key, now);
      }
      return;
    }
    if (mode !== 'aiming') return;
    if (key === 'KeyL' && event.shiftKey && !event.repeat) {
      event.preventDefault();
      const time = performance.now() + virtual;
      stored = stored.map(charge => charge < 0 ? time : charge);
      sound.unlock();
      launch(time, true);
      return;
    }
    const marker = element?.closest('[data-mirror]');
    if (key === 'Space' || key === ' ') {
      if (!marker && element?.closest('button, a')) return;
      event.preventDefault();
      if (!event.repeat) fire();
      return;
    }
    if (shot) return;
    if (key === 'KeyF' || key.toLowerCase() === 'f') {
      if (!mirrors[selected].reversible) return;
      event.preventDefault();
      if (!event.repeat) flip();
      return;
    }
    if (/^(Digit|Numpad)?[1-9]$/.test(key)) {
      event.preventDefault();
      keys.clear();
      focusMirror(Number(key.at(-1)) - 1);
      return;
    }
    const now = performance.now() + virtual;
    if (keys.size) moveKeys(now);
    else lastKeyTime = now;
    fine = event.shiftKey;
    const direction = aimKeys[key];
    if (!direction || drag) return;
    event.preventDefault();
    if (keys.has(key) || event.repeat) return;
    if (marker && selected !== Number(marker.dataset.mirror)) select(Number(marker.dataset.mirror));
    const { yaw, pitch } = angles[selected];
    const amount = (fine ? .1 : 1) * radians;
    keys.set(key, now);
    tilt(selected, yaw + direction[0] * amount, pitch + direction[1] * amount);
  });
  window.addEventListener('keyup', event => {
    const key = event.code || event.key;
    if (mode === 'aiming' && keys.size) moveKeys(performance.now() + virtual);
    if (pilot.active && keys.has(key)) steer(performance.now() + virtual);
    keys.delete(key);
    fine = event.shiftKey;
  });
  window.addEventListener('blur', () => keys.clear());

  function pick(event) {
    const bounds = canvas.getBoundingClientRect();
    return scene.pick(event.clientX - bounds.left, event.clientY - bounds.top);
  }

  function hover(id) {
    if (id === hovered) return;
    labels[hovered]?.marker.removeAttribute('data-hover');
    hovered = id;
    labels[hovered]?.marker.setAttribute('data-hover', '');
    canvas.toggleAttribute('data-mirror-hover', id >= 0);
    canvas.toggleAttribute('data-rocket-hover', id === 'rocket');
  }

  function moveView(x, z) {
    view.x = Math.max(-13, Math.min(13, view.x + x));
    view.z = Math.max(-11, Math.min(11, view.z + z));
  }

  function zoomBy(factor, event) {
    if (!atPad || mode === 'launching') return;
    const zoom = Math.max(.74, Math.min(2.85, view.zoom * factor));
    if (zoom === view.zoom) return;
    if (event) {
      const bounds = canvas.getBoundingClientRect();
      const at = scene.zoomAnchor((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
      if (at) {
        const weight = 1 - view.zoom / zoom;
        moveView((at.x - view.x) * weight, (at.z - view.z) * weight);
      }
    }
    view.zoom = zoom;
    request();
  }

  stage.addEventListener('wheel', event => {
    if (lessonIndex >= 0 || !atPad || mode === 'launching' || event.ctrlKey || event.metaKey || !event.deltaY) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    zoomBy(Math.exp(-Math.max(-450, Math.min(450, pixels)) * .0017), event);
  }, { passive: false });
  stage.addEventListener('contextmenu', event => {
    if (event.target === canvas || event.target.closest('[data-mirror]')) event.preventDefault();
  });
  stage.addEventListener('touchmove', event => {
    // End the touch gesture on the canvas so the next tap can activate a lesson button.
    if (drag?.rocket || (lessonIndex === 1 && drag?.mirror === 0)) event.preventDefault();
  }, { passive: false });

  stage.addEventListener('pointerdown', event => {
    const right = event.button === 2 && event.pointerType === 'mouse';
    if (!event.isPrimary || drag || (event.button !== 0 && !right) || !atPad || mode === 'launching') return;
    const marker = event.target.closest('[data-mirror]');
    if (!marker && event.target !== canvas) return;
    const target = !right && mode === 'aiming' ? (marker ? Number(marker.dataset.mirror) : pick(event)) : -1;
    const rocking = target === 'rocket' && canRock();
    if (lessonIndex >= 0 && !rocking && (lessonIndex !== 1 || target !== 0)) return;
    const mirror = !shot && typeof target === 'number' ? target : -1;
    keys.clear();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, mirror, rocket: rocking, pan: right, moved: false };
    stage.toggleAttribute('data-panning', right);
    stage.toggleAttribute('data-orbiting', !rocking && !right && mirror < 0);
    stage.toggleAttribute('data-rocking', rocking);
    (marker ?? canvas).setPointerCapture(event.pointerId);
    if (lessonIndex < 0 && mirror >= 0) {
      focusMirror(mirror);
      if (event.pointerType === 'mouse') sound.unlock();
    }
  });
  stage.addEventListener('pointermove', event => {
    if (!drag) {
      if (event.pointerType === 'mouse' && mode === 'aiming' && (lessonIndex < 0 || canRock())) {
        const target = event.target === canvas ? pick(event) : -1;
        hover(lessonIndex < 0 || target === 'rocket' ? target : -1);
      }
      return;
    }
    if (event.pointerId !== drag.id || mode === 'launching') return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.moved ||= Math.hypot(dx, dy) >= 4;
    if (!drag.moved) return;
    if (drag.rocket) {
      if (!reduced.matches) tiltRocket(rock.x + dx * .0045, rock.y + dy * .0035);
      annoyPilot(performance.now() + virtual);
    } else if (lessonIndex === 1) {
      tiltLesson(dx * .0088, -dy * .00465);
    } else if (drag.pan) {
      const bounds = canvas.getBoundingClientRect();
      const start = scene.zoomAnchor((drag.x - bounds.left) / bounds.width, (drag.y - bounds.top) / bounds.height);
      if (start) {
        const { x, z } = start;
        const end = scene.zoomAnchor((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
        if (end) moveView(x - end.x, z - end.z);
      }
      request();
    } else if (drag.mirror >= 0) {
      const { yaw, pitch } = angles[drag.mirror];
      const precision = event.shiftKey ? .22 : 1;
      tilt(drag.mirror, yaw + dx * .0088 * precision, pitch - dy * .00465 * precision);
    } else {
      view.azimuth = wrap(view.azimuth - dx * .008);
      view.elevation = Math.max(.29, Math.min(1.53, view.elevation + dy * .007));
      request();
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  stage.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    if (drag.rocket && !drag.moved) tapRocket();
    if (lessonIndex < 0 && drag.mirror >= 0) sound.unlock();
  });
  stage.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== drag?.id) return;
    if (drag.mirror >= 0 && drag.moved) shadow = true;
    if (drag.rocket && drag.moved) settleRocket();
    drag = undefined;
    stage.removeAttribute('data-panning');
    stage.removeAttribute('data-orbiting');
    stage.removeAttribute('data-rocking');
    request();
  });
  stage.addEventListener('pointerleave', () => hover(-1));
  for (const button of viewButtons) {
    button.addEventListener('click', () => {
      const key = button.dataset.view;
      if (key === 'home') Object.assign(view, home);
      else if (key === 'top') Object.assign(view, { azimuth: 0, elevation: 1.53 });
      else if (key === 'in' || key === 'out') zoomBy(key === 'in' ? 1.27 : 1 / 1.27);
      else view.azimuth = wrap(view.azimuth + Number(key) * Math.PI / 6);
      request();
    });
  }
  reset.addEventListener('click', restart);
  returnButton.addEventListener('click', () => {
    atPad = true;
    sound.stop();
    stage.removeAttribute('data-flight-view');
    returnButton.hidden = true;
    portfolioLink.hidden = true;
    Object.assign(view, home);
    get('phase').textContent = 'Ракета взлетела';
    viewButtons.find(button => button.dataset.view === 'home').focus({ preventScroll: true });
    request();
  });
  fireButton.addEventListener('click', fire);
  rocketAction.addEventListener('click', () => {
    if (canRock() && !drag) tapRocket();
  });
  flipButton.addEventListener('click', flip);
  guideButton.addEventListener('click', () => {
    guide = !guide;
    showGuide();
    showCode();
  });
  get('lesson-route').textContent = [...smart.route.map(id => mirrors[id].name), smart.name].join(' → ');
  lessonOpen.addEventListener('click', () => showLesson(0));
  lessonBack.addEventListener('click', () => showLesson(lessonIndex - 1));
  lessonNext.addEventListener('click', () => {
    if (lessonIndex < lessons.length - 1) showLesson(lessonIndex + 1);
    else closeLesson();
  });
  get('lesson-skip').addEventListener('click', closeLesson);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    clearCrewWake();
    get('labels').hidden = true;
    loading.textContent = 'Графика остановилась. Ждём восстановления WebGL.';
    loading.hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    shadow = true;
    get('labels').hidden = false;
    loading.hidden = true;
    request();
  });
  window.render_game_to_text = () => JSON.stringify({
    mode, view, atPad, selected: mirrors[selected].name,
    rocket: { x: rock.x, y: rock.y, angry: rock.anger > 0 },
    rocketHeat: { targeted: heat.contact !== null, level: heat.level },
    tutorial: lessonIndex < 0 ? null : { step: lessons[lessonIndex].id, mirror: lessonIndex === 1 ? previewAngles[0] : null },
    pilot: pilot.active ? { x: pilot.x, y: pilot.y } : null,
    coordinates: 'Y up, X east, Z south, angles in radians',
    mirrors: mirrors.map(({ name, at }, index) => ({ name, at, ...angles[index] })),
    stations: stations.map(({ name, at }, index) => ({ name, at, charged: stored[index] >= 0 })),
    beam: { target: stations[beam.station]?.name ?? null, reflections: beam.reflected.map(id => mirrors[id].name), faces: beam.faces, endpoint: beam.path.at(-1), blocker: beam.blocker },
    target: stations[target].name,
    guide: guide && mode === 'aiming' ? stations[target].name : null,
    coded: isCoded(beam),
    pulse: shot ? { passed: shot.passed, duration: shot.duration } : null,
  });
  window.advanceTime = async milliseconds => {
    virtual += Math.max(0, milliseconds);
    cancelAnimationFrame(frame);
    draw(performance.now() + virtual);
  };
  new ResizeObserver(request).observe(stage);
  new IntersectionObserver(([entry]) => {
    stageVisible = entry.isIntersecting;
    syncCrewWake();
  }).observe(stage);
  document.addEventListener('visibilitychange', syncCrewWake);
  reduced.addEventListener('change', syncCrewWake);
  get('controls').hidden = get('camera').hidden = lessonOpen.hidden = false;
  loading.hidden = true;
  restart();
  let seen = false;
  try { seen = localStorage.getItem(lessonKey) === 'seen'; } catch { /* Continue without saved progress. */ }
  if (!seen) showLesson(0);
}
