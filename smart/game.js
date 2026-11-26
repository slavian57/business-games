'use strict';

(async () => {
  const [criteria, lifeScenarios, itScenarios, { page, achievement, ...copy }] = await GameContent.load(
    'content/criteria.json', 'content/cases-life.json', 'content/cases-it.json', 'content/copy.json',
  );
  const { format } = GameContent;
  GameContent.applyPage(page);

  const game = document.querySelector('#game');
  const modePicker = document.querySelector('#mode-picker');
  const modeLabel = document.querySelector('#mode-label');
  const progress = document.querySelector('#progress');
  const progressLabel = document.querySelector('#progress-label');
  const progressTrack = document.querySelector('#progress-track');
  const reference = document.querySelector('#reference');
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
      ? copy.allCases
      : format(copy.caseNumber, { number: round + 1, total: scenarios.length });
    progressTrack.innerHTML = scenarios.map((_, index) => {
      const current = round === index ? ' aria-current="step"' : '';
      const status = index < results.length ? copy.completed : '';
      return `<li${current} data-done="${index < results.length}"><span class="sr-only">${format(copy.progressCase, { number: index + 1, status })}</span><span aria-hidden="true">${index + 1}</span></li>`;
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
        <h2 id="step-title" tabindex="-1">${copy.reviewTitle}</h2>
        <div class="feedback">
          <p class="verdict">${format(copy.verdict, { points: score(result) })}</p>
          <h3>${result.criterionCorrect ? copy.criterionCorrect : format(copy.chosenCriterion, { name: criterionName(result.diagnosis) })}</h3>
          <p><strong>${criterionBadge(scenario.criterion)} ${criterionName(scenario.criterion)}.</strong> ${scenario.why}</p>
          <h3>${result.repairCorrect ? copy.repairCorrect : copy.repairWrong}</h3>
          ${result.repairCorrect ? '' : `<p>${selected.note}</p>`}
          <p class="revised">${correct.text}</p>
          <p>${correct.note}</p>
        </div>
        <button class="primary" type="button" data-next>${round + 1 === scenarios.length ? copy.viewResult : copy.nextCase}</button>
      `;
    }

    if (diagnosis) {
      const options = scenario.options.map((option, index) => ({ id: index, text: option.text }));
      return answerForm(
        copy.repairQuestion,
        copy.repairHint,
        options,
        copy.checkRepair,
      );
    }

    return answerForm(
      copy.criterionQuestion,
      copy.criterionHint,
      criteria.map(criterion => ({ id: criterion.id, letter: criterion.id, text: criterion.name })),
      copy.checkCriterion,
    );
  }

  function showSummary() {
    const total = results.reduce((sum, result) => sum + score(result), 0);
    const maximum = scenarios.length * 2;
    const required = Math.ceil(maximum * championThreshold);
    const earned = total >= required && GameContent.award(achievement);
    game.innerHTML = `
      <section class="summary" aria-labelledby="step-title">
        <h2 id="step-title" tabindex="-1">${copy.resultTitle}</h2>
        <p class="total"><strong>${total}</strong> ${format(copy.resultScore, { total: maximum })}</p>
        ${total >= required
          ? `<p class="champion-earned">${earned ? format(copy.awardEarned, { days: achievement.days }) : copy.awardFailed}</p>`
          : `<p class="hint">${format(copy.awardThreshold, { required, maximum })}</p>`}
        <p class="hint">${copy.reviewHint}</p>
        <div class="case-list">
          ${scenarios.map((scenario, index) => {
            const result = results[index];
            return `
              <details>
                <summary><span>${scenario.title}</span><span>${score(result)} / 2</span></summary>
                ${result.criterionCorrect ? '' : `<p>${format(copy.selectedCriterion, { name: criterionName(result.diagnosis).toLowerCase() })}</p>`}
                <p><strong>${criterionBadge(scenario.criterion)} ${criterionName(scenario.criterion)}.</strong> ${scenario.why}</p>
                <p>${format(copy.selectedRepair, { outcome: result.repairCorrect ? copy.fits : copy.needsWork, note: scenario.options[result.repair].note })}</p>
                <p class="revised">${scenario.options[scenario.answer].text}</p>
              </details>`;
          }).join('')}
        </div>
        <div class="summary-actions">
          <button class="primary" type="button" data-restart>${copy.replay}</button>
          <button class="primary secondary" type="button" data-pick-mode>${copy.chooseMode}</button>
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
    const status = left === 0 ? copy.noHints : hinted ? copy.hintShown : '';
    return `
      <figure class="draft">
        <figcaption>${copy.draft}</figcaption>
        <blockquote id="goal-draft" tabindex="-1"${!answered && status ? ' aria-describedby="hint-status"' : ''}>${hinted ? highlightDraft(scenario, visibleCriteria) : scenario.draft}</blockquote>
        ${hinted ? `
          <ul class="draft-key" aria-label="${copy.highlighted}">
            ${visibleCriteria.map(({ id, name }) => `<li>${criterionBadge(id)} ${name}</li>`).join('')}
          </ul>
        ` : ''}
        ${answered ? '' : `
          <div class="draft-actions">
            ${status
              ? `<span id="hint-status" class="hint-status">${status}</span>`
              : `<button class="hint-button" type="button" data-hint aria-controls="goal-draft" aria-describedby="hint-count">${copy.showHint}</button>`}
            ${left > 0 ? `<span id="hint-count">${format(copy.hintsLeft, { left, limit: hintLimit })}</span>` : ''}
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
            <ol class="steps" aria-label="${copy.roundSteps}">
              <li${diagnosis ? '' : ' aria-current="step"'}>${copy.criterion}</li>
              <li${diagnosis && !result ? ' aria-current="step"' : ''}>${copy.repair}</li>
              <li${result ? ' aria-current="step"' : ''}>${copy.review}</li>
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

  reference.querySelector('dl').innerHTML = criteria.map(criterion => `
    <div><dt>${criterionBadge(criterion.id)} ${criterion.name}</dt><dd>${criterion.question}</dd></div>
  `).join('');
  reference.hidden = false;
  modePicker.hidden = false;
  GameContent.ready();
})().catch(GameContent.showError);
