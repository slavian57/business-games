'use strict';

const days = ['Понедельник', 'Вторник', 'Среда'];
const byId = id => document.getElementById(id);
const zones = [...document.querySelectorAll('.zone')];
const names = { today: 'Сделать сегодня', plan: 'Запланировать', delegate: 'Передать Вере', skip: 'Отказаться' };
const achievement = { key: 'portfolio.games.eisenhower.all-on-track.expiresAt', days: 30 };
const goals = [
  ['contract', 'Подписать договор'],
  ['hiring', 'Подготовить собеседования'],
  ['launch', 'Запустить площадку']
];

const tasks = {
  contract: {
    title: 'Договор на монтаж', due: 0, cost: 2,
    context: 'Курьер уедет сегодня. Подпись только ваша.',
    success: 'Подрядчик получил договор и подтвердил монтаж.',
    failure: 'Курьер уехал без договора. Выезд пришлось перенести, и площадка откроется позже.'
  },
  hiring: {
    title: 'Критерии для собеседований', due: 1, cost: 1,
    context: 'Первые интервью в среду утром. Составьте вопросы для команды.',
    success: 'Интервьюеры получили общий список вопросов до встречи с кандидатом.',
    failure: 'Интервьюеры пришли со своими вопросами. Сравнить ответы кандидатов по общим критериям не получилось.'
  },
  pilot: {
    title: 'Цифры для клиента', due: 1, cost: 1,
    context: 'От этих цифр зависит продление пилота.',
    success: 'Антон показал цифры на переговорах. Клиент согласился на следующий месяц пилота.',
    failure: 'Клиент перенёс решение о пилоте. Антон вернётся с новой просьбой в среду.'
  },
  passes: {
    title: 'Пропуска монтажникам', due: 1, cost: 1, delegate: true,
    context: 'У Веры есть список и доступ к форме.',
    success: 'Пропуска готовы. В среду бригада пройдёт на площадку без ожидания.',
    failure: 'Монтажникам придётся ждать пропуска у стойки. Запуск займёт на час больше.'
  },
  kit: {
    title: 'Запасной шлюз', due: 1, cost: 1,
    context: 'Запасной шлюз сэкономит час, если основной подведёт.',
    success: 'Запасной шлюз настроен. Если основной подведёт, замена займёт на час меньше.',
    failure: 'Запасного шлюза к монтажу нет. Время на диагностику придётся найти в среду.'
  },
  demo: {
    title: 'Репетиция презентации', due: 1, cost: 2,
    context: 'Антон торопит. Показ через неделю, материалы готовы.',
    success: 'Антон прогнал презентацию с вами за два часа. Дата показа осталась прежней.',
    failure: 'Антон репетирует сам. На презентацию у него по-прежнему есть неделя.'
  },
  launch: {
    title: 'Запуск площадки', due: 2,
    success: 'Монтаж завершён, связь проверена. Площадка открылась по графику.',
    failure: 'Площадка осталась закрыта. Команде нужно ещё одно окно на монтаж.'
  },
  client: {
    title: 'Звонок заказчику', due: 2, cost: 1,
    context: 'Договоритесь о новой встрече по пилоту.',
    success: 'Клиент согласовал новую встречу. Пилот ещё можно продлить.',
    failure: 'Клиент отложил разговор о пилоте до следующей недели.'
  },
  photo: {
    title: 'Фото для отчёта', due: 2, cost: 1, delegate: true,
    context: 'Вера будет рядом с площадкой и может сделать снимок.',
    success: 'Антон получил фото для отчёта.',
    failure: 'Отчёт ушёл без фото. Снимок приложат позже.'
  }
};

let day, selected, placements, outcomes, reserved, scheduled, nightEvents, resolved;

function node(tag, value, className) {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}

function visibleTasks() {
  if (day === 0) return ['contract', 'hiring'];
  if (day === 1) return ['hiring', 'pilot', 'passes', 'kit', 'demo'];
  const arrivals = outcomes.contract === 'done' ? ['launch', 'photo'] : ['photo'];
  if (outcomes.pilot !== 'done') arrivals.push('client');
  return arrivals;
}

function taskCost(id) {
  if (id !== 'launch') return tasks[id].cost;
  return 2 + Number(outcomes.passes !== 'done') - Number(outcomes.kit === 'done');
}

function used(action) {
  return Object.entries(placements)
    .filter(([, value]) => value === action)
    .reduce((hours, [id]) => hours + taskCost(id), 0);
}

function start() {
  day = 0;
  placements = {};
  outcomes = {};
  reserved = 0;
  scheduled = [];
  nightEvents = [];
  byId('intro').hidden = byId('report').hidden = true;
  openDay();
}

