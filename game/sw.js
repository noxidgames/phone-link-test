// Service worker: lets the game open with no internet and updates itself.
// V changes whenever any file of the game changes, so a new version is one clean switch: its own cache, filled before it takes over.
const V = 'sc-001ea86ec2';
const SETS = {"shell":[["./",0],["solo/",0],["duel/",0],["duel/index.html",29147],["duel/kit/src/client.js",4395],["duel/kit/src/room.js",4855],["duel/kit/src/session.js",2955],["duel/kit/web/link.js",11848],["duel/kit/web/ml.js",398],["duel/kit/web/pair.js",5817],["duel/kit/web/vendor/jsqr.js",256885],["duel/kit/web/vendor/qrcode.js",56694],["icon-180.png",5349],["icon-192.png",5741],["icon-512.png",16631],["icon-maskable-512.png",16555],["index.html",30274],["manifest.webmanifest",619],["solo/index.html",28986],["ui/fonts/LICENSE-OFL.txt",6235],["ui/fonts/barlow-condensed-latin-700-normal.woff2",22444],["ui/fonts/barlow-condensed-latin-800-italic.woff2",23780],["ui/fonts/barlow-semi-condensed-latin-600-normal.woff2",22984],["ui/mech_bruiser.webp",14032],["ui/mech_juggernaut.webp",17284],["ui/mech_strider.webp",12132],["ui/metal.webp",27696],["ui/part_arc.webp",6736],["ui/part_armour.webp",10194],["ui/part_blaster.webp",10754],["ui/part_earner.webp",12886],["ui/part_mobility.webp",15180],["ui/part_rocket.webp",11182],["ui/part_slug.webp",9600],["ui/rival_beetle.webp",43136],["ui/rival_boss.webp",55712],["ui/rival_crab.webp",44506],["ui/rival_duck.webp",46472],["ui/rival_hound.webp",42924],["ui/rival_mantis.webp",44812],["ui/rival_needle.webp",44668],["ui/rival_patchwork.webp",45220],["ui/rival_pompom.webp",44390],["ui/rival_rustbucket.webp",44122],["ui/rival_sentry.webp",44808],["ui/rival_viper.webp",43384],["ui/rival_warden.webp",50034],["ui/solo.webp",119514],["ui/team.webp",205966],["ui/versus.webp",162382],["vendor/ChakraPetch-500.woff2",9944],["vendor/ChakraPetch-700.woff2",9868],["vendor/Orbitron-600.woff2",11768],["vendor/Orbitron-800.woff2",11768],["vendor/fonts.css",1386],["vendor/three.min.js",603445]],"low":[["duel/d/low.js",371936],["solo/b/low.js",217592]],"mid":[["duel/a/round0.js",743901],["duel/a/round1.js",821943],["duel/a/round2.js",821832],["duel/a/round3.js",864095],["duel/a/round4.js",836121],["duel/a/round5.js",1376140],["duel/a/round6.js",896182],["duel/d/mid.js",377604],["solo/a/arena0.js",588320],["solo/a/arena1.js",715166],["solo/a/arena2.js",722807],["solo/a/arena3.js",674349],["solo/a/arena4.js",660624],["solo/a/arena5.js",797988],["solo/a/arena6.js",694864],["solo/a/beetle.js",1110450],["solo/a/boss.js",2408421],["solo/a/bruiser.js",2630610],["solo/a/crab.js",1353596],["solo/a/crowd.js",79864],["solo/a/duck.js",1249190],["solo/a/fx.js",228613],["solo/a/garage.js",273245],["solo/a/hound.js",1324004],["solo/a/juggernaut.js",3249885],["solo/a/mantis.js",1082817],["solo/a/needle.js",1005727],["solo/a/patchwork.js",1258298],["solo/a/pompom.js",1662955],["solo/a/rustbucket.js",1206276],["solo/a/sentry.js",1371578],["solo/a/strider.js",2927102],["solo/a/viper.js",753773],["solo/a/warden.js",934385],["solo/a/weapons.js",1132162],["solo/b/mid.js",308356]],"ultra":[["duel/d/ultra.js",401474],["duel/u/round0.js",1208977],["duel/u/round1.js",1363251],["duel/u/round2.js",1277222],["duel/u/round3.js",1798827],["duel/u/round4.js",1527374],["duel/u/round5.js",2203586],["duel/u/round6.js",1648420],["solo/b/ultra.js",329257],["solo/u/arena0.js",792468],["solo/u/arena1.js",881983],["solo/u/arena2.js",883496],["solo/u/arena3.js",1083084],["solo/u/arena4.js",1000868],["solo/u/arena5.js",978274],["solo/u/arena6.js",937791],["solo/u/beetle.js",1181110],["solo/u/boss.js",3390505],["solo/u/bruiser.js",2857122],["solo/u/crab.js",1431644],["solo/u/crowd.js",79864],["solo/u/duck.js",1318806],["solo/u/fx.js",299961],["solo/u/garage.js",382597],["solo/u/hound.js",1405888],["solo/u/juggernaut.js",3510029],["solo/u/mantis.js",1140185],["solo/u/needle.js",1104683],["solo/u/patchwork.js",1335618],["solo/u/pompom.js",1727327],["solo/u/real.js",158171],["solo/u/rustbucket.js",1289456],["solo/u/sentry.js",1437390],["solo/u/strider.js",3119034],["solo/u/viper.js",806457],["solo/u/warden.js",1039533],["solo/u/weapons.js",1194958]]};   // {shell:[[path,bytes]...], low:[...], mid:[...], ultra:[...]} paths from the game's folder
const PREF = 'sc-pref';
const root = new URL('./', self.registration.scope).href;
const abs = p => new URL(p, root).href;
const say = async m => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(m); };
const pref = async () => { try { const r = await (await caches.open(PREF)).match('pref'); return r ? await r.json() : {}; } catch (e) { return {}; } };
const setPref = async o => (await caches.open(PREF)).put('pref', new Response(JSON.stringify({ ...await pref(), ...o })));
// a graphics set: everything the shell needs plus the files of one look
const setOf = look => [...SETS.shell, ...(SETS[look] || [])];

