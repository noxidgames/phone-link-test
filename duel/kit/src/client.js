// Game-side client. Transport-neutral: give it { connect(onOpen,onMsg,onClose) -> {send,close} }.
// Handles rejoin with the saved token, send-rate cap and latency pings.
export class MultiplayerLink {
  constructor({ transport, name = 'Player', maxRate = 20, pingMs = 5000, retryMs = 700 }) {
    this.transport = transport; this.name = name; this.maxRate = maxRate; this.pingMs = pingMs; this.retryMs = retryMs;
    this.h = {}; this.players = new Map(); this.id = null; this.hostId = null; this.code = null;
    this.token = null; this.state = 'idle'; this.latency = null; this.dropped = 0;
    this._bucket = maxRate; this._bt = Date.now();
  }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); return this; }
  _emit(ev, ...a) { for (const f of this.h[ev] || []) f(...a); }
  get isHost() { return this.id !== null && this.id === this.hostId; }

  start(opts = {}) { this.opts = opts; this.state = 'connecting'; this._open(); return this; }
  _open() {
    const link = this._conn = this.transport.connect(this.opts, {
      open: () => { if (link !== this._conn) return; link.send(JSON.stringify({ t: 'join', name: this.name, token: this.token })); this._retries = 0; },
      message: raw => { if (link === this._conn) this._onMsg(raw); },
      close: () => { if (link === this._conn) this._onClose(); },
    });
  }
  _onMsg(raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case 'hello':
        this.id = m.you; this.token = m.token; this.code = m.code; this.hostId = m.host; this.graceMs = m.graceMs;
        this.players = new Map(m.players.map(p => [p.id, p]));
        this.state = 'open'; this._startPing(); this._emit('open', this); this._emit('players', this.list()); break;
      case 'join': this.players.set(m.player.id, m.player); this._emit('join', m.player); this._emit('players', this.list()); break;
      case 'drop': { const p = this.players.get(m.id); if (p) p.up = false; this._emit('drop', m.id); this._emit('players', this.list()); break; }
      case 'back': { const p = this.players.get(m.id); if (p) p.up = true; this._emit('back', m.id); this._emit('players', this.list()); break; }
      case 'leave': this.players.delete(m.id); this.hostId = m.host; this._emit('leave', m.id, m.why); this._emit('players', this.list()); break;
      case 'm': this._emit('message', m.from, m.d); break;
      case 'lock': this._emit('lock', m.v); break;
      case 'pong': this.latency = Date.now() - m.n; this._emit('latency', this.latency); break;
      case 'err': this._fatal = m; this._emit('error', m); break;
    }
  }
  _onClose() {
    clearInterval(this._pi);
    if (this._fatal || this.state === 'closed' || !this.token) { const e = this._fatal; this.state = 'closed'; this._emit('closed', e ? e.code : 'lost'); return; }
    this.state = 'reconnecting'; this._emit('reconnecting');
    this._retries = (this._retries || 0) + 1;
    const wait = Math.min(this.retryMs * 2 ** (this._retries - 1), 5000);
    if (this._retries * 1 > 40) { this.state = 'closed'; this._emit('closed', 'lost'); return; }
    this._rt = setTimeout(() => this._open(), wait); this._rt.unref?.();
  }
  _startPing() { clearInterval(this._pi); this._pi = setInterval(() => this._conn && this.state === 'open' && this._conn.send(JSON.stringify({ t: 'ping', n: Date.now() })), this.pingMs); this._pi.unref?.(); }
  list() { return [...this.players.values()]; }

  // Send game data to everyone else (or one player via {to}). Returns false if dropped by the rate cap.
  // fast: may be dropped but never waits behind a lost packet (live positions). Default is reliable and in order.
  send(d, { to, fast = false } = {}) {
    if (this.state !== 'open') return false;
    const now = Date.now();
    this._bucket = Math.min(this.maxRate, this._bucket + (now - this._bt) * this.maxRate / 1000); this._bt = now;
    if (this._bucket < 1) { this.dropped++; return false; }
    this._bucket--; this._conn.send(JSON.stringify({ t: 'm', d, to, f: fast ? 1 : undefined }), fast); return true;
  }
  lock(v) { this.state === 'open' && this._conn.send(JSON.stringify({ t: 'lock', v })); }
  kick(id) { this.state === 'open' && this._conn.send(JSON.stringify({ t: 'kick', id })); }
  close() { this.state = 'closed'; clearInterval(this._pi); clearTimeout(this._rt); this._conn && this._conn.send(JSON.stringify({ t: 'bye' })); this._conn && this._conn.close(); }
}
