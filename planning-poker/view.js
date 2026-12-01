'use strict';

function createPokerView($, ui, reactions, animals, actions) {
  const { hostId, maxPlayers, canStart, cardTone } = PokerRoom;
  const format = GameContent.format;
  const seats = new Map();
  const portraits = new Map(animals.map((animal, index) => [animal.id, { ...animal, index }]));
  const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  let deckKey;
  let lastPhase;
  let resultsKey;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function describeCard(value) {
    if (value === '?') return ui.questionLabel;
    if (value === '☕') return ui.coffeeLabel;
    if (value === '∞') return ui.infinityLabel;
    return format(ui.cardLabel, { value });
  }

  function portrait(id) {
    const node = element('span', 'portrait');
    const animal = portraits.get(id);
    node.style.setProperty('--portrait-x', `${animal.index % 5 * 25}%`);
    node.style.setProperty('--portrait-y', animal.index < 5 ? '0%' : '100%');
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  const animalOptions = animals.map(animal => {
    const option = element('label', 'animal-option');
    const input = element('input', 'sr-only');
    input.type = 'radio';
    input.name = 'poker-animal';
    input.value = animal.id;
    input.onchange = () => actions.chooseAnimal(input.value);
    const caption = element('span', 'animal-caption');
    const name = element('strong', '', animal.name);
    const status = element('small', '', ui.animalTaken);
    status.hidden = true;
    option.title = animal.note;
    caption.append(name, status);
    option.append(input, portrait(animal.id), caption);
    $('animals').append(option);
    return { animal, option, input, status };
  });

  function renderAnimals(players, me) {
    for (const { animal, option, input, status } of animalOptions) {
      const owner = players.find(player => player.animal === animal.id && player !== me);
      input.disabled = Boolean(owner);
      input.checked = me?.animal === animal.id;
      status.hidden = !owner;
      option.title = owner ? owner.name : animal.note;
    }
    $('animal-help').textContent = portraits.get(me?.animal)?.note ?? ui.animalHelp;
  }

  function chips(target, deck) {
    target.replaceChildren(...deck.map(value => {
      const chip = element('span', 'mini-card', value);
      chip.dataset.tone = cardTone(value);
      return chip;
    }));
  }

  function roster(target, players, self, host, busy, lobby) {
    const focused = document.activeElement?.getAttribute('aria-label');
    target.replaceChildren(...players.map(player => {
      const line = element('li');
      const name = element('strong', '', player.name);
      name.title = player.name;
      const parts = portraits.has(player.animal) ? [portrait(player.animal), name] : [name];
      const role = player.id === hostId ? ui.roomHost : player.id === self ? ui.roomYou : '';
      if (role) parts.push(element('span', 'muted', role));
      const ready = player.online && player.ready && portraits.has(player.animal);
      const status = !player.online ? ui.playerOffline : ready ? ui.playerReady :
        player.animal ? ui.playerWaiting : ui.playerChoosing;
      parts.push(element('span', ready ? 'ready-indicator' : 'muted', status));
      const buttons = element('div', 'roster-actions');
      function appendButton(icon, accessible, act) {
        const button = $('roster-button').content.firstElementChild.cloneNode(true);
        button.querySelector('use').setAttribute('href', '#icon-' + icon);
        button.disabled = busy;
        button.setAttribute('aria-label', format(accessible, { name: player.name }));
        button.onclick = () => act(player.id);
        buttons.append(button);
      }
      if (host && player.id !== hostId) {
        if (!player.online) appendButton('reconnect', ui.reconnectName, actions.invite);
        if (lobby) appendButton('remove', ui.removeName, actions.remove);
      }
      line.append(...parts, buttons);
      return line;
    }));
    if (focused) [...target.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === focused)?.focus();
  }

  function seat(player) {
    let current = seats.get(player.id);
    if (current) return current;
    const node = element('li', 'seat');
    const figure = element('div', 'figure');
    figure.setAttribute('aria-hidden', 'true');
    if (portraits.has(player.animal)) figure.append(portrait(player.animal));
    const name = element('span', 'seat-name');
    const value = element('span', 'seat-card', '—');
    node.append(figure, name, value);
    current = { node, name, value, figure };
    seats.set(player.id, current);
    return current;
  }

  function renderSeats(room, self) {
    for (const [id, current] of seats) {
      if (!room.players.some(player => player.id === id)) {
        current.node.remove();
        seats.delete(id);
      }
    }
    room.players.forEach((player, index) => {
      const current = seat(player);
      const { node, name, value } = current;
      if ($('seats').children[index] !== node) $('seats').insertBefore(node, $('seats').children[index] ?? null);
      node.dataset.row = index % 2;
      const rowCount = index % 2 === 0 ? Math.ceil(room.players.length / 2) : Math.floor(room.players.length / 2);
      node.style.setProperty('--seat-x', `${(Math.floor(index / 2) + .5) / rowCount * 100}%`);
      node.dataset.self = player.id === self;
      node.dataset.online = player.online;
      name.textContent = player.name;
      name.title = player.name;
      const open = room.phase === 'revealed';
      const status = open ? player.value === null ? ui.skipped : describeCard(player.value)
        : !player.online ? ui.playerOffline : player.voted ? ui.hasCard : ui.noCard;
      const cardState = open && player.value !== null ? 'face' : !open && player.voted ? 'back' : 'empty';
      if (cardState === 'face') value.dataset.tone = cardTone(player.value);
      else delete value.dataset.tone;
      if (value.dataset.card !== cardState || value.dataset.round !== String(room.round)) {
        value.dataset.card = cardState;
        value.dataset.round = room.round;
        if (cardState === 'face' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          value.animate([{ transform: 'rotateY(90deg)', opacity: .4 }, { transform: 'rotateY(0deg)', opacity: 1 }],
            { duration: 260, easing: 'cubic-bezier(.16,1,.3,1)' });
        }
      }
      value.textContent = cardState === 'face' ? player.value : cardState === 'back' ? '' : '—';
      value.setAttribute('aria-hidden', 'true');
      node.setAttribute('aria-label', [player.name, portraits.get(player.animal)?.name,
        player.id === hostId && ui.roomHost, player.id === self && ui.roomYou, status].filter(Boolean).join(', '));
    });
  }

  function renderCards(deck, selected, disabled) {
    const key = JSON.stringify(deck);
    if (key !== deckKey) {
      deckKey = key;
      $('vote-cards').replaceChildren(...deck.map(value => {
        const button = element('button', 'vote-card', value);
        button.type = 'button';
        button.dataset.value = value;
        button.dataset.tone = cardTone(value);
        button.setAttribute('aria-label', describeCard(value));
        if (['?', '∞', '☕'].includes(value)) button.title = describeCard(value);
        button.onclick = () => actions.vote(value);
        return button;
      }));
    }
    for (const button of $('vote-cards').children) {
      button.disabled = disabled;
      button.setAttribute('aria-pressed', String(button.dataset.value === selected));
    }
  }

  function renderResults(room, host) {
    const votes = room.players.map(player => player.value);
    const { method, trim } = room.analysis;
    const key = JSON.stringify([room.id, room.round, votes, method, trim, host]);
    if (key === resultsKey) return;
    resultsKey = key;
    const stats = PokerRoom.summarize(votes, trim);
    const { counts, opened, numeric, used, removed, range, popular, highestCount } = stats;
    const estimate = method === 'median' ? stats.median : stats.mean;
    const formatted = estimate === null ? '' : number.format(estimate);
    const between = method === 'between';
    const cards = between ? PokerRoom.deckCardsAround(estimate, room.deck) : [];
    const printedEstimate = between ? cards.map(card => card.label).join('–') : formatted;
    const scaleValue = printedEstimate
      ? (cards.length === 1 ? cards[0].value : Number(formatted.replace(/\s/g, '').replace(',', '.'))) : null;
    const statLabel = between ? ui.between : method === 'median' ? ui.median : ui.mean;
    const trimmed = removed.length > 0;
    const methodLabel = between
      ? format(trimmed ? ui.estimateBetweenTrimmed : ui.estimateBetween, { value: formatted })
      : trimmed ? (method === 'median' ? ui.estimateMedianTrimmed : ui.estimateMeanTrimmed) : statLabel;
    renderEstimate(scaleValue, printedEstimate, methodLabel);
    const unanimous = counts.size === 1 && !counts.has(null);
    $('result-title').textContent = unanimous ? format(ui.agreement, { value: votes[0] }) : ui.opened;
    renderAnalysisControls(room, host, numeric);
    const details = [];
    function addStat(label, value, note = '') {
      const row = element('div');
      const datum = element('dd', '', value);
      if (note) datum.append(element('small', '', note));
      row.append(element('dt', '', label), datum);
      details.push(row);
    }
    if (numeric) {
      if (printedEstimate) addStat(statLabel, printedEstimate);
      addStat(ui.analysisRange, range[0] === range[1] ? number.format(range[0]) : range.map(value => number.format(value)).join('–'));
    }
    const uniqueCards = counts.size - Number(counts.has(null));
    if (popular.length > 1 && popular.length === uniqueCards) {
      addStat(ui.analysisPopular, ui.analysisTied);
    } else if (popular.length) {
      addStat(ui.analysisPopular, popular.join(', '), format(popular.length > 1 ? ui.analysisShare : ui.analysisSingleShare,
        { count: highestCount, opened }));
    }
    $('result-stats').replaceChildren(...details);
    const excluded = removed.length ? format(ui.analysisTrimmed, { low: number.format(removed[0]), high: number.format(removed[1]) }) : '';
    $('analysis-notes').textContent = numeric ? [excluded, format(ui.analysisCount, { used, opened })].filter(Boolean).join(' ') : ui.analysisNoNumbers;
    $('result-list').replaceChildren(...[...room.deck, null].filter(value => counts.has(value)).map(value => {
      const item = element('li');
      if (value !== null) item.dataset.tone = cardTone(value);
      const label = element('span', 'distribution-value', value ?? ui.skipped);
      if (['?', '∞', '☕'].includes(value)) label.title = describeCard(value);
      const bar = element('span', 'distribution-track');
      bar.setAttribute('aria-hidden', 'true');
      bar.style.setProperty('--share', `${counts.get(value) / votes.length * 100}%`);
      item.append(label, bar, element('strong', '', `${counts.get(value)} / ${votes.length}`));
      return item;
    }));
    const extremes = removed.length ? removed : range;
    $('analysis-advice').textContent = counts.has('?') || counts.has('∞') ? ui.analysisClarify :
      extremes[0] !== extremes[1] ? ui.analysisDiscuss : '';
    $('next-form').hidden = !host;
    $('result-wait').hidden = host;
  }

  function renderAnalysisControls(room, host, numeric) {
    const setup = room.phase === 'lobby';
    const container = $(setup ? 'initial-analysis' : 'final-analysis');
    container.hidden = !host || (!setup && numeric === 0);
    if (container.hidden) return;
    const controls = $('analysis-controls');
    if (controls.parentElement !== container) {
      container.append(controls);
      controls.setAttribute('aria-labelledby', container.querySelector('summary').id);
    }
    const select = $('analysis-method');
    select.value = room.analysis.method;
    const between = select.value === 'between';
    $('between-help').hidden = !between;
    if (between) select.setAttribute('aria-describedby', 'between-help');
    else select.removeAttribute('aria-describedby');
    $('trim-votes').checked = room.analysis.trim;
    $('trim-votes').disabled = !setup && numeric < 3;
    $('trim-help').textContent = $('trim-votes').disabled
      ? (room.analysis.trim ? ui.analysisTrimPaused : ui.analysisNeedThree) : '';
  }

  function renderEstimate(displayedValue, printed, methodLabel) {
    const hasEstimate = displayedValue !== null;
    const tier = PokerRoom.difficultyTier(displayedValue);
    const scene = ui.estimateTiers[tier];
    $('round-estimate').classList.toggle('without-number', !hasEstimate);
    $('round-estimate').dataset.tone = cardTone(String(displayedValue));
    $('estimate-value').hidden = !hasEstimate;
    $('estimate-value').textContent = printed;
    $('estimate-method').textContent = hasEstimate ? methodLabel : ui.analysisNoNumbers;
    $('estimate-scale').hidden = !scene;
    $('estimate-caption').hidden = !scene;
    $('estimate-caption').textContent = scene?.title ?? '';
    $('estimate-art').hidden = !scene;
    if (!scene) return;
    $('estimate-art').setAttribute('aria-label', scene.alt);
    $('estimate-art').style.setProperty('--art-x', `${tier % 3 * 50}%`);
    $('estimate-art').style.setProperty('--art-y', tier < 3 ? '0%' : '100%');
    for (const [index, mark] of Array.from($('estimate-scale').querySelectorAll('i')).entries()) {
      mark.toggleAttribute('data-current', index === tier);
    }
  }

  function render(room, { self, host, busy, custom, selected, issue, reconnecting }) {
    $('room').toggleAttribute('data-connection-issue', Boolean(issue));
    $('room-layout').hidden = !room || Boolean(issue);
    $('retry').hidden = !issue;
    $('retry').textContent = ui.retry;
    $('leave').setAttribute('aria-label', host ? ui.closeRoom : ui.leave);
    if (!room || issue) {
      $('room-title').textContent = reconnecting ? ui.reconnecting : ui.lostTitle;
      $('room-count').textContent = '';
      return;
    }
    const lobby = room.phase === 'lobby';
    const open = room.phase === 'revealed';
    const me = room.players.find(player => player.id === self);
    const online = room.players.filter(player => player.online).length;
    $('room-title').textContent = lobby ? ui.lobby : ui.table;
    $('room-count').textContent = format(ui.roster, { online, total: room.players.length });
    $('lobby').hidden = !lobby;
    $('game').hidden = lobby;

    if (lobby) {
      renderAnimals(room.players, me);
      roster($('roster'), room.players, self, host, busy, true);
      $('invite').hidden = !host;
      $('invite').disabled = busy || room.players.length >= maxPlayers;
      $('ready').hidden = host;
      $('ready').disabled = !me?.animal;
      $('ready').textContent = me?.ready ? ui.unready : ui.ready;
      $('setup').hidden = !host;
      renderAnalysisControls(room, host);
      $('guest-deck').hidden = host;
      $('classic').setAttribute('aria-pressed', String(!custom));
      $('custom').setAttribute('aria-pressed', String(custom));
      $('custom-deck').hidden = !custom;
      $('deck-preview').hidden = custom;
      chips($(host ? 'deck-preview' : 'guest-deck-preview'), room.deck);
      $('start').disabled = !host || busy || !canStart(room);
      $('start-help').textContent = busy ? ui.needInvite : room.players.length < PokerRoom.minPlayers
        ? ui.needPlayers : canStart(room) ? ui.readyStart : room.players.some(player => !player.animal) ? ui.needAnimals : ui.needReady;
    } else {
      $('round').textContent = format(ui.round, { number: room.round });
      $('topic').textContent = room.topic || ui.noTopic;
      const voted = room.players.filter(player => player.voted).length;
      $('vote-status').dataset.phase = room.phase;
      $('vote-status').textContent = open ? ui.opened : room.phase === 'opening' ? ui.opening : format(ui.voted, { voted, total: room.players.length });
      $('reveal').hidden = !host || room.phase !== 'voting';
      $('reveal').disabled = voted === 0;
      $('reveal-help').textContent = room.phase === 'voting' ? host ? voted < room.players.length ? ui.partial : '' : ui.waitingHost : '';
      renderSeats(room, self);
      $('hand').hidden = open;
      renderCards(room.deck, selected, room.phase !== 'voting');
      const offline = room.players.filter(player => !player.online);
      $('recovery').hidden = !host || offline.length === 0;
      if (host && offline.length) roster($('offline'), offline, self, true, busy, false);
      $('results').hidden = !open;
      $('round-estimate').hidden = !open;
      if (open) {
        if (lastPhase !== 'revealed') $('final-analysis').open = false;
        renderResults(room, host);
      }
    }
    if (lastPhase === 'lobby' && room.phase === 'voting') {
      $('room-title').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    lastPhase = room.phase;
  }

  function showReaction(player, index) {
    const figure = seats.get(player.id)?.figure;
    if (!figure) return;
    const { icon, label } = reactions[index];
    const bubble = element('span', 'reaction-bubble', icon);
    bubble.setAttribute('aria-hidden', 'true');
    figure.querySelector('.reaction-bubble')?.remove();
    figure.append(bubble);
    $('reaction-status').textContent = format(ui.reaction, { name: player.name, label });
    setTimeout(() => bubble.remove(), 1050);
  }

  return { render, showReaction };
}
