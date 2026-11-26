'use strict';

const game = document.querySelector('#game');
const modePicker = document.querySelector('#mode-picker');
const modeLabel = document.querySelector('#mode-label');
const progress = document.querySelector('#progress');
const progressLabel = document.querySelector('#progress-label');
const progressTrack = document.querySelector('#progress-track');
const reference = document.querySelector('#reference');
const medalGroup = document.querySelector('#champion');
const medalInfo = document.querySelector('#champion-info');
const medalPreview = medalInfo.querySelector('img');
const medalTitle = document.querySelector('#champion-title');
const medalDescription = document.querySelector('#champion-description');
const medalTime = medalInfo.querySelector('time');
const smartMedal = {
  key: 'portfolio.games.smart.champion.expiresAt',
  button: medalGroup.querySelector('[data-medal="smart"]'),
  description: 'Вы прошли игру SMART, набрав не менее 90% за одну партию.',
};
const medals = [smartMedal, {
  key: 'portfolio.games.raci.friday-13.champion.expiresAt',
  button: medalGroup.querySelector('[data-medal="release"]'),
  description: 'Ночная смена выпустила новую версию без сбоев в игре «Релиз вечером в пятницу 13».',
}];
const championDays = 30;
const championLifetime = championDays * 24 * 60 * 60 * 1000;
const championThreshold = .9;
const banks = { life: lifeScenarios, it: itScenarios };
const decksByMode = new Map();
const hintLimit = 2;
const hintedRounds = new Set();

let activeMode;
let scenarios = [];
let round = 0;
let diagnosis = '';
let results = [];
let activeMedal = null;
let pinnedMedal = false;
let medalTimer;
let unsavedSmartExpiry = 0;

function readMedalExpiry(key) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(new Date(value).getTime()) ? value : 0;
  } catch {
    return 0;
  }
}

function showMedalInfo(medal, pin = false) {
  activeMedal?.button.setAttribute('aria-expanded', 'false');
  activeMedal = medal;
  pinnedMedal = pin;
  medalInfo.hidden = !medal;
  if (!medal) return;
  medal.button.setAttribute('aria-expanded', 'true');
  medalPreview.src = medal.button.querySelector('img').src;
  medalTitle.textContent = medal.button.getAttribute('aria-label');
  medalDescription.textContent = medal.description;
  const expires = new Date(medal.expiresAt);
  medalTime.dateTime = expires.toISOString();
  medalTime.textContent = expires.toLocaleDateString('ru-RU', { dateStyle: 'long' });
}

function refreshMedals() {
  clearTimeout(medalTimer);
  const now = Date.now();
  let nextExpiry = Infinity;
  for (const medal of medals) {
    const stored = readMedalExpiry(medal.key);
    medal.expiresAt = medal === smartMedal ? Math.max(stored, unsavedSmartExpiry) : stored;
    medal.button.hidden = medal.expiresAt <= now;
    if (medal.button.hidden) {
      if (activeMedal === medal) showMedalInfo(null);
      if (medal === smartMedal) {
        unsavedSmartExpiry = 0;
        if (stored) {
          try {
            if (Number(localStorage.getItem(medal.key)) === stored) localStorage.removeItem(medal.key);
          } catch {}
        }
      }
    } else {
      nextExpiry = Math.min(nextExpiry, medal.expiresAt);
      if (activeMedal === medal) showMedalInfo(medal, pinnedMedal);
    }
  }
  medalGroup.hidden = !Number.isFinite(nextExpiry);
  // A browser timer cannot take the full 30-day delay in one call.
  if (!medalGroup.hidden) medalTimer = setTimeout(refreshMedals, Math.min(nextExpiry - now, 2_147_483_647));
}

function awardChampion() {
  const expiresAt = Date.now() + championLifetime;
  try {
    localStorage.setItem(smartMedal.key, String(expiresAt));
    unsavedSmartExpiry = 0;
  } catch {
    unsavedSmartExpiry = expiresAt;
  }
  refreshMedals();
}

function criterionName(id) {
  return criteria.find(criterion => criterion.id === id).name;
}

