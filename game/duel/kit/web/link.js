// Same-room phone link: WebRTC data channels, no server, no internet.
// The two phones swap one short code each (shown as a QR, scanned by the other phone).
// The code holds only what a phone cannot guess (4 small secrets and its Wi-Fi address), about 60 bytes,
// so the QR is small and its squares are big enough for a rubbish camera.

// ---------- compact code ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function b45enc(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 2) {
    if (i + 1 < u8.length) { const n = u8[i] * 256 + u8[i + 1]; s += B45[n % 45] + B45[((n / 45) | 0) % 45] + B45[(n / 2025) | 0]; }
    else { const n = u8[i]; s += B45[n % 45] + B45[(n / 45) | 0]; }
  }
  return s;
}
function b45dec(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 3) {
    const c = s.slice(i, i + 3).split('').map(ch => { const v = B45.indexOf(ch); if (v < 0) throw new Error('Not a link code'); return v; });
    if (c.length === 3) { const n = c[0] + c[1] * 45 + c[2] * 2025; if (n > 65535) throw new Error('Not a link code'); out.push(n >> 8, n & 255); }
    else if (c.length === 2) { const n = c[0] + c[1] * 45; if (n > 255) throw new Error('Not a link code'); out.push(n); }
    else throw new Error('Not a link code');
  }
  return Uint8Array.from(out);
}

// Reads the few fields we need out of a real SDP.
export function readSdp(sdp) {
  const g = re => { const m = sdp.match(re); return m && m[1]; };
  const ufrag = g(/a=ice-ufrag:(\S+)/), pwd = g(/a=ice-pwd:(\S+)/), fp = g(/a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/), setup = g(/a=setup:(\w+)/);
  if (!ufrag || !pwd || !fp) throw new Error('This phone gave an unusable link (no secrets or fingerprint)');
  const cands = [];
  for (const m of sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\d+\.\d+\.\d+\.\d+) (\d+) typ host/g)) {
    const ip = m[1].split('.').map(Number), port = +m[2];
    if (ip[0] === 127 || ip[0] === 169 && ip[1] === 254 || ip[0] === 0) continue; // loopback / link-local: no use to a friend
    if (!cands.some(c => c.ip.join('.') === ip.join('.') && c.port === port)) cands.push({ ip, port });
  }
  return { ufrag, pwd, fp, setup, cands: cands.slice(0, 3) };
}
export function candidateTypes(sdp) {
  return [...sdp.matchAll(/a=candidate:\S+ \d+ \w+ \d+ (\S+) (\d+) typ (\w+)/g)].map(m => ({ addr: m[1], type: m[3], local: m[1].endsWith('.local') }));
}

