export const goal = 88;
export const decisionTime = 3200;
export const approaches = 2600;
export const departure = 1100;
const platformHold = 4200;
const waitLimit = 8500;

export const levels = [
  null,
  { title: "Приказ", rule: "Ты выбираешь путь. Лена получает команду." },
  { title: "Объяснение", rule: "Ты выбираешь путь и называешь причину. Лена выпускает вагон после сообщения." },
  { title: "Консультация", rule: "Лена рекомендует путь. Последнее слово за тобой." },
  { title: "Согласие", rule: "Вагон пойдёт, когда вы с Леной согласуете один путь." },
  { title: "Совет", rule: "Ты можешь предложить путь. Лена решает, учесть ли совет." },
  { title: "Отчёт по запросу", rule: "Лена выбирает путь сама. После отправки ты можешь спросить о рейсе." },
  { title: "Автономия", rule: "Лена ведёт линию сама в пределах договора. По каждому рейсу отчёт не нужен." },
];

const make = (line, at, local, express, reserve = false) => ({ line, at, local, express, reserve });
export const waves = [
  { name: "Первые рейсы", vote: 3, reason: "Подскажу, где больше людей. Маршрут выберешь ты.", trains: [make("A", 3200, 8, 4), make("B", 4000, 7, 4), make("A", 8100, 5, 5)] },
  { name: "После концерта", vote: 5, reason: "Вагоны подойдут вместе. Я поведу линию Б, а ты сможешь подсказать путь.", trains: [make("A", 3600, 5, 3), make("B", 3600, 12, 4), make("A", 9000, 10, 4), make("B", 9700, 7, 5)] },
  { name: "Последняя пересадка", vote: 7, reason: "Обычные рейсы возьму. Для резерва спрошу допуск.", trains: [make("A", 3400, 12, 4), make("B", 3400, 6, 5), make("B", 8000, 13, 4, true), make("A", 8700, 7, 5), make("B", 12700, 8, 7)] },
];

export const stages = [
  { title: "Трамвайный двор", goal, waves },
  { title: "Узел пересадок", goal: 104, waves: [
    { name: "Два перрона", vote: 5, reason: "Моя линия ведёт к обоим перронам. Подскажи, где лучше оставить место для других.", trains: [
      make("A", 3400, 12, 4), make("B", 3600, 8, 9), make("C", 4100, 13, 5),
      make("A", 10500, 10, 5), make("B", 10700, 13, 6), make("C", 11100, 12, 4),
    ] },
    { name: "Последний поток", vote: 7, reason: "Возьму линию Б. Если придёт резерв, допуск спрошу у тебя.", trains: [
      make("C", 3400, 14, 4), make("B", 3600, 11, 6, true), make("A", 3800, 11, 5),
      make("C", 10500, 9, 6), make("B", 10600, 7, 13), make("A", 11200, 14, 5),
    ] },
  ] },
];

export function newShift(stage = 0) {
  return {
    stage, phase: stage === 0 ? "practice" : "break", wave: -1, now: 0, level: null, score: 0, missed: 0, delegated: 0,
    platforms: { main: 0, east: 0 }, leverUntil: 0, events: [], results: [], nextQueue: 0,
    trains: stage === 0 ? [{ ...make("A", 0, 8, 4), route: "", tip: "" }] : [],
  };
}

export function nextWave(shift, level) {
  if (shift.phase !== "break") return false;
  const wave = stages[shift.stage].waves[shift.wave + 1];
  if (!wave || !Number.isInteger(level) || !levels[level]) return false;
  Object.assign(shift, {
    phase: "play", wave: shift.wave + 1, now: 0, level, platforms: { main: 0, east: 0 }, leverUntil: 0,
    events: [], nextQueue: 0, trains: wave.trains.map(train => ({ ...train, route: "", tip: "" })),
  });
  return true;
}

export function trainOnLine(shift, line) {
  return shift.trains.find(train => train.line === line && !train.route && shift.now >= train.at - approaches);
}

export function platformFor(shift, line, route) {
  if (route === "local") return line === "C" ? "east" : "main";
  if (route === "express" && shift.stage === 1 && line === "B") return "east";
  return null;
}

export function waitTime(shift, train, route = train.waiting?.route) {
  const platform = platformFor(shift, train.line, route);
  if (!platform) return 0;
  const place = train.waiting?.route === route ? train.waiting.place : Infinity;
  const ahead = shift.trains.filter(other => other !== train && !other.route && other.waiting &&
    other.waiting.place < place && platformFor(shift, other.line, other.waiting.route) === platform).length;
  return Math.max(0, shift.platforms[platform] - shift.now) + ahead * platformHold;
}

export function needsPermit(shift, train) {
  return Boolean(shift.level >= 4 && train?.reserve && !train.permit);
}

export function grantPermit(shift) {
  const train = trainOnLine(shift, "B");
  if (shift.phase !== "play" || !needsPermit(shift, train)) return false;
  train.permit = true;
  return true;
}

export function preferredRoute(shift, train) {
  const localWait = waitTime(shift, train, "local");
  const expressWait = waitTime(shift, train, "express");
  if (shift.stage === 0) return !localWait && train.local > train.express ? "local" : "express";
  return train.local - localWait / 650 > train.express - expressWait / 650 ? "local" : "express";
}

