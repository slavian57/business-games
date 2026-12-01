'use strict';

function createLastSignalTransport(copy, {
  prefix = 'LS1.',
  protocol = 'last-signal',
  iceServers = [],
  answerTimeout = 180000,
  allowPartialGathering = false,
} = {}) {

  function ticket() {
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function localAddress(input) {
    const address = input.trim();
    if (!address) return '';
    const parts = address.split('.');
    const [first, second] = parts.map(Number);
    const inLan = first === 10 || first === 192 && second === 168 || first === 172 && second >= 16 && second <= 31 || first === 169 && second === 254;
    if (parts.length !== 4 || !parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256) || !inLan) {
      throw new Error(copy.address);
    }
    return address;
  }

  function encode({ type, sdp }, id, address) {
    if (address) {
      sdp = sdp.replace(/^(a=candidate:\S+\s+\d+\s+\S+\s+\d+\s+)[^\s]+\.local(?=\s+\d+\s+typ host\b)/gmi, (_, start) => start + address);
    }
    return prefix + btoa(JSON.stringify({ type, sdp, id }));
  }

  function decode(input, expected) {
    const code = input.trim().replace(/\s+/g, '');
    if (!code.startsWith(prefix) || code.length > 100000) throw new Error(copy.fullCode);
    let data;
    try {
      data = JSON.parse(atob(code.slice(prefix.length)));
    } catch {
      throw new Error(copy.corruptCode);
    }
    if (!data || data.type !== expected || !/^[0-9a-f]{24}$/.test(data.id) || typeof data.sdp !== 'string' || !data.sdp.startsWith('v=0')) {
      throw new Error(expected === 'offer' ? copy.needsInvite : copy.needsAnswer);
    }
    return data;
  }

  async function localDescription(peer, kind) {
    const description = kind === 'offer' ? await peer.createOffer() : await peer.createAnswer();
    await peer.setLocalDescription(description);
    if (peer.iceGatheringState !== 'complete') {
      await new Promise((resolve, reject) => {
        function finish() {
          clearTimeout(timer);
          peer.removeEventListener('icegatheringstatechange', check);
          peer.removeEventListener('signalingstatechange', check);
        }
        function check() {
          if (peer.iceGatheringState === 'complete' || peer.signalingState === 'closed') {
            finish();
            if (peer.signalingState === 'closed') reject(new Error(copy.cancelled));
            else resolve();
          }
        }
        const timer = setTimeout(() => {
          finish();
          if (allowPartialGathering && peer.localDescription?.sdp.includes('a=candidate:')) resolve();
          else reject(new Error(copy.timedOut));
        }, 10000);
        peer.addEventListener('icegatheringstatechange', check);
        peer.addEventListener('signalingstatechange', check);
        check();
      });
    }
    if (!peer.localDescription?.sdp.includes('a=candidate:')) {
      throw new Error(copy.noRoute);
    }
    return peer.localDescription;
  }

  function makeLink({ onOpen, onMessage, onClose }) {
    const peer = new RTCPeerConnection({ iceServers });
    let channel;
    let closed = false;
    let disconnected;
    let connectionTimer;

    function stop(reason, notify = false) {
      if (closed) return;
      closed = true;
      clearTimeout(disconnected);
      clearTimeout(connectionTimer);
      peer.close();
      if (notify) onClose(reason);
    }

    function watchConnection(delay = 22000) {
      clearTimeout(connectionTimer);
      connectionTimer = setTimeout(() => stop(copy.failed, true), delay);
    }

    function attach(dataChannel) {
      channel = dataChannel;
      channel.addEventListener('open', () => {
        clearTimeout(connectionTimer);
        if (!closed) onOpen();
      });
      channel.addEventListener('close', () => stop(copy.closed, true));
      channel.addEventListener('message', event => {
        if (closed || typeof event.data !== 'string' || event.data.length > 90000) return;
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message && typeof message.type === 'string') onMessage(message);
      });
    }

    peer.addEventListener('connectionstatechange', () => {
      clearTimeout(disconnected);
      if (peer.connectionState === 'failed') stop(copy.directFailed, true);
      if (peer.connectionState === 'disconnected') disconnected = setTimeout(() => stop(copy.disconnected, true), 6500);
    });

    return {
      stop,
      send(message) {
        if (channel?.readyState !== 'open') return false;
        try {
          channel.send(JSON.stringify(message));
          return true;
        } catch {
          stop(copy.undelivered, true);
          return false;
        }
      },
      async offer(id, address) {
        attach(peer.createDataChannel(protocol));
        return encode(await localDescription(peer, 'offer'), id, address);
      },
      async answer({ sdp, id }, address) {
        peer.addEventListener('datachannel', event => {
          if (event.channel.label === protocol && !channel) attach(event.channel);
        });
        await peer.setRemoteDescription({ type: 'offer', sdp });
        const response = encode(await localDescription(peer, 'answer'), id, address);
        watchConnection(answerTimeout);
        return response;
      },
      async accept({ sdp }) {
        await peer.setRemoteDescription({ type: 'answer', sdp });
        if (channel?.readyState !== 'open') watchConnection();
      },
    };
  }

  return { decode, localAddress, makeLink, ticket };
}
