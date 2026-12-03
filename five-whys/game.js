'use strict';

const storageKey = 'business-games:five-whys:v1';
const ownCase = { title: '', problem: '', clues: [] };
const byId = id => document.getElementById(id);
const stages = ['problem', 'causes', 'plan', 'report'];
const planFields = { action: 1500, owner: 120, due: 10, check: 1500 };
const stepButtons = [...document.querySelectorAll('[data-step]')];
const modeButtons = [...document.querySelectorAll('.case-modes button')];
const caseList = byId('case-list');
const causeList = byId('cause-list');
const maxCauses = 20;
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' });
let cases;
let draft;
let achievement;

function text(value, limit) {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

function blankCause() {
  return { cause: '', status: 'hypothesis', evidence: '' };
}

function restoreSession(source, saved = {}) {
  const causes = Array.isArray(saved.causes) ? saved.causes.slice(0, maxCauses) : [];
  const plan = Object.fromEntries(Object.entries(planFields).map(([field, limit]) => [field, text(saved.plan?.[field], limit)]));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(plan.due) || Number.isNaN(Date.parse(plan.due))) plan.due = '';
  return {
    title: text(saved.title ?? source.title, 120),
    problem: text(saved.problem ?? source.problem, 1800),
    causes: causes.length ? causes.map(item => ({
      cause: text(item?.cause, 1200),
      status: item?.status === 'confirmed' ? 'confirmed' : 'hypothesis',
      evidence: text(item?.evidence, 1200),
    })) : [blankCause()],
    plan,
    stage: Number.isInteger(saved.stage) && stages[saved.stage] ? saved.stage : 0,
    clues: Number.isInteger(saved.clues) ? Math.min(Math.max(0, saved.clues), source.clues.length) : 0,
    finishedAt: Number.isFinite(saved.finishedAt) && Number.isFinite(new Date(saved.finishedAt).getTime()) ? saved.finishedAt : null,
  };
}

function unavailableStorage() {
  byId('storage-note').textContent = 'Браузер блокирует сохранение черновика. Скачайте протокол перед закрытием страницы.';
}

function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(storageKey));
  } catch (error) {
    if (!(error instanceof SyntaxError)) unavailableStorage();
    return null;
  }
}

function hasProgress(current, source) {
  return current.title !== source.title || current.problem !== source.problem
    || current.causes.length > 1 || current.causes[0].cause || current.causes[0].evidence
    || current.causes[0].status !== 'hypothesis' || current.clues || Object.values(current.plan).some(Boolean);
}

function storedOwnIds(saved) {
  if (Array.isArray(saved?.ownIds)) {
    return saved.ownIds.filter(id => typeof id === 'string' && /^own(?:-\d+(?:-\d+){3})?$/.test(id));
  }
  // The earlier format stored the only personal draft under "own".
  const legacy = saved?.sessions?.own;
  if (legacy && (saved.active === 'own' || hasProgress(restoreSession(ownCase, legacy), ownCase))) return ['own'];
  return [];
}

function sourceCase(id = activeCaseId()) {
  return cases.find(source => source.id === id) ?? ownCase;
}

function loadDraft() {
  const saved = readDraft();
  const ownIds = [...new Set(storedOwnIds(saved))];
  const training = saved?.selected?.training ?? saved?.active;
  return {
    mode: saved?.mode === 'training' || cases.some(source => source.id === saved?.active) ? 'training' : 'mine',
    selected: {
      mine: ownIds.includes(saved?.selected?.mine) ? saved.selected.mine : ownIds[0] ?? null,
      training: cases.some(source => source.id === training) ? training : cases[0].id,
    },
    ownIds,
    sessions: Object.fromEntries([...ownIds, ...cases.map(source => source.id)].map(id => [
      id, restoreSession(sourceCase(id), saved?.sessions?.[id] ?? undefined),
    ])),
  };
}