export function requestReport(shift) {
  const last = availableReport(shift);
  if (!last) return;
  last.reported = true;
  return last;
}

export function availableReport(shift) {
  if (shift.phase !== "play" || shift.level !== 6) return;
  const last = shift.events.findLast(event => event.delegate);
  if (!last || last.reported) return;
  return last;
}

export function controls(shift, line) {
  const train = trainOnLine(shift, line);
  const open = train && shift.now >= train.at;
  if (shift.phase === "practice") return { local: Boolean(open), express: Boolean(open), tip: false };
  if (shift.phase !== "play" || !train) return {};
  const level = line === "B" ? shift.level : 1;
  if (level >= 6 || needsPermit(shift, train) || train.order) return {};
  if (level === 5) return train.waiting ? {} : { local: true, express: true, tip: true };
  const available = open && (train.waiting || level === 4 || shift.now >= shift.leverUntil);
  return {
    local: Boolean(available && train.waiting?.route !== "local"),
    express: Boolean(available && train.waiting?.route !== "express"),
  };
}

function resolve(shift, train, route, delegate = false) {
  const platform = platformFor(shift, train.line, route);
  const platformOccupied = waitTime(shift, train, "local") > 0;
  const recommendation = train.line === "B" && shift.level === 3 ? preferredRoute(shift, train) : null;
  const blocked = route === "missed" ? needsPermit(shift, train) : train.tip === "local" && route === "express" && platformOccupied;
  train.route = route;
  train.sentAt = shift.now;
  const boarded = route === "missed" ? 0 : train[route];
  shift.score += boarded;
  if (platform) shift.platforms[platform] = shift.now + platformHold;
  if (route !== "missed" && !delegate && !train.order && !train.waiting) shift.leverUntil = shift.now + 1250;
  if (delegate && shift.level >= 5) shift.delegated += 1;
  if (route === "missed") shift.missed += 1;
  const event = {
    line: train.line, route, boarded, delegate, tip: train.tip,
    level: train.line === "B" ? shift.level : 1, time: shift.now, blocked,
    platform, platformOccupied, recommendation, proposal: train.proposal,
    waited: train.waiting ? shift.now - train.waiting.since : 0,
    queuedDeparture: train.waiting?.route === route,
    max: Math.max(train.local, train.express), wave: shift.wave,
  };
  shift.events.push(event);
  shift.results.push(event);
}

function commit(shift, train, route, delegate = false) {
  if (waitTime(shift, train, route) > 0) {
    if (!delegate && !train.order && !train.waiting) shift.leverUntil = shift.now + 1250;
    train.waiting = { route, delegate, since: shift.now, place: shift.nextQueue++ };
  } else resolve(shift, train, route, delegate);
}

export function choose(shift, line, route) {
  if (!["local", "express"].includes(route)) return false;
  const options = controls(shift, line);
  if (!options[route]) return false;
  const train = trainOnLine(shift, line);
  const level = line === "B" ? shift.level : 1;
  if (options.tip) train.tip = route;
  else if (level === 2) {
    delete train.waiting;
    train.order = route;
    train.orderUntil = shift.now + 360;
    shift.leverUntil = shift.now + 1250;
  } else if (level === 4 && route !== preferredRoute(shift, train) && train[preferredRoute(shift, train)] - train[route] > 2) {
    train.proposal = route;
  } else {
    commit(shift, train, route, level === 4);
    if (shift.phase === "practice") shift.phase = "demo";
  }
  return true;
}

export function step(shift, ms) {
  if (shift.phase !== "play" && shift.phase !== "demo") return;
  shift.now += ms;
  if (shift.phase === "demo") {
    if (shift.now >= departure) shift.phase = "break";
    return;
  }
  const queue = shift.trains.filter(train => train.waiting && !train.route).sort((a, b) => a.waiting.place - b.waiting.place);
  for (const train of queue) {
    if (!waitTime(shift, train)) resolve(shift, train, train.waiting.route, train.waiting.delegate);
    else if (shift.now - train.waiting.since >= waitLimit) resolve(shift, train, "missed");
  }
  for (const train of shift.trains) {
    if (train.route || train.waiting || train !== trainOnLine(shift, train.line)) continue;
    if (train.order && shift.now >= train.orderUntil) {
      commit(shift, train, train.order);
      delete train.order;
    } else if (train.order) {
      continue;
    } else if (train.line === "B" && shift.level >= 5 && !needsPermit(shift, train) &&
      shift.now >= train.at + 1050 && shift.now < train.at + decisionTime) {
      const tipWait = train.tip ? waitTime(shift, train, train.tip) : Infinity;
      const route = tipWait <= 2200 ? train.tip : preferredRoute(shift, train);
      commit(shift, train, route, true);
    } else if (shift.now >= train.at + decisionTime) {
      resolve(shift, train, "missed");
    }
  }
  if (shift.trains.every(train => train.route && shift.now >= train.sentAt + departure)) {
    shift.phase = shift.wave === stages[shift.stage].waves.length - 1 ? "result" : "break";
  }
}