function criterionBadge(id) {
  return `<span class="letter" data-criterion="${id}" aria-hidden="true">${id}</span>`;
}

function score(result) {
  return Number(result.criterionCorrect) + Number(result.repairCorrect);
}

function startGame(mode) {
  const bank = banks[mode];
  const deck = decksByMode.get(mode);
  const pool = deck?.remaining.length ? deck.remaining : bank;

  if (deck) {
    scenarios = criteria.map(({ id }) => {
      const matches = pool.filter(scenario => scenario.criterion === id);
      return matches[Math.floor(Math.random() * matches.length)];
    });
    for (let index = scenarios.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [scenarios[index], scenarios[other]] = [scenarios[other], scenarios[index]];
    }
  } else {
    scenarios = bank.slice(0, criteria.length);
  }

  const recentOrders = deck?.recentOrders ?? [];
  let order = scenarios.map(({ criterion }) => criterion).join('');
  while (recentOrders.includes(order)) {
    scenarios.push(scenarios.shift());
    order = scenarios.map(({ criterion }) => criterion).join('');
  }
  decksByMode.set(mode, {
    remaining: pool.filter(scenario => !scenarios.includes(scenario)),
    recentOrders: [...recentOrders.slice(-1), order],
  });
  activeMode = mode;
  round = 0;
  diagnosis = '';
  results = [];
  hintedRounds.clear();
  modeLabel.textContent = modePicker.querySelector(`[data-mode="${mode}"] strong`).textContent;
  modePicker.hidden = true;
  game.hidden = false;
  progress.hidden = false;
  render(true);
}

function renderProgress() {
  const finished = round === scenarios.length;
  progressLabel.textContent = finished
    ? 'Все кейсы пройдены'
    : `Кейс ${round + 1} из ${scenarios.length}`;
  progressTrack.innerHTML = scenarios.map((_, index) => {
    const current = round === index ? ' aria-current="step"' : '';
    const status = index < results.length ? ', пройден' : '';
    return `<li${current} data-done="${index < results.length}"><span class="sr-only">Кейс ${index + 1}${status}</span><span aria-hidden="true">${index + 1}</span></li>`;
  }).join('');
}

function answerForm(question, hint, options, buttonText) {
  return `
    <h2 id="step-title" tabindex="-1">${question}</h2>
    <p class="hint">${hint}</p>
    <form>
      <fieldset aria-labelledby="step-title">
        ${options.map(option => `
          <label class="option">
            <input type="radio" name="answer" value="${option.id}" required>
            ${option.letter ? criterionBadge(option.letter) : ''}
            <span>${option.text}</span>
          </label>
        `).join('')}
      </fieldset>
      <button class="primary" type="submit" disabled>${buttonText}</button>
    </form>
  `;
}

function decision(scenario, result) {
  if (result) {
    const selected = scenario.options[result.repair];
    const correct = scenario.options[scenario.answer];
    return `
      <h2 id="step-title" tabindex="-1">Разбор цели</h2>
      <div class="feedback">
        <p class="verdict">${score(result)} из 2 баллов</p>
        <h3>${result.criterionCorrect ? 'Критерий определён верно' : `Ваш выбор: ${criterionName(result.diagnosis)}`}</h3>
        <p><strong>${criterionBadge(scenario.criterion)} ${criterionName(scenario.criterion)}.</strong> ${scenario.why}</p>
        <h3>${result.repairCorrect ? 'Правка подходит' : 'Почему выбранной правки не хватило'}</h3>
        ${result.repairCorrect ? '' : `<p>${selected.note}</p>`}
        <p class="revised">${correct.text}</p>
        <p>${correct.note}</p>
      </div>
      <button class="primary" type="button" data-next>${round + 1 === scenarios.length ? 'Посмотреть итог' : 'Следующий кейс'}</button>
    `;
  }

  if (diagnosis) {
    const options = scenario.options.map((option, index) => ({ id: index, text: option.text }));
    return answerForm(
      'Как исправить цель?',
      'Выберите формулировку, которая подходит к вводным кейса.',
      options,
      'Проверить правку',
    );
  }

  return answerForm(
    'Какой критерий слабее всего?',
    'Сверьте черновик с вводными и выберите один критерий.',
    criteria.map(criterion => ({ id: criterion.id, letter: criterion.id, text: criterion.name })),
    'Подтвердить критерий',
  );
}

