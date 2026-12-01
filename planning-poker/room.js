'use strict';

const PokerRoom = (() => {
  const minPlayers = 3;
  const maxPlayers = 10;
  const classic = ['0', '½', '1', '2', '3', '5', '8', '13', '20', '40', '100', '?', '∞', '☕'];
  const hostId = 'host';
  const trim = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

  function parseDeck(text) {
    const cards = text.split(/[,;\n]+/).map(value => value.trim()).filter(Boolean);
    const normalized = cards.map(card => card.toLocaleLowerCase());
    if (cards.length < 2 || cards.length > 16 || cards.some(card => Array.from(card).length > 8) ||
      new Set(normalized).size !== cards.length) return null;
    return cards;
  }

  function canStart(room) {
    return room.phase === 'lobby' && room.players.length >= minPlayers &&
      room.players.every(player => player.online && player.ready && player.animal !== null);
  }

  function newPlayer(id, name) {
    return { id, name, online: true, ready: id === hostId, animal: null };
  }

  function create(id, name) {
    return {
      id, phase: 'lobby', round: 0, topic: '', deck: [...classic],
      players: [newPlayer(hostId, name)], commitments: new Map(), results: new Map(),
      analysis: { method: 'mean', trim: false },
    };
  }

  function newRound(room, topic) {
    room.round += 1;
    room.phase = 'voting';
    room.topic = trim(topic, 100);
    room.commitments.clear();
    room.results.clear();
  }

  function snapshot(room) {
    return {
      id: room.id, phase: room.phase, round: room.round, topic: room.topic,
      deck: room.deck, analysis: room.analysis,
      players: room.players.map(({ resumeKey, ...player }) => ({
        ...player,
        voted: room.commitments.has(player.id),
        value: room.phase === 'revealed' ? room.results.get(player.id) ?? null : null,
      })),
    };
  }

  function score(card) {
    if (card === '½') return .5;
    if (typeof card !== 'string') return null;
    if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(card)) return Number(card);
    const fraction = /^(\d+)\/(\d+)$/.exec(card);
    return fraction && Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  }

  function cardTone(card) {
    const value = score(card);
    if (value !== null) {
      if (value <= 3) return 'low';
      return value <= 13 ? 'medium' : 'high';
    }
    return ['?', '∞', '☕'].includes(card) ? 'special' : 'neutral';
  }

  function difficultyTier(estimate) {
    if (!Number.isFinite(estimate)) return -1;
    const thresholds = [0, 3, 8, 20, 40];
    const tier = thresholds.findIndex(limit => estimate <= limit);
    return tier === -1 ? thresholds.length : tier;
  }

  function deckCardsAround(mean, deck) {
    if (!Number.isFinite(mean)) return [];
    const byValue = new Map();
    for (const label of deck) {
      const value = score(label);
      if (Number.isFinite(value) && !byValue.has(value)) byValue.set(value, { label, value });
    }
    const cards = [...byValue.values()].sort((left, right) => left.value - right.value);
    if (!cards.length) return [];
    const exact = cards.find(({ value }) =>
      Math.abs(value - mean) <= 4 * Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(mean)));
    if (exact) return [exact];
    const upper = cards.findIndex(card => card.value > mean);
    if (upper === -1) return [cards.at(-1)];
    return cards.slice(Math.max(0, upper - 1), upper + 1);
  }

  function summarize(votes, trimOutliers = false) {
    const counts = new Map();
    let opened = 0;
    const scores = [];
    for (const card of votes) {
      counts.set(card, (counts.get(card) || 0) + 1);
      if (card !== null) opened += 1;
      const value = score(card);
      if (value !== null) scores.push(value);
    }
    scores.sort((a, b) => a - b);
    const trimmed = trimOutliers && scores.length >= 3;
    const sample = trimmed ? scores.slice(1, -1) : scores;
    const middle = Math.floor(sample.length / 2);
    const popular = [...counts].filter(([card]) => card !== null);
    const highestCount = Math.max(0, ...popular.map(([, count]) => count));
    return {
      counts, opened, numeric: scores.length, used: sample.length,
      removed: trimmed ? [scores[0], scores.at(-1)] : [],
      mean: sample.length ? sample.reduce((sum, value) => sum + value, 0) / sample.length : null,
      median: sample.length ? (sample[middle] + sample[Math.floor((sample.length - 1) / 2)]) / 2 : null,
      range: sample.length ? [sample[0], sample.at(-1)] : [],
      popular: popular.filter(([, count]) => count === highestCount).map(([card]) => card),
      highestCount,
    };
  }

  async function seal(roomId, round, playerId, value, nonce) {
    const input = new TextEncoder().encode(JSON.stringify([roomId, round, playerId, value, nonce]));
    const digest = await crypto.subtle.digest('SHA-256', input);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  return { minPlayers, maxPlayers, classic, hostId, trim, parseDeck, canStart, newPlayer, create, newRound, snapshot,
    cardTone, difficultyTier, deckCardsAround, summarize, seal };
})();

if (typeof module === 'object') module.exports = PokerRoom;