function openDay() {
  resolved = false;
  nightEvents = scheduled.map(id => {
    outcomes[id] = 'done';
    return ['done', tasks[id].title, 'Выполнено в забронированное время. ' + tasks[id].success];
  });
  byId('morning').hidden = !nightEvents.length;
  byId('morning').textContent = nightEvents.map(([, title]) => title + '. Выполнено в забронированное время.').join(' ');
  byId('report').hidden = true;
  byId('play').hidden = false;
  selected = day === 0 ? 'contract' : null;
  byId('day-title').textContent = days[day];
  [...document.querySelectorAll('.days li')].forEach((item, index) => {
    if (day === index) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.classList.toggle('past', index < day);
  });
  byId('dispatch').hidden = day === 2;
  byId('portrait').src = day === 1 ? 'assets/anton.webp' : 'assets/vera.webp';
  byId('speaker').textContent = day === 1 ? 'Антон' : 'Вера';
  byId('dialogue').textContent = day === 1 ? 'Успеем сегодня и с цифрами для клиента, и с репетицией?' : '';
  render();
  byId('day-title').focus();
}

function card(id, tap) {
  const task = tasks[id];
  const button = node('button', '', 'ticket');
  button.type = 'button';
  button.draggable = true;
  button.dataset.task = id;
  button.setAttribute('aria-pressed', String(selected === id));
  button.append(node('strong', task.title));
  if (!tap) {
    const deadline = task.due === day ? 'Сегодня' : 'Завтра';
    let context = task.context;
    if (id === 'launch') {
      context = outcomes.kit === 'done' ? 'Основной шлюз не вышел на связь. Запасной уже готов к установке.' : 'Основной шлюз не вышел на связь. Нужна диагностика на площадке.';
      if (outcomes.passes !== 'done') context += ' Час уйдёт на пропуска.';
    }
    button.append(node('span', deadline + ' · ' + taskCost(id) + ' ч', 'deadline'), node('span', context));
  }
  button.addEventListener('click', () => {
    selected = selected === id ? null : id;
    render();
    byId('play').querySelector('[data-task="' + id + '"]').focus();
  });
  button.addEventListener('dragstart', event => {
    event.dataTransfer.setData('text/plain', id);
    event.dataTransfer.effectAllowed = 'move';
  });
  return button;
}

function render() {
  const active = visibleTasks().filter(id => !outcomes[id]);
  byId('hours').textContent = 'Сегодня свободно ' + (2 - reserved - used('today')) + ' из 2 ч';
  byId('tomorrow').hidden = day === 2;
  byId('tomorrow').textContent = 'На завтра занято ' + used('plan') + ' из 2 ч';
  byId('help').hidden = day === 0;
  byId('help').textContent = used('delegate') ? 'Вера занята' : 'Вера свободна';
  byId('inbox').replaceChildren(...active.filter(id => !placements[id]).map(id => card(id, false)));
  if (!byId('inbox').children.length) byId('inbox').append(node('p', 'Все карточки разложены.'));
  for (const zone of zones) {
    const action = zone.dataset.action;
    zone.querySelector('.cards').replaceChildren(...active.filter(id => placements[id] === action).map(id => card(id, true)));
  }
  byId('return').hidden = !selected || !placements[selected];
  byId('notice').textContent = selected && !placements[selected] && day !== 0 ? 'Выберите ячейку для карточки.' : '';
  const unplaced = active.filter(id => !placements[id]);
  if (unplaced.length && !selected) byId('notice').textContent = 'Выберите карточку, затем ячейку.';
  byId('commit').textContent = unplaced.some(id => tasks[id].due === day) ? 'Завершить день с пропущенными сроками' : 'Завершить день';
  renderTutorial();
}

function renderTutorial() {
  const play = byId('play');
  if (day !== 0) {
    delete play.dataset.tutorial;
    return;
  }
  const step = placements.contract !== 'today' ? 'today' : placements.hiring !== 'plan' ? 'plan' : 'commit';
  const instructions = {
    today: 'Договор нужен сегодня. Перетащите его в «Важно и срочно» или нажмите на ячейку.',
    plan: 'Для собеседований ещё есть время. Перенесите карточку в «Важно и может подождать».',
    commit: 'План готов. Завершите день.'
  };
  play.dataset.tutorial = step;
  const dialogue = byId('dialogue');
  if (dialogue.textContent !== instructions[step]) dialogue.textContent = instructions[step];
}

