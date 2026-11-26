'use strict';

(async () => {
  const [scenario, { page, achievement, ...copy }] = await GameContent.load('content/scenario.json', 'content/copy.json');
  const { format } = GameContent;
  const { team, tasks, initialRoles, roles, simulateRelease } = createReleaseScenario(scenario, format);
  GameContent.applyPage(page);

  const form = document.querySelector('#roles');
  const runButton = document.querySelector('#run-release');
  const runLabel = document.querySelector('#run-label');
  const resetButton = document.querySelector('#reset-roles');
  const matrixStatus = document.querySelector('#matrix-status');
  const scene = document.querySelector('#scene');
  const sceneView = scene.querySelector('.scene-view');
  const sceneState = document.querySelector('#scene-state');
  const sceneCaption = document.querySelector('#scene-caption');
  const idleCaption = sceneCaption.textContent;
  const skipAnimation = document.querySelector('#skip-animation');
  const nodes = [...document.querySelector('#scene-nodes').children];
  const lifeLamps = [...document.querySelectorAll('.life-lamp')];
  const lifeCount = document.querySelector('#life-count');
  const results = document.querySelector('#results');
  const ending = document.querySelector('#ending');
  const endingTitle = document.querySelector('#ending-title');
  const endingStory = document.querySelector('#ending-story');
  const endingMedal = document.querySelector('#ending-medal');
  const editMatrix = document.querySelector('#edit-matrix');
  const resultTitle = document.querySelector('#result-title');
  const resultDescription = document.querySelector('#result-description');
  const resultStale = document.querySelector('#result-stale');
  const timeline = document.querySelector('#timeline');
  const notes = document.querySelector('#notes');
  const notesTitle = document.querySelector('#notes-title');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const matrixHead = document.querySelector('#matrix-head');
  const roleDetails = new Map(roles.map(role => [role.value, role]));

  matrixHead.innerHTML = `
    <tr><th scope="col">${copy.task}</th>
    ${team.map(person => `
      <th scope="col">
        <button class="person-name" type="button" aria-describedby="bio-${person.id}">${person.name}</button>
        <span id="bio-${person.id}" hidden>${person.job}. ${person.bio}</span>
      </th>`).join('')}</tr>`;

  document.querySelector('#matrix-rows').innerHTML = tasks.map((task, index) => `
    <tr${index === 0 ? ' class="example-row"' : ''}>
      <th scope="row">
        <time class="task-time" datetime="${task.time}">${task.time}</time>
        <span>${task.title}</span>
        ${index === 0 ? `<span class="example-label">${copy.example}</span>` : ''}
      </th>
      ${team.map((person, column) => {
        if (index === 0) {
          const role = roleDetails.get(initialRoles[0][column]);
          return `<td><span class="role-choice role-example" data-role="${role.value}">${role.label}</span></td>`;
        }
        return `
        <td><div class="role-choice">
          <span class="role-value" aria-hidden="true"></span>
          <select aria-label="${task.title}. ${person.name}">
            ${roles.map(role => `<option value="${role.value}">${role.name}</option>`).join('')}
          </select>
        </div></td>`;
      }).join('')}
    </tr>`).join('');

  const personTooltip = document.querySelector('#person-tooltip');
  let tipTrigger = null;
  let tipTimer;

  function hidePersonTooltip() {
    clearTimeout(tipTimer);
    tipTrigger = null;
    personTooltip.hidden = true;
  }

  function positionPersonTooltip() {
    if (!tipTrigger) return;
    const anchor = tipTrigger.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    if (anchor.bottom < 0 || anchor.top > clientHeight) {
      hidePersonTooltip();
      return;
    }
    const { width, height } = personTooltip.getBoundingClientRect();
    const left = Math.min(Math.max(8, anchor.left + (anchor.width - width) / 2), clientWidth - width - 8);
    const top = anchor.top - height - 5 >= 8 ? anchor.top - height - 5 : anchor.bottom + 5;
    personTooltip.style.left = `${left}px`;
    personTooltip.style.top = `${top}px`;
  }

  function showPersonTooltip(trigger) {
    clearTimeout(tipTimer);
    tipTrigger = trigger;
    personTooltip.textContent = document.getElementById(trigger.getAttribute('aria-describedby')).textContent;
    personTooltip.hidden = false;
    positionPersonTooltip();
  }

  function scheduleTooltipClose() {
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      if (!tipTrigger?.matches(':focus-visible, :hover') && !personTooltip.matches(':hover')) hidePersonTooltip();
    }, 140);
  }

  for (const trigger of matrixHead.querySelectorAll('.person-name')) {
    trigger.addEventListener('pointerenter', () => showPersonTooltip(trigger));
    trigger.addEventListener('focus', () => showPersonTooltip(trigger));
    trigger.addEventListener('click', () => showPersonTooltip(trigger));
    trigger.addEventListener('pointerleave', scheduleTooltipClose);
    trigger.addEventListener('blur', scheduleTooltipClose);
  }

  personTooltip.addEventListener('pointerenter', () => clearTimeout(tipTimer));
  personTooltip.addEventListener('pointerleave', scheduleTooltipClose);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hidePersonTooltip();
  });
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.person-name, .person-tooltip')) hidePersonTooltip();
  });
  window.addEventListener('resize', positionPersonTooltip);
  window.addEventListener('scroll', positionPersonTooltip, { passive: true });

  const carousel = document.querySelector('#team-carousel');
  const teamPicks = document.querySelector('#team-picks');
  const teamSlides = document.querySelector('#team-slides');

  teamPicks.innerHTML = team.map((person, index) => `
    <button class="team-pick" type="button" aria-controls="profile-${person.id}" data-index="${index}">${person.name}</button>`).join('');

  teamSlides.innerHTML = team.map((person, index) => `
    <article class="team-profile" id="profile-${person.id}" aria-labelledby="name-${person.id}" ${index === 0 ? '' : 'hidden'}>
      <div class="profile-header">
        <div class="team-portrait" data-person="${person.id}" aria-hidden="true"></div>
        <div class="profile-intro">
          <h3 id="name-${person.id}">${person.name}</h3>
          <p class="profile-job">${person.job}</p>
          <blockquote>«${person.quote}»</blockquote>
        </div>
      </div>
      <ul class="profile-clues">
        ${person.clues.map(([role, text]) => `
          <li><b class="role-badge" data-role="${role === 'R+A' ? 'RA' : role}">${role}</b><span>${text}</span></li>`).join('')}
      </ul>
    </article>`).join('');

  const pickButtons = [...teamPicks.children];
  const profiles = [...teamSlides.children];
  let activePerson = 0;

  function selectPerson(index) {
    activePerson = (index + profiles.length) % profiles.length;
    profiles.forEach((profile, i) => { profile.hidden = i !== activePerson; });
    pickButtons.forEach((button, i) => button.setAttribute('aria-pressed', i === activePerson));
  }

  carousel.querySelector('.team-navigation').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    selectPerson(button.dataset.step ? activePerson + Number(button.dataset.step) : Number(button.dataset.index));
  });

  carousel.querySelector('.team-navigation').addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    selectPerson(activePerson + (event.key === 'ArrowRight' ? 1 : -1));
    pickButtons[activePerson].focus();
  });

  let touchStart = null;
  teamSlides.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && event.isPrimary) touchStart = { x: event.clientX, y: event.clientY };
  });
  teamSlides.addEventListener('pointercancel', () => { touchStart = null; });
  teamSlides.addEventListener('pointerup', event => {
    if (!touchStart || event.pointerType !== 'touch' || !event.isPrimary) return;
    const distance = event.clientX - touchStart.x;
    const vertical = Math.abs(event.clientY - touchStart.y);
    touchStart = null;
    if (Math.abs(distance) > 36 && Math.abs(distance) > vertical * 1.4) selectPerson(activePerson + (distance < 0 ? 1 : -1));
  });

  selectPerson(0);

  const fields = [...document.querySelector('#matrix-rows').rows].slice(1).map(row => [...row.querySelectorAll('select')]);
  let activeRun = null;
  let stepTimer;
  let lastRunRoles = '';
  let lives = lifeLamps.length;
  let finished = false;

  function updateRoleLabel(select) {
    const choice = select.closest('.role-choice');
    choice.dataset.role = select.value;
    choice.querySelector('.role-value').textContent = roleDetails.get(select.value).label;
  }

  function setRoles(matrix) {
    fields.forEach((row, task) => row.forEach((select, person) => {
      select.value = matrix[task + 1][person];
      updateRoleLabel(select);
    }));
  }

  function readRoles() {
    return [initialRoles[0], ...fields.map(row => row.map(select => select.value))];
  }

  function showFrame(event, restartAnimations = true) {
    scene.dataset.node = event.node;
    scene.dataset.effect = event.effect;
    nodes[event.node].dataset.effect = event.effect;
    sceneCaption.textContent = `${event.time} · ${event.label ?? event.title}`;
    if (restartAnimations) {
      sceneView.getAnimations({ subtree: true }).forEach(animation => {
        animation.cancel();
        animation.play();
      });
    }
  }

  function setRunning(running) {
    const locked = running || finished;
    fields.flat().forEach(select => { select.disabled = locked; });
    runButton.disabled = locked;
    resetButton.disabled = locked;
    skipAnimation.hidden = !running;
    skipAnimation.disabled = !running;
    runLabel.textContent = running ? copy.running : finished ? copy.finished : copy.retry;
  }

  function completeRun(run) {
    if (activeRun !== run || skipAnimation.disabled) return;
    clearTimeout(stepTimer);
    skipAnimation.disabled = true;
    const lastEvent = run.events.findLast(event => event.effect !== 'skipped');
    run.events.filter(event => event.effect === 'skipped').forEach(event => { nodes[event.node].dataset.effect = 'skipped'; });
    if (scene.dataset.effect !== lastEvent.effect || Number(scene.dataset.node) !== lastEvent.node) {
      showFrame(lastEvent, false);
    }
    sceneState.textContent = run.title;

    if (run.effect === 'success') {
      showResult(run);
      return;
    }

    lives -= 1;
    sceneCaption.textContent = copy.lostLife;
    lifeCount.textContent = format(copy.lifeCount, { lives, total: lifeLamps.length });
    const spentLamp = lifeLamps[lives];
    spentLamp.dataset.spent = '';
    const animations = spentLamp.getAnimations({ subtree: true });
    Promise.allSettled(animations.map(animation => animation.finished)).then(() => showResult(run));
  }

  function showResult(run) {
    activeRun = null;
    const won = run.effect === 'success';
    finished = won || lives === 0;
    setRunning(false);
    sceneCaption.textContent = run.description;
    ending.hidden = !finished;
    editMatrix.hidden = finished;
    if (finished) {
      results.dataset.ending = won ? 'won' : 'lost';
      endingTitle.textContent = won ? copy.wonTitle : copy.lostTitle;
      endingStory.textContent = won
        ? copy.wonStory
        : copy.lostStory;
      endingMedal.hidden = !won;
      if (won) {
        endingMedal.textContent = GameContent.award(achievement) ? format(copy.awardEarned, { days: achievement.days }) : copy.awardFailed;
      }
      sceneState.textContent = won ? copy.success : copy.lose;
    }
    results.dataset.outcome = run.effect;
    resultTitle.textContent = run.title;
    resultDescription.textContent = run.description;
    timeline.innerHTML = run.events.map(event => `
      <li data-effect="${event.effect}">
        <time datetime="${event.time}">${event.time}</time>
        <div><strong>${event.title}</strong><p>${event.detail}</p></div>
      </li>`).join('');
    notesTitle.textContent = run.issues.length ? copy.fixTitle : copy.goodTitle;
    const advice = run.issues.length ? run.issues : copy.successAdvice;
    notes.innerHTML = advice.map(issue => `
      <li><small>${issue.task}</small><strong>${issue.title}</strong><p>${issue.fix}</p></li>`).join('');
    matrixStatus.textContent = '';
    resultStale.hidden = true;
    results.hidden = false;
    const focusTarget = finished ? endingTitle : resultTitle;
    focusTarget.focus({ preventScroll: true });
    focusTarget.scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'nearest' });
  }

  function playNext(run, index) {
    const event = run.events[index];
    showFrame(event);
    const next = run.events[index + 1];
    const last = !next || next.effect === 'skipped';
    const duration = last ? 1050 : event.effect === 'pass' ? 490 : 880;
    stepTimer = setTimeout(() => {
      if (last) completeRun(run);
      else playNext(run, index + 1);
    }, duration);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (activeRun || finished) return;
    const matrix = readRoles();
    lastRunRoles = matrix.flat().join(',');
    const run = simulateRelease(matrix);
    activeRun = run;
    setRunning(true);
    delete scene.dataset.instant;
    results.hidden = true;
    nodes.forEach(node => { delete node.dataset.effect; });
    if (reducedMotion.matches) {
      run.events.forEach(frame => showFrame(frame, false));
      completeRun(run);
      return;
    }

    matrixStatus.textContent = copy.launched;
    sceneState.textContent = copy.running;
    scene.scrollIntoView({ behavior: 'instant', block: 'center' });
    skipAnimation.focus({ preventScroll: true });
    playNext(run, 0);
  });

  form.addEventListener('change', event => {
    updateRoleLabel(event.target);
    const changed = !results.hidden && readRoles().flat().join(',') !== lastRunRoles;
    resultStale.hidden = !changed;
    if (!results.hidden) sceneState.textContent = changed ? copy.previousRun : resultTitle.textContent;
    matrixStatus.textContent = changed ? copy.changed : '';
  });

  function restoreMatrix() {
    setRunning(false);
    setRoles(initialRoles);
    runLabel.textContent = copy.run;
    scene.dataset.effect = 'idle';
    delete scene.dataset.instant;
    delete scene.dataset.node;
    nodes.forEach(node => { delete node.dataset.effect; });
    sceneState.textContent = copy.idle;
    sceneCaption.textContent = idleCaption;
    resultStale.hidden = true;
    delete results.dataset.ending;
    results.hidden = true;
  }

  form.addEventListener('reset', event => {
    event.preventDefault();
    if (activeRun || finished) return;
    restoreMatrix();
    matrixStatus.textContent = copy.matrixReset;
  });

  skipAnimation.addEventListener('click', () => {
    if (!activeRun || skipAnimation.disabled) return;
    scene.dataset.instant = '';
    activeRun.events.forEach(event => showFrame(event, false));
    completeRun(activeRun);
  });

  reducedMotion.addEventListener('change', event => {
    if (event.matches && activeRun) skipAnimation.click();
  });

  function focusMatrix() {
    const matrix = document.querySelector('#matrix');
    matrix.focus({ preventScroll: true });
    matrix.scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'start' });
  }

  editMatrix.addEventListener('click', focusMatrix);

  document.querySelector('#restart-game').addEventListener('click', () => {
    if (!finished) return;
    finished = false;
    lives = lifeLamps.length;
    lifeLamps.forEach(lamp => { delete lamp.dataset.spent; });
    lifeCount.textContent = format(copy.lifeCount, { lives, total: lifeLamps.length });
    selectPerson(0);
    restoreMatrix();
    matrixStatus.textContent = copy.newRun;
    focusMatrix();
  });

  setRoles(initialRoles);
  runButton.disabled = false;
  GameContent.ready();
})().catch(GameContent.showError);
