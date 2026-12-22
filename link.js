// Same-room phone link: WebRTC data channel, no server, no internet.
// The two phones swap one short code each (shown as a QR, scanned by the other phone).
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pipe(data, stream) { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer()); }
export async function pack(sdp) { return 'ML1:' + b64(await pipe(enc.encode(sdp), new CompressionStream('deflate-raw'))); }
export async function unpack(code) {
  code = code.trim(); if (!code.startsWith('ML1:')) throw new Error('Not a link code');
  return dec.decode(await pipe(unb64(code.slice(4)), new DecompressionStream('deflate-raw')));
}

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
export function candidateTypes(sdp) {
  return [...sdp.matchAll(/a=candidate:\S+ \d+ \w+ \d+ (\S+) (\d+) typ (\w+)/g)].map(m => ({ addr: m[1], type: m[3], local: m[1].endsWith('.local') }));
}

function log_(p, t) { p.log(t); }
export class Peer {
  constructor(log = () => {}) { this.log = log; this.pc = new RTCPeerConnection({ iceServers: [] }); this.onmessage = null; this.onstate = null; this.ready = new Promise(r => this._ready = r);
    this.pc.onconnectionstatechange = () => { log('Connection: ' + this.pc.connectionState); this.onstate && this.onstate(this.pc.connectionState); };
    this.pc.oniceconnectionstatechange = () => log('ICE: ' + this.pc.iceConnectionState);
    this.pc.onicegatheringstatechange = () => log('Gathering: ' + this.pc.iceGatheringState);
    this.pc.onicecandidate = e => e.candidate && e.candidate.candidate && log('My address: ' + e.candidate.candidate.split(' ').slice(4, 5) + ' ' + e.candidate.candidate.split(' ').slice(6, 8).join(' '));
    this.pc.onicecandidateerror = e => log('Address error: ' + (e.errorText || e.errorCode) + ' ' + (e.address || '')); }
  _logRemote(sdp) { const c = candidateTypes(sdp); log_(this, 'Their code has ' + c.length + ' address(es): ' + (c.map(x => x.addr + ' ' + x.type).join(', ') || 'NONE')); }
  _wire(dc) { this.dc = dc; dc.onopen = () => this._ready(); dc.onmessage = e => this.onmessage && this.onmessage(e.data); dc.onclose = () => this.onstate && this.onstate('closed'); }
  send(s) { if (this.dc && this.dc.readyState === 'open') this.dc.send(s); }
  close() { this.pc.close(); }
  // Host: make the first code.
  async offer() {
    this._wire(this.pc.createDataChannel('g', { ordered: false, maxRetransmits: 0 })); // fast, may drop: good for live games
    await this.pc.setLocalDescription(await this.pc.createOffer()); await gathered(this.pc);
    this.sdp = this.pc.localDescription.sdp; return pack(this.sdp);
  }
  // Guest: take the host's code, make the reply code.
  async answer(code) {
    this.pc.ondatachannel = e => this._wire(e.channel);
    const osdp = await unpack(code); this._logRemote(osdp);
    await this.pc.setRemoteDescription({ type: 'offer', sdp: osdp });
    await this.pc.setLocalDescription(await this.pc.createAnswer()); await gathered(this.pc);
    this.sdp = this.pc.localDescription.sdp; return pack(this.sdp);
  }
  // Host: take the guest's reply.
  async finish(code) { const asdp = await unpack(code); this._logRemote(asdp); await this.pc.setRemoteDescription({ type: 'answer', sdp: asdp }); }
}

// Scan a QR from a camera stream. Uses the phone's built-in detector when there is one, else jsQR.
export function scan(stream, video, onCode) {
  video.srcObject = stream; video.setAttribute('playsinline', ''); video.play();
  const det = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let stop = false;
  const tick = async () => {
    if (stop) return;
    if (video.readyState >= 2) {
      try {
        let text = null;
        if (det) { const r = await det.detect(video); text = r[0] && r[0].rawValue; }
        else { cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0); const r = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); text = r && r.data; }
        if (text && text.startsWith('ML1:')) { stop = true; return onCode(text); }
      } catch {}
    }
    setTimeout(tick, 120);
  };
  tick(); return () => { stop = true; };
}
