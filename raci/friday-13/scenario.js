'use strict';

function createReleaseScenario({ team, tasks, initialRoles, roles, messages }, format) {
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
        add('stall', messages.noWorker, messages.noWorkerDetail, task.executorTip);
      } else if (!executors.some(person => person.id === task.executor)) {
        const title = task.accessTitle;
        const detail = task.accessDetail;
        add('access', title, detail, task.executorTip);
      }

      if (!owners.length) {
        add('stall', messages.noOwner, messages.noOwnerDetail, task.ownerTip);
      } else if (owners.length > 1) {
        add('conflict', messages.multipleOwners, format(messages.multipleOwnersDetail, { owners: owners.map(person => person.name).join(messages.namesSeparator) }), task.ownerTip);
      } else if (!task.owners.includes(owners[0].id)) {
        add('access', messages.wrongOwner, format(messages.wrongOwnerDetail, { name: owners[0].name, authority: task.authority }), task.ownerTip);
      }

      if (index === 1 && assigned('masha') !== 'C' && !assigned('masha').includes('R')) {
        const detail = assigned('masha') === 'I'
          ? messages.qaInformed
          : messages.qaMissing;
        add('risk', messages.qaWarning, detail, messages.qaFix, false);
      }

      if (index === 2 && !assigned('lena')) {
        add('handoff', messages.supportWarning, messages.supportDetail, messages.supportFix, false);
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
        events.push({ ...event, effect: 'skipped', detail: messages.skipped });
      } else if (blocker) {
        events.push({ ...event, effect: blocker.effect, label: blocker.title, detail: `${blocker.detail} ${task.blocked}` });
        if (index < 3) stopped = { task, blocker };
        else missedHandoff = true;
      } else {
        const done = index === 2 && missedRisk ? messages.retriesEnabled : task.done;
        const detail = warning ? [
          warning.detail,
          warning.effect === 'risk' ? messages.normalSettings : done,
        ].join(' ') : done;
        events.push({ ...event, effect: warning?.effect ?? 'pass', label: warning?.title, detail });
        if (warning?.effect === 'risk') missedRisk = true;
        if (warning?.effect === 'handoff') missedNotice = true;
      }
    });

    const issues = issuesByTask.flat();
    if (stopped) {
      const description = format(messages.stoppedDescription, { task: stopped.task.title, detail: stopped.blocker.detail, consequence: stopped.task.blocked });
      return { effect: 'stopped', title: messages.stopped, description, events, issues };
    }

    if (missedRisk) {
      const description = messages.rollbackDescription;
      events.push({ time: '23:07', title: messages.rollbackEvent, node: 2, effect: 'rollback', detail: description });
      return { effect: 'rollback', title: messages.rollback, description, events, issues };
    }

    if (missedNotice || missedHandoff) {
      const consequences = [];
      if (missedNotice) consequences.push(messages.noticeLate);
      if (missedHandoff) consequences.push(messages.handoffMissing);
      const description = [messages.versionRunning, ...consequences].join(' ');
      events.push({ time: '23:07', title: messages.handoffEvent, node: 3, effect: 'handoff', detail: description });
      return { effect: 'handoff', title: messages.handoff, description, events, issues };
    }

    const description = messages.successDescription;
    events.push({ time: '23:07', title: messages.successEvent, node: 3, effect: 'success', detail: description });
    return { effect: 'success', title: messages.success, description, events, issues };
  }
  return { team, tasks, initialRoles, roles, simulateRelease };
}

if (typeof module === 'object') {
  module.exports = createReleaseScenario(require('./content/scenario.json'), require('../../game-content.js').format);
}
