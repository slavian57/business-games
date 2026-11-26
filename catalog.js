(() => {
  const tools = {
    raci: { name: 'RACI', description: 'Матрица ролей и ответственности', keywords: 'раси раци' },
    smart: { name: 'SMART', description: 'Постановка целей', keywords: 'смарт критерии' },
  };
  const games = [
    {
      id: 'raci-friday-13',
      tool: 'raci',
      title: 'Релиз вечером в пятницу 13',
      mode: 'Одиночная игра',
      summary: 'Распределите роли ночной смены и попробуйте выпустить новую версию за три попытки.',
      keywords: 'хоррор IT релиз пятница тринадцать',
      url: './raci/friday-13/',
      cover: './assets/friday-13-cover.webp',
    },
    {
      id: 'raci-last-signal',
      tool: 'raci',
      title: 'Последний сигнал',
      mode: 'Командная игра для 3–5 человек',
      summary: 'На трёх IoT-площадках пропала телеметрия. Сопоставьте факты и распределите роли, чтобы восстановить мониторинг.',
      keywords: 'иот интернет вещей шлюзы инцидент',
      cover: './assets/last-signal-cover.webp',
    },
    {
      id: 'smart-goal-editor',
      tool: 'smart',
      title: 'Редактор целей',
      mode: 'Одиночная игра',
      summary: 'Найдите слабый критерий цели и выберите правку. 30 кейсов из повседневной жизни и IT.',
      keywords: 'тренажёр целеполагание измеримость',
      url: './smart/',
      cover: './smart/assets/cases/it/report-signature.webp',
    },
  ];
  const developmentLabel = 'В разработке';

  const search = document.querySelector('#game-search');
  const filter = document.querySelector('#tool-filter');
  const groups = document.querySelector('#game-groups');
  const results = document.querySelector('#result-count');
  const empty = document.querySelector('#no-results');
  const groupTemplate = document.querySelector('#game-group-template');
  const cardTemplate = document.querySelector('#game-card-template');
  const historyList = document.querySelector('#history-list');
  const plural = new Intl.PluralRules('ru');

  function gameCount(count) {
    const word = { one: 'игра', few: 'игры', many: 'игр', other: 'игры' }[plural.select(count)];
    return `${count} ${word}`;
  }

  function normalize(text) {
    return text.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е');
  }

  function renderCatalog() {
    const terms = normalize(search.value).match(/[\p{L}\p{N}]+/gu) ?? [];
    const matches = games.filter(game => {
      if (filter.value && game.tool !== filter.value) return false;
      const tool = tools[game.tool];
      const status = game.url ? '' : developmentLabel;
      const searchable = normalize([game.title, game.mode, game.summary, game.keywords, tool.name, tool.description, tool.keywords, status].join(' '));
      return terms.every(term => searchable.includes(term));
    });

    const byTool = new Map();
    for (const game of matches) {
      if (!byTool.has(game.tool)) byTool.set(game.tool, []);
      byTool.get(game.tool).push(game);
    }

    const content = document.createDocumentFragment();
    for (const [toolId, entries] of byTool) {
      const group = groupTemplate.content.cloneNode(true);
      group.querySelector('h3').textContent = tools[toolId].name;
      group.querySelector('p').textContent = tools[toolId].description;
      group.querySelector('.group-count').textContent = gameCount(entries.length);
      const list = group.querySelector('.game-list');
      for (const game of entries) {
        const card = cardTemplate.content.cloneNode(true);
        const cover = card.querySelector('.game-cover');
        if (game.cover) cover.src = game.cover;
        else cover.hidden = true;
        card.querySelector('h4').textContent = game.title;
        card.querySelector('.game-mode').textContent = game.mode;
        card.querySelector('.game-summary').textContent = game.summary;
        const link = card.querySelector('.game-link');
        if (game.url) {
          link.href = game.url;
          link.setAttribute('aria-label', `Играть в «${game.title}»`);
        } else {
          link.remove();
          const status = card.querySelector('.game-status');
          status.textContent = developmentLabel;
          status.hidden = false;
        }
        list.append(card);
      }
      content.append(group);
    }

    groups.replaceChildren(content);
    results.textContent = gameCount(matches.length);
    empty.hidden = matches.length > 0;
  }

  function formatTime(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    if (hours) return `${hours} ч ${minutes} мин`;
    if (minutes) return `${minutes} мин ${seconds % 60} с`;
    return `${seconds} с`;
  }

  function renderHistory() {
    const totals = GameHistory.read();
    const played = games.filter(game => game.url && totals?.has(game.id));
    played.sort((a, b) => totals.get(b.id).lastPlayed - totals.get(a.id).lastPlayed);
    const totalTime = played.reduce((sum, game) => sum + totals.get(game.id).elapsed, 0);
    document.querySelector('#played-count').textContent = played.length;
    document.querySelector('#total-time').textContent = formatTime(totalTime);
    document.querySelector('#history-empty').hidden = played.length > 0 || !totals;
    document.querySelector('#history-note').textContent = totals
      ? 'История хранится в этом браузере. Таймер останавливается после трёх минут без действий.'
      : 'Браузер заблокировал локальное хранилище. Разрешите его для этого сайта, чтобы сохранять историю.';
    historyList.hidden = !played.length;
    historyList.replaceChildren(...played.map(game => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      const duration = document.createElement('time');
      const milliseconds = totals.get(game.id).elapsed;
      link.href = game.url;
      link.textContent = game.title;
      duration.dateTime = `PT${Math.floor(milliseconds / 1000)}S`;
      duration.textContent = formatTime(milliseconds);
      row.append(link, duration);
      return row;
    }));
  }

  for (const toolId of new Set(games.map(game => game.tool))) {
    filter.add(new Option(tools[toolId].name, toolId));
  }
  const requestedTool = new URLSearchParams(location.search).get('tool');
  if (Array.from(filter.options).some(option => option.value === requestedTool)) filter.value = requestedTool;

  document.querySelector('.filters').hidden = false;
  search.addEventListener('input', renderCatalog);
  filter.addEventListener('change', renderCatalog);
  document.querySelector('#reset-filters').addEventListener('click', () => {
    search.value = '';
    filter.value = '';
    renderCatalog();
    search.focus();
  });
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(GameHistory.prefix)) renderHistory();
  });
  window.addEventListener('pageshow', renderHistory);
  window.addEventListener('focus', renderHistory);
  renderCatalog();
  renderHistory();
})();