function saveDraft(changedId = activeCaseId()) {
  try {
    const saved = readDraft();
    draft.ownIds = [...new Set([...draft.ownIds, ...storedOwnIds(saved)])];
    for (const id of [...draft.ownIds, ...cases.map(source => source.id)]) {
      // Saving the current draft must keep edits to other drafts made in another tab.
      if (id !== changedId && (saved?.sessions?.[id] || !draft.sessions[id])) {
        draft.sessions[id] = restoreSession(sourceCase(id), saved?.sessions?.[id] ?? undefined);
      }
    }
    localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    unavailableStorage();
  }
}

function activeCaseId() {
  return draft.selected[draft.mode];
}

function session() {
  return draft.sessions[activeCaseId()];
}

function maxStep(current) {
  if (!current.title.trim() || !current.problem.trim()) return 0;
  if (current.causes.some(item => !item.cause.trim())) return 1;
  if (!current.plan.action.trim() || !current.plan.check.trim() || current.finishedAt === null) return 2;
  return 3;
}

function refreshNavigation(current) {
  const available = maxStep(current);
  for (const [index, button] of stepButtons.entries()) {
    button.disabled = index > available;
    if (current.stage === index) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  byId('reset-session').hidden = !hasProgress(current, sourceCase());
}

function markEdited() {
  const current = session();
  current.finishedAt = null;
  refreshNavigation(current);
  if (draft.mode === 'mine') {
    const button = caseList.querySelector('[aria-pressed="true"]');
    if (button) labelCase(button, activeCaseId());
  }
  saveDraft();
}

function changeStage(stage) {
  const current = session();
  current.stage = Math.min(stage, maxStep(current));
  saveDraft();
  render(true);
}

function awardProtocol(restoring = false) {
  try {
    const expiresAt = localStorage.getItem(achievement.key);
    if (Number(expiresAt) > Date.now() || (restoring && expiresAt !== null)) return;
    GameContent.award(achievement);
  } catch {
    unavailableStorage();
  }
}

function labelCase(button, id) {
  const current = draft.sessions[id];
  const source = sourceCase(id);
  button.querySelector('.case-name').textContent = source.title || current.title.trim() || 'Без названия';
  button.querySelector('.case-meta').textContent = source.category || (maxStep(current) === 3 ? 'Протокол готов' : 'Черновик');
}

function renderCases() {
  const mine = draft.mode === 'mine';
  const ids = mine ? draft.ownIds : cases.map(source => source.id);
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === draft.mode));
  byId('new-case').hidden = !mine || !ids.length;
  caseList.hidden = !ids.length;
  caseList.dataset.mode = draft.mode;
  caseList.replaceChildren(...ids.map(id => {
    const option = byId('case-template').content.cloneNode(true);
    const button = option.querySelector('button');
    button.dataset.case = id;
    button.setAttribute('aria-pressed', String(id === activeCaseId()));
    labelCase(button, id);
    return option;
  }));
}

function showSelection(focusHeading = false) {
  byId('clues').open = false;
  byId('example').open = false;
  saveDraft(null);
  render(focusHeading);
}

function renderClues(current) {
  const { clues } = sourceCase();
  byId('clues').hidden = clues.length === 0;
  byId('clue-count').textContent = `${current.clues} из ${clues.length}`;
  replaceList(byId('clue-list'), clues.slice(0, current.clues));
  byId('reveal-clue').hidden = current.clues >= clues.length;
}

function updateCauseContexts(current) {
  for (const [index, row] of [...causeList.children].entries()) {
    const previous = index === 0 ? current.problem : current.causes[index - 1].cause;
    row.querySelector('.cause-context').textContent = previous.trim() || 'Сначала заполните предыдущий ответ.';
  }
}

function renderCauses(current) {
  causeList.replaceChildren();
  for (const [index, cause] of current.causes.entries()) {
    const item = byId('cause-template').content.cloneNode(true);
    item.querySelector('li').dataset.index = index;
    item.querySelector('legend').textContent = `${index + 1}. Почему?`;
    for (const field of item.querySelectorAll('[data-cause-field]')) field.value = cause[field.dataset.causeField];
    causeList.append(item);
  }
  updateCauseContexts(current);
  byId('add-cause').disabled = current.causes.length >= maxCauses;
  byId('remove-cause').hidden = current.causes.length === 1;
}