function showSummary() {
  const total = results.reduce((sum, result) => sum + score(result), 0);
  const maximum = scenarios.length * 2;
  const required = Math.ceil(maximum * championThreshold);
  if (total >= required) awardChampion();
  game.innerHTML = `
    <section class="summary" aria-labelledby="step-title">
      <h2 id="step-title" tabindex="-1">Итог игры</h2>
      <p class="total"><strong>${total}</strong> из ${maximum} баллов</p>
      ${total >= required
        ? `<p class="champion-earned">Звание «Чемпион SMART» открыто на ${championDays} дней.</p>`
        : `<p class="hint">Для звания «Чемпион SMART» нужно набрать ${required} из ${maximum} за одну партию.</p>`}
      <p class="hint">Откройте кейс, чтобы вспомнить слабый критерий и удачную правку.</p>
      <div class="case-list">
        ${scenarios.map((scenario, index) => {
          const result = results[index];
          return `
            <details>
              <summary><span>${scenario.title}</span><span>${score(result)} / 2</span></summary>
              ${result.criterionCorrect ? '' : `<p>Вы выбрали критерий «${criterionName(result.diagnosis).toLowerCase()}».</p>`}
              <p><strong>${criterionBadge(scenario.criterion)} ${criterionName(scenario.criterion)}.</strong> ${scenario.why}</p>
              <p>Ваша правка ${result.repairCorrect ? 'подходит.' : 'требует доработки.'} ${scenario.options[result.repair].note}</p>
              <p class="revised">${scenario.options[scenario.answer].text}</p>
            </details>`;
        }).join('')}
      </div>
      <div class="summary-actions">
        <button class="primary" type="button" data-restart>Сыграть ещё раз</button>
        <button class="primary secondary" type="button" data-pick-mode>Выбрать режим</button>
      </div>
    </section>`;
}

function highlightDraft(scenario, visibleCriteria) {
  const fragments = visibleCriteria
    .map(({ id, name }) => {
      const phrase = scenario.fragments[id];
      return { id, name, phrase, start: scenario.draft.indexOf(phrase) };
    })
    .sort((a, b) => a.start - b.start);
  let cursor = 0;
  const parts = fragments.map(({ id, name, phrase, start }) => {
    const prefix = scenario.draft.slice(cursor, start);
    cursor = start + phrase.length;
    return `${prefix}<mark class="goal-fragment" data-criterion="${id}"><span class="fragment-letter" aria-hidden="true">${id}</span><span class="sr-only">${name}. </span>${phrase}</mark>`;
  });
  return parts.join('') + scenario.draft.slice(cursor);
}

function renderDraft(scenario) {
  const hinted = hintedRounds.has(round);
  const left = hintLimit - hintedRounds.size;
  const visibleCriteria = hinted
    ? criteria.filter(({ id }) => id !== scenario.criterion && scenario.fragments[id])
    : [];
  const answered = Boolean(results[round]);
  const status = left === 0 ? 'Подсказки закончились' : hinted ? 'Подсказка открыта' : '';
  return `
    <figure class="draft">
      <figcaption>Черновик цели</figcaption>
      <blockquote id="goal-draft" tabindex="-1"${!answered && status ? ' aria-describedby="hint-status"' : ''}>${hinted ? highlightDraft(scenario, visibleCriteria) : scenario.draft}</blockquote>
      ${hinted ? `
        <ul class="draft-key" aria-label="Выделенные критерии SMART">
          ${visibleCriteria.map(({ id, name }) => `<li>${criterionBadge(id)} ${name}</li>`).join('')}
        </ul>
      ` : ''}
      ${answered ? '' : `
        <div class="draft-actions">
          ${status
            ? `<span id="hint-status" class="hint-status">${status}</span>`
            : '<button class="hint-button" type="button" data-hint aria-controls="goal-draft" aria-describedby="hint-count">Показать подсказку</button>'}
          ${left > 0 ? `<span id="hint-count">Осталось ${left} из ${hintLimit}</span>` : ''}
        </div>
      `}
    </figure>
  `;
}