self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SETS.shell.map(f => abs(f[0]))))));   // no skipWaiting: the front screen switches over when it is safe
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== V && k !== PREF) await caches.delete(k);
  await self.clients.claim();
  const p = await pref();
  if (p.offline) await fill(p.offline).catch(() => { });   // the new version fetches the look this phone downloaded before
})()));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(V), hit = await c.match(r);
    if (hit) return hit;
    const n = await fetch(r);
    if (n.ok && n.status === 200) c.put(r, n.clone());
    return n;
  })());
});

// download one look for play with no internet
let filling = null;
function fill(look) {
  if (filling) return filling;
  return filling = (async () => {
    const c = await caches.open(V), list = setOf(look), total = list.length;
    let done = 0, bytes = 0, failed = false;
    const next = async () => {
      while (list.length && !failed) {
        const [p, n] = list.shift(), u = abs(p);
        try { if (!await c.match(u)) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw 0; await c.put(u, r); } }
        catch (e) { failed = true; return; }
        done++; bytes += n; if (done % 3 === 0 || !list.length) say({ type: 'progress', done, total, bytes });
      }
    };
    await Promise.all([next(), next(), next()]);
    filling = null;
    if (failed) { say({ type: 'failed' }); throw 0; }
    await setPref({ offline: look }); say({ type: 'ready', look });
  })();
}
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'skip') self.skipWaiting();
  if (m.type === 'look') e.waitUntil(setPref({ look: m.look }));
  if (m.type === 'size') say({ type: 'size', bytes: setOf(m.look).reduce((a, f) => a + f[1], 0) });
  if (m.type === 'offline') e.waitUntil(fill(m.look).catch(() => { }));
});