function setProblem(current) {
  byId('case-title').value = current.title;
  byId('problem').value = current.problem;
  for (const field of byId('problem-form').querySelectorAll('input, textarea')) field.setCustomValidity('');
}

function conclusion(current) {
  const confirmed = current.causes.every(item => item.status === 'confirmed');
  return {
    label: confirmed ? 'Подтверждённая причина' : 'Рабочая гипотеза',
    cause: current.causes.at(-1).cause.trim(),
  };
}

function setPlan(current) {
  const root = conclusion(current);
  byId('plan-root-label').textContent = root.label;
  byId('plan-root').textContent = root.cause;
  for (const field of Object.keys(planFields)) {
    byId(field).value = current.plan[field];
    byId(field).setCustomValidity('');
  }
}

function replaceList(list, entries) {
  list.replaceChildren(...entries.map(entry => {
    const item = document.createElement('li');
    item.textContent = entry;
    return item;
  }));
}

function reportData(current) {
  return {
    title: current.title.trim(),
    date: dateFormat.format(current.finishedAt),
    problem: current.problem.trim(),
    causes: current.causes.map(item => ({
      cause: item.cause.trim(),
      status: item.status === 'confirmed' ? 'Подтверждена' : 'Гипотеза',
      evidence: item.evidence.trim(),
    })),
    root: conclusion(current),
    plan: {
      action: current.plan.action.trim(),
      owner: current.plan.owner.trim() || 'Не назначен',
      due: current.plan.due ? dateFormat.format(new Date(`${current.plan.due}T00:00:00`)) : 'Не указан',
      check: current.plan.check.trim(),
    },
  };
}

function renderReport(current) {
  const report = reportData(current);
  for (const key of ['title', 'date', 'problem']) byId(`report-${key}`).textContent = report[key];
  for (const [key, value] of Object.entries(report.plan)) byId(`report-${key}`).textContent = value;
  byId('report-root-label').textContent = report.root.label;
  byId('report-root').textContent = report.root.cause;
  const list = byId('report-causes');
  replaceList(list, report.causes.map(item => item.cause));
  for (const [index, item] of report.causes.entries()) {
    const evidence = document.createElement('small');
    evidence.textContent = item.evidence ? `${item.status} · ${item.evidence}` : item.status;
    list.children[index].append(evidence);
  }
  const { example } = sourceCase();
  byId('example').hidden = !example;
  if (example) {
    replaceList(byId('example-causes'), example.causes);
    byId('example-action').textContent = example.action;
  }
}

function downloadReport() {
  const report = reportData(session());
  const causes = report.causes.map((item, index) => {
    const evidence = item.evidence ? `\n   Подтверждение или проверка: ${item.evidence}` : '';
    return `${index + 1}. ${item.cause}\n   Статус: ${item.status}${evidence}`;
  });
  const contents = [
    'Протокол разбора «5 почему»', report.title, report.date, '',
    'Проблема', report.problem, '', 'Цепочка причин', ...causes, '',
    report.root.label, report.root.cause, '', 'План действий',
    `Действие: ${report.plan.action}`,
    `Ответственный: ${report.plan.owner}`,
    `Срок: ${report.plan.due}`,
    `Проверка результата: ${report.plan.check}`,
  ].join('\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', contents], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'protokol-5-pochemu.txt';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render(focusHeading = false) {
  renderCases();
  const current = session();
  byId('empty-desk').hidden = Boolean(current);
  byId('case-desk').hidden = !current;
  if (!current) return;

  current.stage = Math.min(current.stage, maxStep(current));
  refreshNavigation(current);
  const stage = stages[current.stage];
  for (const name of stages) byId(`${name}-stage`).hidden = name !== stage;
  if (stage === 'problem') setProblem(current);
  if (stage === 'causes') {
    renderClues(current);
    renderCauses(current);
  }
  if (stage === 'plan') setPlan(current);
  if (stage === 'report') renderReport(current);
  if (focusHeading) byId(`${stage}-heading`).focus();
}

function validate(form) {
  // Native required fields accept spaces as a value.
  for (const field of form.querySelectorAll('input[required], textarea[required]')) {
    field.setCustomValidity(field.value.trim() ? '' : 'Заполните это поле.');
  }
  return form.reportValidity();
}

function bindForm(form, currentFields, next, finish = false) {
  form.addEventListener('input', event => {
    const field = event.target;
    if (!field.name) return;
    field.setCustomValidity('');
    currentFields()[field.name] = field.value;
    markEdited();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validate(form)) return;
    if (finish) {
      const current = session();
      current.finishedAt = Date.now();
      if (maxStep(current) === 3) awardProtocol();
    }
    changeStage(next);
  });
}

