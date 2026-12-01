'use strict';

const PokerRecovery = (() => {
  const key = 'planning-poker.session.v1';
  const options = {
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
    ...window.pokerSignalingOptions,
  };
  const supported = typeof window.Peer === 'function';
  const address = roomId => 'planning-poker-' + roomId;

  function read() {
    try {
      const session = JSON.parse(sessionStorage.getItem(key));
      const state = session?.room ?? session?.state;
      if (state && Object.hasOwn(state, 'chat')) {
        delete state.chat;
        save(session);
      }
      return session;
    } catch {
      return null;
    }
  }

  function save(session) {
    try {
      if (session) sessionStorage.setItem(key, JSON.stringify(session));
      else sessionStorage.removeItem(key);
    } catch {
      // The room still works when the browser blocks tab storage.
    }
  }

  async function proof(secret, role, roomId, playerId, nonce, binding = '') {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const data = encoder.encode(JSON.stringify([role, roomId, playerId, nonce, ...(binding ? [binding] : [])]));
    const signed = await crypto.subtle.sign('HMAC', key, data);
    return Array.from(new Uint8Array(signed), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function wrap(onOpen, onMessage, onClose, dispose = () => {}) {
    let channel;
    let closed = false;
    const link = {
      binding() {
        const peer = channel?.peerConnection;
        const fingerprints = [peer?.localDescription, peer?.remoteDescription].map(description =>
          /^a=fingerprint:sha-256 ([0-9a-f:]+)/im.exec(description?.sdp ?? '')?.[1].toUpperCase());
        return fingerprints.every(Boolean) ? fingerprints.sort().join('/') : '';
      },
      attach(connection) {
        if (closed) { connection.close(); return; }
        channel = connection;
        channel.on('open', onOpen);
        channel.on('data', message => {
          if (!closed && message && typeof message.type === 'string') onMessage(message);
        });
        channel.on('close', () => link.stop('', true));
        channel.on('error', () => link.stop('', true));
        if (channel.open) onOpen();
      },
      send(message) {
        if (closed || !channel?.open) return false;
        try {
          channel.send(message);
          return true;
        } catch {
          link.stop('', true);
          return false;
        }
      },
      stop(reason, notify = false) {
        if (closed) return;
        closed = true;
        channel?.close();
        dispose();
        if (notify) queueMicrotask(() => onClose(reason));
      },
    };
    return link;
  }

  function listen(roomId, incoming) {
    let peer;
    let timer;
    let stopped = false;
    function retry(callback) {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(callback, 2500);
    }
    function start() {
      if (stopped) return;
      const current = new Peer(address(roomId), options);
      peer = current;
      current.on('connection', incoming);
      current.on('disconnected', () => {
        if (peer === current) retry(() => {
          if (current.destroyed) start();
          else if (current.disconnected) current.reconnect();
        });
      });
      current.on('error', error => {
        if (peer === current && (error.type === 'unavailable-id' || current.destroyed)) retry(() => {
          peer = undefined;
          current.destroy();
          start();
        });
      });
    }
    if (supported) start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      peer?.destroy();
    };
  }

  function dial(roomId, { onOpen, onMessage, onClose }) {
    const peer = new Peer(undefined, options);
    const link = wrap(onOpen, onMessage, onClose, () => peer.destroy());
    peer.on('open', () => {
      const channel = peer.connect(address(roomId), { reliable: true, serialization: 'json' });
      if (channel) link.attach(channel);
      else link.stop('', true);
    });
    peer.on('error', error => {
      if (error.type === 'peer-unavailable' || error.type === 'webrtc' || peer.destroyed) link.stop('', true);
    });
    return link;
  }

  return { supported, read, save, proof, wrap, listen, dial };
})();
