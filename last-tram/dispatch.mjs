import {
  availableReport, choose, controls, decisionTime, departure, grantPermit, levels,
  needsPermit, newShift, nextWave, platformFor, preferredRoute, requestReport, stages, step, trainOnLine, waitTime,
} from "./shift.mjs?v=12";
import { backdrop, draw, tramSprites } from "./scene.mjs?v=13";
import { cue, updateSound } from "./sound.mjs?v=14";

const $ = id => document.getElementById(id);
const scene = $("scene");
const guide = $("guide");
const ticket = $("interlude");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const passengerCount = new Intl.PluralRules("ru");
const scoreCount = $("score").firstChild;
const routes = [...document.querySelectorAll("[data-route]")];
const lineNames = { A: "А", B: "Б", C: "В" };
const announced = new WeakSet();
const achievement = { key: "portfolio.games.last-tram.last-stop.expiresAt", days: 30 };
const victories = new Map();
const reasons = { local: "на перроне ждут пассажиры", express: "объезд открыт, перрон оставим свободным" };
const cardArt = [
  null,
  ["Приказ", '<path d="M3 9v6h4l10 4V5L7 9H3Zm4 6 2 5m11-10 2-1m-2 5 2 1"/>'],
  ["Причина", '<path d="M4 5h16v11h-8l-5 4v-4H4zM8 9h8m-8 3h6"/>'],
  ["Мнение", '<path d="M3 5h12v9H8l-4 3v-3H3zM18 9h3v9h-3v3l-4-3h-4v-1M6 9h6"/>'],
  ["Согласие", '<path d="m10 8 3-3a4 4 0 0 1 6 6l-3 3m-2 2-3 3a4 4 0 0 1-6-6l3-3m1 5 6-6"/>'],
  ["Совет", '<path d="M8 16v-2a6 6 0 1 1 8 0v2m-8 3h8m-7 3h6m-3-7v-4"/>'],
  ["Отчёт", '<path d="M9 5H5v16h14V5h-4m-6-1h6v4H9zM8 13h8m-8 4h5"/>'],
  ["Автономия", '<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2Z"/>'],
];
const lineElements = ["A", "B", "C"].map(name => {
  const key = name.toLowerCase();
  return {
    name,
    signal: $(`${key}-signal`),
    buttons: routes.filter(button => button.dataset.line === name),
  };
});

let shift = newShift(new URLSearchParams(location.search).get("level") === "2" ? 1 : 0);
let paused = false;
let sound = false;
let readEvents = 0;
let lastPhase = "";
let lastFrame = 0;
let manualClock = false;
let ballot = 5;
let agreement = null;
let revealed = false;

