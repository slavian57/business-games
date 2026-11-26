'use strict';

const awardReleaseMedal = (() => {
  const group = document.querySelector('.medals');
  const panel = document.querySelector('#medal-info');
  const preview = document.querySelector('#medal-preview');
  const title = document.querySelector('#medal-title');
  const description = document.querySelector('#medal-description');
  const time = document.querySelector('#medal-expiry');
  const lifetime = 30 * 24 * 60 * 60 * 1000;
  const maxDelay = 2_147_483_647;
  const release = {
    key: 'portfolio.games.raci.friday-13.champion.expiresAt',
    button: group.querySelector('[data-medal="release"]'),
    description: 'Ночная смена провела релиз без сбоев.',
  };
  const medals = [release, {
    key: 'portfolio.games.smart.champion.expiresAt',
    button: group.querySelector('[data-medal="smart"]'),
    description: 'Не менее 90% за одну партию в «Редакторе целей».',
  }];
  let active = null;
  let pinned = false;
  let expiryTimer;
  let unsavedReleaseExpiry = 0;

  function storedExpiry(key) {
    try {
      const value = Number(localStorage.getItem(key));
      return Number.isFinite(new Date(value).getTime()) ? value : 0;
    } catch {
      return 0;
    }
  }

  function showDetails(medal, pin = false) {
    active?.button.setAttribute('aria-expanded', 'false');
    active = medal;
    pinned = pin;
    panel.hidden = !active;
    if (!active) return;
    active.button.setAttribute('aria-expanded', 'true');
    preview.src = active.button.querySelector('img').src;
    title.textContent = active.button.getAttribute('aria-label');
    description.textContent = active.description;
    const expires = new Date(active.expiresAt);
    time.dateTime = expires.toISOString();
    time.textContent = expires.toLocaleDateString('ru-RU', { dateStyle: 'long' });
  }

  function refreshMedals() {
    clearTimeout(expiryTimer);
    const now = Date.now();
    let nextExpiry = Infinity;
    for (const medal of medals) {
      medal.expiresAt = storedExpiry(medal.key);
      if (medal === release) medal.expiresAt = Math.max(medal.expiresAt, unsavedReleaseExpiry);
      medal.button.hidden = medal.expiresAt <= now;
      if (medal.button.hidden) {
        if (active === medal) showDetails(null);
      } else {
        nextExpiry = Math.min(nextExpiry, medal.expiresAt);
        if (active === medal) showDetails(medal, pinned);
      }
    }
    group.hidden = !Number.isFinite(nextExpiry);
    if (!group.hidden) expiryTimer = setTimeout(refreshMedals, Math.min(nextExpiry - now, maxDelay));
  }

  for (const medal of medals) {
    medal.button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && (active !== medal || !pinned)) showDetails(medal);
    });
    medal.button.addEventListener('click', () => {
      if (active === medal && pinned) showDetails(null);
      else showDetails(medal, true);
    });
  }
  group.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !pinned) showDetails(null);
  });
  group.addEventListener('focusout', event => {
    if (!group.contains(event.relatedTarget)) showDetails(null);
  });
  document.addEventListener('pointerdown', event => {
    if (active && !group.contains(event.target)) showDetails(null);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active) showDetails(null);
  });
  window.addEventListener('storage', event => {
    if (event.key === null || medals.some(medal => medal.key === event.key)) refreshMedals();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshMedals();
  });

  refreshMedals();
  return () => {
    const expiresAt = Date.now() + lifetime;
    try {
      localStorage.setItem(release.key, String(expiresAt));
      unsavedReleaseExpiry = 0;
    } catch {
      unsavedReleaseExpiry = expiresAt;
    }
    refreshMedals();
  };
})();
