window.GameHistory = (() => {
  const prefix = 'business-games:play:v1:';

  function read() {
    const totals = new Map();
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        const [id] = key.slice(prefix.length).split(':');
        let record;
        try { record = JSON.parse(localStorage.getItem(key)); } catch { continue; }
        if (!Number.isFinite(record?.elapsed) || record.elapsed < 0 || !Number.isFinite(record.lastPlayed)) continue;
        const current = totals.get(id) ?? { elapsed: 0, lastPlayed: 0 };
        current.elapsed += record.elapsed;
        current.lastPlayed = Math.max(current.lastPlayed, record.lastPlayed);
        totals.set(id, current);
      }
    } catch {
      return null;
    }
    return totals;
  }

  const gameId = document.body.dataset.gameId;
  const playArea = document.querySelector('[data-play-area]');
  if (gameId && playArea) {
    const saveEvery = 5000;
    const idleLimit = 3 * 60 * 1000;
    // Each page has its own record so one tab cannot overwrite another tab's time.
    const session = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const key = `${prefix}${gameId}:${session}`;
    let elapsed = 0;
    let lastTick = null;
    let idleAt = 0;
    let started = false;
    let canSave = true;

    function save() {
      if (!canSave) return;
      try {
        localStorage.setItem(key, JSON.stringify({ elapsed, lastPlayed: Date.now() }));
      } catch {
        canSave = false;
      }
    }

    function flush(now) {
      if (lastTick === null) return;
      const end = Math.min(now, idleAt);
      const delta = Math.max(0, Math.round(end - lastTick));
      lastTick = now < idleAt ? now : null;
      if (!delta) return;
      elapsed += delta;
      save();
    }

    function activity() {
      if (document.hidden || !document.hasFocus()) return;
      const now = performance.now();
      if (now >= idleAt) flush(now);
      idleAt = now + idleLimit;
      lastTick ??= now;
    }

    function pause() {
      flush(performance.now());
      lastTick = null;
    }

    function start() {
      if (!started) {
        started = true;
        save();
      }
      activity();
    }

    playArea.addEventListener('click', event => {
      if (event.target.closest('a[href^="#"], button, select, input, textarea, summary')) start();
    });
    playArea.addEventListener('change', start);
    for (const type of ['pointerdown', 'keydown', 'scroll']) {
      window.addEventListener(type, () => { if (started) activity(); }, { passive: true });
    }
    window.addEventListener('blur', pause);
    window.addEventListener('pagehide', pause);
    window.addEventListener('focus', () => { if (started) activity(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
      else if (started) activity();
    });
    window.setInterval(() => {
      if (document.hidden || !document.hasFocus()) pause();
      else flush(performance.now());
    }, saveEvery);
  }

  return { read, prefix };
})();
