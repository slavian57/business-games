'use strict';

(async function startPoker() {
  const $ = id => document.getElementById(id);
  const [copy] = await GameContent.load('./content/copy.json');
  GameContent.applyPage(copy.page);
  const ui = { ...copy.page, ...copy.ui };
  const { hostId, classic, maxPlayers, trim, seal, canStart } = PokerRoom;
  const options = { prefix: 'PP1.', protocol: 'planning-poker', answerTimeout: 600000 };
  const localTransport = createLastSignalTransport(copy.transport, options);
  const internetTransport = createLastSignalTransport(copy.transport, {
    ...options, iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], allowPartialGathering: true,
  });
  const { ticket, decode, localAddress } = localTransport;
  const links = new Map();
  const lastReactionAt = new Map();
  const view = createPokerView($, ui, copy.reactions, copy.animals, { invite, remove, vote, chooseAnimal });
  const supported = typeof RTCPeerConnection === 'function' && Boolean(globalThis.crypto?.subtle);
  const nameKey = 'planning-poker.name';
  let room;
  let state;
  let self;
  let pending;
  let guest;
  let lost = '';
  let custom = false;
  let selected = '';
  let voteRequest = 0;
  let revealTimer;
  let secrets = new Map();
  let selectedHash = '';
  let identity;
  let stopListening;
  let retryTimer;
  let retryDelay = 1000;
  let unansweredPings = 0;

  const errorMessage = (error, fallback) => Object.values(copy.transport).includes(error?.message) ? error.message : fallback;
  const isTicket = value => typeof value === 'string' && /^[0-9a-f]{24}$/.test(value);
  const parseOnlineInvite = code => /^PP2\.([0-9a-f]{24})\.([0-9a-f]{24})\.([0-9a-f]{48})$/.exec(code);
  const entryStatus = value => { $('entry-status').textContent = value; };
  const roomStatus = value => { $('room-status').textContent = value; };
  const currentTransport = () => $('lan').checked ? localTransport : internetTransport;
  const entryPanel = $('network').parentElement;

  function render() {
    $('invitation').hidden = !pending?.code;
    $('accept-form').hidden = Boolean(pending?.online);
    $('manual-invite').hidden = !pending?.online;
    $('invite-help').textContent = pending?.online ? ui.inviteOnlineHelp : ui.inviteHelp;
    $('accept').disabled = Boolean(pending?.accepting);
    view.render(state, { self, host: Boolean(room), busy: Boolean(pending), custom, selected, issue: lost,
      reconnecting: Boolean(lost && identity && PokerRecovery.supported) });
  }

  function sync() {
    state = PokerRoom.snapshot(room);
    persist();
    for (const link of links.values()) link.send({ type: 'state', state });
    render();
  }

  function persist() {
    if (!state || (!room && !identity)) return;
    const selection = { value: selected, hash: selectedHash, secrets: [...secrets] };
    const network = { lan: $('lan').checked, address: $('address').value };
    PokerRecovery.save(room ? {
      role: 'host', network, selection, custom,
      draft: { cards: $('cards-input').value, first: $('first-task').value, next: $('next-task').value },
      invitation: pending?.online ? pending : null,
      room: { ...room, commitments: [...room.commitments], results: [...room.results] },
    } : { role: 'guest', network, identity, selection, state });
  }

  function enterRoom() {
    $('entry').hidden = true;
    $('room').hidden = false;
    if (room) {
      $('lan').disabled = true;
      $('network').open = false;
      $('room-network').append($('network'));
      $('room-network').hidden = false;
    }
    entryStatus('');
    roomStatus('');
    $('animal-status').textContent = '';
    render();
    $('room-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function inputName() {
    const name = trim($('name').value, 28);
    if (!name) {
      entryStatus(ui.nameRequired);
      $('name').focus();
    } else rememberName(name);
    return name;
  }

  function rememberName(name) {
    $('name').value = name;
    try { localStorage.setItem(nameKey, name); } catch { /* The current room can still use the name. */ }
  }

  function clearSelection() {
    voteRequest += 1;
    selected = '';
    selectedHash = '';
    secrets = new Map();
  }

  function reset(joining = false) {
    $('lan').disabled = false;
    clearTimeout(revealTimer);
    clearTimeout(retryTimer);
    retryDelay = 1000;
    stopListening?.();
    stopListening = identity = undefined;
    PokerRecovery.save(null);
    for (const link of links.values()) link.stop();
    links.clear();
    lastReactionAt.clear();
    if (pending) stopInvite(pending);
    dropGuest();
    room = state = self = undefined;
    lost = '';
    custom = false;
    clearSelection();
    $('entry').hidden = false;
    $('room').hidden = true;
    $('room-network').hidden = true;
    entryPanel.append($('network'));
    $('cards-input').value = '';
    $('first-task').value = '';
    $('next-task').value = '';
    showJoin(joining);
    $('name').focus();
  }

  function showJoin(show) {
    dropGuest();
    $('entry-title').textContent = show ? ui.joinTitle : ui.entryTitle;
    $('join-form').hidden = !show;
    $('entry-actions').hidden = show;
    $('get-answer').disabled = !supported;
    $('join-code').value = '';
    $('join-code-field').hidden = false;
    updateJoinButton();
    entryStatus('');
  }

  function dropGuest() {
    if (guest) {
      clearTimeout(guest.timer);
      guest.link.stop();
      guest = undefined;
    }
    $('guest-answer').hidden = true;
    $('answer-code').value = '';
  }

  function stopInvite(invite) {
    clearTimeout(invite.timer);
    invite.link?.stop();
    if (pending === invite) pending = undefined;
  }

  function inviteAddress(code, localOnly) {
    const url = new URL(location.href);
    url.search = '';
    url.hash = new URLSearchParams({ invite: code, ...(localOnly && { lan: '1' }) }).toString();
    return url.href;
  }

  function openInvitationLink() {
    const params = new URLSearchParams(location.hash.slice(1));
    const code = params.get('invite');
    if (!code?.startsWith(options.prefix) && !parseOnlineInvite(code)) return;
    if (room || self) return;
    showJoin(true);
    $('join-code').value = code;
    $('join-code-field').hidden = Boolean(parseOnlineInvite(code));
    updateJoinButton();
    $('lan').checked = params.get('lan') === '1';
    history.replaceState(null, '', location.pathname + location.search);
    $('name').focus();
  }

  function invitationCode(input) {
    try {
      const params = new URLSearchParams(new URL(input.trim()).hash.slice(1));
      const code = params.get('invite');
      if (code) return { code, local: params.get('lan') === '1' };
    } catch {
      return { code: input.trim() };
    }
    return { code: input.trim() };
  }

  function updateJoinButton() {
    const { code } = invitationCode($('join-code').value);
    $('get-answer').textContent = code.startsWith(options.prefix) ? ui.answer : ui.connectOnline;
  }

  function showInvitation(request, localOnly) {
    $('invite-link').value = inviteAddress(request.code, localOnly);
    $('reply').value = '';
    roomStatus('');
    render();
    $('invite-link').focus();
  }

  async function invite(playerId, manual = false) {
    if (!room || pending || (playerId ? !room.players.some(player => player.id === playerId && !player.online)
      : room.phase !== 'lobby' || room.players.length >= maxPlayers)) return;
    const request = { ticket: ticket(), playerId: playerId || ticket() };
    const localOnly = $('lan').checked;
    if (!manual && !localOnly && PokerRecovery.supported) {
      request.online = true;
      request.key = ticket() + ticket();
      request.code = ['PP2', room.id, request.playerId, request.key].join('.');
      pending = request;
      persist();
      showInvitation(request, false);
      return;
    }
    const link = currentTransport().makeLink({
      onOpen() {
        if (pending !== request) return;
        request.timer = setTimeout(() => disconnect(request, ui.protocolError), 10000);
      },
      onClose(reason) { queueMicrotask(() => disconnect(request, reason)); },
      onMessage(message) { receiveGuest(request, message); },
    });
    request.link = link;
    pending = request;
    roomStatus(ui.inviteWorking);
    render();
    try {
      const code = await link.offer(request.ticket, localAddress($('address').value));
      if (pending !== request) return;
      request.code = code;
      showInvitation(request, localOnly);
    } catch (error) {
      if (pending !== request) return;
      stopInvite(request);
      roomStatus(errorMessage(error, copy.transport.timedOut));
      render();
    }
  }

  async function accept(event) {
    event.preventDefault();
    const request = pending;
    if (!request?.code || request.online || request.accepting) return;
    try {
      const answer = decode($('reply').value, 'answer');
      if (answer.id !== request.ticket) {
        roomStatus(ui.inviteMismatch);
        return;
      }
      request.accepting = true;
      roomStatus(ui.connecting);
      render();
      await request.link.accept(answer);
    } catch (error) {
      if (pending !== request) return;
      if (request.accepting) stopInvite(request);
      roomStatus(errorMessage(error, copy.transport.failed));
      render();
    }
  }

  function disconnect(request, reason) {
    if (!room) return;
    if (pending === request) {
      stopInvite(request);
      roomStatus(reason);
      render();
      return;
    }
    if (links.get(request.playerId) !== request.link) return;
    links.delete(request.playerId);
    const player = room.players.find(member => member.id === request.playerId);
    player.online = false;
    if (request.left) {
      player.ready = false;
      delete player.resumeKey;
      if (room.phase === 'voting' || room.phase === 'opening' && !room.results.has(player.id)) room.commitments.delete(player.id);
    }
    sync();
    finishReveal();
  }

  function addPlayer(request, message) {
    const name = trim(message.name, 28);
    if (!name) return false;
    let player = room.players.find(member => member.id === request.playerId);
    if (player) {
      if (player.online) return false;
      player.online = true;
      player.ready = room.phase !== 'lobby';
    } else {
      if (room.phase !== 'lobby' || room.players.length >= maxPlayers) return false;
      player = PokerRoom.newPlayer(request.playerId, name);
      room.players.push(player);
    }
    player.resumeKey = ticket() + ticket();
    clearTimeout(request.timer);
    pending = undefined;
    links.set(player.id, request.link);
    request.link.send({ type: 'welcome', playerId: player.id, resume: { roomId: room.id, key: player.resumeKey } });
    roomStatus('');
    sync();
    requestReveal(player.id);
    return true;
  }

  function receiveGuest(request, message) {
    if (!room) return;
    if (pending === request && request.accepting && message.type === 'hello') {
      addPlayer(request, message);
      return;
    }
    if (links.get(request.playerId) !== request.link) return;
    if (message.type === 'ping') {
      request.link.send({ type: 'pong' });
      return;
    }
    if (message.type === 'leave') {
      request.left = true;
      disconnect(request, '');
      request.link.stop();
      return;
    }
    playerAction(request.playerId, message);
  }

  async function answer(event) {
    event.preventDefault();
    const name = inputName();
    if (!supported || !name || $('get-answer').disabled) return;
    dropGuest();
    const invite = invitationCode($('join-code').value);
    const online = parseOnlineInvite(invite.code);
    if (online) {
      if (!PokerRecovery.supported) { entryStatus(ui.onlineFailed); return; }
      const [, roomId, playerId, key] = online;
      $('lan').checked = false;
      $('get-answer').disabled = true;
      entryStatus(ui.joiningOnline);
      dialHost({ roomId, playerId, key }, name);
      return;
    }
    let offer;
    let address;
    try {
      if (invite.local !== undefined) $('lan').checked = invite.local;
      offer = decode(invite.code, 'offer');
      address = localAddress($('address').value);
    } catch (error) {
      entryStatus(errorMessage(error, copy.transport.needsInvite));
      return;
    }
    const connection = { name };
    const link = currentTransport().makeLink({
      onOpen() {
        if (guest !== connection) return;
        link.send({ type: 'hello', name });
        connection.timer = setTimeout(() => guestLost(connection, ui.protocolError), 10000);
      },
      onMessage(message) { receiveHost(connection, message); },
      onClose(reason) { queueMicrotask(() => guestLost(connection, reason)); },
    });
    connection.link = link;
    guest = connection;
    $('get-answer').disabled = true;
    entryStatus(ui.answerWorking);
    try {
      const code = await link.answer(offer, address);
      if (guest !== connection) return;
      $('answer-code').value = code;
      $('guest-answer').hidden = false;
      entryStatus(ui.answerReady);
      $('answer-code').focus();
    } catch (error) {
      guestLost(connection, errorMessage(error, copy.transport.failed));
    }
  }

  function guestLost(connection, reason) {
    if (guest !== connection) return;
    dropGuest();
    if (!self || $('room').hidden) {
      self = undefined;
      identity = undefined;
      $('get-answer').disabled = false;
      entryStatus(reason);
      return;
    }
    const ended = reason === ui.closed || reason === ui.removed;
    if (ended) {
      identity = undefined;
      PokerRecovery.save(null);
    }
    lost = ended ? reason : identity && PokerRecovery.supported ? ui.reconnectStatus : ui.lost;
    roomStatus(lost);
    render();
    if (!connection.recovering) $('room-title').focus({ preventScroll: true });
    if (!ended && identity && PokerRecovery.supported) scheduleResume();
  }

  function receiveHost(connection, message) {
    if (guest !== connection) return;
    unansweredPings = 0;
    if (message.type === 'welcome' && !self && typeof message.playerId === 'string') {
      self = message.playerId;
      const { roomId, key } = message.resume ?? {};
      if (!$('lan').checked && isTicket(roomId) && typeof key === 'string' && /^[0-9a-f]{48}$/.test(key)) {
        identity = { roomId, key, playerId: self };
      }
    } else if (message.type === 'state' && self && message.state?.players?.some(player => player.id === self)) {
      if (state?.id !== message.state.id || state?.round !== message.state.round || message.state.phase === 'revealed') clearSelection();
      state = message.state;
      delete state.chat;
      clearTimeout(connection.timer);
      if (lost) roomStatus('');
      lost = '';
      retryDelay = 1000;
      persist();
      if ($('room').hidden) enterRoom();
      else render();
      if (connection.recovering) {
        connection.recovering = false;
        if (state.phase === 'voting' && selectedHash) connection.link.send({ type: 'vote', round: state.round, hash: selectedHash });
      }
    } else if (message.type === 'open' && state?.phase === 'opening' && state.round === message.round) {
      const secret = secrets.get(message.hash);
      if (secret) connection.link.send({ type: 'vote-reveal', round: state.round, ...secret });
    } else if (message.type === 'animal-conflict' && state?.phase === 'lobby') {
      $('animal-status').textContent = ui.animalConflict;
      render();
    } else if (message.type === 'reaction' && state?.phase !== 'lobby' && copy.reactions[message.index]) {
      const player = state?.players.find(player => player.id === message.player);
      if (player) view.showReaction(player, message.index);
    } else if (message.type === 'closed' || message.type === 'removed') {
      guestLost(connection, message.type === 'closed' ? ui.closed : ui.removed);
    }
  }

  function acceptOnline(channel) {
    const activeRoom = room;
    if (!activeRoom) { channel.close(); return; }
    const request = {};
    let stage = 'init';
    let challenge;
    let player;
    let key;
    let invitation;
    let binding;
    const link = PokerRecovery.wrap(() => {}, async message => {
      if (room !== activeRoom) { link.stop(); return; }
      if (stage === 'joined') { receiveGuest(request, message); return; }
      if (stage === 'init' && isTicket(message.nonce) && ['resume-init', 'invite-init'].includes(message.type)) {
        stage = 'challenge';
        request.playerId = message.playerId;
        binding = link.binding();
        if (!binding) { link.stop(); return; }
        if (message.type === 'invite-init') {
          if (!pending?.online || pending.playerId !== request.playerId) {
            stage = 'ended';
            link.send({ type: 'invite-ended' });
            return;
          }
          invitation = pending;
          key = invitation.key;
        } else {
          player = room.players.find(member => member.id === request.playerId && member.resumeKey);
          if (!player) { link.stop(); return; }
          key = player.resumeKey;
        }
        challenge = ticket();
        const proof = await PokerRecovery.proof(key, 'host', activeRoom.id, request.playerId, message.nonce, binding);
        link.send({ type: 'resume-challenge', nonce: challenge, proof });
      } else if (stage === 'challenge' && message.type === 'resume-proof') {
        stage = 'verifying';
        const expected = await PokerRecovery.proof(key, 'guest', activeRoom.id, request.playerId, challenge, binding);
        if (room !== activeRoom || expected !== message.proof) {
          link.stop();
          return;
        }
        if (invitation) {
          if (pending !== invitation || !addPlayer(request, message)) {
            link.send({ type: 'invite-ended' });
            return;
          }
          stage = 'joined';
          clearTimeout(timer);
          return;
        }
        if (!room.players.includes(player) || player.resumeKey !== key) { link.stop(); return; }
        if (!link.send({ type: 'resumed' })) return;
        stage = 'joined';
        clearTimeout(timer);
        const previous = links.get(player.id);
        links.set(player.id, link);
        previous?.stop();
        player.online = true;
        if (pending?.playerId === player.id) {
          stopInvite(pending);
          roomStatus('');
        }
        sync();
        requestReveal(player.id);
      }
    }, () => {
      clearTimeout(timer);
      if (stage === 'joined') disconnect(request, '');
    });
    request.link = link;
    const timer = setTimeout(() => link.stop(), 10000);
    link.attach(channel);
  }

  function startHostRecovery() {
    if (!$('lan').checked) stopListening = PokerRecovery.listen(room.id, acceptOnline);
  }

  function scheduleResume() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(reconnectGuest, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 8000);
  }

  function reconnectGuest() {
    if (!identity || guest) return;
    dialHost(identity);
  }

  function dialHost({ roomId, playerId, key }, name) {
    const joining = Boolean(name);
    const failure = joining ? ui.onlineFailed : ui.lost;
    const nonce = ticket();
    const connection = { recovering: !joining };
    let stage = 'challenge';
    const link = PokerRecovery.dial(roomId, {
      onOpen() { link.send({ type: joining ? 'invite-init' : 'resume-init', playerId, nonce }); },
      async onMessage(message) {
        if (guest !== connection) return;
        if (stage === 'joined') { receiveHost(connection, message); return; }
        if (joining && message.type === 'invite-ended') { guestLost(connection, ui.inviteEnded); return; }
        if (stage === 'challenge' && message.type === 'resume-challenge' && isTicket(message.nonce)) {
          stage = 'verifying';
          const binding = link.binding();
          if (!binding) { guestLost(connection, failure); return; }
          const expected = await PokerRecovery.proof(key, 'host', roomId, playerId, nonce, binding);
          if (guest !== connection) return;
          if (expected !== message.proof) { guestLost(connection, failure); return; }
          const proof = await PokerRecovery.proof(key, 'guest', roomId, playerId, message.nonce, binding);
          if (guest !== connection) return;
          stage = 'confirm';
          link.send({ type: 'resume-proof', proof, name });
        } else if (stage === 'confirm' && message.type === (joining ? 'welcome' : 'resumed')) {
          stage = 'joined';
          if (joining) receiveHost(connection, message);
        }
      },
      onClose() { guestLost(connection, failure); },
    });
    connection.link = link;
    connection.timer = setTimeout(() => guestLost(connection, failure), 11000);
    guest = connection;
  }

  function restoreSession() {
    const saved = PokerRecovery.read();
    if (!supported || !saved) return false;
    $('lan').checked = Boolean(saved.network?.lan);
    $('address').value = saved.network?.address ?? '';
    function restoreSelection() {
      selected = saved.selection?.value ?? '';
      selectedHash = saved.selection?.hash ?? '';
      secrets = new Map(saved.selection?.secrets ?? []);
    }
    if (saved.role === 'host' && isTicket(saved.room?.id) && Array.isArray(saved.room.players)) {
      room = saved.room;
      room.commitments = new Map(room.commitments);
      room.results = new Map(room.results);
      for (const player of room.players) player.online = player.id === hostId;
      custom = Boolean(saved.custom);
      $('cards-input').value = saved.draft?.cards ?? '';
      $('first-task').value = saved.draft?.first ?? '';
      $('next-task').value = saved.draft?.next ?? '';
      const invite = saved.invitation;
      const parsed = parseOnlineInvite(invite?.code);
      if (!$('lan').checked && parsed?.[1] === room.id && parsed[2] === invite.playerId && parsed[3] === invite.key && invite.online) {
        pending = invite;
        $('invite-link').value = inviteAddress(invite.code, false);
      }
      self = hostId;
      if (!$('name').value) rememberName(trim(room.players.find(player => player.id === self)?.name, 28));
      restoreSelection();
      sync();
      enterRoom();
      startHostRecovery();
      if (room.phase === 'opening') continueReveal();
      return true;
    }
    if (!$('lan').checked && saved.role === 'guest' && isTicket(saved.identity?.roomId) && isTicket(saved.identity?.playerId) &&
      typeof saved.identity.key === 'string' && /^[0-9a-f]{48}$/.test(saved.identity.key) && saved.state?.id === saved.identity.roomId) {
      identity = saved.identity;
      self = identity.playerId;
      state = saved.state;
      if (!$('name').value) rememberName(trim(state.players?.find(player => player.id === self)?.name, 28));
      restoreSelection();
      lost = PokerRecovery.supported ? ui.reconnectStatus : ui.lost;
      enterRoom();
      roomStatus(lost);
      if (PokerRecovery.supported) reconnectGuest();
      return true;
    }
    return false;
  }

  function send(message) {
    if (room) {
      playerAction(hostId, message);
      return true;
    }
    return guest?.link.send(message) ?? false;
  }

  function remove(id) {
    if (room?.phase !== 'lobby' || pending || id === hostId) return;
    const link = links.get(id);
    links.delete(id);
    if (link) {
      link.send({ type: 'removed' });
      setTimeout(() => link.stop(), 300);
    }
    room.players = room.players.filter(player => player.id !== id);
    lastReactionAt.delete(id);
    sync();
  }

  function allowReaction(id) {
    const now = Date.now();
    if (now - (lastReactionAt.get(id) || 0) < 650) return false;
    lastReactionAt.set(id, now);
    return true;
  }

  function playerAction(id, message) {
    const player = room.players.find(player => player.id === id && player.online);
    if (!player) return;
    switch (message.type) {
      case 'ready':
        if (room.phase !== 'lobby' || id === hostId || player.animal === null || typeof message.ready !== 'boolean') return;
        player.ready = message.ready;
        sync();
        break;
      case 'animal':
        if (room.phase !== 'lobby' || !copy.animals.some(animal => animal.id === message.animal) || player.animal === message.animal) return;
        if (room.players.some(member => member.animal === message.animal)) {
          if (id === hostId) {
            $('animal-status').textContent = ui.animalConflict;
            render();
          } else {
            links.get(id)?.send({ type: 'animal-conflict' });
          }
          return;
        }
        player.animal = message.animal;
        if (id !== hostId) player.ready = false;
        sync();
        break;
      case 'vote':
        if (room.phase !== 'voting' || room.round !== message.round || typeof message.hash !== 'string' || !/^[0-9a-f]{64}$/.test(message.hash)) return;
        room.commitments.set(id, message.hash);
        sync();
        break;
      case 'vote-reveal':
        if (room.phase === 'opening' && room.round === message.round) validateReveal(id, message);
        break;
      case 'reaction':
        if (room.phase === 'lobby' || !Number.isInteger(message.index) || !copy.reactions[message.index] || !allowReaction(id)) return;
        view.showReaction(player, message.index);
        for (const link of links.values()) link.send({ type: 'reaction', index: message.index, player: id });
        break;
    }
  }

  function chooseAnimal(animal) {
    $('animal-status').textContent = '';
    if (!send({ type: 'animal', animal })) render();
  }

  async function vote(value) {
    if (!state || state.phase !== 'voting' || !state.deck.includes(value)) return;
    const { id, round } = state;
    const nonce = ticket();
    const request = ++voteRequest;
    try {
      const hash = await seal(id, round, self, value, nonce);
      if (request !== voteRequest || state?.phase !== 'voting') return;
      secrets.set(hash, { value, nonce });
      if (secrets.size > 30) secrets.delete(secrets.keys().next().value);
      selected = value;
      selectedHash = hash;
      persist();
      if (!send({ type: 'vote', round, hash })) {
        roomStatus(ui.voteFail);
        return;
      }
      roomStatus('');
      render();
    } catch {
      roomStatus(ui.voteFail);
    }
  }

  function reveal() {
    if (room?.phase !== 'voting' || !room.commitments.size) return;
    room.phase = 'opening';
    continueReveal();
  }

  function requestReveal(id) {
    if (room.phase !== 'opening' || !room.commitments.has(id) || room.results.has(id)) return;
    const hash = room.commitments.get(id);
    if (id === hostId) {
      const secret = secrets.get(hash);
      if (secret) validateReveal(id, secret);
    } else {
      links.get(id)?.send({ type: 'open', round: room.round, hash });
    }
  }

  function continueReveal() {
    sync();
    for (const id of room.commitments.keys()) requestReveal(id);
    revealTimer = setTimeout(() => finishReveal(true), 10000);
    finishReveal();
  }

  async function validateReveal(id, { value, nonce }) {
    const revealRoom = room;
    const round = room.round;
    const hash = room.commitments.get(id);
    if (!hash || !room.deck.includes(value) || !/^[0-9a-f]{24}$/.test(nonce)) return;
    const candidate = await seal(room.id, round, id, value, nonce);
    if (candidate !== hash || room !== revealRoom || room.phase !== 'opening' || room.round !== round) return;
    room.results.set(id, value);
    persist();
    finishReveal();
  }

  function finishReveal(timeout = false) {
    if (room?.phase !== 'opening') return;
    if (!timeout && [...room.commitments.keys()].some(id => !room.results.has(id))) return;
    clearTimeout(revealTimer);
    room.phase = 'revealed';
    clearSelection();
    sync();
  }

  function setDeck(useCustom) {
    if (room?.phase !== 'lobby') return;
    custom = useCustom;
    const deck = useCustom ? PokerRoom.parseDeck($('cards-input').value) : classic;
    if (deck) room.deck = [...deck];
    $('cards-input').setCustomValidity('');
    roomStatus('');
    sync();
  }

  function updateAnalysis() {
    if (!room || (room.phase !== 'lobby' && room.phase !== 'revealed')) return;
    const method = $('analysis-method').value;
    const canTrim = room.phase === 'lobby' || PokerRoom.summarize([...room.results.values()]).numeric >= 3;
    room.analysis = {
      method: ['mean', 'median', 'between'].includes(method) ? method : 'mean',
      trim: canTrim ? $('trim-votes').checked : room.analysis.trim,
    };
    sync();
  }

  function startRound(topic) {
    const starting = room?.phase === 'lobby';
    if (!room || (starting ? pending || !canStart(room) : room.phase !== 'revealed')) return;
    if (starting && custom) {
      const deck = PokerRoom.parseDeck($('cards-input').value);
      if (!deck) {
        $('cards-input').setCustomValidity(ui.badDeck);
        $('cards-input').reportValidity();
        return;
      }
      room.deck = deck;
    }
    clearSelection();
    PokerRoom.newRound(room, topic);
    $('next-task').value = '';
    sync();
    if (!starting) {
      $('room-title').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  $('create').onclick = () => {
    const name = inputName();
    if (!name || !supported) return;
    self = hostId;
    room = PokerRoom.create(ticket(), name);
    sync();
    enterRoom();
    startHostRecovery();
  };
  $('show-join').onclick = () => { showJoin(true); $('join-code').focus(); };
  $('join-back').onclick = () => { showJoin(false); $('show-join').focus(); };
  $('join-form').onsubmit = answer;
  $('join-code').oninput = updateJoinButton;
  $('accept-form').onsubmit = accept;
  $('invite').onclick = () => invite();
  $('manual-invite').onclick = () => {
    if (!pending?.online) return;
    const id = room.players.find(player => player.id === pending.playerId)?.id;
    stopInvite(pending);
    persist();
    invite(id, true);
  };
  $('cancel-invite').onclick = () => {
    if (pending) stopInvite(pending);
    persist();
    roomStatus('');
    render();
    $(room.phase === 'lobby' ? 'invite' : 'room-title').focus();
  };
  $('ready').onclick = () => {
    const me = state.players.find(player => player.id === self);
    if (me) send({ type: 'ready', ready: !me.ready });
  };
  $('classic').onclick = () => setDeck(false);
  $('custom').onclick = () => { setDeck(true); $('cards-input').focus(); };
  $('cards-input').oninput = () => setDeck(true);
  $('analysis-controls').onchange = updateAnalysis;
  $('start-form').onsubmit = event => { event.preventDefault(); startRound($('first-task').value); };
  $('reveal').onclick = reveal;
  $('next-form').onsubmit = event => { event.preventDefault(); startRound($('next-task').value); };
  $('again').onclick = () => startRound(room.topic);
  $('retry').onclick = () => reset(true);
  $('leave').onclick = () => {
    if (room) {
      for (const [id, link] of links) {
        link.send({ type: 'closed' });
        links.delete(id);
        setTimeout(() => link.stop(), 300);
      }
      if (stopListening) {
        setTimeout(stopListening, 300);
        stopListening = undefined;
      }
    } else if (guest) {
      const link = guest.link;
      link.send({ type: 'leave' });
      clearTimeout(guest.timer);
      guest = undefined;
      setTimeout(() => link.stop(), 300);
    }
    reset();
  };
  for (const [index, reaction] of copy.reactions.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = reaction.icon;
    button.title = reaction.label;
    button.setAttribute('aria-label', reaction.label);
    button.onclick = () => send({ type: 'reaction', index });
    $('reactions').append(button);
  }
  for (const button of document.querySelectorAll('[data-copy]')) {
    button.onclick = async () => {
      const field = $(button.dataset.copy);
      const status = $('room').hidden ? entryStatus : roomStatus;
      try {
        await navigator.clipboard.writeText(field.value);
        status(ui.copyOk);
      } catch {
        field.focus();
        field.select();
        status(ui.copyFail);
      }
    };
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    for (const button of document.querySelectorAll('.icon-button:is(:hover, :focus-visible)')) {
      button.setAttribute('data-tip-dismissed', '');
    }
  });
  document.addEventListener('focusin', event => {
    event.target.closest('.icon-button')?.removeAttribute('data-tip-dismissed');
  });
  document.addEventListener('pointerover', event => {
    const button = event.target.closest('.icon-button');
    if (button && !button.contains(event.relatedTarget)) button.removeAttribute('data-tip-dismissed');
  });
  window.addEventListener('hashchange', () => {
    if (lost) reset(true);
    openInvitationLink();
  });
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { unansweredPings = 0; });
  setInterval(() => {
    const connection = guest;
    if (!identity || !connection || connection.recovering || !state || lost || document.hidden) return;
    if (unansweredPings >= 3 || !connection.link.send({ type: 'ping' })) guestLost(connection, ui.lost);
    else unansweredPings += 1;
  }, 3000);
  try { $('name').value = trim(localStorage.getItem(nameKey), 28); } catch { /* The field stays editable. */ }
  if (!restoreSession()) openInvitationLink();
  if (!supported) {
    $('create').disabled = $('show-join').disabled = $('get-answer').disabled = true;
    entryStatus(ui.unsupported);
  }
  GameContent.ready();
})().catch(error => {
  GameContent.ready();
  GameContent.showError(error);
  document.getElementById('entry').hidden = true;
});
