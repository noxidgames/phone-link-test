// Glue for phones: the room engine runs on the HOST phone, the guest talks to it over the Peer link (web/link.js).
// The host phone is also a player: it joins its own room through an in-memory loopback.
import { Room } from './room.js';
import { MultiplayerLink } from './client.js';

const DUEL_LIMITS = { maxPlayers: 2, ratePerSec: 80, burst: 160 };

export class HostSession {
  constructor({ name = 'Host', code = 'LOCAL', limits = {} } = {}) {
    this.peers = new Map(); this.n = 0; this.local = null;
    this.room = new Room({ code, limits: { ...DUEL_LIMITS, ...limits }, send: (c, o) => this._send(c, o), close: c => this._close(c) });
    this.client = new MultiplayerLink({ name, transport: { connect: (_o, cb) => this._loop(cb) }, pingMs: 3000, maxRate: 90 });
    this._tick = setInterval(() => this.room.tick(), 1000);
  }
  _loop(cb) {
    const id = 0, link = { send: raw => queueMicrotask(() => this.room.message(id, raw)), close: () => this.room.disconnect(id) };
    this.local = cb; queueMicrotask(() => cb.open()); return link;
  }
  _send(c, o) { const raw = JSON.stringify(o); if (c === 0) { const cb = this.local; queueMicrotask(() => cb && cb.message(raw)); } else { const p = this.peers.get(c); p && p.send(raw, !!o.f); } }
  _close(c) { if (c === 0) return; const p = this.peers.get(c); if (p) { setTimeout(() => { try { p.close(); } catch {} }, 50); this.peers.delete(c); } }
  start() { this.client.start(); return this.client; }
  // A friend's phone is linked: it joins the room (or rejoins its seat) as soon as it says hello.
  addPeer(peer) {
    const id = ++this.n; this.peers.set(id, peer);
    peer.onmessage = raw => this.room.message(id, raw);
    peer.onclose = () => { this.room.disconnect(id); if (this.peers.get(id) === peer) this.peers.delete(id); };
    return id;
  }
  stop() { clearInterval(this._tick); this.client.close(); for (const p of this.peers.values()) try { p.close(); } catch {} }
}

// Guest side: a transport the MultiplayerLink client talks through. attach() hands it a linked Peer (again after a re-scan).
export class GuestSession {
  constructor({ name = 'Guest' } = {}) {
    this.peer = null; this.cur = null;
    this.client = new MultiplayerLink({ name, pingMs: 3000, maxRate: 90, transport: { connect: (_o, cb) => this._connect(cb) } });
  }
  _connect(cb) {
    const link = { cb, send: (raw, fast) => this.peer && this.peer.isOpen && this.peer.send(raw, !!fast), close: () => {} };
    this.cur = link; if (this.peer && this.peer.isOpen) queueMicrotask(() => this.cur === link && cb.open()); return link;
  }
  attach(peer) {
    this.peer = peer;
    peer.onmessage = raw => this.cur && this.cur.cb.message(raw);
    peer.onclose = () => { if (this.peer === peer && this.cur) this.cur.cb.close(); };
    if (peer.isOpen && this.cur) this.cur.cb.open();
  }
  start() { this.client.start(); return this.client; }
  stop() { this.client.close(); this.peer && this.peer.close(); }
}
