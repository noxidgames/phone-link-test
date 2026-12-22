// Room engine: pure logic, no network. Runs wherever the host decides
// (a relay server today, or inside the host phone later).
// Connections are opaque ids; the owner supplies send(connId, obj) and close(connId).
export const LIMITS = { maxPlayers: 4, maxBytes: 4096, ratePerSec: 30, burst: 60, graceMs: 30000, nameLen: 12 };

export function cleanName(n) {
  const s = String(n ?? '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, LIMITS.nameLen);
  return s || 'Player';
}

export class Room {
  constructor({ code, send, close, now = () => Date.now(), limits = {} }) {
    this.code = code; this.send = send; this.close = close; this.now = now;
    this.L = { ...LIMITS, ...limits };
    this.players = new Map(); // id -> {id,name,token,conn,up,bucket,t}
    this.nextId = 1; this.hostId = null; this.locked = false;
  }
  _live() { return [...this.players.values()].filter(p => p.up); }
  _info(p) { return { id: p.id, name: p.name, up: p.up }; }
  _all(obj, exceptId) { for (const p of this.players.values()) if (p.up && p.id !== exceptId) this.send(p.conn, obj); }
  _err(conn, code, msg) { this.send(conn, { t: 'err', code, msg }); this.close(conn); }

  // New player, or a returning one when token matches a dropped player.
  join(conn, { name, token } = {}) {
    if (token) {
      const p = [...this.players.values()].find(q => q.token === token);
      if (!p) return this._err(conn, 'expired', 'Too late to rejoin');
      if (p.up) { try { this.close(p.conn); } catch {} }
      p.conn = conn; p.up = true; p.dropAt = null; p.bucket = this.L.burst; p.t = this.now();
      this._hello(p); this._all({ t: 'back', id: p.id }, p.id);
      return p;
    }
    if (this.locked) return this._err(conn, 'locked', 'Room is locked');
    if (this.players.size >= this.L.maxPlayers) return this._err(conn, 'full', 'Room is full');
    const p = { id: this.nextId++, name: cleanName(name), token: crypto.randomUUID().replace(/-/g, ''), conn, up: true, dropAt: null, bucket: this.L.burst, t: this.now() };
    this.players.set(p.id, p);
    if (this.hostId === null) this.hostId = p.id;
    this._hello(p); this._all({ t: 'join', player: this._info(p) }, p.id);
    return p;
  }
  _hello(p) {
    this.send(p.conn, { t: 'hello', you: p.id, token: p.token, code: this.code, host: this.hostId, max: this.L.maxPlayers, graceMs: this.L.graceMs, players: [...this.players.values()].map(q => this._info(q)) });
  }
  _byConn(conn) { return [...this.players.values()].find(p => p.conn === conn && p.up); }

  message(conn, raw) {
    if (typeof raw !== 'string' || raw.length > this.L.maxBytes) return; // junk: ignore
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const p = this._byConn(conn);
    if (!p) { if (m.t === 'join') this.join(conn, { name: m.name, token: typeof m.token === 'string' ? m.token : undefined }); return; }
    if (m.t === 'ping') return this.send(conn, { t: 'pong', n: m.n });
    if (m.t === 'bye') return this.leave(conn);
    const t = this.now();
    p.bucket = Math.min(this.L.burst, p.bucket + (t - p.t) * this.L.ratePerSec / 1000); p.t = t;
    if (p.bucket < 1) return; // over rate: drop
    p.bucket -= 1;
    if (m.t === 'm') {
      const out = { t: 'm', from: p.id, d: m.d, f: m.f ? 1 : undefined }; // f: the sender asked for the fast (may-drop) lane
      if (Number.isInteger(m.to)) { const q = this.players.get(m.to); if (q && q.up) this.send(q.conn, out); }
      else this._all(out, p.id);
    } else if (m.t === 'lock' && p.id === this.hostId) { this.locked = !!m.v; this._all({ t: 'lock', v: this.locked }); }
    else if (m.t === 'kick' && p.id === this.hostId && Number.isInteger(m.id) && m.id !== p.id) this._remove(m.id, 'kicked');
  }

  // Connection lost: keep the seat for graceMs so the player can rejoin.
  disconnect(conn) {
    const p = this._byConn(conn); if (!p) return;
    p.up = false; p.dropAt = this.now() + this.L.graceMs;
    this._all({ t: 'drop', id: p.id });
  }
  // Call periodically (or from a timer/alarm) to expire seats.
  tick() {
    for (const p of [...this.players.values()]) if (!p.up && p.dropAt <= this.now()) this._remove(p.id, 'timeout');
  }
  nextDeadline() { const d = [...this.players.values()].filter(p => !p.up).map(p => p.dropAt); return d.length ? Math.min(...d) : null; }
  _remove(id, why) {
    const p = this.players.get(id); if (!p) return;
    this.players.delete(id);
    if (p.up) { this.send(p.conn, { t: 'err', code: why, msg: 'Removed' }); this.close(p.conn); }
    if (this.hostId === id) { const n = this._live()[0] || [...this.players.values()][0]; this.hostId = n ? n.id : null; }
    this._all({ t: 'leave', id, why, host: this.hostId });
  }
  leave(conn) { const p = this._byConn(conn); if (p) this._remove(p.id, 'left'); }
  get empty() { return this.players.size === 0; }
}
