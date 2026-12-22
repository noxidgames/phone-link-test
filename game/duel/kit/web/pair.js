// Full-screen "link two phones" screens. Any game can use it:
//   const stop = pairPhones({ role: 'host' | 'join', onPeer(peer), onCancel() })
// It shows big plain steps, opens the camera by itself, and hands back a linked Peer.
import { Peer, openCamera, scan, candidateTypes } from './link.js';

const here = new URL('.', import.meta.url).href;
const loaded = {};
function loadScript(src) {
  return loaded[src] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });
}
export const loadQrLibs = () => Promise.all([loadScript(here + 'vendor/qrcode.js'), loadScript(here + 'vendor/jsqr.js')]);

const CSS = `
#mlPair{position:fixed;inset:0;z-index:99999;background:#10141c;color:#fff;font:600 18px/1.35 system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;padding:max(10px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:auto;text-align:center}
#mlPair h2{margin:4px 0;font-size:22px}#mlPair .big{font-size:20px;margin:6px 0}#mlPair .dim{opacity:.7;font-size:14px;font-weight:400}
#mlPair .qr{background:#fff;padding:0;border-radius:10px;width:min(96vw,62vh);aspect-ratio:1;display:none;margin:8px auto}
#mlPair .qr svg{display:block;width:100%;height:100%;shape-rendering:crispEdges}
#mlPair video{width:min(96vw,60vh);aspect-ratio:1;object-fit:cover;border-radius:10px;background:#000;display:none;margin:8px auto}
#mlPair button{font:inherit;font-weight:700;padding:15px 12px;margin:6px 0;width:min(96vw,420px);border:0;border-radius:10px;background:#2a8a5a;color:#fff}
#mlPair button.alt{background:#3a4660}#mlPair .bad{color:#ff7b7b}
#mlPair details{width:min(96vw,420px);margin-top:8px;text-align:left}#mlPair textarea{width:100%;height:56px;box-sizing:border-box;background:#000;color:#9f9;border:1px solid #444;font:12px monospace}`;

export function pairPhones({ role, onPeer, onCancel, title = 'LINK PHONES', diag = () => {} }) {
  if (!document.getElementById('mlPairCss')) { const st = document.createElement('style'); st.id = 'mlPairCss'; st.textContent = CSS; document.head.append(st); }
  const el = document.createElement('div'); el.id = 'mlPair';
  el.innerHTML = `<h2>${title}</h2><div class="big" id="mlMsg"></div><div class="qr" id="mlQr"></div><video id="mlVid" playsinline muted></video>
    <button id="mlNext" class="alt" style="display:none"></button><button id="mlCancel" class="alt">BACK</button>
    <details><summary class="dim">Camera not working? Copy and paste codes</summary><textarea id="mlMine" readonly placeholder="Your code"></textarea><textarea id="mlPaste" placeholder="Paste their code here"></textarea><button id="mlUse" class="alt">USE PASTED CODE</button></details>
    <div class="dim" id="mlInfo"></div>`;
  document.body.append(el);
  const $ = id => el.querySelector('#' + id);
  let peer, stream, stopScan, dead = false, shown = '';
  const msg = t => $('mlMsg').innerHTML = t;
  const showQr = code => {
    shown = code; $('mlMine').value = code; $('mlVid').style.display = 'none';
    const q = window.qrcode(0, 'L'); q.addData(code, 'Alphanumeric'); q.make();
    $('mlQr').innerHTML = q.createSvgTag({ scalable: true, margin: 4 }); $('mlQr').style.display = 'block';
  };
  const startScan = () => {
    $('mlQr').style.display = 'none'; $('mlNext').style.display = 'none';
    if (!stream) { $('mlVid').style.display = 'none'; return msg('<span class="bad">No camera.</span><br>Open the paste box below.'); }
    $('mlVid').style.display = 'block'; stopScan && stopScan(); stopScan = scan(stream, $('mlVid'), onCode);
  };
  async function onCode(code) {
    try {
      $('mlVid').style.display = 'none';
      if (role === 'host') { msg('Connecting…'); await peer.finish(code); }
      else {
        msg('Making your code…'); const mine = await peer.answer(code);
        if (!candidateTypes(peer.sdp).some(x => x.type === 'host')) $('mlInfo').innerHTML = '<span class="bad">This phone found no Wi-Fi address. Is Wi-Fi on?</span>';
        showQr(mine); msg('<b>Show this to the HOST</b><br><span class="dim">Their camera scans it. Keep it steady and bright.</span>');
      }
    } catch (e) { msg('<span class="bad">That did not work: ' + e.message + '</span><br>Try again.'); startScan(); }
  }
  (async () => {
    await loadQrLibs();
    msg('Say <b>Allow</b> to the camera question…'); stream = await openCamera();
    peer = new Peer(diag);
    peer.ready.then(() => { if (dead) return; cleanup(); onPeer(peer); });
    setTimeout(() => { if (!dead && !peer.isOpen) $('mlInfo').innerHTML = 'Still not linked after 20 seconds. Are you both on the same Wi-Fi?'; }, 20000);
    if (role === 'host') {
      msg('Making your code…'); const code = await peer.offer();
      if (!candidateTypes(peer.sdp).some(x => x.type === 'host')) $('mlInfo').innerHTML = '<span class="bad">This phone found no Wi-Fi address. Is Wi-Fi on?</span>';
      showQr(code); msg('<b>1.</b> Friend taps JOIN and scans this.');
      $('mlNext').textContent = '2. NOW SCAN THEIR CODE'; $('mlNext').style.display = 'block'; $('mlNext').onclick = () => { msg('<b>Scan the code on their phone</b>'); startScan(); };
    } else { msg('<b>Scan the HOST\'s code</b>'); startScan(); }
  })().catch(e => msg('<span class="bad">' + e.message + '</span>'));
  $('mlUse').onclick = () => onCode($('mlPaste').value);
  function cleanup() { dead = true; stopScan && stopScan(); stream && stream.getTracks().forEach(t => t.stop()); el.remove(); }
  $('mlCancel').onclick = () => { cleanup(); try { peer && peer.close(); } catch {} onCancel && onCancel(); };
  return { close() { cleanup(); }, get code() { return shown; }, get peer() { return peer; }, paste: onCode };
}
