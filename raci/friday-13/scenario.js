'use strict';

const team = [
  {
    id: 'oleg', name: 'Олег', job: 'Тимлид', bio: 'Руководит ночной сменой. Решает, выпускать версию или откатывать её.', quote: 'Я видел немало ночных релизов. Этот подождёт, пока сверю каждую галочку.',
    clues: [
      ['A', 'Подтверждаю результат проверки и решаю на созвоне, выпускать ли версию.'],
      ['A', 'Отвечаю за выкладку и решаю, нужен ли откат.'],
      ['A', 'Могу подтвердить и передачу смене, если этот этап поручат мне.'],
    ],
  },
  {
    id: 'denis', name: 'Денис', job: 'Разработчик', bio: 'Готовит чек-лист, читает логи и выкладывает сборку. Только у него есть доступ к продакшену.', quote: 'Последний поезд в 23:40. Ключ от сервера у меня в кармане.',
    clues: [
      ['C', 'На проверке помогаю Маше разбирать логи стенда.'],
      ['R', 'Провожу созвон о выпуске и готовлю чек-лист.'],
      ['R', 'Выкладываю сборку. Доступ к продакшену есть только у меня.'],
    ],
  },
  {
    id: 'masha', name: 'Маша', job: 'Тестировщица', bio: 'Проверяет сборку на стенде. Обнаружила, что уведомления могут дублироваться.', quote: 'Тестовый телефон звонил в пустой комнате. Дважды подряд.',
    clues: [
      ['R', 'Проверяю сборку на стенде и могу сама подтвердить результат.'],
      ['C', 'На созвоне предупрежу о дублирующихся уведомлениях. Спроси меня до решения о выпуске.'],
    ],
  },
  {
    id: 'lena', name: 'Лена', job: 'Поддержка', bio: 'Готовит памятку для дежурных. Ей важно знать, когда сборка проверена и когда начинается выкладка.', quote: 'После одиннадцати в наушниках слышно даже пустую линию.',
    clues: [
      ['I', 'Сообщи мне результат проверки сборки.'],
      ['I', 'Сообщи мне о начале выкладки, чтобы я успела подготовить смену.'],
      ['R+A', 'Готовлю памятку и передаю её дежурным. Могу сама отвечать за передачу.'],
    ],
  },
];

const tasks = [
  {
    title: 'Проверить сборку', time: '22:40', executor: 'masha', owners: ['masha', 'oleg'],
    done: 'Маша прогнала проверки. Сборка готова к обсуждению.',
    executorTip: 'Поставь Маше R. В этом кейсе она проводит проверку сборки.',
    ownerTip: 'Оставь одного A. Маша может принять результат своей проверки, Олег тоже может его подтвердить.',
    authority: 'Результат проверки могут подтвердить только Маша или Олег.',
    blocked: 'Без результата проверки команда не может обсуждать выпуск.',
  },
  {
    title: 'Провести созвон о выпуске', time: '22:48', executor: 'denis', owners: ['oleg'],
    done: 'Маша предупредила о повторных уведомлениях. Олег разрешил пробный запуск с отключёнными повторами.',
    executorTip: 'Поставь Денису R. Он собирает чек-лист и проводит созвон.',
    ownerTip: 'Поставь Олегу A. Он принимает окончательное решение о выпуске.',
    authority: 'Только Олег может разрешить выпуск.',
    blocked: 'Команда так и не получила разрешение на запуск.',
  },
  {
    title: 'Выложить версию', time: '23:00', executor: 'denis', owners: ['oleg'],
    done: 'Денис выложил версию. Ошибок на пробном запуске нет.',
    executorTip: 'Поставь Денису R. У него единственного есть доступ к выкладке.',
    ownerTip: 'Поставь Олегу A. Он отвечает за результат выкладки и решает, нужен ли откат.',
    authority: 'Подтвердить выкладку или потребовать откат вправе только Олег.',
    blocked: 'Новая версия осталась на стенде.',
  },
  {
    title: 'Передать релиз дежурной смене', time: '23:02', executor: 'lena', owners: ['lena', 'oleg'],
    done: 'Дежурная смена получила памятку. Теперь она знает, как отвечать на вопросы о релизе.',
    executorTip: 'Поставь Лене R. Она готовит памятку и передаёт её смене.',
    ownerTip: 'Оставь одного A. Лена отвечает за передачу смене, Олег тоже может подтвердить готовность.',
    authority: 'За передачу смене могут отвечать только Лена или Олег.',
    blocked: 'Смена встретила обращения пользователей без памятки по новой версии.',
  },
];

const initialRoles = [
  ['A', 'C', 'R', 'I'],
  ['', '', '', ''],
  ['', '', '', ''],
  ['', '', '', ''],
];

const roles = [
  { value: '', label: '—', name: 'Без роли' },
  { value: 'R', label: 'R', name: 'R · выполняет работу' },
  { value: 'A', label: 'A', name: 'A · отвечает за итог' },
  { value: 'C', label: 'C', name: 'C · даёт совет' },
  { value: 'I', label: 'I', name: 'I · получает новости' },
  { value: 'RA', label: 'R+A', name: 'R+A · выполняет и отвечает за итог' },
];