function move(id, action) {
  if (resolved) return;
  if (!id || !visibleTasks().includes(id) || outcomes[id]) {
    byId('notice').textContent = 'Сначала выберите карточку во входящих или в ячейке.';
    return;
  }
  const task = tasks[id];
  const alreadyHere = placements[id] === action;
  let error;
  if (!alreadyHere && action === 'today' && used(action) + taskCost(id) + reserved > 2) error = 'На сегодня не хватает часов. Освободите время или выберите другую ячейку.';
  if (action === 'plan' && day >= task.due) error = 'Завтра срок уже истечёт. Выберите действие на сегодня.';
  else if (!alreadyHere && action === 'plan' && used(action) + taskCost(id) > 2) error = 'На завтра не хватает часов. Передвиньте одну из запланированных карточек.';
  if (action === 'delegate' && (day === 0 || !task.delegate)) error = day === 0 ? 'Вера подключится завтра.' : 'Для этой задачи нужно ваше участие.';
  else if (!alreadyHere && action === 'delegate' && used(action)) error = 'Вера уже взяла одну задачу. Обменяйте карточки или выберите другое действие.';
  if (error) {
    byId('notice').textContent = error;
    return;
  }

  if (action) placements[id] = action;
  else delete placements[id];
  const nextTicket = day === 0 && id === 'contract' && action === 'today' && !alreadyHere && !placements.hiring;
  selected = nextTicket ? 'hiring' : id;
  render();
  byId('notice').textContent = action ? '«' + task.title + '» → ' + names[action] + '.' : '«' + task.title + '» снова во входящих.';
  const moved = byId('play').querySelector('[data-task="' + id + '"]');
  moved.classList.add('placed');
  const focusTarget = nextTicket ? byId('inbox').querySelector('[data-task="hiring"]') : moved;
  focusTarget.focus({ preventScroll: true });
}

function resolveDay() {
  if (resolved) return;
  resolved = true;
  const report = [...nightEvents];
  scheduled = [];
  for (const id of visibleTasks()) {
    if (outcomes[id]) continue;
    const task = tasks[id];
    const action = placements[id];
    if (action === 'plan') {
      scheduled.push(id);
      report.push(['reserved', task.title, 'Завтра в календаре забронировано ' + taskCost(id) + ' ч.']);
    } else if (action === 'today' || action === 'delegate') {
      outcomes[id] = 'done';
      report.push(['done', task.title, (action === 'delegate' ? 'Вера взяла задачу. ' : '') + task.success]);
    } else if (action === 'skip' || day === task.due) {
      outcomes[id] = 'missed';
      report.push([['demo', 'photo'].includes(id) ? 'reserved' : 'missed', task.title, task.failure]);
    } else {
      report.push(['reserved', task.title, 'Карточка вернётся завтра. До конца дня её ещё можно будет выполнить.']);
    }
  }
  if (day === 0 && outcomes.contract === 'missed') {
    outcomes.launch = 'missed';
    report.push(['missed', tasks.launch.title, 'Запуск зависел от подписи. Остальные цели недели ещё можно выполнить.']);
  }
  reserved = used('plan');
  placements = {};
  showReport(report);
}

function renderGoals(target) {
  byId(target).replaceChildren(...goals.map(([id, label]) => {
    const state = outcomes[id];
    return node('li', label + ' — ' + ({ done: 'выполнено', missed: 'срок упущен' }[state] ?? 'впереди'), state ?? '');
  }));
}

function showReport(entries) {
  const finalDay = day === 2;
  const total = goals.filter(([id]) => outcomes[id] === 'done').length;
  const earned = finalDay && total === goals.length;
  byId('play').hidden = true;
  byId('report').hidden = false;
  byId('report-title').textContent = finalDay ? (outcomes.launch === 'done' ? 'Площадка открыта' : 'Запуск переносится') : days[day] + ' завершён';
  byId('report-lead').textContent = finalDay
    ? 'Выполнено целей: ' + total + ' из ' + goals.length + '.'
    : (reserved ? 'Завтра ' + reserved + ' ч уже занято. Матрица поможет распорядиться остатком.' : 'Завтра оба часа свободны.');
  byId('achievement').hidden = !earned;
  if (earned) {
    const saved = GameContent.award(achievement);
    byId('award-storage').textContent = saved ? 'Медаль сохранена на ' + achievement.days + ' дней.' : 'Не удалось сохранить медаль в истории.';
    byId('award-history').hidden = !saved;
  }
  byId('events').replaceChildren(...entries.map(([status, title, description]) => {
    const item = node('li', '', status);
    item.append(node('h3', title), node('p', description));
    return item;
  }));
  renderGoals('report-goals');
  byId('catalog').hidden = !finalDay;
  byId('advance').textContent = finalDay ? 'Сыграть заново' : 'Начать ' + ['вторник', 'среду'][day];
  byId('report-title').focus();
}

byId('start').addEventListener('click', start);
byId('commit').addEventListener('click', resolveDay);
byId('return').addEventListener('click', () => move(selected, null));
byId('advance').addEventListener('click', () => {
  if (day === 2) start();
  else {
    day++;
    openDay();
  }
});
for (const zone of zones) {
  zone.addEventListener('click', event => {
    if (!event.target.closest('.ticket')) move(selected, zone.dataset.action);
  });
  zone.addEventListener('dragover', event => event.preventDefault());
  zone.addEventListener('drop', event => {
    event.preventDefault();
    move(event.dataTransfer.getData('text/plain'), zone.dataset.action);
  });
}
byId('inbox').addEventListener('dragover', event => event.preventDefault());
byId('inbox').addEventListener('drop', event => {
  event.preventDefault();
  move(event.dataTransfer.getData('text/plain'), null);
});