// fields -> bytes -> base45 text (QR "alphanumeric" mode: the densest kind)
export function encodeFields(f) {
  const six = [...f.ufrag, ...f.pwd].every(ch => B64.includes(ch));
  const fp = f.fp.split(':').map(h => parseInt(h, 16));
  if (fp.length !== 32 || fp.some(n => !(n >= 0 && n <= 255))) throw new Error('Unusable fingerprint');
  const flags = 1 << 6 | (f.setup === 'passive' ? 1 : 0) | (six ? 2 : 0) | f.cands.length << 2;
  const out = [flags, f.ufrag.length, f.pwd.length];
  const chars = f.ufrag + f.pwd;
  if (six) { let acc = 0, bits = 0; for (const ch of chars) { acc = acc << 6 | B64.indexOf(ch); bits += 6; while (bits >= 8) { out.push(acc >> (bits - 8) & 255); bits -= 8; } acc &= (1 << bits) - 1; } if (bits) out.push(acc << (8 - bits) & 255); }
  else for (const ch of chars) out.push(ch.charCodeAt(0) & 255);
  out.push(...fp);
  for (const c of f.cands) out.push(...c.ip, c.port >> 8, c.port & 255);
  return b45enc(Uint8Array.from(out));
}
export function decodeFields(code) {
  code = String(code).toUpperCase().replace(/[^0-9A-Z $%*+\-./:]/g, '');
  // a space is a real symbol in the code, but pasting often eats a trailing one: put it back if the code only makes sense that way
  for (const extra of ['', ' ']) { try { return decodeOne(code + extra); } catch (e) { if (extra) throw e; } }
}
function decodeOne(code) {
  const u = b45dec(code);
  if (u.length < 40 || u[0] >> 6 !== 1) throw new Error('Not a link code');
  const flags = u[0], six = !!(flags & 2), nc = flags >> 2 & 3, ul = u[1], pl = u[2];
  let p = 3, chars = '';
  if (six) { let acc = 0, bits = 0; while (chars.length < ul + pl) { if (p >= u.length) throw new Error('Code is cut short'); acc = acc << 8 | u[p++]; bits += 8; while (bits >= 6 && chars.length < ul + pl) { chars += B64[acc >> (bits - 6) & 63]; bits -= 6; } acc &= (1 << bits) - 1; } }
  else { for (let i = 0; i < ul + pl; i++) chars += String.fromCharCode(u[p++]); }
  if (p + 32 + nc * 6 > u.length) throw new Error('Code is cut short');
  const fp = [...u.slice(p, p + 32)].map(n => n.toString(16).padStart(2, '0').toUpperCase()).join(':'); p += 32;
  const cands = []; for (let i = 0; i < nc; i++) { cands.push({ ip: [...u.slice(p, p + 4)], port: u[p + 4] << 8 | u[p + 5] }); p += 6; }
  return { ufrag: chars.slice(0, ul), pwd: chars.slice(ul), fp, setup: flags & 1 ? 'passive' : 'active', cands };
}
// A plain data-channel-only SDP built from the fields. Both phones accept this.
export function buildSdp(f, type) {
  const c0 = f.cands[0];
  const L = ['v=0', 'o=- 4611731400430051336 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    `m=application ${c0 ? c0.port : 9} UDP/DTLS/SCTP webrtc-datachannel`, `c=IN IP4 ${c0 ? c0.ip.join('.') : '0.0.0.0'}`,
    `a=ice-ufrag:${f.ufrag}`, `a=ice-pwd:${f.pwd}`, `a=fingerprint:sha-256 ${f.fp}`,
    `a=setup:${type === 'offer' ? 'actpass' : f.setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'];
  f.cands.forEach((c, i) => L.push(`a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${c.ip.join('.')} ${c.port} typ host generation 0`));
  L.push('a=end-of-candidates');
  return L.join('\r\n') + '\r\n';
}
export const pack = sdp => encodeFields(readSdp(sdp));
export const unpack = (code, type) => buildSdp(decodeFields(code), type);
export const looksLikeCode = t => { try { decodeFields(t); return true; } catch { return false; } };

// Asking for the camera first makes browsers show real local addresses
// (otherwise they hide them behind random .local names that phones may not resolve).
export async function openCamera() {
  try { return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch { return null; }
}

function gathered(pc, ms = 3000) {
  return new Promise(res => {
    if (pc.iceGatheringState === 'complete') return res();
    const done = () => { pc.removeEventListener('icegatheringstatechange', ch); res(); };
    const ch = () => pc.iceGatheringState === 'complete' && done();
    pc.addEventListener('icegatheringstatechange', ch); setTimeout(done, ms);
  });
}

// Test hook: fake a bad network on one phone's sending side (lag in ms, share of messages lost, or a full blackout).
export const NET = { lag: 0, jitter: 0, loss: 0, cut: false };

// Two data channels: 'fast' (may drop, never queues behind a lost packet: live game state) and 'safe' (always arrives, in order: everything else).
export class Peer {
  constructor(log = () => {}) {
    this.log = log; this.pc = new RTCPeerConnection({ iceServers: [] }); this.onmessage = null; this.onstate = null; this.onclose = null;
    this.ch = {}; this.ready = new Promise(r => this._ready = r); this.open = false; this.lastRx = 0;
    this._qt = setInterval(() => { if (!NET.cut && this._q && this._q.length) { const q = this._q; this._q = []; q.forEach(x => this.send(x, false)); } }, 100);
    this.pc.onconnectionstatechange = () => { log('Connection: ' + this.pc.connectionState); this.onstate && this.onstate(this.pc.connectionState); if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed') this._lost(); };
    this.pc.oniceconnectionstatechange = () => log('ICE: ' + this.pc.iceConnectionState);
    this.pc.onicegatheringstatechange = () => log('Gathering: ' + this.pc.iceGatheringState);
    this.pc.onicecandidate = e => e.candidate && e.candidate.candidate && log('My address: ' + e.candidate.candidate.split(' ').slice(4, 5) + ' ' + e.candidate.candidate.split(' ').slice(6, 8).join(' '));
    this.pc.onicecandidateerror = e => log('Address error: ' + (e.errorText || e.errorCode) + ' ' + (e.address || ''));
  }
  _logRemote(sdp) { const c = candidateTypes(sdp); this.log('Their code has ' + c.length + ' address(es): ' + (c.map(x => x.addr + ' ' + x.type).join(', ') || 'NONE')); }
  _wire(dc) {
    this.ch[dc.label] = dc; dc.onmessage = e => { this.lastRx = Date.now(); this.onmessage && this.onmessage(e.data); };
    dc.onopen = () => { if (this.ch.g && this.ch.r && this.ch.g.readyState === 'open' && this.ch.r.readyState === 'open' && !this.open) { this.open = true; this._ready(); } };
    dc.onclose = () => this._lost(); dc.onopen();
  }
  _lost() { clearInterval(this._qt); if (this._gone) return; this._gone = true; const was = this.open; this.open = false; this.onclose && this.onclose(was); }
  get isOpen() { return this.open && !this._gone; }
  send(s, fast = false) {
    const dc = fast ? this.ch.g : this.ch.r; if (!dc || dc.readyState !== 'open') return false;
    if (NET.cut) { if (!fast) (this._q ||= []).push(s); return true; } // test hook: a blackout drops live data, and holds the reliable lane (as a real stall would)
    if (this._q && this._q.length && !fast) { const q = this._q; this._q = []; q.forEach(x => this.send(x, false)); }
    if (fast && NET.loss && Math.random() < NET.loss) return true;
    const go = () => { if (dc.readyState === 'open' && !NET.cut) dc.send(s); };
    if (NET.lag || NET.jitter) setTimeout(go, NET.lag + Math.random() * NET.jitter); else go();
    return true;
  }
  close() { clearInterval(this._qt); this._gone = true; this.open = false; try { this.pc.close(); } catch {} }
  // Host: make the first code.
  async offer() {
    this._wire(this.pc.createDataChannel('g', { ordered: false, maxRetransmits: 0 }));
    this._wire(this.pc.createDataChannel('r'));
    await this.pc.setLocalDescription(await this.pc.createOffer()); await gathered(this.pc);
    this.sdp = this.pc.localDescription.sdp; return pack(this.sdp);
  }
  // Guest: take the host's code, make the reply code.
  async answer(code) {
    this.pc.ondatachannel = e => this._wire(e.channel);
    const osdp = unpack(code, 'offer'); this._logRemote(osdp);
    await this.pc.setRemoteDescription({ type: 'offer', sdp: osdp });
    await this.pc.setLocalDescription(await this.pc.createAnswer()); await gathered(this.pc);
    this.sdp = this.pc.localDescription.sdp; return pack(this.sdp);
  }
  // Host: take the guest's reply.
  async finish(code) { const asdp = unpack(code, 'answer'); this._logRemote(asdp); await this.pc.setRemoteDescription({ type: 'answer', sdp: asdp }); }
}

// Scan a QR from a camera stream. Uses the phone's built-in detector when there is one, else jsQR.
export function scan(stream, video, onCode) {
  video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; video.play().catch(() => {});
  const det = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let stop = false;
  const tick = async () => {
    if (stop) return;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        let text = null;
        if (det) { const r = await det.detect(video); text = r[0] && r[0].rawValue; }
        else { const k = Math.min(1, 720 / video.videoWidth); cv.width = video.videoWidth * k | 0; cv.height = video.videoHeight * k | 0; cx.drawImage(video, 0, 0, cv.width, cv.height); const r = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' }); text = r && r.data; }
        if (text && looksLikeCode(text)) { stop = true; return onCode(text); }
      } catch {}
    }
    setTimeout(tick, 100);
  };
  tick(); return () => { stop = true; };
}