function evaluateAssignments(matrix) {
  return tasks.map((task, index) => {
    const row = matrix[index];
    const who = role => team.filter((_, person) => row[person].includes(role));
    const assigned = id => row[team.findIndex(person => person.id === id)];
    const executors = who('R');
    const owners = who('A');
    const issues = [];
    const add = (effect, title, detail, fix, blocking = true) => issues.push({ effect, title, detail, fix, blocking });

    if (!executors.length) {
      add('stall', 'У задачи нет исполнителя', 'Все ждали, что кто-то возьмёт задачу. К работе так и не приступили.', task.executorTip);
    } else if (!executors.some(person => person.id === task.executor)) {
      const title = [
        'У исполнителя нет доступа к стенду',
        'На созвоне не хватило данных',
        'Система отказала в доступе к выкладке',
        'Исполнитель не смог связаться со сменой',
      ][index];
      const detail = [
        'Проверку взял человек без доступа к тестовому стенду.',
        'Созвон начался без Дениса и его чек-листа. У команды не было данных для решения.',
        'Назначенный исполнитель дошёл до выкладки и упёрся в отказ в доступе.',
        'Памятку поручили человеку, у которого нет доступа к каналу дежурной смены.',
      ][index];
      add('access', title, detail, task.executorTip);
    }

    if (!owners.length) {
      add('stall', 'Некому принять результат', 'Работу можно сделать, но никто не отвечает за итог. Этап остановился.', task.ownerTip);
    } else if (owners.length > 1) {
      add('conflict', 'У задачи несколько A', `${owners.map(person => person.name).join(' и ')} получили право последнего слова. Решение застопорилось на согласовании.`, task.ownerTip);
    } else if (!task.owners.includes(owners[0].id)) {
      add('access', 'Владелец назначен без права решения', `В матрице за итог отвечает ${owners[0].name}. ${task.authority}`, task.ownerTip);
    }

    if (index === 1 && assigned('masha') !== 'C' && !assigned('masha').includes('R')) {
      const detail = assigned('masha') === 'I'
        ? 'Маша получила итог созвона. Её не спросили о риске, пока решение ещё обсуждалось.'
        : 'Машу пропустили при распределении ролей. На созвоне никто не узнал о повторных уведомлениях.';
      add('risk', 'Мнение QA не дошло до созвона', detail, 'Поставь Маше C, чтобы спросить о риске, пока решение ещё можно изменить.', false);
    }

    if (index === 2 && !assigned('lena')) {
      add('handoff', 'Поддержка пропустила начало выкладки', 'Лена заметила запись о выпуске уже после старта. Дежурная смена потеряла время, пока искала информацию.', 'Поставь Лене I, чтобы она получила сообщение о начале выкладки.', false);
    }

    return issues.map(issue => ({ ...issue, task: task.title }));
  });
}

function simulateRelease(matrix) {
  const issuesByTask = evaluateAssignments(matrix);
  const events = [];
  let stopped = null;
  let missedRisk = false;
  let missedNotice = false;
  let missedHandoff = false;

  tasks.forEach((task, index) => {
    const issues = issuesByTask[index];
    const blocker = issues.find(issue => issue.blocking);
    const warning = issues.find(issue => !issue.blocking);
    const event = { time: task.time, title: task.title, node: index };

    if (stopped) {
      events.push({ ...event, effect: 'skipped', detail: 'Этап пропущен. Релиз остановился раньше.' });
    } else if (blocker) {
      events.push({ ...event, effect: blocker.effect, label: blocker.title, detail: `${blocker.detail} ${task.blocked}` });
      if (index < 3) stopped = { task, blocker };
      else missedHandoff = true;
    } else {
      const done = index === 2 && missedRisk ? 'Денис выложил версию с включёнными повторными уведомлениями.' : task.done;
      const detail = warning ? [
        warning.detail,
        warning.effect === 'risk' ? 'Олег разрешил выпуск с обычными настройками.' : done,
      ].join(' ') : done;
      events.push({ ...event, effect: warning?.effect ?? 'pass', label: warning?.title, detail });
      if (warning?.effect === 'risk') missedRisk = true;
      if (warning?.effect === 'handoff') missedNotice = true;
    }
  });

  const issues = issuesByTask.flat();
  if (stopped) {
    const description = `Этап «${stopped.task.title}». ${stopped.blocker.detail} ${stopped.task.blocked}`;
    return { effect: 'stopped', title: 'Релиз остановился', description, events, issues };
  }

  if (missedRisk) {
    const description = 'В 23:07 телефоны пользователей зазвонили второй раз. Олег остановил выкладку и вернул предыдущую версию.';
    events.push({ time: '23:07', title: 'Откат версии', node: 2, effect: 'rollback', detail: description });
    return { effect: 'rollback', title: 'Версию откатили', description, events, issues };
  }

  if (missedNotice || missedHandoff) {
    const consequences = [];
    if (missedNotice) consequences.push('Дежурная смена поздно узнала о начале выпуска.');
    if (missedHandoff) consequences.push('Памятка так и не дошла до дежурных.');
    const description = ['Версия работает.', ...consequences].join(' ');
    events.push({ time: '23:07', title: 'Поддержка догоняет релиз', node: 3, effect: 'handoff', detail: description });
    return { effect: 'handoff', title: 'Выпуск с задержкой поддержки', description, events, issues };
  }

  const description = 'QA успела предупредить о риске, Олег принял решение, Денис выложил версию, а смена получила памятку.';
  events.push({ time: '23:07', title: 'Релиз завершён', node: 3, effect: 'success', detail: description });
  return { effect: 'success', title: 'Версия в продакшене', description, events, issues };
}

if (typeof module === 'object') module.exports = { initialRoles, simulateRelease };
