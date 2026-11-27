export const stages = ['orders', 'prep', 'ready', 'oven', 'pack', 'done'];
const transitions = { orders: 'prep', ready: 'oven', pack: 'done' };
const onTable = order => order.stage === 'prep' || order.stage === 'ready';

export function countAt(shift, stage) {
  return shift.orders.filter(order => order.stage === stage).length;
}

export function tableUsed(shift) {
  return shift.orders.filter(onTable).length;
}

export function awardTarget(scenario) {
  return Math.ceil(scenario.orders.length * scenario.achievement.percent / 100);
}

export function orderInSlot(shift, slot) {
  return shift.orders.find(order => order.stage === 'oven' && order.slot === slot);
}

function tableLimit(shift) {
  return shift.limit ?? shift.scenario.table;
}

export function totals(shift) {
  const delivered = shift.orders.filter(order => order.stage === 'done');
  return {
    delivered: delivered.length,
    onTime: delivered.filter(order => order.deliveredAt <= order.due).length,
    wait: shift.wait,
    idle: shift.idle,
    peak: shift.peak,
  };
}

function record(shift) {
  shift.peak = Math.max(shift.peak, tableUsed(shift));
  shift.frames[shift.minute] = {
    lanes: stages.map(stage => shift.orders.filter(order => order.stage === stage).map(order => order.pizza)),
  };
}

export function openShift(scenario, limit = null) {
  const shift = {
    scenario, limit, minute: 0, wait: 0, idle: 0, peak: 0, frames: [], assemblyQueue: [],
    observed: { blockedUrgent: 0, queuedUrgent: 0, emptyWithReady: 0, emptyWithoutReady: 0, incompletePrep: 0 },
    orders: scenario.orders.map(order => ({
      ...order,
      stage: order.arrival === 0 ? 'orders' : 'incoming',
      remaining: 0,
      toppings: [],
      bakedAt: null,
      deliveredAt: null,
    })),
  };
  record(shift);
  return shift;
}

export function moveBlock(shift, order) {
  if (!transitions[order.stage]) return 'working';
  if (order.stage === 'pack') return '';
  if (shift.minute === shift.scenario.duration) return 'closed';
  if (order.stage === 'orders' && tableUsed(shift) >= tableLimit(shift)) return 'fullTable';
  if (order.stage === 'ready' && countAt(shift, 'oven') >= shift.scenario.oven) return 'fullOven';
  return '';
}

export function moveOrder(shift, order, slot) {
  if (moveBlock(shift, order)) return false;
  if (order.stage === 'ready') {
    if (!Number.isInteger(slot) || slot < 1 || slot > shift.scenario.oven || orderInSlot(shift, slot)) return false;
    order.slot = slot;
  }
  order.stage = transitions[order.stage];
  if (order.stage === 'oven') order.remaining = order.bake;
  if (order.stage === 'done') order.deliveredAt = shift.minute;
  record(shift);
  return true;
}

function hasRecipe(shift, order) {
  return order.toppings.length === shift.scenario.pizzas[order.pizza].recipe.length;
}

export function addTopping(shift, order, ingredient) {
  if (order.stage !== 'prep' || shift.minute === shift.scenario.duration) return false;
  if (!shift.scenario.pizzas[order.pizza].recipe.includes(ingredient) || order.toppings.includes(ingredient)) return false;
  order.toppings.push(ingredient);
  if (hasRecipe(shift, order)) shift.assemblyQueue.push(order);
  record(shift);
  return true;
}

export function prioritizeAssembly(shift, order) {
  if (shift.minute === shift.scenario.duration) return false;
  const position = shift.assemblyQueue.indexOf(order);
  if (position < 1) return false;
  shift.assemblyQueue.splice(position, 1);
  shift.assemblyQueue.unshift(order);
  return true;
}

export function advanceMinute(shift) {
  if (shift.minute === shift.scenario.duration) return [];
  const ready = countAt(shift, 'ready');
  const oven = countAt(shift, 'oven');
  const pending = shift.orders.some(order => order.stage === 'orders' || order.stage === 'prep');
  shift.wait += ready;
  if (oven === 0) shift.idle += 1;
  if (oven < shift.scenario.oven && ready) shift.observed.emptyWithReady += 1;
  if (shift.minute > 0 && oven < shift.scenario.oven && !ready && pending) shift.observed.emptyWithoutReady += 1;
  if (!shift.assemblyQueue.length && countAt(shift, 'prep')) shift.observed.incompletePrep += 1;
  if (tableUsed(shift) === tableLimit(shift) && shift.orders.some(order => order.urgent && order.stage === 'orders')) {
    shift.observed.blockedUrgent += 1;
  }
  if (shift.assemblyQueue.slice(1).some(order => order.urgent)) shift.observed.queuedUrgent += 1;
  shift.minute += 1;
  const finished = shift.assemblyQueue.shift();
  if (finished) finished.stage = 'ready';
  const arrivals = [];
  for (const order of shift.orders) {
    if (order.stage === 'incoming' && order.arrival === shift.minute) {
      order.stage = 'orders';
      arrivals.push(order);
    }
    if (order.stage !== 'oven') continue;
    order.remaining -= 1;
    if (order.remaining === 0) {
      order.stage = 'pack';
      order.bakedAt = shift.minute;
    }
  }
  record(shift);
  return arrivals;
}

export function recommendations(shift, baseline) {
  const result = totals(shift);
  const first = totals(baseline);
  const { blockedUrgent, queuedUrgent, emptyWithReady, emptyWithoutReady, incompletePrep } = shift.observed;
  if (!result.peak) return [{ id: 'start' }];
  const unserved = shift.orders.filter(order => order.deliveredAt === null || order.deliveredAt > order.due);
  const packing = unserved.filter(order => order.bakedAt !== null && order.bakedAt <= order.due).length;
  const advice = [];
  if (packing) advice.push({ id: 'packing', count: packing });
  if (incompletePrep) advice.push({ id: 'ingredients', minutes: incompletePrep });
  if (blockedUrgent) advice.push({ id: 'urgent', minutes: blockedUrgent });
  if (queuedUrgent && unserved.some(order => order.urgent)) advice.push({ id: 'priority', minutes: queuedUrgent });
  if (emptyWithReady) advice.push({ id: 'oven', minutes: emptyWithReady });
  if (shift.limit === shift.scenario.limits[0] && emptyWithoutReady >= 2 && unserved.length) {
    advice.push({ id: 'raise', minutes: emptyWithoutReady, limit: shift.scenario.limits[1] });
  }
  if (!advice.length && unserved.length) {
    const earliest = unserved.reduce((left, right) => left.due <= right.due ? left : right);
    advice.push({ id: 'deadline', order: earliest.id, due: earliest.due });
  }
  if (!advice.length && result.wait < first.wait) {
    advice.push({ id: 'repeat', minutes: first.wait - result.wait, limit: shift.limit });
  }
  if (!advice.length) {
    const smaller = shift.scenario.limits.filter(limit => limit < shift.limit).at(-1);
    if (smaller && result.wait) advice.push({ id: 'lower', minutes: result.wait, limit: smaller });
    else advice.push({ id: 'keep', limit: shift.limit });
  }
  return advice.slice(0, 2);
}
