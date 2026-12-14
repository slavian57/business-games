(async () => {
  const [{ tools, games, roles, achievements }] = await GameContent.load('./catalog-data.json');
  const developmentLabel = 'В разработке';

  const search = document.querySelector('#game-search');
  const filter = document.querySelector('#tool-filter');
  const roleFilter = document.querySelector('#role-filter');
  const groups = document.querySelector('#game-groups');
  const results = document.querySelector('#result-count');
  const empty = document.querySelector('#no-results');
  const showcaseTemplate = document.querySelector('#showcase-template');
  const groupTemplate = document.querySelector('#game-group-template');
  const cardTemplate = document.querySelector('#game-card-template');
  const historyList = document.querySelector('#history-list');
  const achievementList = document.querySelector('#achievement-list');
  const achievementTemplate = document.querySelector('#achievement-template');
  const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'long' });
  const plural = new Intl.PluralRules('ru');
  let achievementTimer;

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
      if (roleFilter.value && !game.roles.includes(roleFilter.value)) return false;
      const tool = tools[game.tool];
      const status = game.url ? '' : developmentLabel;
      const tags = game.roles.map(role => roles[role]);
      const searchable = normalize([game.title, game.mode, game.summary, game.keywords, game.recommendation, tool.name, tool.description, tool.keywords, status, ...tags].join(' '));
      return terms.every(term => searchable.includes(term));
    });

    const byTool = new Map();
    const content = document.createDocumentFragment();
    for (const game of matches) {
      if (game.featured && game.url) {
        const showcase = showcaseTemplate.content.cloneNode(true);
        showcase.querySelector('img').src = game.cover;
        showcase.querySelector('h3').textContent = game.title;
        showcase.querySelector('.game-showcase-device').textContent = game.recommendation;
        showcase.querySelector('.game-showcase-summary').textContent = game.summary;
        const link = showcase.querySelector('a');
        link.href = game.url;
        link.setAttribute('aria-label', `Играть в «${game.title}»`);
        content.append(showcase);
        continue;
      }
      if (!byTool.has(game.tool)) byTool.set(game.tool, []);
      byTool.get(game.tool).push(game);
    }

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
        const tags = card.querySelector('.audience-tags');
        for (const role of game.roles) {
          const tag = document.createElement('li');
          tag.textContent = roles[role];
          tag.classList.toggle('selected', role === roleFilter.value);
          tags.append(tag);
        }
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

  function renderAchievements() {
    clearTimeout(achievementTimer);
    const now = Date.now();
    const open = new Set(Array.from(achievementList.querySelectorAll('details[open]'), node => node.dataset.key));
    let earned = [];
    try {
      earned = achievements.map(achievement => ({ ...achievement, expiry: Number(localStorage.getItem(achievement.key)) }))
        .filter(achievement => achievement.expiry > now && Number.isFinite(new Date(achievement.expiry).getTime()))
        .sort((a, b) => b.expiry - a.expiry);
    } catch { /* Storage access may be disabled in this browser. */ }

    achievementList.replaceChildren(...earned.map(achievement => {
      const entry = achievementTemplate.content.cloneNode(true);
      entry.firstElementChild.dataset.game = achievement.game;
      const details = entry.querySelector('details');
      details.dataset.key = achievement.key;
      details.open = open.has(achievement.key);
      entry.querySelector('img').src = achievement.image;
      entry.querySelector('strong').textContent = achievement.title;
      entry.querySelector('small').textContent = games.find(game => game.id === achievement.game)?.title ?? '';
      entry.querySelector('.achievement-description').textContent = achievement.description;
      const date = new Date(achievement.expiry);
      const time = entry.querySelector('time');
      time.dateTime = date.toISOString();
      time.textContent = dateFormat.format(date);
      return entry;
    }));
    achievementList.hidden = earned.length === 0;
    const playable = new Set(games.filter(game => game.url).map(game => game.id));
    const earnedKeys = new Set(earned.map(achievement => achievement.key));
    const available = achievements.filter(achievement => playable.has(achievement.game) || earnedKeys.has(achievement.key));
    document.querySelector('#achievement-count').textContent = `${earned.length} / ${available.length}`;
    document.querySelector('#achievements-empty').hidden = earned.length > 0;
    if (earned.length) achievementTimer = setTimeout(renderAchievements, Math.min(earned.at(-1).expiry - now, 2 ** 31 - 1));
  }

  for (const toolId of new Set(games.map(game => game.tool))) {
    filter.add(new Option(tools[toolId].name, toolId));
  }
  for (const [id, role] of Object.entries(roles)) roleFilter.add(new Option(role, id));
  const requested = new URLSearchParams(location.search);
  for (const [control, key] of [[filter, 'tool'], [roleFilter, 'role']]) {
    const value = requested.get(key);
    if (Array.from(control.options).some(option => option.value === value)) control.value = value;
  }

  document.querySelector('.filters').hidden = false;
  search.addEventListener('input', renderCatalog);
  filter.addEventListener('change', renderCatalog);
  roleFilter.addEventListener('change', renderCatalog);
  document.querySelector('#reset-filters').addEventListener('click', () => {
    search.value = '';
    filter.value = '';
    roleFilter.value = '';
    renderCatalog();
    search.focus();
  });
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(GameHistory.prefix)) renderHistory();
    if (event.key === null || achievements.some(achievement => achievement.key === event.key)) renderAchievements();
  });
  window.addEventListener('pageshow', renderHistory);
  window.addEventListener('focus', renderHistory);
  window.addEventListener('pageshow', renderAchievements);
  window.addEventListener('focus', renderAchievements);
  renderCatalog();
  renderHistory();
  renderAchievements();
})().catch(error => {
  console.error(error);
  document.querySelector('#catalog-error').hidden = false;
});
