import { addTopping, advanceMinute, awardTarget, countAt, moveBlock, moveOrder, openShift, orderInSlot, prioritizeAssembly, recommendations, stages, tableUsed, totals } from './kitchen.mjs';
import { dragTo } from './drag.js';

const get = id => document.getElementById(id);
const prefersStillness = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 36rem)');

async function start() {
  const [scenario, copy] = await GameContent.load('./content/scenario.json', './content/copy.json');
  const { achievement, ingredients, people, pizzas } = scenario;
  const { page, labels, talk, zones, station: stationCopy } = copy;
  const { format } = GameContent;
  const views = [...document.querySelectorAll('main > [id]')];
  const board = get('board');
  const kitchen = get('kitchen');
  const cook = get('cook');
  const next = get('next');
  const replay = get('replay');
  const replayStatus = get('replay-status');
  const station = get('station');
  const stationContent = get('station-content');
  const shiftView = get('shift');
  const walkthrough = get('walkthrough');
  const tourCopy = walkthrough.querySelector('.walkthrough-copy');
  const tourBoard = board.parentElement;
  const tourNext = get('tour-next');
  const target = awardTarget(scenario);
  const awardFacts = { total: scenario.orders.length, target, percent: achievement.percent };
  let shift;
  let baseline;
  let comparisons = [];
  let replayTimer;
  let speakerId;
  let portraitMotion;
  let stationOrder;
  let stationTimer;
  let tourStep = -1;

  if (new URL('../../', location.href).pathname === '/games/') {
    get('catalog-link').href = '../../../catalog/';
    get('history-link').href = '../../../catalog/#history';
  }

  function node(tag, classname, text) {
    const element = document.createElement(tag);
    if (classname) element.className = classname;
    if (text) element.textContent = text;
    return element;
  }

  function image(file, size, classname) {
    const icon = node('img', classname);
    icon.src = `./assets/${file}`;
    icon.alt = '';
    icon.width = icon.height = size;
    return icon;
  }

  function clockTime(minute) {
    const elapsed = scenario.openingHour * 60 + minute;
    return `${String(Math.floor(elapsed / 60) % 24).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  }

  function section(id, focus) {
    for (const view of views) view.hidden = view.id !== id;
    if (focus) get(focus).focus();
  }

  function announce(message, facts = {}) {
    const item = talk[message];
    const person = people[item.who];
    if (speakerId !== item.who || !get('cook-img').getAttribute('src')) {
      speakerId = item.who;
      get('cook-img').src = `./assets/${person.image}`;
      cook.dataset.person = item.who;
      portraitMotion?.cancel();
      if (!prefersStillness.matches) {
        portraitMotion = get('cook-img').animate(
          [{ transform: 'translateX(-9px)', opacity: .6 }, { transform: 'none', opacity: 1 }],
          { duration: 260, easing: 'ease-out' },
        );
      }
    }
    get('speaker').textContent = person.name;
    get('message').textContent = format(item.text, facts);
  }

  function dataRow(name, value) {
    const row = node('div');
    row.append(node('dt', '', name), node('dd', '', String(value)));
    return row;
  }

  function showNumbers() {
    const filled = tableUsed(shift);
    const capacity = shift.limit ?? scenario.table;
    const baked = countAt(shift, 'oven');
    const rows = [
      dataRow(labels.table, `${filled} / ${capacity}`),
      dataRow(labels.oven, `${baked} / ${scenario.oven}`),
      dataRow(labels.onTime, `${totals(shift).onTime} / ${scenario.orders.length}`),
    ];
    rows[0].classList.toggle('at-limit', filled === capacity);
    get('meters').replaceChildren(...rows);
    const time = clockTime(shift.minute);
    get('clock').textContent = time;
    get('clock').dateTime = time;
    kitchen.dataset.heat = String(baked);
    next.textContent = shift.minute === scenario.duration ? labels.close : labels.next;
  }

  function ticket(order) {
    const pizza = pizzas[order.pizza];
    const config = copy.stages[order.stage];
    const card = node('li', 'ticket');
    card.dataset.order = order.id;
    card.dataset.pizza = order.pizza;
    const head = node('div', 'ticket-head');
    const details = node('div', 'ticket-details');
    details.append(node('strong', '', pizza.name), node('small', '', `№ ${order.id}`));
    head.append(image(pizza.image, 48, 'pizza'), details);
    card.append(head);
    const late = (order.deliveredAt ?? shift.minute) > order.due;
    const notes = node('div', 'ticket-notes');
    const status = order.stage === 'done'
      ? late ? labels.late : labels.doneOnTime
      : late ? labels.late : format(labels.deadline, { time: clockTime(order.due) });
    notes.append(node('span', late ? 'late' : '', status));
    if (order.urgent && order.stage !== 'done') notes.append(node('span', 'urgent', labels.urgent));
    if (order.stage === 'oven') notes.append(node('span', 'slot-note', format(zones.spot, { number: order.slot })));
    card.append(notes);
    if (order.stage === 'orders' || order.stage === 'prep' || order.stage === 'ready') {
      const timing = node('p', 'ticket-cook-time');
      if (order.stage !== 'ready') timing.append(node('span', '', labels.prepTime));
      timing.append(node('span', '', format(labels.bakeTime, { minutes: order.bake })));
      card.append(timing);
    }
    const isPrep = order.stage === 'prep';
    const topped = isPrep && order.toppings.length === pizza.recipe.length;
    if (config.action && !topped) {
      const block = isPrep ? (shift.minute === scenario.duration ? 'closed' : '') : moveBlock(shift, order);
      const button = node('button', 'ticket-action', block ? labels[block] : config.action);
      button.type = 'button';
      button.disabled = Boolean(block) || tourStep >= 0;
      if (!block) button.setAttribute('aria-label', format(labels.orderLabel, { action: config.action, pizza: pizza.name, number: order.id }));
      button.addEventListener('click', event => act(order, event.detail === 0));
      card.append(button);
    }
    if (topped) {
      const position = shift.assemblyQueue.indexOf(order);
      card.append(node('small', 'remaining', position === 0
        ? zones.prepActive : format(zones.prepQueued, { position: position + 1 })));
      if (position > 0) {
        const priority = node('button', 'ticket-action priority', labels.prioritize);
        priority.type = 'button';
        priority.disabled = tourStep >= 0 || shift.minute === scenario.duration;
        priority.setAttribute('aria-label', format(labels.orderLabel, { action: labels.prioritize, pizza: pizza.name, number: order.id }));
        priority.addEventListener('click', event => {
          if (!prioritizeAssembly(shift, order)) return;
          announce('prioritized', { number: order.id });
          paintBoard();
          if (event.detail === 0) next.focus({ preventScroll: true });
        });
        card.append(priority);
      }
    }
    if (order.remaining) {
      const progress = node('progress', 'ticket-progress');
      progress.max = order.bake;
      progress.value = order.bake - order.remaining;
      const progressText = format(labels.remaining, { minutes: order.remaining });
      progress.setAttribute('aria-label', progressText);
      card.append(node('small', 'remaining', progressText), progress);
    }
    return card;
  }

  function slotMarker(state, number) {
    const marker = node('span', 'zone-slot', number);
    if (state) marker.dataset.slotState = state;
    return marker;
  }

  function zone(kind, ...lanes) {
    const group = node('section', `board-zone board-zone-${kind}`);
    group.dataset.zone = kind;
    const table = kind === 'table';
    const used = table ? tableUsed(shift) : countAt(shift, 'oven');
    const capacity = table ? (shift.limit ?? scenario.table) : scenario.oven;
    const prep = countAt(shift, 'prep');
    const header = node('div', 'zone-heading');
    header.append(node('h4', '', zones[kind]), node('strong', 'zone-occupancy', `${used} / ${capacity}`));
    const slots = node('div', 'zone-slots');
    slots.setAttribute('aria-hidden', 'true');
    for (let index = 1; index <= (table ? scenario.table : scenario.oven); index += 1) {
      const state = table
        ? index <= prep ? 'prep' : index <= used ? 'ready' : index > capacity ? 'closed' : ''
        : orderInSlot(shift, index) ? 'occupied' : '';
      slots.append(slotMarker(state, table ? '' : String(index)));
    }
    const caption = node('p', 'zone-rule', table ? zones.tableRule : zones.ovenRule);
    group.append(header, slots, caption);
    if (table) group.append(node('p', 'zone-legend', format(zones.tableLegend, { prep, ready: used - prep })));
    const lanesWrap = node('div', 'zone-lanes');
    lanesWrap.append(...lanes);
    group.append(lanesWrap);
    return group;
  }

  function paintBoard(animate = true) {
    const withMotion = animate && !prefersStillness.matches;
    const positions = withMotion
      ? new Map([...board.querySelectorAll('.ticket')].map(item => [item.dataset.order, item.getBoundingClientRect()]))
      : new Map();
    const scroll = animate && narrow.matches
      ? new Map([...board.querySelectorAll('.lane')].map(lane => [lane.dataset.stage, lane.querySelector('.tickets')?.scrollLeft ?? 0]))
      : new Map();
    const lanes = stages.map(stage => {
      const lane = node('section', `lane lane-${stage}`);
      lane.dataset.stage = stage;
      const heading = node('h4', 'lane-heading');
      const orders = shift.orders.filter(order => order.stage === stage && !shift.assemblyQueue.includes(order));
      orders.sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)));
      if (stage === 'prep') orders.unshift(...shift.assemblyQueue);
      heading.append(node('span', '', copy.stages[stage].name), node('span', 'count', String(orders.length)));
      lane.append(heading);
      if (copy.stages[stage].rule) lane.append(node('p', 'lane-rule', copy.stages[stage].rule));
      if (orders.length) {
        const tickets = node('ul', 'tickets');
        tickets.append(...orders.map(ticket));
        lane.append(tickets);
      } else {
        lane.append(node('p', 'lane-empty', copy.stages[stage].empty));
      }
      return lane;
    });
    const [orders, prep, ready, oven, pack, done] = lanes;
    board.replaceChildren(orders, zone('table', prep, ready), zone('oven', oven), pack, done);
    showNumbers();
    for (const lane of lanes) {
      const position = scroll.get(lane.dataset.stage);
      const tickets = lane.querySelector('.tickets');
      if (position && tickets) tickets.scrollLeft = position;
    }
    if (!withMotion) return;
    for (const item of board.querySelectorAll('.ticket')) {
      const before = positions.get(item.dataset.order);
      const after = item.getBoundingClientRect();
      const x = before ? before.left - after.left : 0;
      const y = before ? before.top - after.top : -8;
      if (Math.hypot(x, y) < 2 || Math.hypot(x, y) > 560) continue;
      item.animate(
        [{ transform: narrow.matches ? 'translateY(5px)' : `translate(${x}px, ${y}px)`, opacity: before ? .8 : .45 }, { transform: 'none', opacity: 1 }],
        { duration: 290, easing: 'cubic-bezier(.18,.78,.29,1)' },
      );
    }
  }

  function closeStation(restore = false) {
    const order = stationOrder;
    clearTimeout(stationTimer);
    delete station.dataset.complete;
    stationOrder = null;
    station.hidden = true;
    stationContent.replaceChildren();
    if (restore && order) {
      (board.querySelector(`[data-order="${order.id}"] button:not(:disabled)`) ?? next).focus();
    }
  }

  function completeStation(mode, target, keyboard) {
    if (prefersStillness.matches) {
      closeStation(keyboard);
      return;
    }
    station.dataset.complete = '';
    paintStation(mode);
    stationContent.querySelector(target).animate(
      [{ transform: 'scale(.92)', opacity: .65 }, { transform: 'none', opacity: 1 }],
      { duration: 240, easing: 'ease-out' },
    );
    stationTimer = setTimeout(() => closeStation(keyboard), 340);
  }

  function recipeCard(pizza, toppings) {
    const card = node('div', 'recipe-card');
    const heading = node('div', 'recipe-heading');
    const name = node('div');
    name.append(node('small', '', stationCopy.recipeTitle), node('strong', '', pizza.name));
    heading.append(image(pizza.image, 52, 'recipe-pizza'), name);
    const list = node('ul', 'recipe-needs');
    for (const id of pizza.recipe) {
      const ingredient = ingredients[id];
      const item = node('li', 'recipe-item');
      item.dataset.recipeIngredient = id;
      const added = toppings.includes(id);
      const icon = node('span', 'recipe-icon');
      icon.append(image(ingredient.image, 28, ''));
      if (added) item.classList.add('placed');
      item.append(icon, node('span', added ? 'visually-hidden' : '', added
        ? format(stationCopy.done, { ingredient: ingredient.name })
        : ingredient.name));
      if (added) {
        const label = node('span', '', ingredient.name);
        label.setAttribute('aria-hidden', 'true');
        item.append(label);
      }
      list.append(item);
    }
    card.append(heading, list);
    return card;
  }

  function toppingGame(order) {
    const body = node('div', 'topping-game');
    const pizza = pizzas[order.pizza];
    const recipe = pizza.recipe;
    const dough = node('div', 'dough');
    dough.dataset.dough = '';
    dough.setAttribute('aria-hidden', 'true');
    dough.append(image('dough.webp', 240, 'dough-base'));
    for (const id of recipe.filter(id => order.toppings.includes(id))) {
      const layer = node('div', 'dough-layer');
      layer.dataset.layer = id;
      if (id !== 'sauce') {
        for (let piece = 0; piece < 3; piece += 1) layer.append(image(ingredients[id].image, 56, ''));
      }
      dough.append(layer);
    }
    const ingredientsBox = node('div', 'ingredient-box');
    const tools = node('div', 'ingredient-heading');
    const count = node('p', 'recipe-count', format(stationCopy.recipe, { placed: order.toppings.length, total: recipe.length }));
    count.setAttribute('aria-live', 'polite');
    tools.append(node('strong', '', stationCopy.ingredientTitle), count);
    const ingredientsList = node('div', 'ingredient-list');
    const feedback = node('p', 'ingredient-feedback');
    feedback.setAttribute('role', 'status');
    for (const [id, ingredient] of Object.entries(ingredients)) {
      const button = node('button', 'ingredient');
      button.type = 'button';
      button.dataset.ingredient = id;
      const added = order.toppings.includes(id);
      button.disabled = added || order.toppings.length === recipe.length;
      button.classList.toggle('placed', added);
      const accessibleName = added ? stationCopy.done : stationCopy.add;
      button.setAttribute('aria-label', format(accessibleName, { ingredient: ingredient.name }));
      button.append(image(ingredient.image, 68, ''), node('span', '', ingredient.name));
      if (!button.disabled) {
        const apply = keyboard => {
          if (!recipe.includes(id)) {
            ingredientsList.querySelector('.rejected')?.classList.remove('rejected');
            button.classList.add('rejected');
            feedback.textContent = format(stationCopy.wrongIngredient, { ingredient: ingredient.name });
            return;
          }
          if (!addTopping(shift, order, id)) return;
          const addedLayer = `[data-layer="${id}"]`;
          if (order.toppings.length === recipe.length) {
            announce('topped', { number: order.id });
            paintBoard();
            completeStation('prep', addedLayer, keyboard);
          } else {
            paintStation();
            const nextIngredient = recipe.find(item => !order.toppings.includes(item));
            const activeIngredient = stationContent.querySelector(`[data-ingredient="${nextIngredient}"]`);
            if (keyboard) activeIngredient.focus();
            if (!prefersStillness.matches) {
              stationContent.querySelector(addedLayer).animate(
                [{ opacity: .35, transform: 'scale(1.07)' }, { opacity: 1, transform: 'none' }],
                { duration: 220, easing: 'ease-out' },
              );
            }
          }
        };
        button.addEventListener('click', event => apply(event.detail === 0));
        dragTo(button, '[data-dough]', () => apply(false));
      }
      ingredientsList.append(button);
    }
    ingredientsBox.append(tools, ingredientsList, feedback);
    body.append(recipeCard(pizza, order.toppings), dough, ingredientsBox);
    return body;
  }

  function bakingGame(order) {
    const body = node('div', 'baking-game');
    const paddle = node('button', 'paddle');
    paddle.type = 'button';
    const placed = order.stage === 'oven';
    paddle.disabled = placed;
    paddle.setAttribute('aria-label', stationCopy.chooseSlot);
    paddle.append(image(pizzas[order.pizza].image, 112, ''), node('span', '', stationCopy.paddle));
    const hearth = node('div', 'hearth');
    const slots = node('div', 'hearth-slots');
    const place = (slot, keyboard) => {
      if (!moveOrder(shift, order, slot)) return;
      announce('intoOven', { number: order.id });
      paintBoard();
      completeStation('oven', `[data-oven-slot="${slot}"] img`, keyboard);
    };
    for (let slot = 1; slot <= scenario.oven; slot += 1) {
      const occupant = orderInSlot(shift, slot);
      const target = node('button', 'hearth-slot');
      target.type = 'button';
      target.dataset.ovenSlot = slot;
      target.disabled = Boolean(occupant) || placed;
      const label = format(occupant ? stationCopy.occupiedSlot : stationCopy.freeSlot, { number: slot });
      if (occupant) target.append(image(pizzas[occupant.pizza].image, 78, ''));
      target.append(node('span', '', label));
      target.addEventListener('click', event => place(slot, event.detail === 0));
      slots.append(target);
    }
    paddle.addEventListener('click', () => slots.querySelector('button:not(:disabled)')?.focus());
    dragTo(paddle, '.hearth-slot:not(:disabled)', target => place(Number(target.dataset.ovenSlot), false));
    hearth.append(slots);
    body.append(paddle, hearth);
    return body;
  }

  function paintStation(mode = stationOrder.stage === 'prep' ? 'prep' : 'oven') {
    const order = stationOrder;
    const prep = mode === 'prep';
    const facts = { pizza: pizzas[order.pizza].name, number: order.id };
    station.dataset.station = prep ? 'prep' : 'oven';
    get('station-title').textContent = prep ? stationCopy.prepTitle : stationCopy.ovenTitle;
    get('station-instruction').textContent = format(prep ? stationCopy.prepInstructions : stationCopy.ovenInstructions, facts);
    stationContent.replaceChildren(prep ? toppingGame(order) : bakingGame(order));
  }

  function showStation(order) {
    clearTimeout(stationTimer);
    delete station.dataset.complete;
    stationOrder = order;
    paintStation();
    station.hidden = false;
    if (narrow.matches) {
      station.scrollIntoView({ block: 'start', behavior: 'instant' });
      get('station-title').focus({ preventScroll: true });
    } else get('station-title').focus();
  }

  function act(order, keyboard) {
    const source = order.stage;
    if (source === 'prep' || source === 'ready') {
      showStation(order);
      return;
    }
    if (!moveOrder(shift, order)) return;
    const event = source === 'orders' ? 'onTable' : order.deliveredAt <= order.due ? 'handedOnTime' : 'handedLate';
    announce(event, { number: order.id });
    if (countAt(shift, 'done') === scenario.orders.length) {
      finish();
      return;
    }
    paintBoard();
    if (source === 'orders') showStation(order);
    else if (keyboard) (board.querySelector('[data-stage="pack"] button:not(:disabled)') ?? next).focus();
  }

  function updateMinute() {
    if (shift.minute === scenario.duration) {
      finish();
      return;
    }
    const urgent = advanceMinute(shift).find(order => order.urgent);
    if (shift.minute === scenario.duration) announce('closing');
    else if (urgent) {
      announce(tableUsed(shift) >= (shift.limit ?? scenario.table) ? 'urgentFull' : 'urgent', {
        number: urgent.id, time: clockTime(urgent.due),
      });
    } else if (countAt(shift, 'pack')) announce('pack');
    else if (countAt(shift, 'ready') && countAt(shift, 'oven') < scenario.oven) announce('ready');
    else announce('quiet');
    paintBoard();
    if (stationOrder) {
      if (shift.minute === scenario.duration || 'complete' in station.dataset) closeStation();
      else paintStation();
    }
  }

  function begin(limit = null) {
    leaveTour();
    shift = openShift(scenario, limit);
    closeStation();
    const heading = get('shift-title');
    heading.textContent = format(labels.shift, { number: baseline ? 2 : 1 });
    section('shift');
    announce(baseline ? 'startTwo' : 'startOne', { limit });
    paintBoard(false);
    heading.focus();
  }

  function leaveTour() {
    tourStep = -1;
    delete shiftView.dataset.tour;
    walkthrough.hidden = true;
    shiftView.setAttribute('aria-labelledby', 'shift-title');
  }

  function startTour() {
    tourStep = 0;
    shift = openShift(scenario, scenario.limits[1]);
    shift.minute = 5;
    for (const [index, stage] of stages.entries()) {
      const order = shift.orders[index];
      order.stage = stage;
      if (stage === 'prep') {
        order.toppings = [...pizzas[order.pizza].recipe];
        shift.assemblyQueue.push(order);
      }
      if (stage === 'oven') {
        order.slot = 1;
        order.remaining = 1;
      }
      if (stage === 'done') order.deliveredAt = shift.minute;
    }
    const queued = shift.orders[stages.length];
    if (queued) {
      queued.stage = 'prep';
      queued.toppings = [...pizzas[queued.pizza].recipe];
      shift.assemblyQueue.push(queued);
    }
    shiftView.dataset.tour = '';
    shiftView.setAttribute('aria-labelledby', 'tour-title');
    walkthrough.hidden = false;
    section('shift');
    paintBoard(false);
    tourBoard.scrollTop = 0;
    showTourStep();
    get('tour-title').focus({ preventScroll: true });
  }

  function showTourStep() {
    const stage = stages[tourStep];
    get('tour-progress').textContent = format(labels.tourStep, { step: tourStep + 1, total: stages.length });
    get('tour-title').textContent = copy.stages[stage].name;
    get('tour-text').textContent = format(copy.tour[stage], {
      tableUsed: tableUsed(shift),
      tableLimit: shift.limit,
      ovenUsed: countAt(shift, 'oven'),
      ovenLimit: scenario.oven,
    });
    const legend = get('tour-legend');
    const examples = copy.tourLegend[stage] ?? [];
    legend.hidden = examples.length === 0;
    legend.replaceChildren(...examples.map(({ state, number, label }) => {
      const item = node('li');
      const marker = slotMarker(state, number);
      marker.setAttribute('aria-hidden', 'true');
      item.append(marker, node('span', '', label));
      return item;
    }));
    tourCopy.scrollTop = 0;
    get('tour-back').disabled = tourStep === 0;
    tourNext.textContent = tourStep === stages.length - 1 ? labels.tourStart : labels.tourNext;
    const previous = board.querySelector('.tour-active');
    previous?.removeAttribute('aria-current');
    previous?.classList.remove('tour-active');
    const lane = board.querySelector(`[data-stage="${stage}"]`);
    lane.classList.add('tour-active');
    lane.setAttribute('aria-current', 'step');
    const zone = lane.closest('[data-zone]');
    const area = zone && zone.offsetHeight + 16 <= tourBoard.clientHeight ? zone : lane;
    const frame = area.getBoundingClientRect();
    const viewport = tourBoard.getBoundingClientRect();
    if (frame.top < viewport.top || frame.bottom > viewport.bottom) {
      tourBoard.scrollTop += frame.top - viewport.top - 8;
    }
  }

  function fillScore(target, result) {
    target.replaceChildren(...Object.entries(labels.stats).map(([key, name]) => dataRow(name, result[key])));
  }

  function finish() {
    closeStation();
    if (!baseline) {
      baseline = shift;
      fillScore(get('first-score'), totals(shift));
      section('between', 'limit-title');
      return;
    }
    const first = totals(baseline);
    const second = totals(shift);
    get('result-verdict').textContent = second.onTime > first.onTime ? labels.resultMore
      : second.onTime < first.onTime ? labels.resultLess
      : second.wait < first.wait ? labels.resultSameLessWait : labels.resultSame;
    comparisons = [baseline, shift].map((game, index) => {
      const card = node('article', 'comparison');
      const heading = node('h3', '', index === 0 ? labels.shiftOne : labels.shiftTwo);
      const rule = game.limit === null ? labels.resultNoLimit : format(labels.resultLimit, { limit: game.limit });
      const stats = node('dl', 'score');
      const frame = node('div', 'mini-board');
      fillScore(stats, totals(game));
      card.append(heading, node('p', 'compare-rule', rule), stats, frame);
      return { game, card, frame };
    });
    get('comparisons').replaceChildren(...comparisons.map(item => item.card));
    get('advice-list').replaceChildren(...recommendations(shift, baseline).map(item => {
      const text = copy.advice[item.id];
      const facts = { ...item, time: item.due === undefined ? '' : clockTime(item.due) };
      const entry = node('li');
      entry.append(node('strong', '', format(text.fact, facts)), node('p', '', format(text.try, facts)));
      return entry;
    }));
    const won = second.onTime >= target;
    get('achievement').hidden = !won;
    if (won) {
      const saved = GameContent.award(achievement);
      get('award-image').src = `./assets/${achievement.image}`;
      get('award-title').textContent = achievement.title;
      get('award-description').textContent = format(copy.award.description, { ...awardFacts, count: second.onTime });
      get('award-storage').textContent = saved ? format(copy.award.saved, achievement) : '';
    }
    replayStatus.textContent = labels.replayHint;
    drawReplay(Math.max(baseline.minute, shift.minute));
    section('results', 'result-title');
  }

  function drawReplay(minute) {
    for (const { game, frame } of comparisons) {
      const snapshot = game.frames[Math.min(minute, game.minute)];
      frame.replaceChildren(...snapshot.lanes.map((orders, index) => {
        const name = copy.stages[stages[index]].one;
        const lane = node('div', 'mini-lane');
        const quantity = node('strong', 'mini-count', String(orders.length));
        const dots = node('div', 'mini-pizzas');
        dots.setAttribute('aria-hidden', 'true');
        for (const pizza of orders) dots.append(image(pizzas[pizza].image, 17, 'mini-pizza'));
        lane.append(node('small', '', name), quantity, dots);
        return lane;
      }));
    }
  }

  function stopReplay() {
    clearInterval(replayTimer);
    replayTimer = null;
    replay.textContent = page.replay;
  }

  get('start').addEventListener('click', () => begin());
  get('open-tour').addEventListener('click', startTour);
  get('close-tour').addEventListener('click', () => {
    leaveTour();
    section('intro', 'open-tour');
  });
  get('tour-back').addEventListener('click', () => {
    tourStep -= 1;
    showTourStep();
    if (tourStep === 0) tourNext.focus({ preventScroll: true });
  });
  tourNext.addEventListener('click', () => {
    if (tourStep === stages.length - 1) begin();
    else { tourStep += 1; showTourStep(); }
  });
  get('station-close').addEventListener('click', () => closeStation(true));
  next.addEventListener('click', updateMinute);
  get('retry-limit').addEventListener('click', () => {
    stopReplay();
    section('between', 'limit-title');
  });
  get('again').addEventListener('click', () => {
    stopReplay();
    baseline = null;
    begin();
  });
  replay.addEventListener('click', () => {
    if (replayTimer) {
      stopReplay();
      return;
    }
    let minute = 0;
    const end = Math.max(baseline.minute, shift.minute);
    const draw = () => {
      drawReplay(minute);
      replayStatus.textContent = format(labels.replayTime, { time: clockTime(minute) });
      if (minute === end) {
        stopReplay();
        replayStatus.textContent = `${replayStatus.textContent}. ${labels.replayEnd}.`;
      }
      minute += 1;
    };
    replay.textContent = labels.replayStop;
    replayTimer = setInterval(draw, 570);
    draw();
  });

  GameContent.applyPage(page);
  get('limit-copy').textContent = labels.first;
  get('limit-award').textContent = format(copy.award.goal, awardFacts);
  get('result-copy').textContent = labels.compareCopy;
  for (const limit of scenario.limits) {
    const button = node('button', 'limit');
    button.type = 'button';
    button.dataset.limit = limit;
    button.append(node('strong', '', format(labels.limit, { limit })), node('span', '', labels.limitHint[limit]));
    button.addEventListener('click', () => begin(limit));
    get('limit-list').append(button);
  }
  for (const [id, person] of Object.entries(people)) {
    const card = node('article', 'teammate');
    const text = node('div', 'teammate-copy');
    card.dataset.person = id;
    text.append(node('h3', '', person.name), node('strong', 'job', person.job), node('p', '', person.bio));
    card.append(image(person.image, 240, 'portrait'), text);
    get('team-list').append(card);
  }
  for (const pizza of Object.values(pizzas)) {
    const item = node('li');
    item.append(image(pizza.image, 29, ''), node('span', '', pizza.name));
    get('menu').append(item);
  }
  GameContent.ready();
}

start().catch(GameContent.showError);