function render(moveFocus = false) {
  renderProgress();
  const scenario = scenarios[round];
  const result = results[round];
  if (scenario) {
    game.innerHTML = `
      <div class="workspace">
        <section class="case" aria-labelledby="case-title">
          <h2 id="case-title" tabindex="-1">${scenario.title}</h2>
          <div class="case-context">
            <img class="case-image" src="assets/cases/${scenario.illustration}.webp" alt="" width="384" height="256" decoding="async">
            <p class="context">${scenario.context}</p>
          </div>
          ${renderDraft(scenario)}
        </section>
        <section class="decision" aria-labelledby="step-title">
          <ol class="steps" aria-label="Шаги раунда">
            <li${diagnosis ? '' : ' aria-current="step"'}>Критерий</li>
            <li${diagnosis && !result ? ' aria-current="step"' : ''}>Правка</li>
            <li${result ? ' aria-current="step"' : ''}>Разбор</li>
          </ol>
          ${decision(scenario, result)}
        </section>
      </div>`;
  } else {
    showSummary();
  }
  if (moveFocus) {
    const id = scenario && !diagnosis ? '#case-title' : '#step-title';
    game.querySelector(id).focus();
  }
}

game.addEventListener('change', event => {
  if (event.target.name === 'answer') {
    event.target.form.querySelector('button').disabled = false;
  }
});

game.addEventListener('submit', event => {
  event.preventDefault();
  const answer = new FormData(event.target).get('answer');
  if (answer === null) return;

  if (diagnosis) {
    const scenario = scenarios[round];
    const repair = Number(answer);
    results.push({
      diagnosis,
      repair,
      criterionCorrect: diagnosis === scenario.criterion,
      repairCorrect: repair === scenario.answer,
    });
  } else {
    diagnosis = answer;
  }
  render(true);
});

game.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;

  if (button.hasAttribute('data-hint')) {
    if (hintedRounds.has(round) || hintedRounds.size >= hintLimit || results[round]) return;
    hintedRounds.add(round);
    game.querySelector('.draft').outerHTML = renderDraft(scenarios[round]);
    game.querySelector('#goal-draft').focus();
  } else if (button.hasAttribute('data-next')) {
    round += 1;
    diagnosis = '';
    render(true);
  } else if (button.hasAttribute('data-restart')) {
    startGame(activeMode);
  } else if (button.hasAttribute('data-pick-mode')) {
    game.hidden = true;
    progress.hidden = true;
    modePicker.hidden = false;
    modePicker.querySelector('h2').focus();
  }
});

modePicker.addEventListener('click', event => {
  const button = event.target.closest('button[data-mode]');
  if (button) startGame(button.dataset.mode);
});

window.addEventListener('storage', event => {
  if (event.key === null || medals.some(medal => medal.key === event.key)) refreshMedals();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshMedals();
});
for (const medal of medals) {
  medal.button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && (activeMedal !== medal || !pinnedMedal)) showMedalInfo(medal);
  });
  medal.button.addEventListener('click', () => {
    if (activeMedal === medal && pinnedMedal) showMedalInfo(null);
    else showMedalInfo(medal, true);
  });
}
medalGroup.addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse' && !pinnedMedal) showMedalInfo(null);
});
medalGroup.addEventListener('focusout', event => {
  if (!medalGroup.contains(event.relatedTarget)) showMedalInfo(null);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && activeMedal) showMedalInfo(null);
});
document.addEventListener('pointerdown', event => {
  if (activeMedal && !medalGroup.contains(event.target)) showMedalInfo(null);
});
refreshMedals();

reference.querySelector('dl').innerHTML = criteria.map(criterion => `
  <div><dt>${criterionBadge(criterion.id)} ${criterion.name}</dt><dd>${criterion.question}</dd></div>
`).join('');
reference.hidden = false;
modePicker.hidden = false;