function bindControls() {
  const causeForm = byId('causes-form');
  bindForm(byId('problem-form'), session, 1);
  bindForm(byId('plan-form'), () => session().plan, 3, true);

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      if (draft.mode === button.dataset.mode) return;
      draft.mode = button.dataset.mode;
      showSelection();
    });
  }
  for (const button of document.querySelectorAll('[data-new-case]')) {
    button.addEventListener('click', () => {
      const id = 'own-' + Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      draft.ownIds.unshift(id);
      draft.sessions[id] = restoreSession(ownCase);
      draft.selected.mine = id;
      saveDraft(id);
      render();
      byId('case-title').focus();
    });
  }
  caseList.addEventListener('click', event => {
    const button = event.target.closest('[data-case]');
    if (!button) return;
    if (button.dataset.case === activeCaseId()) {
      byId(`${stages[session().stage]}-heading`).focus();
      return;
    }
    draft.selected[draft.mode] = button.dataset.case;
    showSelection(true);
  });
  byId('reset-session').addEventListener('click', () => {
    if (!window.confirm('Очистить черновик этого разбора?')) return;
    draft.sessions[activeCaseId()] = restoreSession(sourceCase());
    byId('clues').open = false;
    byId('example').open = false;
    changeStage(0);
  });
  for (const button of document.querySelectorAll('[data-step], [data-back]')) {
    button.addEventListener('click', () => changeStage(Number(button.dataset.step ?? button.dataset.back)));
  }

  causeList.addEventListener('input', event => {
    const field = event.target;
    const key = field.dataset.causeField;
    if (!key) return;
    const row = field.closest('[data-index]');
    session().causes[Number(row.dataset.index)][key] = field.value;
    field.setCustomValidity('');
    if (key === 'cause') updateCauseContexts(session());
    markEdited();
  });
  byId('add-cause').addEventListener('click', () => {
    if (session().causes.length >= maxCauses || !validate(causeForm)) return;
    session().causes.push(blankCause());
    markEdited();
    renderCauses(session());
    causeList.lastElementChild.querySelector('textarea').focus();
  });
  byId('remove-cause').addEventListener('click', () => {
    const current = session();
    const last = current.causes.at(-1);
    if (current.causes.length < 2) return;
    if ((last.cause.trim() || last.evidence.trim()) && !window.confirm('Удалить последний ответ вместе с его подтверждением?')) return;
    current.causes.pop();
    markEdited();
    renderCauses(current);
    causeList.lastElementChild.querySelector('textarea').focus();
  });
  causeForm.addEventListener('submit', event => {
    event.preventDefault();
    if (validate(causeForm)) changeStage(2);
  });
  byId('reveal-clue').addEventListener('click', () => {
    session().clues += 1;
    saveDraft();
    renderClues(session());
    if (byId('reveal-clue').hidden) byId('clues').querySelector('summary').focus();
  });
  byId('download').addEventListener('click', downloadReport);
  byId('print').addEventListener('click', () => window.print());
}

async function start() {
  const [trainingCases, reward] = await GameContent.load('./content/cases.json', './content/achievement.json');
  cases = trainingCases;
  achievement = reward;
  draft = loadDraft();
  if (Object.values(draft.sessions).some(current => maxStep(current) === 3)) awardProtocol(true);
  bindControls();
  render();
  byId('app').hidden = false;
}

start().catch(GameContent.showError);