function say(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function feedback(headline, explanation) {
  const list = $("review-list");
  const item = document.createElement("li");
  const title = document.createElement("strong");
  title.textContent = headline;
  item.append(title, ` ${explanation}`);
  list.prepend(item);
  $("review").hidden = false;
  say($("radio"), headline);
  say($("analysis"), explanation);
}

function cardIcon(level) {
  return `<span class="card-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${cardArt[level][1]}</svg></span>`;
}

function nameRoute(line, route) {
  const platform = platformFor(shift, line, route);
  if (platform === "east") return "Восточный перрон";
  if (platform === "main") return shift.stage ? "Северный перрон" : "перрон";
  return "объезд";
}

function reasonFor(line, route) {
  return platformFor(shift, line, route) === "east" ? "на Восточном перроне ждут пассажиры" : reasons[route];
}

function platformStatus(platform) {
  const active = ["play", "demo"].includes(shift.phase);
  const time = active ? Math.max(0, shift.platforms[platform] - shift.now) : 0;
  const line = time ? shift.events.findLast(event => event.platform === platform)?.line : null;
  return { time, line };
}

function animateFrame(ms) {
  if (paused || guide.open || !["play", "demo"].includes(shift.phase)) return;
  step(shift, ms);
  render();
}

function frame(now) {
  if (lastFrame && !manualClock) animateFrame(Math.min(48, now - lastFrame));
  lastFrame = now;
  requestAnimationFrame(frame);
}

function reportEvents() {
  while (readEvents < shift.events.length) {
    const event = shift.events[readEvents++];
    const name = lineNames[event.line];
    if (event.route === "missed") {
      if (sound) cue("miss", event.line);
      if (event.blocked) {
        feedback("Резервный вагон не дождался допуска.", "Лена ждала твоего разрешения. Выдать его можно, когда вагон ещё подходит.");
      } else {
        const explanation = event.waited ? "Очередь не успела пройти. В следующий раз проверь соседний путь."
          : event.level === 4 ? "Вы не успели согласовать путь до закрытия стрелки."
          : "Время у стрелки вышло. Если перрон занят, успеть можно через объезд.";
        feedback(`Линия ${name} · вагон опоздал к пересадке.`, explanation);
      }
      continue;
    }
    if (sound) cue("rail", event.line);
    if (event.level >= 6) {
      feedback("Лена сама выпустила вагон линии Б.", event.queuedDeparture
        ? "Вагон дождался освобождения перрона и тронулся."
        : event.level === 6
        ? "Лена воспользовалась своей стрелкой. Итог можно узнать у неё."
        : "Лена приняла решение у своего пульта. Ты можешь заняться линией А.");
      continue;
    }
    const advice = event.tip === event.route ? "Лена учла совет" : event.blocked ? "Лена · перрон занят"
      : event.tip ? "Лена выбрала другой путь" : "Лена";
    const start = event.level === 4 ? "Маршрут согласован" : event.delegate ? advice : `Линия ${name}`;
    const detail = event.level === 2 ? ` · ${reasonFor(event.line, event.route)}` : "";
    const effect = event.queuedDeparture ? "Перрон освободился, и вагон отправился автоматически."
      : event.platform ? "Вагон занял перрон. Следующий может подождать или выбрать другой путь."
      : event.platformOccupied ? "Вагон прошёл мимо занятого перрона." : "Общий перрон остался свободен для следующего вагона.";
    const decision = event.level === 3 ? (event.recommendation === event.route ? "Ты учёл рекомендацию Лены. " : "Ты выбрал другой путь после рекомендации Лены. ")
      : event.level === 4 && event.proposal ? "После первого предложения вы согласовали другой путь. "
      : event.blocked ? "Лена сменила путь из-за общего перрона. " : "";
    feedback(`${start} · ${nameRoute(event.line, event.route)}, ${passengers(event.boarded)}${detail}.`, decision + effect);
  }
}

function passengers(number) {
  const noun = { one: "пассажир", few: "пассажира", many: "пассажиров" }[passengerCount.select(number)];
  return `+${number} ${noun}`;
}

function renderLines() {
  for (const { name, signal, buttons } of lineElements) {
    if (name === "C" && shift.stage === 0) continue;
    const train = trainOnLine(shift, name);
    const options = controls(shift, name);
    const ready = train && shift.now >= train.at;
    if (ready && sound && shift.phase === "play" && !announced.has(train)) {
      cue("ready", name);
      announced.add(train);
    }
    const level = name === "B" && shift.phase === "play" ? shift.level : 1;
    const permit = level >= 4 && needsPermit(shift, train);
    const seconds = ready && shift.phase === "play"
      ? ` · ${Math.max(1, Math.ceil((decisionTime + train.at - shift.now) / 1000))} с` : "";
    const waiting = level < 4 && ready && shift.phase === "play" && shift.now < shift.leverUntil;
    const last = shift.events.findLast(event => event.line === name);
    const leaving = last && shift.now < last.time + departure;
    const departing = leaving ? last.route === "missed" ? "Рейс пропущен" : last.platform ? "Едет к перрону" : "Идёт в объезд" : "Ждём вагон";
    let text = ready ? (waiting ? "Стрелка занята" : "У стрелки") + seconds : train ? "Вагон подходит" : departing;
    const queued = train?.waiting && !train.route;
    if (queued) {
      const time = Math.ceil(waitTime(shift, train) / 1000);
      text = time ? `Ждёт перрон · ${time} с` : "Перрон свободен";
    } else if (permit) text = "Резерв · ждёт допуска" + seconds;
    else if (train?.order) text = "Лена получила объяснение";
    else if (train && (level === 3 || level === 4)) {
      text = `Лена за ${nameRoute(name, preferredRoute(shift, train))}${seconds}`;
    } else if (train && level === 5) text = "Можно дать совет" + seconds;
    else if (train && level >= 6) text = "Решает Лена";
    say(signal, text);
    signal.dataset.active = String(Boolean(ready));
    signal.dataset.blocked = String(permit);
    signal.dataset.waiting = String(Boolean(queued));
    if (name === "B") {
      $("b-routes").hidden = permit || level >= 6;
      $("b-actions").hidden = !permit && level !== 6;
      $("permit").hidden = !permit;
      $("permit").disabled = paused;
      $("report").hidden = permit || level !== 6;
      $("report").disabled = paused || !availableReport(shift);
    }
    for (const button of buttons) {
      const { route } = button.dataset;
      const planned = Boolean((options.tip && train?.tip === route) || (level === 4 && train?.proposal === route));
      button.disabled = paused || !options[route];
      if (options.tip || level === 4) button.setAttribute("aria-pressed", String(planned));
      else button.removeAttribute("aria-pressed");
      say(button.querySelector("strong"), train ? `+${train[route]}` : "—");
      const destination = nameRoute(name, route);
      const label = destination[0].toUpperCase() + destination.slice(1);
      const action = options.tip ? `Посоветовать ${label.toLowerCase()}` : level === 4 ? `Согласовать ${label.toLowerCase()}` : label;
      button.setAttribute("aria-label", `${action}${train ? `, ещё ${train[route]} пасс.` : ""}`);
      const platform = platformFor(shift, name, route);
      const small = button.querySelector(".shared-state");
      const title = button.querySelector(".route-label");
      if (title) say(title, platform === "east" ? "Восточный" : platform === "main" ? (shift.stage ? "Северный" : "Перрон") : "Объезд");
      if (small) small.hidden = !platform;
      button.dataset.queued = String(Boolean(queued && train.waiting.route === route));
      if (platform) {
        const { time, line } = platformStatus(platform);
        const wait = train ? waitTime(shift, train, route) : time;
        const occupiedBy = lineNames[line];
        button.dataset.occupied = String(Boolean(time));
        say(small, queued && train.waiting.route === route ? "В очереди"
          : time ? `Занят: ${occupiedBy} · ${Math.ceil(wait / 1000)} с` : platform === "main" ? "Общий для А и Б" : "Общий для Б и В");
        button.setAttribute("aria-description", time
          ? `Перрон занят вагоном линии ${occupiedBy}. ${options.tip ? "Лена проверит путь перед отправкой." : "Выбери перрон, чтобы вагон дождался своей очереди."}`
          : "Две линии используют этот перрон.");
      } else {
        delete button.dataset.occupied;
        button.removeAttribute("aria-description");
      }
    }
  }
}

function showPoker() {
  const wave = stages[shift.stage].waves[shift.wave + 1];
  $("rule").hidden = revealed;
  $("reveal").hidden = !revealed;
  $("reconsider").hidden = !revealed || ballot === wave.vote;
  $("continue").disabled = revealed && agreement === null;
  if (!revealed) {
    say($("rule-copy"), `${levels[ballot].title}. ${levels[ballot].rule}`);
    say($("continue"), "Вскрыть карты");
    return;
  }
  const votes = [["your-vote", "Твоя карта", ballot], ["lena-vote", "Карта Лены", wave.vote]];
  for (const [id, label, level] of votes) {
    const vote = $(id);
    vote.dataset.level = level;
    vote.innerHTML = `<span>${label}</span><span class="vote-face">${cardIcon(level)}<strong>${level}</strong></span><span class="vote-title">${levels[level].title}</span>`;
    vote.setAttribute("aria-pressed", String(level === agreement));
  }
  say($("ticket-copy"), ballot === wave.vote ? "Карты совпали." : `Лена: «${wave.reason}»`);
  say($("rule-copy"), agreement ? levels[agreement].rule : "Выбери, по какой карте сыграете.");
  say($("continue"), agreement ? `В рейс · уровень ${agreement}` : "В рейс");
}

function lessonReview() {
  const events = shift.results.filter(event => event.wave >= 0);
  const full = events.filter(event => event.boarded === event.max);
  const waits = events.filter(event => event.queuedDeparture);
  const misses = events.filter(event => event.route === "missed");
  const partial = events.filter(event => event.route !== "missed" && event.boarded < event.max);
  const focus = [...misses, ...partial].sort((a, b) => b.max - b.boarded - (a.max - a.boarded))[0];
  let tip = "Попробуй другой уровень делегирования и сравни, сколько команд потребуется.";
  if (focus?.blocked && focus.route === "missed") tip = "Дай резерву допуск ещё на подходе, чтобы Лена успела отправить вагон.";
  else if (focus?.waited && focus.route === "missed") tip = `На линии ${lineNames[focus.line]} стоило сменить путь до конца ожидания.`;
  else if (focus?.route === "missed") tip = focus.level === 4 ? "При совместном решении сначала посмотри, какой путь предлагает Лена."
    : `Следи за таймером у стрелки линии ${lineNames[focus.line]}. Занятый перрон можно выбрать заранее и поставить вагон в очередь.`;
  else if (focus) tip = `На линии ${lineNames[focus.line]} другой путь мог дать до ${focus.max} пассажиров. Прикинь, стоит ли ждать ради них.`;

  $("level-points").replaceChildren(...[
    ["success", "Удалось", `Максимальная посадка в ${full.length} из ${events.length} рейсов. Из очереди отправлено — ${waits.length}.`],
    ["loss", "Потери", `Пропущено рейсов — ${misses.length}.${partial.length ? ` Рейсов по пути с меньшей посадкой — ${partial.length}.` : ""}`],
    ["tip", "На повторе", tip],
  ].map(([mark, title, copy]) => {
    const item = document.createElement("li");
    const label = document.createElement("strong");
    label.textContent = title;
    item.dataset.mark = mark;
    item.append(label, `. ${copy}`);
    return item;
  }));
  $("trip-results").replaceChildren(...events.map(event => {
    const item = document.createElement("li");
    const missed = event.route === "missed";
    const label = missed ? "Пропущен" : event.boarded === event.max ? "Удачно" : "Компромисс";
    const outcome = missed ? (event.blocked ? "не выдан допуск" : event.waited ? "очередь не успела пройти" : "время у стрелки вышло")
      : `${nameRoute(event.line, event.route)} · ${event.boarded} из ${event.max} возможных пассажиров${event.waited ? ` · ожидание ${Math.ceil(event.waited / 1000)} с` : ""}`;
    item.textContent = `Раунд ${event.wave + 1}, линия ${lineNames[event.line]} · ${label}. ${outcome}.`;
    return item;
  }));
}

function recordVictory() {
  const now = Date.now();
  const progressKey = level => `portfolio.games.last-tram.level-${level + 1}.expiresAt`;
  const expires = now + achievement.days * 86400000;
  victories.set(shift.stage, expires);
  try {
    localStorage.setItem(progressKey(shift.stage), String(expires));
    for (const level of stages.keys()) {
      const saved = Number(localStorage.getItem(progressKey(level)));
      if (Number.isFinite(saved) && saved > now) victories.set(level, saved);
    }
  } catch {
    // Keep progress within this play session if storage is blocked.
  }
  const count = [...victories.values()].filter(expiry => expiry > now).length;
  let saved = false;
  if (count === stages.length) {
    try {
      const expiry = Number(localStorage.getItem(achievement.key));
      saved = (Number.isFinite(expiry) && expiry > now) || GameContent.award(achievement);
    } catch {
      // The result still shows the earned medal.
    }
  }
  return { count, saved };
}

function renderAchievement(won) {
  const result = won ? recordVictory() : null;
  const earned = result?.count === stages.length;
  $("achievement").hidden = !earned;
  $("achievement-progress").hidden = !result || earned;
  if (earned) {
    say($("achievement-storage"), result.saved
      ? `Оба уровня пройдены. Медаль хранится в истории ${achievement.days} дней.`
      : "Оба уровня пройдены. Браузер заблокировал сохранение медали.");
    $("achievement-history").hidden = !result.saved;
  } else if (result) {
    say($("achievement-progress"), `К медали пройдено уровней: ${result.count} из ${stages.length}.`);
  }
}

function renderTicket() {
  const phase = paused ? "paused" : shift.phase;
  if (lastPhase === phase) return;
  lastPhase = phase;
  const stopped = ["break", "result", "paused"].includes(phase);
  ticket.hidden = !stopped;
  document.querySelector(".lanes").inert = stopped;
  if (!stopped) return;
  $("continue").disabled = false;
  const changeRule = phase === "break";
  const stage = stages[shift.stage];
  const { waves, goal } = stage;
  $("poker").hidden = !changeRule;
  $("reconsider").hidden = true;
  $("level-review").hidden = phase !== "result";
  $("next-stage").hidden = phase !== "result";
  const next = shift.wave + 1;
  if (changeRule) {
    say($("ticket-stub"), `Рейсы ${next + 1} из ${waves.length}`);
    say($("ticket-title"), waves[next].name);
    say($("ticket-copy"), shift.stage ? next === 0
      ? "Северный перрон делят А и Б, Восточный — Б и В. Линия Б может уйти на любой из них."
      : "Вагоны подходят почти одновременно. У резервного рейса спросят допуск."
      : [
      "Выбери карту для линии Б. Карта Лены пока закрыта.",
      "Два вагона подойдут почти вместе. Выбери карту для линии Б.",
      "Для резервного вагона Лене понадобится твой допуск.",
    ][next]);
    revealed = false;
    document.querySelector(`input[name="level"][value="${ballot}"]`).checked = true;
    showPoker();
  } else if (phase === "paused") {
    say($("ticket-stub"), `Рейсы ${shift.wave + 1} из ${waves.length}`);
    say($("ticket-title"), "Пауза");
    say($("ticket-copy"), "Вагоны подождут.");
    say($("continue"), "Продолжить");
  } else {
    const won = shift.score >= goal;
    say($("ticket-stub"), `Уровень ${shift.stage + 1} · ${stage.title}`);
    say($("ticket-title"), won ? "Успели к пересадке" : "Смена закрыта");
    say($("ticket-copy"), `Довезли ${shift.score} при цели ${goal}. Самостоятельные рейсы Лены — ${shift.delegated}.`);
    say($("continue"), "Сыграть ещё");
    say($("next-stage"), shift.stage ? "К уровню 1" : "Уровень 2 →");
    $("trip-review").open = false;
    lessonReview();
    renderAchievement(won);
    if (won && sound) cue("result");
  }
  $("continue").focus({ preventScroll: true });
}

function render() {
  const active = shift.phase === "play";
  const { waves, goal } = stages[shift.stage];
  $("yard").dataset.stage = shift.stage;
  document.querySelector(".lane-c").hidden = shift.stage === 0;
  $("east-platform").hidden = shift.stage === 0;
  say($("platform-name"), shift.stage ? "Северный перрон" : "Общий перрон");
  $("pause").disabled = !active;
  $("pause").setAttribute("aria-label", paused ? "Продолжить" : "Пауза");
  $("pause-icon").setAttribute("d", paused ? "m8 5 11 7-11 7z" : "M9 5v14m6-14v14");
  const wave = waves[shift.wave];
  if (shift.phase === "break") {
    say($("wave-label"), "Между рейсами");
    say($("objective"), "Выбери, кто ведёт линию Б.");
  } else if (wave) {
    say($("wave-label"), `Уровень ${shift.stage + 1} · раунд ${shift.wave + 1} из ${waves.length}`);
    say($("objective"), wave.name);
  } else if (shift.phase === "demo") {
    say($("wave-label"), "Пробный рейс");
    say($("objective"), "Вагон пошёл.");
  } else {
    say($("wave-label"), "Пробный рейс");
    say($("objective"), "Ты диспетчер. Выбери путь вагону.");
  }
  say(scoreCount, `${shift.score} `);
  say($("score").querySelector("small"), `/ ${goal}`);
  say($("b-owner"), shift.level ? `${shift.level} · ${levels[shift.level].title}` : "Пульт Лены");
  for (const [platform, id, label] of [["main", "platform", "platform-state"], ["east", "east-platform", "east-state"]]) {
    const { time, line } = platformStatus(platform);
    $(id).dataset.busy = String(Boolean(time));
    say($(label), time ? `Вагон ${lineNames[line]} · ${Math.ceil(time / 1000)} с` : "Свободен");
  }
  renderLines();
  reportEvents();
  renderTicket();
  draw(scene, shift, reduce.matches);
}

function dispatch(button) {
  const { line, route } = button.dataset;
  const train = trainOnLine(shift, line);
  if (paused || guide.open || !choose(shift, line, route)) return;
  if (train.waiting && !train.route) {
    if (sound) cue("wait", line);
    feedback(`Линия ${lineNames[line]} в очереди.`, "Когда перрон освободится, вагон отправится автоматически. До отправки путь можно сменить.");
  } else if (line === "B") {
    if (shift.level === 2) feedback(`Ты объясняешь Лене: ${reasonFor(line, route)}.`, "Путь выбрал ты. Вагон тронется после сообщения или освобождения перрона.");
    if (shift.level === 4 && !train.route) feedback(`Лена за ${nameRoute(line, preferredRoute(shift, train))}. Для отправки нужно согласие.`, "Вагон стоит у стрелки. Можно принять её вариант, пока есть время.");
    if (shift.level === 5) feedback(`Совет Лене · ${nameRoute(line, route)}.`, "Лена проверит перрон перед отправкой и решит, какой путь выбрать.");
  }
  render();
}

function pause() {
  if (shift.phase !== "play") return;
  paused = !paused;
  render();
  if (!paused) $("pause").focus({ preventScroll: true });
}

for (const button of routes) button.addEventListener("click", () => dispatch(button));
$("cards").innerHTML = levels.slice(1).map(({ title }, index) => {
  const level = index + 1;
  return `<label data-level="${level}"><input name="level" type="radio" value="${level}" aria-label="${level} · ${title}"><span class="card-face"><b>${level}</b>${cardIcon(level)}<small>${cardArt[level][0]}</small></span></label>`;
}).join("");
$("cards").addEventListener("change", event => {
  ballot = Number(event.target.value);
  showPoker();
});
$("your-vote").addEventListener("click", () => {
  agreement = ballot;
  showPoker();
});
$("lena-vote").addEventListener("click", () => {
  agreement = stages[shift.stage].waves[shift.wave + 1].vote;
  showPoker();
});
$("reconsider").addEventListener("click", () => {
  revealed = false;
  say($("ticket-copy"), "Выбери новую карту для линии Б.");
  showPoker();
  document.querySelector('input[name="level"]:checked').focus();
});
$("permit").addEventListener("click", () => {
  if (paused || guide.open || !grantPermit(shift)) return;
  feedback("Резервный рейс получил допуск.", "Твоё разрешение снимает ограничение. Кто выбирает путь, по-прежнему определяет карта.");
  render();
});
$("report").addEventListener("click", () => {
  if (paused || guide.open) return;
  const event = requestReport(shift);
  if (!event) return;
  feedback(`Лена · ${nameRoute(event.line, event.route)}, ${passengers(event.boarded)}.`, "Ты получил итог по запросу. Во время рейса Лена решала сама.");
  render();
});
$("continue").addEventListener("click", () => {
  if (paused) {
    pause();
    return;
  }
  if (shift.phase === "result") {
    startStage(shift.stage);
    return;
  } else if (shift.phase === "break") {
    if (!revealed) {
      revealed = true;
      agreement = ballot === stages[shift.stage].waves[shift.wave + 1].vote ? ballot : null;
      showPoker();
      if (!agreement) $("your-vote").focus({ preventScroll: true });
      return;
    }
    if (!agreement) return;
    nextWave(shift, agreement);
    feedback(`Линия Б · уровень ${agreement}, ${levels[agreement].title.toLowerCase()}.`, levels[agreement].rule);
  }
  readEvents = 0;
  render();
  (shift.phase === "play" ? $("pause") : routes[0]).focus({ preventScroll: true });
});

function startStage(stage) {
  shift = newShift(stage);
  ballot = 5;
  readEvents = 0;
  $("review-list").replaceChildren();
  $("review").open = false;
  $("review").hidden = true;
  say($("radio"), stage ? "Выбери правило для линии Б." : "На перроне ждут больше пассажиров.");
  say($("analysis"), stage ? "Линия Б соединяет Северный и Восточный перроны." : "Обе верхние ветки ведут к нему. Объезды у линий свои.");
  render();
  if (!stage) routes[0].focus({ preventScroll: true });
}

$("next-stage").addEventListener("click", () => {
  if (shift.phase === "result") startStage(shift.stage ? 0 : 1);
});
$("pause").addEventListener("click", pause);
$("help").addEventListener("click", () => guide.showModal());
$("close-guide").addEventListener("click", () => guide.close());
$("sound").addEventListener("click", () => {
  sound = !sound;
  $("sound").setAttribute("aria-pressed", String(sound));
  $("sound").setAttribute("aria-label", sound ? "Звук включён" : "Звук выключен");
  volumeChanged();
});
function volumeChanged() {
  const volume = Number($("volume").value);
  say($("volume-value"), `${volume}%`);
  updateSound(sound && !document.hidden, volume, $("music").checked);
}
$("volume").addEventListener("input", volumeChanged);
$("music").addEventListener("change", volumeChanged);
for (const id of ["delegation", "review"]) {
  $(id).addEventListener("toggle", () => {
    if ($(id).open && shift.phase === "play" && !paused) {
      paused = true;
      render();
      $(id).querySelector("summary").focus({ preventScroll: true });
    }
  });
}
if (location.hash === "#delegation") $("delegation").open = true;
document.addEventListener("visibilitychange", () => {
  volumeChanged();
  if (document.hidden && shift.phase === "play" && !paused) pause();
});
document.addEventListener("keydown", event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || guide.open) return;
  if (event.key >= "1" && event.key <= (shift.stage ? "6" : "4") && event.key.length === 1 && !event.target.matches("input")) {
    if (event.key === "3" && !$("b-actions").hidden) {
      const action = $("permit").hidden ? "report" : "permit";
      $(action).click();
      return;
    }
    dispatch(routes[Number(event.key) - 1]);
  } else if (event.code === "Space" && shift.phase === "play" && !event.target.closest("button, a, input, summary")) {
    event.preventDefault();
    pause();
  } else if (event.code === "KeyF" && !event.target.matches("input")) {
    const change = document.fullscreenElement ? document.exitFullscreen() : document.querySelector(".arcade").requestFullscreen?.();
    change?.catch(() => {});
  }
});

window.render_game_to_text = () => JSON.stringify({
  ...shift, paused, guide: guide.open, poker: { ballot, agreement, revealed },
  platforms: { main: platformStatus("main"), east: platformStatus("east"), manualLever: Math.max(0, shift.leverUntil - shift.now) },
  tracks: { A: controls(shift, "A"), B: controls(shift, "B"), C: controls(shift, "C") },
  sound: { enabled: sound, volume: Number($("volume").value), music: $("music").checked },
});
window.advanceTime = ms => {
  manualClock = true;
  if (paused || guide.open) return;
  for (let remaining = ms; remaining > 0; remaining -= 20) step(shift, Math.min(20, remaining));
  render();
};

new ResizeObserver(render).observe(scene);
backdrop.addEventListener("load", render);
tramSprites.addEventListener("load", render);
render();
requestAnimationFrame(frame);
