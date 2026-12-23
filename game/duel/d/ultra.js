{
if(typeof THREE==='undefined'){document.getElementById('load').textContent='Could not load the 3D engine. Check your connection.';throw new Error('no three')}
const T=THREE,$=id=>document.getElementById(id),host=$('stage');
const fmt=n=>Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',');
/* ---------- storage (falls back to memory if the browser blocks it) ---------- */
const mem={};const store={get(k){try{return localStorage.getItem(k)}catch(e){return mem[k]||null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){mem[k]=v}},del(k){try{localStorage.removeItem(k)}catch(e){delete mem[k]}}};
/* ---------- tuning knobs (fight dynamics) ---------- */
const TUNE_DEF={rhp:1,rdmg:1,rrate:1,dodge:1,mydmg:1,prize:1.5};
const TUNE_LABEL={rhp:'RIVAL HEALTH',rdmg:'RIVAL DAMAGE',rrate:'RIVAL FIRE RATE',dodge:'PERFECT-DODGE WINDOW',mydmg:'YOUR DAMAGE',prize:'PRIZE SIZE'};
let tune=Object.assign({},TUNE_DEF);try{Object.assign(tune,JSON.parse(store.get('sc_tune')||'{}'))}catch(e){}
/* ---------- economy constants (first drafts; re-run the simulator before locking) ---------- */
const DAYS=10,START=1000,INTEREST=.04,EARN_YIELD=.10,EARN_DECAY=.06,EJECT_COST=.35,REPAIR_PER_HP=.9,FIGHT_LEN=45,SELL=.6,FEE=0;
const WT=['blaster','slug','rocket','arc'],isW=t=>WT.includes(t);
const COST={blaster:[170,270,410],slug:[220,340,490],rocket:[255,380,550],arc:[240,365,525],armour:[170,255,380],mobility:[130,215,340],earner:[255,380,550]};
const NAME={blaster:'PULSE BLASTER',slug:'SLUG CANNON',rocket:'ROCKET RACK',arc:'ARC BEAM',armour:'ARMOUR',mobility:'MOBILITY',earner:'EARNER'};
const SHORT={blaster:'PULSE',slug:'SLUG',rocket:'ROCKET',arc:'ARC',armour:'ARMOUR',mobility:'MOBILITY',earner:'EARNER'};
const DESC={blaster:'Fast energy bolts. Never slow, easy to aim',slug:'Slow heavy kinetic shots. Huge hit, big shake',rocket:'Homing rockets with a blast. Hard to miss',arc:'Steady beam while lined up. Overheats, then cools',armour:'+20 health per level',mobility:'Faster slide, wider perfect-dodge window',earner:'Pays 10% of cost each fight, loses value'};
const WS={blaster:{dmg:[1.8,2,2],int:[.28,.2,.14],spd:90,acc:.7},slug:{dmg:[9,13,15],int:[1.1,1,.85],spd:55,acc:.65},rocket:{dmg:[12,16,22],int:[1.6,1.4,1.2],spd:38,acc:.9},arc:{dps:[7,11,16],heat:[3,3.5,4],acc:.8}};
const wDps=(t,l)=>{const w=WS[t];return(w.dps?w.dps[l-1]:w.dmg[l-1]/w.int[l-1])*w.acc};
const curve=n=>10*1.05**(n-1),reward=n=>170*1.06**(n-1),power=c=>10*(1+c/600)**.85;
const RN=[['POM-POM','BUBBLE BEETLE','WOBBLE DUCK'],['RUSTBUCKET','TIN SENTRY','PATCHWORK'],['SIEGE CRAB','SPIKE HOUND','WARDEN'],['NEEDLE','CRIMSON MANTIS','SHADE VIPER']];
const OPP={easy:{n:'EASY',om:.75,rm:.6},std:{n:'STANDARD',om:1,rm:1},hard:{n:'HARD',om:1.45,rm:1.2},deadly:{n:'DEADLY',om:1.9,rm:1.5}};
function hash(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* ---------- game state ---------- */
let G=null,F=null,sel='std',mode='menu';
function newRun(code){testMode=false;G={v:2,wounds:[],chassis:(G&&G.chassis)||'bruiser',paint:(G&&G.paint)||0,code,day:1,vault:START,cash:0,slots:[null,null,null,null],bill:0,hpLoss:0,ejects:3,fights:0,wins:0,winnings:0,bonus:0,interest:0,earned:0,perf:0,shots:0,hits:0,destroyed:0,done:false,bossTries:3,champ:false,bossBonus:0}}
const newCode=()=>'PILOT-'+String(1000+Math.floor(Math.random()*9000));
let testMode=false;
function save(){if(!testMode)store.set('sc_save',JSON.stringify(G))}
function load(){try{const s=JSON.parse(store.get('sc_save')||'null');return s&&s.v===2&&!s.done?s:null}catch(e){return null}}
const lv=t=>Math.min(6,G.slots.reduce((a,s)=>a+(s&&s.type===t?s.lvl:0),0));
const weapons=()=>G.slots.map((s,i)=>s&&isW(s.type)?{type:s.type,lvl:s.lvl,slot:i}:null).filter(Boolean);
const funds=()=>G.cash+G.vault;
function spend(c){const u=Math.min(G.cash,c);G.cash-=u;G.vault-=c-u}
const earnerPay=()=>G.slots.reduce((a,s)=>a+(s&&s.type==='earner'?s.paid*EARN_YIELD:0),0);
const combatVal=()=>G.slots.reduce((a,s)=>a+(s&&s.type!=='earner'?s.val:0),0);
const mechVal=()=>Math.max(0,G.slots.reduce((a,s)=>a+(s?s.val:0),0)-G.bill);
const CHS={
 bruiser:{n:'BRUISER',tag:'ALL-ROUNDER',hp:100,slide:1,hit:0,sc:[1,1,1],bar:[3,3,3],d:'Balanced. Decent armour, decent speed, a fair target.'},
 strider:{n:'STRIDER',tag:'FAST AND NIMBLE',hp:70,slide:1.4,hit:-.8,sc:[.84,1.07,.9],bar:[2,5,5],d:'Slides fast and presents a narrow target, but very little armour.'},
 juggernaut:{n:'JUGGERNAUT',tag:'SLOW TANK',hp:150,slide:.7,hit:.9,sc:[1.26,.98,1.14],bar:[5,2,1],d:'Loads of armour. Slow to move and a wide target.'}};
const CHK=['bruiser','strider','juggernaut'];
const PAINTS=[['STEEL',0xB9C3D3,0x2DC4E8],['CRIMSON',0xC23A3A,0xFF8A3D],['FOREST',0x4F7A4A,0xA8E05F],['GOLD',0xD9A82A,0x2A2A2A],['VIOLET',0x7A55C9,0xFF3DDC],['SNOW',0xE8EEF5,0xFF5577]];
const CHA=()=>CHS[(G&&G.chassis)||'bruiser']||CHS.bruiser;
const maxHP=()=>CHA().hp+20*lv('armour');
const startHP=()=>Math.max(15,maxHP()-G.hpLoss);
const hpRate=()=>REPAIR_PER_HP*(1+combatVal()/800);
const myDpsEst=()=>{const w=weapons();return(w.length?w.reduce((a,s)=>a+wDps(s.type,s.lvl),0):4.5)*tune.mydmg};
function opponent(type,day){
 const o=OPP[type],r=rng(hash(G.code+':'+day+':'+type)),jit=.92+r()*.16,pj=.85+r()*.3;
 const mp=power(combatVal()),op=(.5*curve(day)+.5*mp)*o.om*jit,dps=myDpsEst();
 const hp=o.om*jit*(.4*10*curve(day)+.6*26*dps)*tune.rhp;
 const dmg=12*Math.pow(op/10,.35)*tune.rdmg,gap=Math.max(1.3,2.6/Math.sqrt(o.om))/tune.rrate;
 const ttkR=hp/dps,ttkMe=startHP()/(.4*dmg/gap),ratio=ttkMe/ttkR;
 const tl=ratio>2?0:ratio>1.2?1:ratio>.8?2:3,threat=['LOW','MEDIUM','HIGH','DEADLY'][tl];
 const prize=reward(day)*(op/curve(day))**.3*o.rm*pj*tune.prize*(1+.35*tl);
 const tier={easy:0,std:1,hard:2,deadly:3}[type];
 const variant=Math.floor(rng(hash(G.code+':v:'+day+':'+type))()*3);
 return{type,tier,variant,name:RN[tier][variant],hp,dmg,gap:gap/(1+.05*tl),prize,threat,tl,om:o.om,spd:Math.pow(o.om,.8)*(1+.08*tl)}}
/* ---------- sound engine: plays the ready-made bank (02a) and the music (02b) ----------
   Rest of the game uses: sfx(name, pan -1..1, weapon level), arcHum(on), audioInit(), sndOn, MG, mStep/nextT. */
let AC=null,MG=null,SX=null,MU=null,MD=null,SY=null,RV=null,CR=null,sndOn=true,lastS={},lastV={},arcN=null,lastW=0,lastCheer=0,nextT=0,mStep=0,loopT=null,track=null;
/* the bank is worked out in the background from page load, so it is ready before the first fight */
const BANK={},ABUF={},BCOUNT={};let bankLeft=1;
const bankPut=r=>{BANK[r.name+r.v]=r;bankLeft--;if(AC)bankBuf(r.name+r.v)};
function bankBuf(k){const r=BANK[k];if(!r)return null;if(!ABUF[k]){const b=AC.createBuffer(r.ch.length,r.ch[0].length,r.sr);r.ch.forEach((c,i)=>b.getChannelData(i).set(c));ABUF[k]=b;r.ch=[]}return ABUF[k]}
function bankLoad(){const B=soundBank(),todo=B.list.slice();Object.assign(BCOUNT,B.counts);bankLeft=todo.length;
 const slow=()=>{const j=todo.shift();if(!j)return;if(!BANK[j[0]+j[1]])bankPut(B.render(j[0],j[1]));setTimeout(slow,12)};
 try{const w=new Worker(URL.createObjectURL(new Blob(['const B=('+soundBank+')();for(const[n,v]of B.list){const r=B.render(n,v);postMessage(r,r.ch.map(c=>c.buffer))}'],{type:'text/javascript'})));
  w.onmessage=e=>{bankPut(e.data);if(bankLeft<=0)w.terminate()};w.onerror=()=>{w.terminate();slow()}}catch(e){slow()}}
setTimeout(bankLoad,0);
const gn=(v,to)=>{const g=AC.createGain();g.gain.value=v;g.connect(to);return g};
function audioInit(){
 if(AC){if(AC.state!=='running')AC.resume();return}
 try{AC=new(window.AudioContext||window.webkitAudioContext)();
  /* effects -> glue compressor -> MG (on/off) -> limiter. Music skips the compressor (it roughened held notes)
     and loses its lowest rumble, which phone speakers can only buzz at */
  const lim=AC.createDynamicsCompressor();lim.threshold.value=-5;lim.knee.value=2;lim.ratio.value=20;lim.attack.value=.001;lim.release.value=.09;lim.connect(gn(.8,AC.destination));
  const cp=AC.createDynamicsCompressor();cp.threshold.value=-12;cp.knee.value=12;cp.ratio.value=3;cp.attack.value=.006;cp.release.value=.16;cp.connect(gn(1.25,MG=gn(sndOn?.8:0,lim)));const FXB=gn(.8,cp);
  SX=gn(1,FXB);MD=gn(1,MG);const rum=AC.createBiquadFilter();rum.type='highpass';rum.frequency.value=70;rum.connect(MD);MU=gn(.4,rum);SY=gn(1,MU);CR=gn(1,FXB);
  /* one shared room echo, built from fading noise */
  const cv=AC.createConvolver(),n=Math.floor(AC.sampleRate*1.5),ir=AC.createBuffer(2,n,AC.sampleRate);for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;for(let i=0;i<n;i++){const u=i/n;lp+=((Math.random()*2-1)-lp)*(.55-.42*u);d[i]=lp*Math.pow(1-u,2.6)*Math.min(1,i/400)}}
  cv.buffer=ir;RV=gn(1,cv);cv.connect(gn(.5,FXB));
  for(const k in BANK)bankBuf(k);
  nextT=AC.currentTime+.1;loopT=setInterval(sched,100)}catch(e){console.error('audio',e);AC=null}}
['pointerdown','pointerup','keydown'].forEach(n=>document.addEventListener(n,audioInit));
/* silence when the phone is locked or the tab is hidden */
document.addEventListener('visibilitychange',()=>{if(!AC)return;if(document.hidden)AC.suspend();else AC.resume()});
/* play one buffer. o: v=variation, rate, semi, pan, send=echo, dest, dur=cut short, atk=fade in, off */
function pl(name,t,vol,o={}){const b=bankBuf(name+(o.v||0));if(!b)return null;const s=AC.createBufferSource(),g=AC.createGain();s.buffer=b;
 const rate=(o.rate||1)*(o.semi?2**(o.semi/12):1);s.playbackRate.value=rate;
 if(o.atk){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+o.atk)}else g.gain.setValueAtTime(vol,t);
 if(o.dur&&o.dur<b.duration/rate){g.gain.setValueAtTime(vol,t+o.dur);g.gain.linearRampToValueAtTime(0,t+o.dur+.03)}
 s.connect(g);let out=g;if(o.pan&&AC.createStereoPanner){const p=AC.createStereoPanner();p.pan.value=o.pan;g.connect(p);out=p}
 out.connect(o.dest||SX);if(o.send){const e=AC.createGain();e.gain.value=o.send;out.connect(e);e.connect(RV)}s.start(t);if(o.dur&&o.dur<b.duration/rate)s.stop(t+o.dur+.04);return s}
/* next variation, never the same one twice running */
function pickV(n,from,count){let v=from+Math.floor(Math.random()*count);if(count>1&&v===lastV[n])v=from+(v-from+1)%count;lastV[n]=v;return v}
/* volume, echo, shortest gap between repeats (ms), and how far the music ducks under it */
const SV={click:[.5],blaster:[.3,.03],slug:[.62,.14],rocket:[.42,.1],hit:[.24,.04,55],crit:[.5,.1,70],hitslug:[.52,.12,60],rockethit:[.6,.18,60],thud:[.4,.12,60],ouch:[.85,.16,80,.45],brk:[.7,.25,90,.6],boom:[.9,.35,40,.4],
 step:[.3,.05,120],stepr:[.16,.12,120],warn:[.34,.1,140],laser:[.36,.12],perfect:[.4,.3],go:[.62,.25,0,.6],win:[.6,.3,0,.35],lose:[.6,.3,0,.35],coin:[.5,.1],eject:[.75,.2,0,.5]};
function sfx(n,pan=0,lvl=1){if(!AC||!sndOn)return;const c=SV[n];if(!c||!BCOUNT[n])return;const now=performance.now();if(now-(lastS[n]||-1e9)<(c[2]||0))return;lastS[n]=now;
 const gun=n==='blaster'||n==='slug'||n==='rocket';if(gun){if(now-lastW<22)return;lastW=now}
 const t=AC.currentTime+.005,v=gun?pickV(n,4*(Math.max(1,Math.min(3,lvl))-1),4):pickV(n,0,BCOUNT[n]);
 pl(n,t,c[0]*(.9+Math.random()*.2),{v,rate:gun||c[2]?.96+Math.random()*.08:1,pan,send:c[1]});
 if(c[3]){const g=MD.gain;g.cancelScheduledValues(t);g.setTargetAtTime(c[3],t,.015);g.setTargetAtTime(1,t+.22,.18)}
 if(n==='perfect'||n==='brk'||n==='win'||n==='go')crowdShout('cheer',n==='win'?.55:n==='go'?.34:.3);else if(n==='ouch')crowdShout('ooh',.26);else if(n==='lose')crowdShout('ooh',.45)}
function crowdShout(k,vol){const now=performance.now();if(now-lastCheer<(vol>.4?0:2200)||mode!=='fight')return;lastCheer=now;pl(k,AC.currentTime+.09,vol,{v:pickV(k,0,BCOUNT[k]),rate:.94+Math.random()*.12,dest:CR,send:.15})}
function looper(name,dest){const b=bankBuf(name+'0');if(!b)return null;const s=AC.createBufferSource(),g=gn(0,dest);s.buffer=b;s.loop=true;s.connect(g);s.start();return{s,g}}
function arcHum(on){if(!AC)return;if(!arcN){if(!on)return;arcN=looper('arc',SX);if(!arcN)return}
 if(on&&F&&F.W){const w=F.W.find(w=>w.type==='arc');if(w)arcN.s.playbackRate.value=[1,1.1,1.22][w.lvl-1]||1}
 arcN.g.gain.setTargetAtTime(on&&sndOn?.3:0,AC.currentTime,on?.03:.05)}
/* no constant crowd murmur: the tester heard it as hiss under every fight. The crowd only cheers and gasps. */
function sched(){if(!AC||!sndOn||AC.state!=='running'){if(AC)nextT=Math.max(nextT,AC.currentTime);return}
 if(nextT<AC.currentTime)nextT=AC.currentTime+.03;
 while(nextT<AC.currentTime+.4){nextT+=stepMusic(mStep++,nextT)}}
/* ---------- sound bank: every sound is worked out here by maths, no recordings ----------
   soundBank() must stay self-contained (no outside variables): it is also run as text in a Web Worker,
   and by tools/audio/measure.mjs in Node.
   SFX/instrument recipe: [variations, stereo?, peak level, fn(v) -> Float32Array, sample rate?] */
function soundBank(){
 const PI=Math.PI,TAU=PI*2;let SR=32000,ps=1,ns=1,side=0;
 const rnd=()=>(ps=(ps*16807)%2147483647)/2147483647,rr=(a,b)=>a+(b-a)*rnd();   // recipe choices: same in both ears
 const nr=()=>(ns=(ns*48271)%2147483647)/2147483647,wn=()=>nr()*2-1;           // noise: differs per ear, gives width
 const buf=s=>new Float32Array(Math.ceil(s*SR));
 const blep=(p,d)=>p<d?(p/=d,p+p-p*p-1):p>1-d?(p=(p-1)/d,p*p+p+p+1):0;
 /* swept tone. f0 falls (or rises) to f1 with time constant pd; exponential decay dec */
 function tone(o,{t=0,f0,f1=f0,pd=.03,a=1,atk=.002,dec=.1,hold=0,type='sin',fm=0,fr=2,fd=.05,vib=0,vr=5.5,dur}){
  const s=Math.floor(t*SR),n=Math.min(o.length-s,Math.ceil((dur||atk+hold+dec*7)*SR));let p=type==='saw'||type==='sq'?rnd():0,mp=0;
  for(let i=0;i<n;i++){const x=i/SR;let f=f1+(f0-f1)*Math.exp(-x/pd);if(vib)f*=1+vib*Math.sin(TAU*vr*x);
   const e=(x<atk?.5-.5*Math.cos(PI*x/atk):x<atk+hold?1:Math.exp(-(x-atk-hold)/dec))*a,d=f/SR;p+=d;p-=Math.floor(p);let y;
   if(type==='sin'){if(fm){mp+=d*fr;y=Math.sin(TAU*p+fm*Math.exp(-x/fd)*Math.sin(TAU*mp))}else y=Math.sin(TAU*p)}
   else if(type==='saw')y=2*p-1-blep(p,d);
   else if(type==='sq')y=(p<.5?1:-1)+blep(p,d)-blep((p+.5)%1,d);
   else y=4*Math.abs(p-.5)-1;
   o[s+i]+=y*e}return o}
 /* state-variable filter run over a buffer; cut() gives the cutoff at time x */
 function filt(o,mode,cut,q=.7,s=0,n=o.length){let a=0,b=0,g=0,k=1/q,h=0;const fn=typeof cut==='function'?cut:null;
  for(let i=0;i<n;i++){if(i%16===0&&(fn||i===0)){g=Math.tan(PI*Math.min(.45,Math.max(20,fn?fn(i/SR):cut)/SR));h=1/(1+g*(g+k))}
   const x=o[s+i],hp=(x-(g+k)*a-b)*h,bp=g*hp+a;a=g*hp+bp;const lp=g*bp+b;b=g*bp+lp;o[s+i]=mode==='lp'?lp:mode==='hp'?hp:bp*k}return o}
 /* filtered noise burst */
 function noise(o,{t=0,a=1,atk=.002,hold=0,dec=.1,f0=1000,f1=f0,fd=.1,q=.7,m='lp',flut=0,fr=20,dur}){
  const s=Math.floor(t*SR),n=Math.min(o.length-s,Math.ceil((dur||atk+hold+dec*7)*SR));if(n<=0)return o;const b=new Float32Array(n);
  for(let i=0;i<n;i++)b[i]=wn();filt(b,m,x=>f1+(f0-f1)*Math.exp(-x/fd),q);
  let fl=0,ft=0;const st=Math.max(1,Math.round(SR/fr));
  for(let i=0;i<n;i++){const x=i/SR;if(flut){if(i%st===0)ft=nr();fl+=(ft-fl)*.004}
   o[s+i]+=b[i]*a*(x<atk?.5-.5*Math.cos(PI*x/atk):x<atk+hold?1:Math.exp(-(x-atk-hold)/dec))*(1-flut*fl)}return o}
 /* struck metal: a few damped resonances. Kept low and short on purpose so it reads as "heavy plate", not "bell" */
 function plate(o,t,a,f,dec,n=6,br=.6){const R=[1,1.58,2.24,2.92,3.9,5.1,6.7];for(let k=0;k<n;k++)tone(o,{t,f0:f*R[k]*rr(.95,1.05),a:a*Math.pow(br,k)*rr(.7,1),atk:.0015,dec:dec/(1+k*.55)});return o}
 /* falling bits: small dull knocks scattered in time */
 function debris(o,t,len,n,a,lo=220,hi=900){for(let k=0;k<n;k++){const u=Math.pow(rnd(),1.4),at=t+u*len,v=a*(1-u*.75)*rr(.4,1),f=rr(lo,hi);
   tone(o,{t:at,f0:f*1.1,f1:f,pd:.01,a:v,atk:.002,dec:rr(.012,.035)});noise(o,{t:at,a:v*.6,atk:.002,dec:.012,f0:f*2.5,m:'bp',q:1.2})}return o}
 const drive=(o,d)=>{const k=1/Math.tanh(d);for(let i=0;i<o.length;i++)o[i]=Math.tanh(o[i]*d)*k;return o};
 const mul=(o,f)=>{for(let i=0;i<o.length;i++)o[i]*=f(i/SR);return o};
 const mix=(o,b,g=1,s=0)=>{for(let i=0;i<b.length&&i+s<o.length;i++)o[i+s]+=b[i]*g;return o};
 /* fold the tail back over the start so the buffer loops with no join */
 function loop(o,xf){const x=Math.floor(xf*SR),n=o.length-x,r=o.slice(0,n);for(let i=0;i<x;i++){const u=i/x;r[i]=o[i]*Math.sqrt(u)+o[n+i]*Math.sqrt(1-u)}return r}
 /* clean tone built from chosen overtones only: nothing above what is asked for, so no fizz and no distortion.
    p = strength of overtone 1,2,3..; kd = how much faster the higher ones fade; det = chorus voices in cents */
 function add(o,{t=0,f,p,a=1,atk=.004,hold=0,dec=.2,kd=0,det=[0],rel=0}){const s=Math.floor(t*SR),n=Math.min(o.length-s,rel?Math.ceil((atk+hold+rel)*SR):Math.ceil((atk+hold+dec*8)*SR)),g=a/Math.sqrt(det.length);
  for(const c of det)for(let k=0;k<p.length;k++){if(!p[k])continue;const w=TAU*f*(k+1)*Math.pow(2,c/1200)/SR;if(w>PI*.8)continue;const q=2*Math.cos(w),ph=det.length>1?rnd()*TAU:0;let y2=Math.sin(ph-2*w),y1=Math.sin(ph-w),d1=1;const kk=Math.exp(-kd*k/SR),dd=Math.exp(-1/(dec*SR));let e=1;
   for(let i=0;i<n;i++){const y=q*y1-y2;y2=y1;y1=y;const x=i/SR;if(x>atk){d1*=kk;if(x>atk+hold&&!rel)e*=dd}const ev=x<atk?.5-.5*Math.cos(PI*x/atk):rel&&x>atk+hold?.5+.5*Math.cos(PI*Math.min(1,(x-atk-hold)/rel)):e;o[s+i]+=y*g*p[k]*ev*d1}}return o}
 const saw=(n,e)=>Array.from({length:n},(_,k)=>1/Math.pow(k+1,e)); /* n overtones falling away: bright but with a hard stop, so never fizzy */
 /* soft dark room baked into a sound (eight crossing echoes, high end soaked up) */
 function room(o,amt,fb=.72,damp=1600){const L=[1423,1777,2137,2503,2903,3301,3709,4127].map((x,i)=>Math.round((x+side*(37+i*11))*SR/44100)),D=L.map(l=>new Float32Array(l)),z=new Float32Array(8),k=1-Math.exp(-TAU*damp/SR),w=new Float32Array(o.length);let src=o.slice();
  for(const d of[173,331,547]){const l=Math.round((d+side*13)*SR/44100),b=new Float32Array(l);for(let i=0;i<src.length;i++){const j=i%l,v=b[j],y=v-.6*src[i];b[j]=src[i]+.6*y;src[i]=y}}
  for(let i=0;i<o.length;i++){let sum=0;for(let j=0;j<8;j++){const v=D[j][i%L[j]];z[j]+=(v-z[j])*k;sum+=z[j]}for(let j=0;j<8;j++)D[j][i%L[j]]=src[i]*.35+(z[j]-sum/4)*fb;w[i]=sum}
  for(let i=0;i<o.length;i++)o[i]+=w[i]*amt;return o}
 /* phone speakers play almost nothing under 150 Hz, so share the energy out between deep, body and bite.
    T = wanted share of each; gains are limited so a sound keeps its own character */
 /* a 4th value of 1 = level only, no squashing (used for everything the tester called distorted) */
 function balance(o,T){const x2=(b,m,f)=>filt(filt(b,m,f),m,f),lo=x2(o.slice(),'lp',160),hi=x2(o.slice(),'hp',1000),md=x2(x2(o.slice(),'hp',160),'lp',1000),n=o.length;let a=0,b=0,c=0;
  for(let i=0;i<n;i++){a+=lo[i]*lo[i];b+=md[i]*md[i];c+=hi[i]*hi[i]}
  const t=a+b+c||1,g=(w,e)=>Math.max(.25,Math.min(5,Math.sqrt(w*t/(e||1e-9)))),G=[g(T[0],a),g(T[1],b),g(T[2],c)];let m=0;
  for(let i=0;i<n;i++){o[i]=lo[i]*G[0]+md[i]*G[1]+hi[i]*G[2];m=Math.max(m,Math.abs(o[i]))}
  if(!T[3])for(let i=0;i<n;i++)o[i]=Math.tanh(o[i]/m*1.5);return o}
 /* sung vowel: buzzy source through three mouth resonances */
 const VOW={ah:[720,1150,2600],oh:[480,860,2400],ee:[320,2100,2800],oo:[340,760,2300]};
 function voice(o,t,dur,f0,f1,v,a,atk,rel){const n=Math.ceil(dur*SR),b=new Float32Array(n),r=new Float32Array(n),s=Math.floor(t*SR);let p=nr();const vr=4+nr()*3,vd=.012+nr()*.02,sc=.9+nr()*.25;
  for(let i=0;i<n;i++){const x=i/SR,f=(f0+(f1-f0)*Math.min(1,x/dur))*(1+vd*Math.sin(TAU*vr*x)),d=f/SR;p+=d;p-=Math.floor(p);b[i]=(2*p-1-blep(p,d))*.8+wn()*.12}
  VOW[v].forEach((F,k)=>{const c=b.slice();filt(c,'bp',F*sc,[7,9,9][k]);mix(r,c,[1,.6,.22][k])});
  for(let i=0;i<n;i++){const x=i/SR;if(s+i<o.length)o[s+i]+=r[i]*a*Math.min(1,x/atk,(dur-x)/rel)}return o}
 const saws=(o,f,cents,a,atk,hold,dec)=>{for(const c of cents)tone(o,{f0:f*Math.pow(2,(c+wn()*2)/1200),type:'saw',a:a/Math.sqrt(cents.length),atk,hold,dec,dur:o.length/SR});return o};

 /* ---- weapons (v>>2 = upgrade level 0..2, so each level sounds bigger) ---- */
 function blaster(v){const L=v>>2,o=buf(.3+.05*L),f=[1,.88,.76][L]*rr(.95,1.05);
  tone(o,{f0:300*f,f1:88*f,pd:.022,a:.9,atk:.0015,dec:.045+.012*L});
  tone(o,{f0:900*f,f1:210*f,pd:.028,a:.34,atk:.003,dec:.04,fm:2.4,fr:.5,fd:.04});
  noise(o,{a:.85,atk:.0015,dec:.028+.008*L,f0:2300*f,f1:500,fd:.03});
  noise(o,{t:.012,a:.2,atk:.01,dec:.07+.02*L,f0:900,f1:350,fd:.07,m:'bp',q:.8});
  if(L)tone(o,{f0:130*f,f1:58,pd:.03,a:.5*L/2,dec:.07});
  return filt(drive(o,1.8+.4*L),'lp',4200)}
 function slug(v){const L=v>>2,o=buf(1.15),f=[1,.9,.8][L]*rr(.95,1.05);
  tone(o,{f0:210*f,f1:46*f,pd:.035,a:1,atk:.0015,dec:.13+.03*L});tone(o,{f0:330*f,f1:120*f,pd:.03,a:.5,dec:.07});
  noise(o,{a:1.1,atk:.001,dec:.05,f0:4200,f1:500,fd:.04});noise(o,{t:.02,a:.42,atk:.01,dec:.17+.05*L,f0:1100,f1:160,fd:.16});
  drive(o,2.6+.5*L);
  const c=.30+.02*L; /* breech closing: two soft clunks */
  plate(o,c,.09,rr(170,190),.035,5);noise(o,{t:c,a:.06,atk:.003,dec:.02,f0:1400,m:'bp'});plate(o,c+.13,.11,rr(125,145),.045,5);noise(o,{t:c+.06,a:.03,atk:.03,dec:.03,f0:2200,m:'bp',q:2});
  return o}
 function rocket(v){const L=v>>2,o=buf(1.1),f=[1,.9,.8][L]*rr(.95,1.05);
  tone(o,{f0:260*f,f1:74*f,pd:.03,a:1,atk:.0015,dec:.1+.02*L});tone(o,{f0:520*f,f1:160*f,pd:.03,a:.45,dec:.06});noise(o,{a:1.7,atk:.001,dec:.045,f0:5200,f1:900,fd:.045});
  for(const[m,a]of[[1,.5],[2.01,.34],[3.02,.2],[4.05,.12],[5.1,.07]])tone(o,{t:.02,f0:118*f*m,f1:330*f*m,pd:.24,a,atk:.05,hold:.05,dec:.13+.02*L}); /* the rocket pulling away: a rising howl, not a rush of noise */
  noise(o,{t:.02,a:.35,atk:.02,dec:.09,f0:1300,f1:400,fd:.1});return drive(o,1.25)}
 function arc(){const o=buf(2.8);tone(o,{f0:100,type:'saw',a:.34,atk:.001,hold:3,dec:1,dur:2.8});tone(o,{f0:150.4,type:'sq',a:.16,atk:.001,hold:3,dec:1,dur:2.8});filt(o,'lp',900,.8);
  let g=0,h=0;const st=Math.round(SR/60);for(let i=0;i<o.length;i++){if(i%st===0)h=.55+.45*nr();g+=(h-g)*.02;o[i]*=g}
  for(let t=0;t<2.7;t+=.012+nr()*.07){const a=.15+nr()*.5;noise(o,{t,a,atk:.0015,dec:.004+nr()*.014,f0:900+nr()*2200,m:'bp',q:1.4})}
  noise(o,{a:.07,atk:.001,hold:3,dec:1,f0:1800,m:'bp',q:.6,dur:2.8});return loop(filt(balance(filt(drive(o,1.6),'lp',4200),[.2,.55,.25]),'hp',28),.6)}

 /* ---- impacts ---- */
 function hit(){const o=buf(.24),f=rr(.88,1.14);tone(o,{f0:260*f,f1:105*f,pd:.015,a:.8,dec:.035});plate(o,0,.32,185*f,.04,5,.65);noise(o,{a:.55,atk:.0015,dec:.02,f0:1900*f,f1:450,fd:.02});return drive(o,1.6)}
 function crit(){const o=buf(.55),f=rr(.92,1.08);tone(o,{f0:240*f,f1:64*f,pd:.03,a:1,dec:.1});plate(o,0,.4,150*f,.09,6,.72);noise(o,{a:.8,atk:.0015,dec:.045,f0:3400,f1:600,fd:.04});
  for(let k=0;k<4;k++)noise(o,{t:.02+k*rr(.018,.03),a:.35-.06*k,atk:.002,dec:.016,f0:rr(700,1700),m:'bp',q:1.6});return drive(debris(o,.09,.28,6,.14),2.1)}
 function hitslug(){const o=buf(.75),f=rr(.92,1.1);tone(o,{f0:190*f,f1:48*f,pd:.03,a:1,dec:.12});plate(o,.002,.45,118*f,.09,6,.7);noise(o,{a:.9,atk:.0015,dec:.06,f0:2600,f1:260,fd:.06});return drive(debris(o,.07,.42,9,.16),2.3)}
 function rockethit(){const o=buf(1),f=rr(.9,1.1);tone(o,{f0:230*f,f1:58*f,pd:.04,a:1,atk:.0015,dec:.15});tone(o,{f0:470*f,f1:130*f,pd:.04,a:.5,dec:.09});plate(o,.002,.4,128*f,.09,6,.72);noise(o,{a:1,atk:.001,dec:.05,f0:3800,f1:420,fd:.05});noise(o,{t:.03,a:.5,atk:.01,dec:.08,f0:900*f,f1:200,fd:.08});return drive(debris(o,.09,.5,11,.17),1.35)}
 function boom(){const o=buf(2),f=rr(.92,1.06);const hit=(t,a,g)=>{tone(o,{t,f0:240*f*g,f1:50*f*g,pd:.07,a,atk:.0015,dec:.3});tone(o,{t,f0:480*f*g,f1:112*f*g,pd:.06,a:a*.5,dec:.17});noise(o,{t,a:a*1.1,atk:.001,dec:.07,f0:4200,f1:380,fd:.06});plate(o,t+.002,a*.4,92*f*g,.16,7,.75)};
  hit(0,1,1);hit(.11,.6,.8);noise(o,{t:.05,a:.6,atk:.02,dec:.16,f0:800,f1:160,fd:.14});return drive(debris(o,.2,1.3,24,.2,240,1000),1.4)}
 /* the end of a mech. fail: its turbines run down and stutter. wreck: crack, a double thump you feel, then slabs of armour coming down.
    clank: one falling piece of armour, played as each piece lands */
 function fail(){const o=buf(1.35);for(const[m,a]of[[1,.5],[1.503,.26],[2.01,.16]])for(const c of[-6,6])tone(o,{f0:430*m*Math.pow(2,c/1200),f1:58*m,pd:.95,a,atk:.02,hold:.85,dec:.12,dur:1.35});
  mul(o,x=>{const g=x<.35?1:(Math.sin(TAU*(9*x-3.2*x*x))>-.25?1:.22);return g*(1-.45*x)});for(const[t,f]of[[.02,150],[.44,128],[.8,112]]){plate(o,t,.42,f,.07,5,.7);tone(o,{t,f0:f*1.6,f1:f*.45,pd:.03,a:.7,dec:.07})}return o}
 function wreck(){const o=buf(3.3),f=rr(.96,1.04);const hit=(t,a,g)=>{tone(o,{t,f0:250*f*g,f1:47*f*g,pd:.08,a,atk:.0012,dec:.36});tone(o,{t,f0:500*f*g,f1:108*f*g,pd:.07,a:a*.6,dec:.2});noise(o,{t,a:a*1.3,atk:.0008,dec:.055,f0:5200,f1:420,fd:.05});plate(o,t+.002,a*.45,84*f*g,.2,7,.76)};
  hit(0,1,1);hit(.1,.85,.84);hit(.27,.5,1.1);noise(o,{t:.06,a:.5,atk:.02,dec:.15,f0:850,f1:170,fd:.14});
  for(const[t,a,g]of[[.78,.34,150],[1.08,.4,122],[1.31,.26,176],[1.72,.62,88]]){const u=t*rr(.97,1.03);plate(o,u,a,g*f,.12,6,.72);tone(o,{t:u,f0:g*1.7,f1:g*.5,pd:.04,a:a*1.2,atk:.0015,dec:.12});noise(o,{t:u,a:a*.7,atk:.001,dec:.03,f0:2600,f1:500,fd:.03})}
  return drive(debris(o,.3,2.3,34,.17,260,1100),1.6)}
 function clank(){const o=buf(.6),f=rr(.8,1.25);plate(o,0,.6,138*f,.085,6,.72);tone(o,{f0:230*f,f1:66*f,pd:.03,a:.9,atk:.0015,dec:.08});noise(o,{a:.6,atk:.001,dec:.025,f0:2800,f1:600,fd:.03});plate(o,.11*rr(.8,1.3),.2,190*f,.04,4,.65);return debris(o,.08,.3,5,.1)}
 function thud(){const o=buf(.5),f=rr(.88,1.12);tone(o,{f0:150*f,f1:58*f,pd:.025,a:.9,dec:.07});noise(o,{a:.7,atk:.003,dec:.07,f0:900*f,f1:180,fd:.05});return drive(debris(o,.05,.3,7,.12,300,1100),1.7)}
 function ouch(){const o=buf(.85),f=rr(.93,1.08);tone(o,{f0:230*f,f1:50*f,pd:.045,a:1.1,dec:.15});plate(o,.002,.5,96*f,.14,6,.74);noise(o,{a:1,atk:.0015,dec:.07,f0:3200,f1:320,fd:.07});
  for(let k=0;k<7;k++)plate(o,.1+k*rr(.035,.05),.13*(1-k*.12),rr(210,300),.022,4);return filt(drive(o,3.2),'lp',3600)}
 function brk(){const o=buf(1.35),f=rr(.92,1.08);tone(o,{f0:200*f,f1:52*f,pd:.04,a:1,dec:.12});noise(o,{a:1,atk:.0015,dec:.06,f0:3800,f1:500,fd:.06});
  let t=.03;for(let k=0;k<11;k++){noise(o,{t,a:.5*(1-k*.06),atk:.003,dec:rr(.01,.025),f0:rr(500,1500),m:'bp',q:2.2});t+=rr(.012,.034)}
  plate(o,.62*rr(.9,1.1),.4,130*f,.07,6,.7);noise(o,{t:.62,a:.2,atk:.003,dec:.05,f0:900});plate(o,.86*rr(.96,1.04),.2,155*f,.05,5,.7);return drive(debris(o,.15,.9,10,.1),2)}
 function stp(){const o=buf(.42),f=rr(.9,1.1);noise(o,{a:.1,atk:.05,dec:.02,f0:650*f,f1:1100*f,fd:.05,m:'bp',q:3});tone(o,{t:.05,f0:165*f,f1:62*f,pd:.022,a:1,atk:.003,dec:.055});plate(o,.052,.2,140*f,.035,4,.6);noise(o,{t:.05,a:.4,atk:.003,dec:.045,f0:750,f1:200,fd:.04});return drive(o,1.6)}
 function stepr(){return filt(stp(),'lp',950)}

 /* ---- cues ---- */
 function warn(){const o=buf(.42);for(const[t,f]of[[0,330],[.13,247]]){tone(o,{t,f0:f,type:'sq',a:.35,atk:.006,hold:.07,dec:.03});tone(o,{t,f0:f*1.006,type:'saw',a:.35,atk:.006,hold:.07,dec:.03});tone(o,{t,f0:f/2,a:.4,atk:.006,hold:.07,dec:.03})}return filt(drive(o,1.4),'lp',1900,.9)}
 function laser(){const o=buf(1.25);const up=x=>Math.min(1,x/.95);tone(o,{f0:95,f1:560,pd:.75,type:'saw',a:.35,atk:.7,hold:.22,dec:.05});tone(o,{f0:96,f1:568,pd:.75,type:'saw',a:.35,atk:.7,hold:.22,dec:.05});noise(o,{a:.4,atk:.8,hold:.12,dec:.05,f0:300,f1:3200,fd:.8,m:'bp',q:2});
  filt(o,'lp',x=>350+3000*up(x)**2,1.2);mul(o,x=>.72+.28*Math.sin(TAU*(8*x+14*x*x)));return drive(o,1.6)}
 function perfect(){const o=buf(.95);[[0,659.3],[.075,987.8],[.15,1318.5]].forEach(([t,f],k)=>{tone(o,{t,f0:f,a:.5-.06*k,atk:.004,dec:.17,fm:1.1,fr:2,fd:.09});tone(o,{t,f0:f/2,a:.25,atk:.005,dec:.11})});noise(o,{a:.05,atk:.05,dec:.12,f0:2500,f1:7000,fd:.1,m:'bp'});return o}
 const brass=(o,t,f,h,a=.3)=>{for(const c of[-7,0,7])tone(o,{t,f0:f*.97*Math.pow(2,c/1200),f1:f*Math.pow(2,c/1200),pd:.03,type:'saw',a,atk:.015,hold:h,dec:.12})};
 function win(){const o=buf(2.3);[[0,0],[.16,0],[.24,0],[.4,5],[.64,3],[.8,7]].forEach(([t,s],k)=>{const f=146.8*Math.pow(2,s/12),h=k===5?.75:.09;brass(o,t,f,h);brass(o,t,f*1.498,h,.2);if(k===5){brass(o,t,f*2,h,.22);brass(o,t,f*1.26,h,.16)}tone(o,{t,f0:150,f1:55,pd:.03,a:.6,dec:.09});noise(o,{t,a:.2,dec:.07,f0:2000,m:'bp'})});filt(o,'lp',2600,.8);return drive(o,1.5)}
 function lose(){const o=buf(2.6);[[0,3],[.3,2],[.6,0],[.95,-5]].forEach(([t,s],k)=>{const f=146.8*Math.pow(2,s/12);for(const c of[-9,9])tone(o,{t,f0:f*Math.pow(2,c/1200),f1:f*(k===3?.94:1),pd:.8,type:'saw',a:.32,atk:.03,hold:k===3?.55:.16,dec:k===3?.3:.08});tone(o,{t,f0:f/2,a:.4,atk:.02,hold:.2,dec:.15})});filt(o,'lp',x=>1600-420*x,.9);tone(o,{t:.95,f0:120,f1:38,pd:.08,a:.9,dec:.3});return drive(o,1.5)}
 function coin(){const o=buf(.55);[0,.06,.13].forEach((t,k)=>{const f=[740,880,1175][k]*rr(.99,1.01);tone(o,{t,f0:f,a:.4,atk:.002,dec:.055+.04*(k===2),fm:.9,fr:2.7,fd:.03});noise(o,{t,a:.13,atk:.002,dec:.014,f0:2600,m:'bp',q:1.5})});tone(o,{f0:220,f1:110,pd:.02,a:.4,dec:.03});return o}
 function click(){const o=buf(.12),f=rr(.95,1.05);tone(o,{f0:420*f,f1:210*f,pd:.012,a:.8,atk:.0025,dec:.018});noise(o,{a:.3,atk:.002,dec:.01,f0:1500,m:'bp',q:1});tone(o,{t:.028,f0:300*f,a:.3,atk:.002,dec:.014});return o}
 function go(){const o=buf(1.3);brass(o,0,220,.34,.34);brass(o,0,330,.34,.26);brass(o,0,110,.34,.3);filt(o,'lp',x=>900+3200*Math.exp(-x*5),1);tone(o,{f0:190,f1:44,pd:.05,a:1,dec:.22});noise(o,{a:.5,dec:.12,f0:3500,f1:400,fd:.1});return drive(o,1.9)}
 function eject(){const o=buf(1.5);tone(o,{f0:200,f1:50,pd:.03,a:1,dec:.09});noise(o,{a:.7,dec:.05,f0:3000,f1:500,fd:.05});noise(o,{t:.05,a:.8,atk:.12,hold:.25,dec:.28,f0:350,f1:2300,fd:.5,m:'bp',q:.9,flut:.4,fr:40});tone(o,{t:.05,f0:140,f1:620,pd:.6,type:'saw',a:.14,atk:.1,hold:.3,dec:.2});return filt(drive(o,1.9),'lp',4500)}

 /* ---- crowd: a few dozen separate made-up voices, each with its own pitch and vowel ---- */
 function plk(){const o=buf(.9);add(o,{f:220,p:[1,.55,.4,.3,.2,.14,.1,.07,.05,.035],atk:.002,dec:.16,kd:3.2});return room(o,.16)}
 function cheer(){const o=buf(2.9);for(let k=0;k<30;k++){const f=130+nr()*190,t=nr()*nr()*.35;voice(o,t,1+nr()*1.4,f*.85,f*(1.1+nr()*.35),nr()<.7?'ah':'ee',.2+nr()*.25,.16,.7)}
  noise(o,{a:.75,atk:.28,hold:.35,dec:.55,f0:900,f1:1500,fd:.4,m:'bp',q:.6,flut:.35,fr:8,dur:2.9});for(let k=0;k<70;k++)noise(o,{t:.2+nr()*2.1,a:.3*nr(),atk:.002,dec:.012,f0:1000+nr()*900,m:'bp',q:1.1});return mul(o,x=>Math.min(1,(2.9-x)/.9))}
 function ooh(){const o=buf(1.7);for(let k=0;k<26;k++){const f=120+nr()*160;voice(o,nr()*.13,.8+nr()*.6,f*1.25,f*.8,nr()<.7?'oh':'oo',.3+nr()*.2,.07,.5)}noise(o,{a:.4,atk:.08,hold:.15,dec:.3,f0:900,f1:480,fd:.4,m:'bp',q:.7});return mul(o,x=>Math.min(1,(1.7-x)/.5))}

 /* ---- music: drums ---- */
 function kick(){const o=buf(.36);tone(o,{f0:210,f1:58,pd:.035,a:1,atk:.0015,hold:.03,dec:.075});tone(o,{f0:330,f1:165,pd:.03,a:.45,atk:.0015,dec:.045});tone(o,{f0:2400,f1:300,pd:.005,a:.4,atk:.001,dec:.01});return o}
 function kickh(){const o=buf(.4);tone(o,{f0:260,f1:60,pd:.036,a:1,atk:.0015,hold:.045,dec:.08});tone(o,{f0:460,f1:180,pd:.03,a:.55,atk:.0015,dec:.055});tone(o,{f0:3000,f1:350,pd:.006,a:.5,atk:.001,dec:.012});return o}
 function snare(){const o=buf(.3);tone(o,{f0:290,f1:195,pd:.02,a:.8,dec:.06});tone(o,{f0:470,f1:335,pd:.02,a:.4,dec:.04});noise(o,{a:.9,atk:.001,dec:.045,f0:1900,m:'bp',q:.6});return filt(o,'lp',7000)}
 function clap(){const o=buf(.3);for(const t of[0,.011,.023])noise(o,{t,a:.7,atk:.001,dec:.006,f0:1500,m:'bp',q:1});noise(o,{t:.032,a:.8,atk:.001,dec:.04,f0:1600,m:'bp',q:.9});return filt(o,'lp',6500)}
 function hatc(){const o=buf(.1);for(const m of[1,1.34,1.79,2.17,2.63])tone(o,{f0:3150*m*rr(.99,1.01),a:.3/m,atk:.001,dec:.011});return o} /* cymbals are tiny rings, not noise */
 function hato(){const o=buf(.25);for(const m of[1,1.34,1.79,2.17,2.63])tone(o,{f0:2900*m*rr(.99,1.01),a:.3/m,atk:.0015,dec:.032});return o}
 function perc(){const o=buf(.5),f=rr(.85,1.2);add(o,{f:215*f,p:[1,0,.22],atk:.002,dec:.06,kd:12});noise(o,{a:.2,atk:.002,dec:.012,f0:700,m:'bp'});return room(o,.2)}
 function tom(){const o=buf(.6);tone(o,{f0:240,f1:105,pd:.06,a:1,atk:.002,dec:.12});tone(o,{f0:420,f1:210,pd:.05,a:.25,dec:.06});return room(o,.15)}
 function heart(){const o=buf(.5);for(const[t,a]of[[0,1],[.17,.7]]){tone(o,{t,f0:130,f1:64,pd:.035,a,atk:.008,dec:.075});tone(o,{t,f0:240,f1:128,pd:.035,a:a*.4,atk:.008,dec:.05})}return o}
 function crash(){const o=buf(1.6);for(const m of[1,1.41,1.83,2.29,2.74,3.36,4.1])tone(o,{f0:980*m,a:.35/m,atk:.002,dec:.28/Math.sqrt(m)});return room(o,.3,.75)}
 function impact(){const o=buf(1.8);tone(o,{f0:220,f1:55,pd:.09,a:1,atk:.002,dec:.35});tone(o,{f0:440,f1:112,pd:.08,a:.45,atk:.002,dec:.2});noise(o,{a:.7,atk:.001,dec:.05,f0:2600,f1:300,fd:.05});return room(o,.25,.7)}
 function riser(){const o=buf(3.6);for(const c of[1,1.006,1.5])add2(o,c);return mul(filt(o,'lp',x=>400+1300*x),x=>.7+.3*Math.cos(TAU*x*(3+x*2)))}
 const add2=(o,c)=>tone(o,{f0:110*c,f1:440*c,pd:2.6,type:'saw',a:.4,atk:3.3,dec:.03,dur:3.5});
 /* ---- music: pitched, each rendered at one note and re-pitched on playback ---- */
 function bass(){const o=buf(.6);return add(o,{f:55,p:saw(24,.8).map((x,k)=>k?x:.5),atk:.004,hold:.11,dec:.1,kd:1.1})}
 function growl(v){const o=buf(.65);add(o,{f:55,p:saw(44,.9).map((x,k)=>k?x:.5),atk:.004,hold:.24,dec:.08});const r=[2.2,4.4,6.6][v%3];return filt(o,'lp',x=>320+2100*Math.pow(.5-.5*Math.cos(TAU*r*x+.6),1.5),1.5)}
 function stab(){const o=buf(1);add(o,{f:220,p:saw(14,1),atk:.003,hold:.05,dec:.13,kd:1.4,det:[-8,0,7]});return room(o,.18)}
 function lead(){const o=buf(.9);add(o,{f:220,p:saw(14,1).map((x,k)=>k%2?x*.7:x),atk:.005,hold:.1,dec:.1,kd:.7,det:[-4,4]});return room(o,.18)}
 function pluck(){const o=buf(1.2);add(o,{f:220,p:[1,.28,.1,.12],atk:.004,dec:.17,kd:9});return room(o,.35)}
 function pad(){const o=buf(5);add(o,{f:110,p:[1,.55,.34,.2,.12,.07,.04],atk:1,hold:2,rel:1.6,det:[-6,0,5]});return room(o,.3)}
 function padb(){const o=buf(5);add(o,{f:110,p:saw(18,1.15),atk:.7,hold:2.3,rel:1.6,det:[-6,0,5]});return room(o,.2)}
 function choir(){const o=buf(3.4);for(const c of[-8,0,9]){const f=220*Math.pow(2,c/1200);add(o,{f,p:[1,.8,.75,.5,.4,.12,.06,.05,.05,.1,.12,.08],a:.5,atk:.4,hold:1.9,rel:.9,det:[c/3]})}return room(o,.3)}
 function bell(){const o=buf(2);add(o,{f:440,p:[1,.18,.12],atk:.003,dec:.34,kd:5});tone(o,{f0:440*2.76,a:.07,atk:.003,dec:.08});return room(o,.35,.78)}
 function ghost(){const o=buf(2.6);tone(o,{f0:560,f1:300,pd:.8,a:.8,atk:.5,hold:.5,dec:.3,vib:.02,vr:5});return room(o,.4,.8)}
 /* ---- music: the troll parade band ---- */
 function tuba(){const o=buf(.6);add(o,{f:65.4,p:saw(20,.85).map((x,k)=>k?x:.6),atk:.014,hold:.15,dec:.06,kd:.9});return o}
 function kazoo(){const o=buf(.8);add(o,{f:261.6,p:[1,.1,.62,.12,.42,.14,.28,.1,.17,.06,.1,0,.06],atk:.012,hold:.33,dec:.05});return room(o,.12)} /* a cheeky clarinet: the kazoo buzzed on phone speakers */
 function bone(){const o=buf(.7);add(o,{f:293.7,p:saw(13,.9),atk:.018,hold:.2,dec:.06});return room(filt(o,'lp',x=>700+2600*Math.sin(PI*Math.min(1,x/.34)),.9),.1)}
 function bonew(){const o=buf(1.8);for(let m=1;m<9;m++)tone(o,{f0:293.7*m,f1:215*m,pd:.9,a:1/m,atk:.03,hold:1,dec:.14,vib:.025,vr:5.5});return room(filt(o,'lp',x=>1100+800*Math.sin(TAU*3*x),1),.1)}
 function whistle(){const o=buf(.7);tone(o,{f0:420,f1:1250,pd:.28,a:.7,atk:.04,hold:.34,dec:.05,vib:.012,vr:6});return o}
 function boing(){const o=buf(.7);tone(o,{f0:130,f1:200,pd:.2,a:.8,atk:.005,dec:.16,fm:1.2,fr:1,fd:.3,vib:.18,vr:12});return o}
 function wood(){const o=buf(.14);tone(o,{f0:880,f1:780,pd:.01,a:.8,atk:.0015,dec:.02});tone(o,{f0:2100,a:.2,atk:.001,dec:.008});return o}
 function snick(){const o=buf(.16);tone(o,{f0:240,f1:200,pd:.02,a:.6,dec:.03});noise(o,{a:.7,atk:.001,dec:.022,f0:1900,m:'bp',q:.7});return filt(o,'lp',6500)}

 const D={click:[2,0,.5,click],blaster:[12,0,.62,blaster],slug:[12,0,.95,slug],rocket:[12,0,.8,rocket,44100],hit:[7,0,.6,hit],crit:[5,0,.85,crit],hitslug:[5,0,.9,hitslug],rockethit:[5,1,.92,rockethit,44100],
  thud:[5,0,.7,thud],ouch:[5,0,.95,ouch],step:[5,0,.7,stp],stepr:[5,0,.7,stepr],warn:[1,0,.6,warn],perfect:[1,0,.55,perfect],go:[1,0,.85,go],laser:[1,0,.6,laser],brk:[4,0,.9,brk],boom:[4,1,.97,boom,44100],arc:[1,0,.6,arc],
  coin:[2,0,.5,coin],win:[1,0,.8,win],lose:[1,0,.8,lose],eject:[1,0,.85,eject],
  kick:[1,0,.95,kick,44100],kickh:[1,0,.95,kickh,44100],snare:[1,1,.8,snare,44100],clap:[1,1,.8,clap,44100],hatc:[3,0,.6,hatc,44100],hato:[2,0,.6,hato,44100],perc:[4,1,.7,perc,44100],tom:[1,0,.9,tom,44100],bass:[1,0,.8,bass,44100],growl:[3,0,.8,growl,44100],stab:[1,1,.7,stab,44100],lead:[1,1,.7,lead,44100],pluck:[1,1,.7,pluck,44100],
  pad:[1,1,.7,pad,44100],tuba:[1,0,.8,tuba,44100],kazoo:[1,0,.7,kazoo,44100],bone:[1,0,.7,bone,44100],bonew:[1,0,.7,bonew,44100],whistle:[1,0,.6,whistle,44100],boing:[1,0,.7,boing,44100],wood:[1,0,.6,wood,44100],snick:[1,0,.6,snick,44100],
  heart:[1,0,.9,heart,44100],crash:[1,1,.6,crash,44100],impact:[1,1,.95,impact,44100],riser:[1,0,.6,riser,44100],bell:[1,1,.6,bell,44100],ghost:[1,1,.6,ghost,44100],choir:[1,1,.7,choir,44100],
  plk:[1,1,.7,plk,44100],cheer:[3,1,.8,cheer,16000],ooh:[2,1,.8,ooh,16000],padb:[1,1,.7,padb,44100],
  fail:[1,0,.75,fail,44100],wreck:[2,1,.97,wreck,44100],clank:[5,0,.7,clank,44100]};
 const LOOPS={arc:1};
 /* wanted share of energy: under ~170 Hz, middle, over 1 kHz */
 const BAL={rocket:[.28,.5,.22,1],rockethit:[.34,.48,.18,1],boom:[.36,.51,.13,1],kick:[.52,.42,.06,1],kickh:[.47,.45,.08,1],bass:[.38,.54,.08,1],growl:[.28,.56,.16,1],padb:[.2,.66,.14,1],pad:[.3,.66,.04,1],tuba:[.32,.6,.08,1],heart:[.55,.44,.01,1],impact:[.4,.5,.1,1],
  blaster:[.28,.58,.14],slug:[.36,.5,.14],hit:[.25,.63,.12],crit:[.3,.52,.18],hitslug:[.36,.52,.12],thud:[.42,.5,.08],ouch:[.36,.52,.12],brk:[.3,.52,.18],
  step:[.45,.5,.05],stepr:[.45,.52,.03],eject:[.3,.45,.25],lose:[.4,.55,.05],go:[.35,.5,.15],
  fail:[.2,.66,.14,1],wreck:[.34,.5,.16,1],clank:[.28,.55,.17,1]};
 function render(name,v){const[,st,peak,fn,sr]=D[name],ch=[];SR=sr||32000;const id=Object.keys(D).indexOf(name)*131+v*17+7;
  for(let c=0;c<=st;c++){side=c;ps=id*7919+1;ns=id*104729+c*50021+3;for(let i=0;i<5;i++){rnd();nr()}let o=fn(v);if(BAL[name])o=balance(o,BAL[name]);ch.push(LOOPS[name]?o:filt(o,'hp',28))}
  let m=0;for(const o of ch)for(let i=0;i<o.length;i++)m=Math.max(m,Math.abs(o[i]));const g=peak/(m||1);
  const f=Math.floor(.012*SR);for(const o of ch)for(let i=0;i<o.length;i++)o[i]*=g*(LOOPS[name]?1:Math.min(1,(o.length-1-i)/f));
  return{name,v,sr:SR,ch}}
 const list=[];for(const n in D)for(let v=0;v<D[n][0];v++)list.push([n,v]);
 return{list,render,counts:Object.fromEntries(Object.entries(D).map(([n,d])=>[n,d[0]]))}}
/* ---------- music: a step sequencer (16 steps a bar) playing the bank's instruments ----------
   EASY = troll parade (oompah band taking the mick). STANDARD / HARD / DEADLY / BOSS = industrial dance, faster and nastier each tier.
   Dance tracks run on a 32-bar map: groove -> chords -> drop -> breakdown -> bigger drop. A mech nearly dead skips the breakdown and adds layers. */
let TK=null; /* current track's own volume, so changing track fades the old one out */
const keyUp=()=>[0,2,3,-2,5][((G?G.day:1)-1)%5];
/* overall balance of the band: cymbals and claps low, warm middle up. Turn things up or down here first */
const LVL={hatc:.6,hato:.6,clap:.5,snare:.75,snick:.8,crash:.55,riser:.6,stab:1.35,plk:1.5,pluck:1.7,lead:1.15,pad:1.9,padb:1.3,choir:1.3,bell:1.3,growl:1.15,bass:1.1};
const drum=(n,t,v,o={})=>pl(n,t,v*(LVL[n]||1),{dest:TK.d,...o}),syn=(n,t,v,semi=0,o={})=>pl(n,t,v*(LVL[n]||1),{dest:TK.s,semi,...o});
/* the pumping feel: everything but the drums dips on each kick */
function pump(t,d,deep=.55){const g=TK.s.gain;g.setValueAtTime(1,t-.004);g.linearRampToValueAtTime(deep,t+.004);g.linearRampToValueAtTime(1,t+Math.min(.2,d*1.8))}
const thump=(n,t,d,v,deep)=>{drum(n,t,v);pump(t,d,deep)};
const heat=()=>!F?0:(F.rHP/F.rMax<.3||F.hp/F.mhp<.3)?2:(F.rHP/F.rMax<.65||F.hp/F.mhp<.55)?1:0;
function secOf(s){const b=(s>>4)&31,h=heat();let L=b<4?1:b<8?2:3,brk=b===16||b===17;if(h){brk=false;L=Math.max(L,h+1)}
 return{b,bar:b&3,st:s&15,L,brk,h,big:b>=18||h===2,fill:(b&7)===7&&(s&15)>=8,first:(s&15)===0&&(b===8||b===18)}}
const tri=(t,r,v,o)=>{for(const x of[0,3,7])syn('stab',t,v,r+x,o)};
// EASY: Troll Parade, 120
function mEasy(s,t){const d=60/120/4,st=s&15,b=(s>>4)&7,bar=b&3,r=[0,0,5,7][bar],late=(s>>4)%16>=8;
 if(st===0)syn('tuba',t,.55,r);if(st===8)syn('tuba',t,.5,r-5);if(bar===3&&st===12)syn('tuba',t,.45,r-3);
 if(st===0||st===8)drum('kick',t,.32);
 if(st===4||st===12){drum('snick',t,.3);for(const x of[0,4,7])syn('bone',t,.1,r+x-3,{dur:d*1.2})}
 if(late&&st%4===2)drum('wood',t,.22,{semi:[0,4,7,4][st>>2],pan:st>8?.4:-.4});
 const A={0:[7,2],2:[4,2],4:[7,1],5:[7,1],6:[4,3],10:[7,1],11:[7,1],12:[4,3]},B={0:[9,2],2:[5,2],4:[9,1],5:[9,1],6:[5,2],8:[12,3],12:[11,1],13:[9,1],14:[7,2]};
 if(bar===0||bar===2){const m=(b<4||bar===0?A:B)[st];if(m){syn('kazoo',t,.3,m[0],{dur:d*m[1]*.85,rate:.99+Math.random()*.02});if(late)syn('whistle',t,.05,m[0]+3,{dur:d*m[1]*.7})}}
 if(bar===1){if(st===8&&!late)drum('boing',t,.3);if(st===10&&late)syn('whistle',t,.22,0,{})}
 if(bar===3){const w={8:0,10:-1,12:-2}[st];if(w!==undefined)syn('bone',t,.36,w,{});if(st===14)syn('bonew',t,.36,-5,{})}
 if(b===7&&st===0)drum('boing',t,.3,{rate:.8});
 return d}
// STANDARD: Scrapyard Stomp, 128
function mStd(s,t){const d=60/128/4,{b,bar,st,L,brk,big,fill,first}=secOf(s),k=keyUp(),r=[0,-4,-2,-5][bar]+k;
 if(first){drum('crash',t,.34);drum('impact',t,.4)}
 if(brk){if(st===0){for(const x of[0,7,12,15])syn('padb',t,.2,r+x,{dur:d*15});if(b===16)drum('riser',t,.32,{rate:3.5/(d*32)})}if(st%4===0)syn('plk',t,.2,r+[0,3,7,12][st>>2],{});if(b===17&&(st%2===0||st>11))drum('snare',t,.1+st*.018);return d}
 if(st%4===0)thump('kick',t,d,.72);
 if(st%4===2)syn('bass',t,.62,r);if(L>=3&&(st===7||st===15))syn('bass',t,.42,r+12,{dur:d});
 if(st===4||st===12){drum('clap',t,.36,{});drum('snare',t,.2)}
 if(st%4===2)drum('hato',t,.17);else drum('hatc',t,st%2?.08:.13,{v:st%3});
 if([3,6,11].includes(st)||(big&&st===14))drum('perc',t,.2,{v:(st+b)%4,pan:st%2?.45:-.45});
 if(L>=2&&[0,3,6,10].includes(st)&&!(bar===3&&st===10))tri(t,r,.13,{dur:d*2.2});
 if(L>=3&&st%2===0){const a=(b&4?[12,7,3,7,15,12,7,3]:[0,3,7,12,7,3,7,3])[st>>1];syn('plk',t,.2,r+a,{pan:st&2?.35:-.35})}
 if(big&&{0:1,3:1,6:1,8:1,11:1}[st])syn('lead',t,.17,r+{0:12,3:12,6:15,8:14,11:10}[st],{dur:d*2});
 if(fill&&st%2===0)drum('tom',t,.4,{semi:-(st-8)/2,pan:(st-11)/6});
 return d}
// HARD: Heart Racer, 140, with a heartbeat under it
function mHard(s,t){const d=60/140/4,{b,bar,st,L,brk,big,fill,first}=secOf(s),k=keyUp(),r=[0,-4,3,-2][bar]+k;
 if(first){drum('crash',t,.36);drum('impact',t,.42)}
 if(brk){if(st===0){drum('heart',t,.8);for(const x of[0,7,12,15])syn('padb',t,.2,r+x,{dur:d*15});if(b===16)drum('riser',t,.34,{rate:3.5/(d*32)})}if(st===8)drum('heart',t,.8);if(b===17&&(st%2===0||st>7))drum('snare',t,.1+st*.02);return d}
 if(st%4===0||(fill&&st%4===2))thump('kickh',t,d,.6);
 if(st===3||st===11)drum('heart',t,.36);
 if(st%4!==0)syn('bass',t,st%4===2?.56:.42,r+(L>=3&&st%4===3?12:0),{dur:d*.95});
 if(st===4||st===12){drum('clap',t,.36,{});drum('snare',t,.26)}if(fill&&st%2)drum('snare',t,.2);
 drum('hatc',t,st%2?.09:.13,{v:st%3});if(st%4===2)drum('hato',t,.18);if(big&&[1,7,10].includes(st))drum('perc',t,.2,{v:st%4,pan:.4});
 if(L>=2&&(st===0||st===6||(st===12&&bar%2)))tri(t,r+(st===12?2:0),.14,{dur:d*3.4});
 if(L>=3){const a=[0,7,12,7,15,12,7,12][st>>1];if(st%2===0||bar>=2)syn('plk',t,.19,r+a+(big&&b&4?12:0),{pan:st&2?.35:-.35})}
 if(big){const m=[{0:12,3:15,6:19,10:17,12:15},{0:12,3:15,6:12,10:10,12:8},{0:15,3:19,6:22,10:19,12:15},{0:14,4:17,8:14,12:10}][bar][st];if(m!==undefined)syn('lead',t,.17,r*0+k+m,{dur:d*2.6})}
 return d}
// DEADLY: Graveyard Shift, 155, music box and ghosts over a growling bass
function mDead(s,t){const d=60/155/4,{b,bar,st,L,brk,big,fill,first}=secOf(s),k=keyUp(),r=[0,1,0,-2][bar]+k;
 const mel=[{0:0,3:3,6:7,8:6,11:3,14:0},{0:-1,3:2,6:5,8:3,11:2,14:-1},{0:0,3:3,6:7,8:6,11:3,14:0},{0:-4,4:-1,8:3,12:6}][bar][st];
 if(first){drum('crash',t,.36);drum('impact',t,.5)}
 if(mel!==undefined)syn('bell',t,brk?.34:.24,mel+k,{pan:st&4?.25:-.25});
 if(brk){if(st===0){syn('choir',t,.3,k,{dur:d*15.5});syn('choir',t,.22,k+(b&1?6:3),{dur:d*15.5});if(b===16)drum('riser',t,.34,{rate:3.5/(d*32)})}if(st===0||st===8)drum('heart',t,.6);if(b===17&&st>3)drum('snare',t,.08+st*.02);return d}
 if(st%4===0||(fill&&st%2===0)||(bar%2===1&&st===10))thump('kickh',t,d,.64,.5);
 if(st%4===2)syn('growl',t,.52,r,{v:(b+(st>>2))%3,dur:d*1.9});else if(st%4===1||st%4===3)syn('bass',t,.36,r,{dur:d*.9});
 if(st===4||st===12){drum('clap',t,.3,{});drum('snare',t,.3)}if(fill&&st%2)drum('snare',t,.2);
 drum('hatc',t,st%2?.1:.14,{v:st%3});if(st%4===2)drum('hato',t,.18);if(L>=2&&[3,9,14].includes(st))drum('perc',t,.2,{v:(st+b)%4,pan:-.4});
 if(L>=2&&st===0&&bar%2===0){syn('choir',t,.17,k,{dur:d*30});syn('choir',t,.12,k+6,{dur:d*30})}
 if(L>=3&&[0,3,6].includes(st)){syn('stab',t,.15,r,{dur:d*2});syn('stab',t,.12,r+(bar===1?6:7),{dur:d*2})}
 if(big&&st%2===0){const n=[0,1,0,6,0,1,3,1][st>>1];syn('lead',t,.12,k+n,{dur:d*1.4})}
 if(bar===3&&st===0)syn('ghost',t,.2,k,{});
 return d}
// BOSS: three phases, 124 / 134 / 146
function mBoss(s,t){const ph=(F&&F.bp)||0,d=60/[124,134,146][ph]/4,st=s&15,b=(s>>4)&15,bar=b&7,r=[0,0,1,0,0,0,-2,-1][bar]-5;
 if(F&&F.phase==='intro'){if(st===0||st===8)drum('heart',t,.85,{rate:.8});if(st===0){syn('padb',t,.3,-12,{dur:d*15.5});syn('padb',t,.2,-6,{dur:d*15.5})}return d}
 if(bar===0&&st===0){drum('impact',t,.62);drum('crash',t,.26)}
 if(st%4===0||(ph>=1&&st===14)||(ph>=2&&(st===7||st===15)))thump('kickh',t,d,.68,.5);
 if(ph>=1||st%2===0)syn(st%4===2?'growl':'bass',t,st%4===2?.56:.4,r,{v:(b+(st>>2)+ph)%3,dur:d*(st%4===2?1.8:.95)});
 if(st===4||st===12){drum('snare',t,.36);drum('clap',t,.3,{})}if(bar===7&&st>=8&&ph>=1)drum('snare',t,.1+(st-8)*.03);
 if(ph===0?st%4===2:ph===1?st%2===1:true)drum('hatc',t,ph===2?.17:.14,{v:st%3});if(st%4===2)drum('hato',t,.17);
 if([3,6,11,14].includes(st))drum('perc',t,.26,{v:(st+b)%4,rate:.8,pan:st%2?.4:-.4});
 if(st===0&&bar%2===0){const o={dur:Math.min(3,d*30)};syn('choir',t,.22,r,o);syn('choir',t,.16,r+6,o);syn('padb',t,.2,r,o)}
 if(st===0||(ph>=1&&st===6)||(ph>=2&&st===10)){for(const x of[0,1,12])syn('stab',t,.2,r+x,{dur:d*2})}
 if(ph>=1&&bar===6&&st===0)drum('riser',t,.32,{rate:3.5/(d*32)});
 if(ph>=2&&st%2===0){const n=[0,1,0,6,0,1,-2,6][st>>1]+r;syn('lead',t,.2,n,{dur:d*1.5});if(b>=8)syn('lead',t,.12,n+12,{dur:d*1.5})}
 if(ph===0&&b>=8&&st%4===0)syn('bell',t,.16,r-7+[0,1,6,1][st>>2],{});
 return d}
// BASE: slow, calm, half-asleep machinery
function mBase(s,t){const d=.25,st=s&15,b=(s>>4)&7,k=keyUp(),c=[[0,7,15],[0,7,14],[-4,3,12],[-2,5,14]][(b>>1)&3];
 if(st===0)c.forEach((x,i)=>syn('pad',t,.2-.03*i,x+k,{}));
 if(st===0||st===3)drum('heart',t,.16,{rate:.9});if(st===8)drum('perc',t,.05,{v:b%4,rate:.6});
 const m={0:0,5:1,6:2,11:1}[st];if(m!==undefined&&b%4!==3)syn('pluck',t,.085,c[m]+k,{pan:st>5?.35:-.35});
 if(b%4===3&&st===6)syn('bell',t,.045,c[2]+k-12,{});
 return d}
const MFN=[mEasy,mStd,mHard,mDead,mBoss];
function stepMusic(s,t){const fight=mode==='fight'&&F&&F.phase!=='end',id=fight?(F.tier||0):-1;
 if(!TK||TK.id!==id||(fight&&TK.f!==F)){if(TK){const o=TK;o.o.gain.setTargetAtTime(0,t,.12);setTimeout(()=>o.o.disconnect(),2500)}
  const o=gn(fight?1.25:1,SY);TK={id,f:fight?F:null,o,d:gn(1,o),s:gn(1,o)}}
 return fight?MFN[id](s,t):mBase(s,t)}
/* ---------- three.js scene (from the 3D demo) ---------- */
const R=new T.WebGLRenderer({antialias:true});
R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.15;
host.appendChild(R.domElement);$('load').remove();
const S=new T.Scene();S.background=new T.Color(0x140a1c);S.fog=new T.Fog(0x140a1c,110,380);
const cam=new T.PerspectiveCamera(40,1,.1,600);
function tex(w,h,draw,rep){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=4;if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep)}return t}
const hazard=tex(128,32,(g,w,h)=>{g.fillStyle='#1b1410';g.fillRect(0,0,w,h);g.fillStyle='#F2B233';for(let x=-h;x<w;x+=24){g.beginPath();g.moveTo(x,h);g.lineTo(x+12,h);g.lineTo(x+12+h,0);g.lineTo(x+h,0);g.fill()}});
const decal=tex(64,32,g=>{g.fillStyle='#8E9BB2';g.fillRect(0,0,64,32);g.fillStyle='#2A2F40';g.font='bold 26px monospace';g.fillText('07',14,26)});
const grime=tex(128,128,(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);for(let i=0;i<900;i++){g.fillStyle=`rgba(40,30,20,${Math.random()*.18})`;g.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*3,1+Math.random()*3)}for(let i=0;i<14;i++){g.strokeStyle='rgba(255,255,255,.35)';g.beginPath();const x=Math.random()*w,y=Math.random()*h;g.moveTo(x,y);g.lineTo(x+Math.random()*14,y+Math.random()*6);g.stroke()}},1);
const floorT=tex(256,256,(g,w,h)=>{g.fillStyle='#2b1811';g.fillRect(0,0,w,h);for(let i=0;i<2000;i++){g.fillStyle=`rgba(0,0,0,${Math.random()*.25})`;g.fillRect(Math.random()*w,Math.random()*h,2,2)}g.strokeStyle='#170b07';g.lineWidth=4;g.strokeRect(0,0,w,h);g.strokeStyle='#4a2a1c';g.lineWidth=1;g.strokeRect(4,4,w-8,h-8)},10);
const M=(c,o={})=>new T.MeshStandardMaterial(Object.assign({color:c,roughness:.55,metalness:.55,flatShading:true,map:grime},o));
const P={hull:0xB9C3D3,dark:0x4A5066,metal:0x6E768C,accent:0x2DC4E8,glow:0x7FF5FF,red:0xFF3550,yel:0xE0A132};
const palette=enemy=>enemy?{hull:0xD9612E,dark:0x3E3238,metal:0x6A5A5C,accent:0xFF8A3D,glow:0xFF6040,red:0xFF3550,yel:0xE0A132}:P;
function mech(enemy){
 const C=palette(enemy),g=new T.Group(),parts={};
 const mats={hull:M(C.hull),dark:M(C.dark,{metalness:.7}),metal:M(C.metal,{metalness:.8,roughness:.4}),
  accent:M(C.accent,{emissive:C.accent,emissiveIntensity:.25}),glow:new T.MeshStandardMaterial({color:C.glow,emissive:C.glow,emissiveIntensity:2.2,flatShading:true}),
  red:new T.MeshStandardMaterial({color:C.red,emissive:C.red,emissiveIntensity:2}),hazard:M(0xffffff,{map:hazard,metalness:.3}),decal:M(0xffffff,{map:decal,metalness:.3})};
 const edgeM=new T.LineBasicMaterial({color:0x0b0608});
 const tag=(t,me)=>{if(t)(parts[t]=parts[t]||[]).push(me)};
 function box(m,w,h,d,x,y,z,par=g,rx=0,ry=0,rz=0,t){const geo=new T.BoxGeometry(w,h,d);const me=new T.Mesh(geo,mats[m]);me.position.set(x,y,z);me.rotation.set(rx,ry,rz);me.castShadow=me.receiveShadow=true;me.add(new T.LineSegments(new T.EdgesGeometry(geo),edgeM));par.add(me);tag(t,me);return me}
 function cyl(m,r1,r2,h,x,y,z,par=g,rx=0,rz=0,t,seg=8){const geo=new T.CylinderGeometry(r1,r2,h,seg);const me=new T.Mesh(geo,mats[m]);me.position.set(x,y,z);me.rotation.set(rx,0,rz);me.castShadow=true;me.add(new T.LineSegments(new T.EdgesGeometry(geo,30),edgeM));par.add(me);tag(t,me);return me}
 const body=new T.Group();g.add(body);parts.body=body;
  const legs=[];
 for(const s of[-1,1]){const lg=new T.Group();lg.position.set(s*1.5,5.9,0);g.add(lg);legs.push(lg);const Y=5.9;
  box('dark',1.3,2.2,1.4,0,5.0-Y,0,lg);cyl('metal',.75,.75,1.6,0,3.7-Y,0,lg,0,Math.PI/2);
  box('hull',1.7,2.6,1.9,s*.05,2.4-Y,.1,lg);box('accent',1.2,.25,.05,s*.05,2.9-Y,1.06,lg);box('metal',.3,1.8,.3,s*.05,2.6-Y,-1.1,lg);
  box('dark',2.1,.7,2.8,s*.1,.35-Y,.35,lg);box('metal',2.1,.25,.9,s*.1,.75-Y,1.3,lg,-.5);
  box('accent',1.9,1.7,.35,s*.05,2.4-Y,1.15,lg,0,0,0,'armour');
  box('dark',1.1,1.1,1.6,s*.1,1.5-Y,-1.9,lg,0,0,0,'mobility');cyl('glow',.35,.5,.3,s*.1,1.5-Y,-2.8,lg,Math.PI/2,0,'mobility');
 }
 parts.legs=legs;
 box('dark',3.6,1.2,2,0,6.3,0);box('hazard',3.6,.5,.05,0,6.3,1.03);
 box('hull',5.2,3.6,3.4,0,8.7,0,body);box('hull',4.6,.7,3.0,0,10.8,-.1,body,-.12);
 box('dark',1.0,3.0,3.0,-2.9,8.8,0,body);box('dark',1.0,3.0,3.0,2.9,8.8,0,body);
 box('accent',5.25,.22,3.45,0,7.6,0,body);box('decal',.9,.45,.05,1.6,9.6,1.71,body);
 for(const s of[-1,1]){box('metal',.7,.12,.05,s*1.3,8.3,1.71,body);box('metal',.7,.12,.05,s*1.3,8.0,1.71,body);box('metal',.7,.12,.05,s*1.3,8.3,1.71,body)}
 box('dark',2.2,1.3,1.0,0,10.3,1.5,body,-.25);
 parts.glass=box('glow',1.8,.75,.1,0,10.35,2.0,body,-.25);
 const hd=new T.Group();hd.position.set(0,11.6,-.3);body.add(hd);parts.head=hd;box('dark',1.2,.8,1.2,0,0,0,hd);cyl('dark',.05,.05,1.6,.45,1.0,-.2,hd);parts.tip=box('red',.15,.15,.15,.45,1.8,-.2,hd);
  parts.arms=[];parts.pauldrons=[];parts.armW=[[],[]];
 for(const s of[-1,1]){const ag=new T.Group();ag.position.set(s*3.7,10,0);body.add(ag);parts.arms.push(ag);
  box('hull',1.8,1.6,2.2,s*-.1,0,0,ag);cyl('metal',.55,.55,2.2,s*.1,-1.6,0,ag);
  box('hull',1.6,2.8,2.4,s*.2,-3.6,.4,ag);box('accent',1.65,.25,2.45,s*.2,-3.1,.4,ag);
  const pg=new T.Group();pg.position.set(s*3.65,10.2,0);body.add(pg);parts.pauldrons.push(pg);
  box('accent',2.4,2.0,2.9,0,0,0,pg,0,0,s*-.15,'armour');
 }
 cyl('dark',.25,.25,1.6,3.9,5.2,1.4,body,Math.PI/2,0,'stock');
 for(const dx of[-.4,.4]){parts.armW[1].push(cyl('dark',.32,.32,3.2,3.9+dx,5.6,2.0,body,Math.PI/2,0,'weapons'),cyl('glow',.18,.18,.1,3.9+dx,5.6,3.62,body,Math.PI/2,0,'weapons'))}
 parts.armW[0].push(cyl('dark',.28,.28,2.4,-3.9,5.5,1.6,body,Math.PI/2,0,'weapons'));
 for(const s of[-1,1]){const rack=box('dark',2.0,1.8,2.0,s*3.6,11.9,-.1,body,0,0,0,'weapons2');
  for(let i=0;i<3;i++)for(let j=0;j<2;j++)cyl('red',.17,.17,.12,(i-1)*.55,(j-.5)*.7,1.02,rack,Math.PI/2,0,null,6)}
 const pack=box('dark',3.6,3.4,1.8,0,8.9,-2.4,body,0,0,0,'reactor');
 for(const dx of[-1,0,1]){const coil=cyl('glow',.32,.32,2.6,dx*1,0,-.95,pack,0,0,'reactor');(parts.coils=parts.coils||[]).push(coil)}
 for(const s of[-1,1])cyl('metal',.35,.45,1.4,s*1.3,2.2,0,pack,0,0,'reactor');
 return{g,parts,mats};
}
// arena: foundry
const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({map:floorT,roughness:.9,metalness:.2}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;S.add(floor);
const lavaM=new T.MeshBasicMaterial({color:0xFF7A1A});
for(let i=0;i<26;i++){const l=new T.Mesh(new T.BoxGeometry(.25,.04,2+Math.random()*6),lavaM);l.position.set((Math.random()-.5)*70,.02,(Math.random()-.5)*70+10);l.rotation.y=Math.random()*3;if(Math.abs(l.position.x)<6&&Math.abs(l.position.z)<6)continue;S.add(l)}
const girM=new T.MeshStandardMaterial({color:0x3a2018,roughness:.8,metalness:.6,flatShading:true});
for(const[x,z]of[[-22,30],[22,30],[-30,-6],[30,-6],[-22,-30],[22,-30]]){const p=new T.Mesh(new T.BoxGeometry(1.6,34,1.6),girM);p.position.set(x,17,z);p.castShadow=true;S.add(p);for(let y=4;y<34;y+=6){const b=new T.Mesh(new T.BoxGeometry(4,.5,.5),girM);b.position.set(x,y,z);S.add(b)}}
const beam=new T.Mesh(new T.BoxGeometry(70,1.4,1.4),girM);beam.position.set(0,41,30);S.add(beam);
S.add(new T.HemisphereLight(0x8a6a5a,0x200a04,.55));
const key=new T.DirectionalLight(0xFFE2C0,1.6);key.position.set(14,26,18);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-45,right:45,top:45,bottom:-45,far:120});S.add(key);
const rim=new T.PointLight(0xFF6A1A,3,60,1.6);rim.position.set(-8,6,-14);S.add(rim);
const lava=new T.PointLight(0xFF8A30,2.2,40,1.8);lava.position.set(10,2,8);S.add(lava);
const SP=160,spG=new T.BufferGeometry(),spP=new Float32Array(SP*3),spV=[];
for(let i=0;i<SP;i++){spP.set([(Math.random()-.5)*60,Math.random()*30,(Math.random()-.5)*60+10],i*3);spV.push(.02+Math.random()*.06)}
spG.setAttribute('position',new T.BufferAttribute(spP,3));
S.add(new T.Points(spG,new T.PointsMaterial({color:0xFFC060,size:.35,transparent:true,opacity:.85})));
/* ---------- stadium: crowd, neon, screens, light beams (non-interactive backdrop) ---------- */
const stad=(()=>{
 const grp=new T.Group();S.add(grp);
 const standM=new T.MeshStandardMaterial({color:0x2a2036,roughness:.9,metalness:.3,flatShading:true});
 const neon=[0xFF3DDC,0x3DF0FF,0xFFB347,0x8DFF9E].map(c=>new T.MeshBasicMaterial({color:c}));
 const people=[];const dummy=new T.Object3D();
 function stand(p0,along,back,len,nRows,rowD=3.4,rowH=2.4){
  const ang=-Math.atan2(along[1],along[0]),n=Math.floor(len/1.5);
  for(let r=0;r<nRows;r++){
   const h=(r+1)*rowH,bx=p0[0]+back[0]*r*rowD,bz=p0[1]+back[1]*r*rowD;
   const m=new T.Mesh(new T.BoxGeometry(len,h,rowD),standM);m.position.set(bx+along[0]*len/2,h/2,bz+along[1]*len/2);m.rotation.y=ang;grp.add(m);
   const st=new T.Mesh(new T.BoxGeometry(len,.25,.25),neon[(r+(back[0]?1:0))%4]);st.position.set(bx+along[0]*len/2-back[0]*rowD/2,h+.1,bz+along[1]*len/2-back[1]*rowD/2);st.rotation.y=ang;grp.add(st);
   for(let i=0;i<n;i++){const u=(i+.5)*(len/n)+(Math.random()-.5)*.4;people.push({x:bx+along[0]*u,z:bz+along[1]*u,y:h,ph:Math.random()*6.28,sp:2+Math.random()*3,col:Math.floor(Math.random()*8)})}}}
 // back stand behind the rival, two side stands, a front stand behind the player's camera
 stand([-75,64],[1,0],[0,1],150,6);
 stand([-66,-60],[0,1],[-1,0],130,5);stand([66,-60],[0,1],[1,0],130,5);
 stand([-75,-72],[1,0],[0,-1],150,4);
 const N=people.length,bodyG=new T.BoxGeometry(.95,1.5,.65),headG=new T.BoxGeometry(.6,.6,.6);
 const bodies=new T.InstancedMesh(bodyG,new T.MeshStandardMaterial({roughness:.9,flatShading:true}),N),heads=new T.InstancedMesh(headG,new T.MeshStandardMaterial({roughness:.8,flatShading:true}),N);
 const bc=[0xFF3DDC,0x3DF0FF,0xFFB347,0x8DFF9E,0xE8E8E8,0x6A5AFF,0xFF5A5A,0x2a2a3a],sk=[0xF1C27D,0xC68642,0x8D5524,0xE0AC69,0xFFDBAC];
 const col=new T.Color();people.forEach((p,i)=>{bodies.setColorAt(i,col.setHex(bc[p.col]));heads.setColorAt(i,col.setHex(sk[i%5]))});
 grp.add(bodies,heads);
 // overhead truss with neon tubes
 const trussM=new T.MeshStandardMaterial({color:0x1b1424,roughness:.7,metalness:.6,flatShading:true}),tubes=[];
 for(const[x,z,w,d]of[[0,70,150,1.4],[0,-62,150,1.4],[-70,4,1.4,130],[70,4,1.4,130]]){const b=new T.Mesh(new T.BoxGeometry(w,1.4,d),trussM);b.position.set(x,44,z);grp.add(b);
  const tm=new T.MeshBasicMaterial({color:0xFF3DDC});tubes.push(tm);const t=new T.Mesh(new T.BoxGeometry(w>2?w:.5,.5,d>2?d:.5),tm);t.position.set(x,43,z-(d<2?0:0));grp.add(t)}
 // light beams
 const beams=[],beamMats=[];
 for(let i=0;i<6;i++){const bm=new T.MeshBasicMaterial({color:[0xFF3DDC,0x3DF0FF,0xFFB347][i%3],transparent:true,opacity:.09,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide});beamMats.push(bm);
  const pv=new T.Group();pv.position.set(-50+i*20,44,i%2?52:-40);const cone=new T.Mesh(new T.ConeGeometry(4.5,80,18,1,true),bm);cone.position.y=-40;pv.add(cone);grp.add(pv);beams.push(pv)}
 // big screen
 const cv=document.createElement('canvas');cv.width=1024;cv.height=256;const cx=cv.getContext('2d'),stex=new T.CanvasTexture(cv);stex.encoding=T.sRGBEncoding;
 const scr=new T.Mesh(new T.PlaneGeometry(70,17.5),new T.MeshBasicMaterial({map:stex}));scr.position.set(0,30,108);scr.rotation.y=Math.PI;grp.add(scr);
 const fr=new T.Mesh(new T.BoxGeometry(73,20.5,1),trussM);fr.position.set(0,30,109);grp.add(fr);
 const sl=new T.Mesh(new T.PlaneGeometry(28,7),new T.MeshBasicMaterial({map:stex}));sl.position.set(-90,22,40);sl.rotation.y=-Math.PI/2;grp.add(sl);const sr=sl.clone();sr.position.x=90;sr.rotation.y=Math.PI/2;grp.add(sr);
 // coloured fill lights for the stands
 const lm=new T.PointLight(0xFF3DDC,.9,150,1.8);lm.position.set(-60,26,80);S.add(lm);const lc=new T.PointLight(0x3DF0FF,.9,150,1.8);lc.position.set(60,26,80);S.add(lc);
 const lf=new T.PointLight(0xFFB347,.7,120,1.8);lf.position.set(0,30,-50);S.add(lf);
 let tick=0,sTime=0,hi=true,ex=.3;
 function draw(t,e){cx.fillStyle='#0b0612';cx.fillRect(0,0,1024,256);const g=cx.createLinearGradient(0,0,1024,0);g.addColorStop(0,'#FF3DDC');g.addColorStop(.5,'#FFB347');g.addColorStop(1,'#3DF0FF');
  cx.fillStyle=g;cx.font='bold 92px Orbitron,sans-serif';cx.textAlign='center';cx.shadowColor='#FFB347';cx.shadowBlur=24;cx.fillText('SCRAP CAPITAL',512,140);cx.shadowBlur=0;
  cx.fillStyle='#7FF5FF';cx.font='bold 46px Chakra Petch,sans-serif';cx.textAlign='left';const msg='   BANK IT OR BUILD IT   ·   10 FIGHTS   ·   HIGHEST SCORE WINS   ·   ',x=-((t*140)%1500);cx.fillText(msg+msg+msg,x,224);
  cx.fillStyle='rgba(0,0,0,.25)';for(let y=0;y<256;y+=4)cx.fillRect(0,y,1024,1);stex.needsUpdate=true}
 draw(0,0);
 const API={set high(v){hi=v;beams.forEach(b=>b.visible=v);lm.visible=lc.visible=v;},get high(){return hi},get ex(){return ex},decay(dt){ex+=((.25)-ex)*Math.min(1,dt*.6)},excite(v){ex=Math.max(ex,v)},
  update(t,dt){sTime+=dt;tick++;ex+=((.25)-ex)*Math.min(1,dt*.6);
   const every=hi?1:4;if(tick%every===0){const amp=.15+ex*1.4;
    for(let i=0;i<N;i++){const p=people[i],j=Math.max(0,Math.sin(t*p.sp+p.ph))*amp;dummy.rotation.set(0,0,0);dummy.position.set(p.x,p.y+.75+j,p.z);dummy.updateMatrix();bodies.setMatrixAt(i,dummy.matrix);dummy.position.y=p.y+1.8+j;dummy.updateMatrix();heads.setMatrixAt(i,dummy.matrix)}
    bodies.instanceMatrix.needsUpdate=true;heads.instanceMatrix.needsUpdate=true}
   const hue=(t*.05)%1;tubes.forEach((m,i)=>m.color.setHSL((hue+i*.25)%1,1,.6));
   if(hi)beams.forEach((b,i)=>{b.rotation.x=Math.sin(t*.6+i)*.45;b.rotation.z=Math.cos(t*.5+i*1.7)*.45});
   if(tick%8===0)draw(t,ex)}};
 return API})();

const FND=[...S.children];
const me=mech(false);S.add(me.g);
/* ---------- battle damage: holes, scorch, cracks that persist on the player's mech ---------- */
const DECT=(()=>{const mk=(draw)=>{const c=document.createElement('canvas');c.width=c.height=128;draw(c.getContext('2d'));const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return t};
 const hole=mk(g=>{const r=g.createRadialGradient(64,64,4,64,64,60);r.addColorStop(0,'rgba(0,0,0,.95)');r.addColorStop(.28,'rgba(10,6,4,.9)');r.addColorStop(.42,'rgba(30,20,12,.55)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128);
  g.strokeStyle='rgba(0,0,0,.7)';g.lineWidth=2;for(let i=0;i<7;i++){const a=i*.9+Math.random(),l=22+Math.random()*30;g.beginPath();g.moveTo(64+Math.cos(a)*14,64+Math.sin(a)*14);g.lineTo(64+Math.cos(a)*l,64+Math.sin(a)*l);g.stroke()}
  g.strokeStyle='rgba(255,230,200,.5)';g.lineWidth=2;g.beginPath();g.arc(64,64,17,0,6.3);g.stroke()});
 const scorch=mk(g=>{for(let i=0;i<5;i++){const x=64+(Math.random()-.5)*34,y=64+(Math.random()-.5)*34,rad=26+Math.random()*26,r=g.createRadialGradient(x,y,2,x,y,rad);r.addColorStop(0,'rgba(8,5,3,.85)');r.addColorStop(.6,'rgba(25,15,8,.45)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128)}});
 const crack=mk(g=>{g.strokeStyle='rgba(10,6,4,.95)';g.lineCap='round';const br=(x,y,a,l,w)=>{if(l<6)return;const x2=x+Math.cos(a)*l,y2=y+Math.sin(a)*l;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();br(x2,y2,a+(Math.random()-.5)*.9,l*.72,w*.8);if(Math.random()<.6)br(x2,y2,a+(Math.random()<.5?-1:1)*(.6+Math.random()*.6),l*.6,w*.7)};
  br(64,64,Math.random()*6.3,34,3.2);br(64,64,Math.random()*6.3,30,3);br(64,64,Math.random()*6.3,26,2.6);
  g.strokeStyle='rgba(255,235,210,.35)';g.lineWidth=1;g.beginPath();g.moveTo(60,66);g.lineTo(90,50);g.stroke()});
 return[hole,scorch,crack]})();
const DECM=DECT.map(t=>new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));
const DECG=new T.PlaneGeometry(1,1),woundMeshes=[],_rc=new T.Raycaster(),_o=new T.Vector3(),_d=new T.Vector3(),_n=new T.Vector3(),_z=new T.Vector3(0,0,1),_qq=new T.Quaternion();
function visChain(o){for(;o;o=o.parent)if(!o.visible)return false;return true}
const allMeshes=()=>{const a=[];me.g.traverse(o=>{if(o.isMesh&&!o.userData.decal)a.push(o)});return a};
function faceInfo(mesh,n){const p=mesh.geometry&&mesh.geometry.parameters;if(!p||p.width===undefined||p.depth===undefined||p.radiusTop!==undefined)return null;
 const ax=Math.abs(n[0])>.5?0:Math.abs(n[1])>.5?1:2,dims=[p.width,p.height,p.depth],t=[0,1,2].filter(i=>i!==ax);return{ax,t,tw:dims[t[0]],th:dims[t[1]]}}
function placeDecal(par,w,list){if(!par)return;const fi=faceInfo(par,w.n);if(!fi)return;
 const sz=Math.min(w.s,Math.min(fi.tw,fi.th)*.9),pp=w.p.slice();
 [[fi.t[0],fi.tw],[fi.t[1],fi.th]].forEach(([ix,len])=>{const lim=Math.max(0,len/2-sz/2);pp[ix]=Math.max(-lim,Math.min(lim,pp[ix]))});
 const m=new T.Mesh(DECG,DECM[w.k]);_n.set(w.n[0],w.n[1],w.n[2]);m.quaternion.setFromUnitVectors(_z,_n);m.rotateZ(w.r);m.scale.setScalar(sz);
 m.position.set(pp[0],pp[1],pp[2]).addScaledVector(_n,.06);m.userData.decal=1;m.renderOrder=5;par.add(m);list.push(m)}
function addDecal(w){placeDecal(allMeshes()[w.mi],w,woundMeshes)}
const rwMeshes=[];
function clearRivalDecals(){rwMeshes.forEach(m=>{if(m.parent)m.parent.remove(m)});rwMeshes.length=0}
function rivalWound(pos,dir,type){
 const tt=F.t;if(type==='blaster'&&(Math.random()>.18||tt-(F.rwT||0)<.12))return;if(type==='arc'&&tt-(F.rwT||0)<.45)return;F.rwT=tt;
 const ms=[];rival.g.traverse(o=>{if(o.isMesh&&!o.userData.decal&&visChain(o))ms.push(o)});
 rival.g.updateMatrixWorld(true);_rc.set(_o.copy(pos).addScaledVector(dir,-8),_d.copy(dir).normalize());
 const hit=_rc.intersectObjects(ms,false)[0];if(!hit||!hit.face)return;
 const n=[hit.face.normal.x,hit.face.normal.y,hit.face.normal.z].map(v=>+v.toFixed(2)),fi=faceInfo(hit.object,n);if(!fi||Math.min(fi.tw,fi.th)<.9)return;
 const lp=hit.object.worldToLocal(hit.point.clone()),k=type==='rocket'?1:type==='slug'?2:type==='arc'?1:0;
 placeDecal(hit.object,{k,p:[lp.x,lp.y,lp.z],n,r:Math.random()*6.28,s:k===1?1.8+Math.random():k===2?1.6+Math.random()*.8:1+Math.random()*.5},rwMeshes);
 while(rwMeshes.length>40){const m=rwMeshes.shift();if(m.parent)m.parent.remove(m)}}
function clearDecals(){woundMeshes.forEach(m=>{if(m.parent)m.parent.remove(m)});woundMeshes.length=0}
let wvLen=-1,wvRef=null;
function syncWounds(){if(!G)return;if(!G.wounds)G.wounds=[];G.wounds=G.wounds.filter(w=>w.mi!==undefined);if(wvRef===G.wounds&&wvLen===G.wounds.length)return;clearDecals();G.wounds.forEach(addDecal);wvRef=G.wounds;wvLen=G.wounds.length}
function rayWound(){
 const all=allMeshes(),meshes=all.filter(visChain);
 me.g.updateMatrixWorld(true);const c=new T.Vector3(0,9,0);me.g.localToWorld(c);
 for(let tr=0;tr<8;tr++){
  const front=Math.random()<.7;_d.set((Math.random()-.5)*(front?1.1:3),(Math.random()-.2)*.9,front?1:-1+(Math.random()-.5)*1.4).normalize();
  _o.copy(c).addScaledVector(_d,40);const tgt=c.clone().add(new T.Vector3((Math.random()-.5)*8,(Math.random()-.4)*8,(Math.random()-.5)*3));
  _rc.set(_o,tgt.clone().sub(_o).normalize());const hit=_rc.intersectObjects(meshes,false)[0];if(!hit)continue;
  const wl=me.g.worldToLocal(hit.point.clone());if(wl.y<4.5||wl.y>12.4||(Math.abs(wl.x)>3.4&&wl.y>10))continue;
  const n=[hit.face.normal.x,hit.face.normal.y,hit.face.normal.z].map(v=>+v.toFixed(2)),fi=faceInfo(hit.object,n);if(!fi||Math.min(fi.tw,fi.th)<1.1)continue;
  const lp=hit.object.worldToLocal(hit.point.clone());
  return{mi:all.indexOf(hit.object),p:[+lp.x.toFixed(2),+lp.y.toFixed(2),+lp.z.toFixed(2)],n}}
 return null}
function wound(dmg){if(!G)return;if(!G.wounds)G.wounds=[];const n=Math.max(1,Math.min(4,Math.round(dmg/7)));
 for(let i=0;i<n;i++){const h=rayWound();if(!h)continue;const r=Math.random(),k=dmg>18&&i===0?1:r<.45?0:r<.75?2:1;
  const w={k,mi:h.mi,p:h.p,n:h.n,r:+(Math.random()*6.28).toFixed(2),s:+(k===1?2.0+Math.random()*1.0:k===2?1.8+Math.random()*1.0:1.1+Math.random()*.6).toFixed(2)};
  G.wounds.push(w);addDecal(w)}
 while(G.wounds.length>70){G.wounds.shift();const m=woundMeshes.shift();if(m&&m.parent)m.parent.remove(m)}
 wvRef=G.wounds;wvLen=G.wounds.length}
function healWounds(frac){if(!G||!G.wounds)return;if(frac<=0.02){G.wounds=[]}else{const keep=Math.ceil(G.wounds.length*frac);while(G.wounds.length>keep)G.wounds.splice(Math.floor(Math.random()*G.wounds.length),1)}syncWounds()}
const chX={strider:[],juggernaut:[]};
(function(){const E=me.mats,ed=new T.LineBasicMaterial({color:0x0b0608});
 const bx=(k,m,w,h,d,x,y,z,rx,ry,rz)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),E[m]);o.position.set(x,y,z);o.rotation.set(rx||0,ry||0,rz||0);o.castShadow=true;o.add(new T.LineSegments(new T.EdgesGeometry(o.geometry),ed));me.g.add(o);o.visible=false;chX[k].push(o)};
 for(const s of[-1,1]){bx('juggernaut','hull',2.6,2.8,3.6,s*4.3,12.2,0);bx('juggernaut','accent',2.7,.3,3.7,s*4.3,13.7,0);bx('juggernaut','dark',1.6,3.4,.5,s*1.5,2.4,1.5);
  bx('strider','accent',.35,3.6,2.4,s*1.6,13.2,-1.8,-.5,0,s*.18);bx('strider','glow',.2,.2,2.6,s*3.2,10.8,1.5,0,0,0)}
 bx('juggernaut','dark',5.4,3,.5,0,8.9,1.95);bx('juggernaut','metal',3,.6,.6,0,10.3,1.95)})();
function applyChassis(){const c=CHA(),p=PAINTS[(G&&G.paint)||0]||PAINTS[0],k=(G&&G.chassis)||'bruiser';
 me.g.scale.set(c.sc[0],c.sc[1],c.sc[2]);
 me.mats.hull.color.setHex(p[1]);me.mats.accent.color.setHex(p[2]);me.mats.accent.emissive.setHex(p[2]);
 for(const q in chX)chX[q].forEach(o=>o.visible=q===k)}
const rEdge=new T.LineBasicMaterial({color:0x0b0608});
const RDX=[];
(function(){const PI=Math.PI;
function kit(pal){const g=new T.Group(),A=[],cache={};
 const mat=n=>cache[n]||(cache[n]=mk(n));
 function mk(n){const c=pal[n];if(c===undefined)throw new Error('no colour '+n);
  if(n.slice(0,2)==='g_')return new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:1.8,flatShading:true});
  if(n.slice(0,2)==='x_')return new T.MeshStandardMaterial({color:c,transparent:true,opacity:.45,flatShading:true,roughness:.2});
  return new T.MeshStandardMaterial({color:c,flatShading:true,roughness:.65,metalness:.25})}
 function add(geo,n,x,y,z,rx,ry,rz,par){const m=new T.Mesh(geo,mat(n));m.position.set(x||0,y||0,z||0);m.rotation.set(rx||0,ry||0,rz||0);m.castShadow=true;
  if(n[1]!=='_')m.add(new T.LineSegments(new T.EdgesGeometry(geo,25),rEdge));(par||g).add(m);return m}
 const box=(n,w,h,d,x,y,z,rx,ry,rz,par)=>add(new T.BoxGeometry(w,h,d),n,x,y,z,rx,ry,rz,par);
 const cyl=(n,rt,rb,h,x,y,z,rx,ry,rz,par,seg)=>add(new T.CylinderGeometry(rt,rb,h,seg||8),n,x,y,z,rx,ry,rz,par);
 const sph=(n,r,x,y,z,sx,sy,sz,par)=>{const m=add(new T.IcosahedronGeometry(r,1),n,x,y,z,0,0,0,par);m.scale.set(sx||1,sy||1,sz||1);return m};
 const tor=(n,r,t,x,y,z,rx,ry,rz,par)=>add(new T.TorusGeometry(r,t,5,10),n,x,y,z,rx,ry,rz,par);
 const grp=(x,y,z,par)=>{const o=new T.Group();o.position.set(x||0,y||0,z||0);(par||g).add(o);return o};
 return {g,A,box,cyl,sph,tor,grp,mat,cache}}
RDX.push({tier:0,name:'POM-POM',tag:'Pink bunny bot',
 blurb:'Floppy ears, a cotton tail and a carrot cannon. Looks like a toy. Lulls you into a false sense of safety.',
 att:'Attack idea: slow, lobbed heart shots with big warning rings.',
 pal:{fur:0xFF9EC4,furD:0xE86FA5,white:0xFFF4F8,dark:0x5A2A48,carrot:0xFF8A2A,leaf:0x5BD36B},
 build(k){const{box,cyl,sph,grp,A,g}=k;
  sph('fur',3.1,0,7.2,0,1,.95,.9);sph('white',2.1,0,6.6,1.6,1,1,.55);
  sph('fur',2.4,0,11.2,.2);
  for(const s of[-1,1]){
   const ear=grp(s*1.2,12.6,0);box('fur',1,5,.6,0,2.5,0,0,0,0,ear);box('furD',.5,4,.2,0,2.5,.35,0,0,0,ear);
   A.push(t=>{ear.rotation.z=-s*.25+Math.sin(t*3+s)*.12});
   sph('white',.65,s*.95,11.5,2.05);sph('dark',.32,s*.95,11.5,2.6);sph('furD',.4,s*1.7,10.4,2.0,1,.6,.4);
   sph('fur',.95,s*3.7,7.4,.2);box('fur',1.2,2.6,1.2,s*3.9,6.2,.4,0,0,s*.12);
   cyl('fur',.95,1.1,3.2,s*1.6,2.6,0);sph('white',1.3,s*1.6,.9,.6,1,.55,1.5)}
  sph('furD',.3,0,10.8,2.5);sph('white',1.1,0,5.8,-3);
  cyl('carrot',.15,.9,3.6,3.9,5.2,2.2,PI/2);cyl('leaf',.1,.7,1.6,3.9,5.5,.2,-PI/2)}});
RDX.push({tier:0,name:'BUBBLE BEETLE',tag:'Blue ladybird, no manners',
 blurb:'A round shell with yellow spots and wobbly antennae. Blows bubbles. Cannot be taken seriously.',
 att:'Attack idea: drifting bubbles that pop into a small ring.',
 pal:{shell:0x4FB6FF,shellD:0x2C7FD0,dots:0xFFE15A,body:0x2E3A5C,white:0xFFFFFF,dark:0x14182A,x_bub:0xBFEFFF},
 build(k){const{box,cyl,sph,tor,A,g}=k;
  sph('shell',4.3,0,6.5,-.3,1,.85,1.15);
  for(const[x,y,z]of[[-1.8,9.6,-1.5],[1.8,9.6,-1.5],[0,9.9,1.2],[-4,7.6,0],[4,7.6,0],[0,8.6,-4.2]])sph('dots',.75,x,y,z);
  sph('body',1.9,0,5.2,4.2);
  for(const s of[-1,1]){sph('white',.8,s*.95,5.7,5.5);sph('dark',.38,s*.95,5.7,6.2);
   const an=cyl('body',.1,.1,2.8,s*.8,7.4,4.6,-.4,0,s*.3);const tp=sph('dots',.45,s*1.15,8.7,4.2);
   A.push(t=>{tp.position.x=s*(1.15+Math.sin(t*3+s)*.35)});
   for(let i=0;i<3;i++)cyl('body',.3,.3,3.4,s*3.4,2.1,(i-1)*2.4,0,0,s*.8)}
  cyl('body',.12,.12,3,3,5.4,5,PI/2);tor('dots',.9,.2,3,5.4,6.8);
  const bub=[];for(let i=0;i<3;i++){const b=sph('x_bub',.7);b.material=b.material.clone();bub.push(b)}
  A.push(t=>bub.forEach((b,i)=>{const u=(t*.35+i/3)%1;b.position.set(3+Math.sin(t+i*2)*1.2,6.4+u*5,7+u*2);b.scale.setScalar(.5+u);b.material.opacity=.55*(1-u)}))}});
RDX.push({tier:0,name:'WOBBLE DUCK',tag:'Rubber duck in a party hat',
 blurb:'Yellow, squeaky, wearing a swim ring. Waddles on huge flat feet. Everyone wants to fight this one first.',
 att:'Attack idea: one squirt of water at a time. Soaks you, barely scratches you.',
 pal:{duck:0xFFD83A,duckD:0xE8B012,beak:0xFF8A1E,white:0xFFFFFF,red:0xE23A3A,dark:0x333333,hat:0x8A5CFF},
 build(k){const{box,cyl,sph,tor,grp,A,g}=k;
  sph('duck',3.4,0,6.8,0,1,1.05,.95);tor('red',3.35,.55,0,5.6,0,PI/2);
  sph('duck',2.2,0,10.9,.8);box('beak',2.2,.7,1.6,0,10.5,3.0);box('beak',1.9,.4,1.2,0,9.95,2.95);
  cyl('hat',.05,1.2,3,0,13.7,.6,0,0,.18);sph('red',.4,-.28,15.2,.6);
  sph('duck',1.1,0,7.2,-3.6,.8,1,1.3);
  for(const s of[-1,1]){sph('white',.55,s*1.05,11.6,2.5);sph('dark',.28,s*1.05,11.6,3.0);
   const w=grp(s*3.5,7.6,0);sph('duckD',1.3,0,-1,0,.5,1.2,1.2,w);A.push(t=>{w.rotation.z=s*(.1+Math.sin(t*5)*.18)});
   cyl('beak',.3,.3,3,s*1.5,1.6,0);box('beak',2.4,.35,3.2,s*1.5,.18,1.0)}
  cyl('beak',.35,.35,3.2,3.6,5.4,2.6,PI/2)}});
RDX.push({tier:1,name:'RUSTBUCKET',tag:'Orange scrap-heap fighter',
 blurb:'Mismatched arms, patched armour and a smoking chimney. The classic everyday rival: nothing special, nothing silly.',
 att:'Attack idea: plain single shots and the occasional double.',
 pal:{rust:0xD9612E,rustD:0x8E3A1C,steel:0x6A5A5C,dark:0x3E3238,patch:0xB89A6A,g_eye:0xFFC93A,x_smoke:0x888888},
 build(k){const{box,cyl,sph,A,g}=k;
  for(const s of[-1,1]){box('dark',1.3,2.4,1.4,s*1.5,4.8,0);box('rust',1.7,2.6,1.9,s*1.55,2.4,.1);box('dark',2.1,.7,2.8,s*1.6,.35,.35);box('steel',.3,1.8,.3,s*1.55,2.6,-1.1);
   box('rustD',2.2,1.6,2.6,s*3.7,10.6,0)}
  box('dark',3.6,1.2,2,0,6.3,0);box('rust',5.2,3.8,3.6,0,8.8,0);
  box('patch',1.6,1.4,.1,-1.4,9.1,1.85);box('rustD',1.2,1,.1,1.5,8.2,1.85);box('steel',1,.12,.1,1.5,9.6,1.85);
  box('steel',2.2,1.6,1.8,0,11.4,.3);box('g_eye',1.6,.4,.1,0,11.5,1.22);cyl('dark',.05,.05,1.6,.7,12.9,-.3,0,0,.25);
  cyl('dark',.5,.6,2.4,-1.8,11.4,-1.2);
  box('steel',1.8,3,1.8,-3.9,7.6,.3);box('dark',.6,1.8,.5,-4.5,5.6,1,0,0,.2);box('dark',.6,1.8,.5,-3.3,5.6,1,0,0,-.2);
  box('rustD',1.6,2.6,1.8,3.9,8.2,0);cyl('dark',.45,.45,3.6,3.9,6.8,1.6,PI/2);
  const pf=[];for(let i=0;i<3;i++){const p=sph('x_smoke',.7);p.material=p.material.clone();pf.push(p)}
  A.push(t=>pf.forEach((p,i)=>{const u=(t*.4+i/3)%1;p.position.set(-1.8+u*.8,12.8+u*4,-1.2);p.scale.setScalar(.5+u*1.4);p.material.opacity=.6*(1-u)}))}});
RDX.push({tier:1,name:'TIN SENTRY',tag:'Blue guard with a shield',
 blurb:'A round tin-can body, one scanning cyan eye and a big striped shield. Calm, tidy, does its job.',
 att:'Attack idea: hides behind its shield, then fires steady triple shots.',
 pal:{steel:0x8FA3C0,steelD:0x4A5A78,dark:0x2C3448,stripe:0xFFD23A,g_eye:0x7FF5FF},
 build(k){const{box,cyl,sph,A,g}=k;
  cyl('steel',2.8,2.4,4,0,8.6,0,0,0,0,null,8);box('dark',5.4,.5,5.4,0,6.5,0);
  sph('steel',1.9,0,11.5,0,1,.9,1);box('dark',2.2,.9,.3,0,11.6,1.65);const eye=sph('g_eye',.35,0,11.6,1.85);A.push(t=>{eye.position.x=Math.sin(t*1.5)*.7});
  cyl('dark',.06,.06,1.8,.5,13.4,0);sph('stripe',.25,.5,14.4,0);
  for(const s of[-1,1]){sph('steelD',1.3,s*3.7,10.2,0);cyl('steelD',.9,.9,3,s*1.4,4.4,0);sph('steelD',.9,s*1.4,3,0);cyl('steel',1.1,.9,2.6,s*1.4,1.8,0);box('dark',1.8,.6,2.6,s*1.4,.3,.4)}
  box('steelD',.6,5.2,3.8,-4.6,7.4,1.2);box('stripe',.65,5.2,.9,-4.65,7.4,1.2);box('stripe',.65,.9,3.8,-4.65,7.4,1.2);
  cyl('steelD',.5,.5,2.6,4.2,7.6,0);cyl('dark',.3,.3,5.8,4.2,7,2.2,PI/2);sph('g_eye',.5,4.2,7,5.2)}});
RDX.push({tier:1,name:'PATCHWORK',tag:'Green junk-yard crane bot',
 blurb:'Built from whatever was lying around: one fat leg, one skinny leg, a red door and a crane arm with a magnet.',
 att:'Attack idea: swings its magnet across the floor in a slow arc.',
 pal:{green:0x6E8B3D,brown:0x7A5230,red:0xB5382E,yel:0xE0B83A,dark:0x33302A,g_eye:0xFFEE88,white:0xFFFFFF},
 build(k){const{box,cyl,sph,grp,A,g}=k;
  box('dark',3.6,1.2,2,0,6.3,0);box('brown',5.4,3.2,3.4,0,8.6,0);box('green',2.8,3.3,3.5,-1.2,8.6,0);box('red',1.5,2.1,.1,1.5,8.5,1.75);box('yel',1,.5,.1,-1.2,9.8,1.8);
  box('green',2,1.8,2,.5,11.1,.2,0,0,.1);sph('g_eye',.55,-.3,11.4,1.2);sph('g_eye',.3,1.3,11.3,1.2);cyl('dark',.06,.06,1.5,1.2,12.7,.2);
  box('dark',2.2,1.4,2.2,-3.7,10.2,0);box('yel',1.6,3.4,1.6,-3.9,7.6,.4);box('dark',1.8,1.4,1.8,-3.9,5.4,.5);
  box('dark',1.6,1.6,1.6,3.6,10.2,0);
  box('yel',.8,.8,6,4,11.8,2.5,-.6);
  const cab=grp(4,13.5,5),mg=grp(0,0,0,cab);cyl('dark',.06,.06,3,0,-1.5,0,0,0,0,mg);cyl('dark',.9,.9,.5,0,-3.2,0,0,0,0,mg);A.push(t=>{cab.rotation.z=Math.sin(t*1.4)*.1});
  box('green',2.6,5,2.6,-1.6,3.2,0);box('dark',1.2,1,1.2,-1.6,5.6,0);
  cyl('dark',.55,.55,5.2,1.6,3.2,0);box('dark',1.6,.5,2.4,1.6,.3,.3);box('brown',3,.5,3.2,-1.6,.3,.3)}});
RDX.push({tier:2,name:'SIEGE CRAB',tag:'Wide, low, twin cannons',
 blurb:'Four splayed legs, a cluster of amber eyes and a cannon on each side. Hard to miss, harder to ignore.',
 att:'Attack idea: shell volleys that land in a spread, plus claw swipes at close range.',
 pal:{steel:0x3F4654,steelD:0x23272F,plate:0x5A6272,g_amber:0xFFB020,g_red:0xFF3550},
 build(k){const{box,cyl,sph,A,g}=k;
  box('steel',7.6,2.4,6,0,4.8,0);box('plate',4,1.4,3.4,0,6.6,.4);box('g_red',5,.15,.1,0,4.2,3.02);
  const ey=[-1,0,1].map(i=>sph('g_amber',.45,i*1.05,6.8,2.1));A.push(t=>ey.forEach((e,i)=>e.scale.setScalar(.8+.3*Math.sin(t*3+i))));
  for(const s of[-1,1]){
   cyl('steelD',.55,.55,5.4,s*2.8,7.4,2.2,PI/2);sph('g_amber',.4,s*2.8,7.4,5.0);box('plate',1.8,1.4,2,s*2.8,6.9,-.6);
   for(const z of[-1.8,1.8]){box('steel',3.4,.9,.9,s*5.2,4.5,z,0,0,-s*.5);box('steelD',.9,3.6,.9,s*6.8,1.9,z);box('plate',1.6,.4,1.8,s*6.8,.2,z)}
   box('plate',1.2,1.2,3,s*2.7,3.8,4.1);box('steelD',.35,.5,1.6,s*2.3,3.8,6.2);box('steelD',.35,.5,1.6,s*3.1,3.8,6.2)}}});
RDX.push({tier:2,name:'SPIKE HOUND',tag:'Purple, horned and hungry',
 blurb:'Hunched over like it is about to pounce. Spikes down the spine, a toothy jaw and glowing green eyes.',
 att:'Attack idea: fast charges across the arena, with a short telegraph.',
 pal:{purple:0x6A3FA0,purpleD:0x3A2260,bone:0xE8E0C8,dark:0x1E1630,g_eye:0x7CFF5A},
 build(k){const{box,cyl,sph,grp,A,g}=k;
  const body=grp(0,0,0);
  box('purple',4.6,3.6,3.2,0,8.4,0,.3,0,0,body);
  for(let i=0;i<4;i++)cyl('bone',.05,.55,2,0,10.3-i*.9,-1.5-i*.4,-1,0,0,body);
  box('purpleD',2.6,1.9,2.8,0,10.8,2.3,0,0,0,body);box('purple',2.3,.6,2.4,0,9.7,2.5,0,0,0,body);
  for(let i=-1;i<=1;i++)cyl('bone',.2,.02,.6,i*.7,9.2,3.5,PI,0,0,body,4);
  for(const s of[-1,1]){box('g_eye',.9,.25,.1,s*.8,11.2,3.72,0,0,s*.35,body);cyl('bone',.05,.4,2.4,s*1.1,12.4,1.9,.3,0,-s*.5,body);
   sph('purpleD',1.2,s*3,10.2,.3,1,1,1,body);box('purple',1.2,3.4,1.2,s*3.3,8.2,1.0,-.3,0,0,body);
   for(let i=-1;i<=1;i++)cyl('bone',.22,.02,1.3,s*3.3+i*.4,6.2,2.2,-.3,0,0,body,4);
   box('purpleD',1.3,3,1.4,s*1.6,5.4,.7,-.6);box('purple',1.1,3.6,1.1,s*1.6,2.4,-.3,.5);box('dark',1.6,.5,2.6,s*1.6,.3,.6)}
  for(let i=0;i<3;i++){box('purpleD',.9-i*.2,.9-i*.2,2,0,7.2-i*.2,-2.6-i*1.6,0,0,0,body)}cyl('bone',.02,.5,1.6,0,6.6,-8,-PI/2,0,0,body);
  A.push(t=>{body.position.y=Math.sin(t*3)*.12;body.rotation.x=Math.sin(t*3)*.02})}});
RDX.push({tier:2,name:'WARDEN',tag:'Black and gold bodyguard',
 blurb:'A big tower shield, shoulder missile pods and a crested helmet. Slow, heavy and very sure of itself.',
 att:'Attack idea: advances behind its shield, then fires a missile salvo with a wide warning ring.',
 pal:{black:0x23232B,blackD:0x121218,gold:0xD9A82A,goldD:0x8F6A14,g_gold:0xFFD060,red:0xFF3550},
 build(k){const{box,cyl,sph,A,g}=k;
  for(const s of[-1,1]){box('black',2,5.6,2.2,s*1.9,3,0);box('gold',1.8,1.2,.5,s*1.9,4.4,1.2);box('blackD',2.4,.7,3.2,s*1.9,.35,.4);
   box('gold',2.6,1.8,3,s*4.0,11.0,0)}
  box('blackD',4.4,1.2,2.6,0,6.4,0);box('black',6,4.2,3.8,0,8.8,0);box('gold',3.6,2.2,.3,0,9.2,2.0);const em=box('g_gold',1.2,1.2,.1,0,9.2,2.2,0,0,PI/4);A.push(t=>{em.scale.setScalar(.85+.2*Math.sin(t*3))});
  box('black',2.2,1.9,2.2,0,11.8,.2);box('g_gold',1.6,.28,.1,0,11.8,1.32);box('gold',.4,1.4,2.6,0,13.2,0);
  box('blackD',2,1.6,2.2,3.9,12.6,-.4);for(let i=0;i<3;i++)for(let j=0;j<2;j++)cyl('red',.2,.2,.15,3.9+(i-1)*.55,12.6+(j-.5)*.6,.76,PI/2,0,0,null,6);
  box('blackD',.7,7.5,4.2,-5.4,7.2,1.0);box('gold',.75,7.9,.4,-5.4,7.2,3.0);box('gold',.75,7.9,.4,-5.4,7.2,-1.0);box('g_gold',.8,1.4,1.4,-5.4,7.4,1.0,0,0,0);
  box('black',1.6,3,1.6,4.4,8.2,.2);cyl('blackD',.8,.8,4,4.4,6.2,2.2,PI/2);sph('g_gold',.5,4.4,6.2,4.3)}});
RDX.push({tier:3,name:'NEEDLE',tag:'Tall, thin and wicked sharp',
 blurb:'Slim red-and-black frame, backward-bent legs and two long blades for arms. Narrow eyes that never blink.',
 att:'Attack idea: darts in fast, slashes with both blades, and is gone before you can react.',
 pal:{red:0xC41830,redD:0x7A0E1E,black:0x15101A,metal:0x3A3340,g_eye:0xFF2A3A,g_red:0xFF3550},
 build(k){const{box,cyl,sph,A,g}=k;
  const all=k.grp(0,0,0);
  for(const s of[-1,1]){box('red',.8,3.6,.9,s*1.1,5.6,.4,-.35,0,0,all);sph('metal',.5,s*1.1,3.9,.9,1,1,1,all);box('black',.6,4.2,.7,s*1.1,2.2,.2,.35,0,0,all);box('black',.8,.4,2.6,s*1.1,.2,.9,0,0,0,all);
   box('black',.5,2.4,.5,s*1.9,10,.2,0,0,0,all);box('metal',.35,.5,6,s*2.0,8.8,2.6,0,0,0,all);box('g_red',.08,.08,5.8,s*2.0,8.5,2.6,0,0,0,all);cyl('metal',.01,.35,1.8,s*2.0,8.8,6.5,PI/2,0,0,all);
   box('g_eye',.7,.2,.1,s*.42,12.7,1.15,0,0,s*.5,all);box('redD',.15,3.6,1.2,s*.9,12.4,-1.6,-.9,0,s*.1,all);cyl('redD',.01,.5,2.2,s*1.9,12.2,0,0,0,-s*.3,all,4)}
  box('black',2.6,.8,1.6,0,7.4,0,0,0,0,all);box('red',2.6,3.6,1.8,0,9.6,0,0,0,0,all);box('redD',3.4,.8,2,0,11.5,0,0,0,0,all);box('g_red',1.2,.12,.1,0,9.6,.92,0,0,0,all);box('g_red',1.2,.12,.1,0,9.2,.92,0,0,0,all);
  box('black',1.3,1.5,1.6,0,12.7,.3,0,0,0,all);
  A.push(t=>{all.position.y=Math.sin(t*2.5)*.08;all.rotation.y=Math.sin(t*.8)*.06})}});
RDX.push({tier:3,name:'CRIMSON MANTIS',tag:'Crouched, creepy, scythe arms',
 blurb:'Leans forward like a praying mantis, with two curved bone-white blades raised and big red compound eyes.',
 att:'Attack idea: stays still, then lunges with a double scythe sweep across the whole floor.',
 pal:{red:0xB01030,dark:0x1A0D14,bone:0xE8D9C0,g_eye:0xFF3A3A,g_red:0xFF4A5A},
 build(k){const{box,cyl,sph,grp,A,g}=k;
  const tg=grp(0,7,0);tg.rotation.x=.4;
  box('dark',2.8,4.2,2,0,2.4,0,0,0,0,tg);box('red',2.2,1.2,2.2,0,3.6,.1,0,0,0,tg);
  cyl('red',1.6,.35,2.2,0,5.8,.6,.45,0,0,tg,5);
  for(const s of[-1,1]){sph('g_eye',.65,s*1.15,6.1,.6,1,1,1,tg);cyl('dark',.05,.05,3.6,s*.5,7.6,.2,.3,0,-s*.25,tg);
   box('dark',.35,.35,1.4,s*.5,4.9,1.8,.3,0,0,tg);
   box('red',.6,3,.6,s*1.7,3.8,.9,-.5,0,0,tg);box('red',.5,.5,3,s*2,5.2,2.2,-.2,0,0,tg);box('bone',.25,.8,4.4,s*2.1,6.4,3.8,.5,0,0,tg);cyl('bone',.01,.4,1.6,s*2.1,7.1,6.2,PI/2+.5,0,0,tg,4);
   box('dark',.45,3.4,.45,s*2.4,5.9,.8,0,0,s*.9);box('dark',.4,4.6,.4,s*3.7,2.2,.8,0,0,-s*.15);cyl('red',.01,.35,.9,s*3.8,0,.8,0,0,0,null,4);
   box('dark',.45,3.4,.45,s*2.1,5.9,-.8,0,0,s*.9);box('dark',.4,4.6,.4,s*3.4,2.2,-.9,0,0,-s*.15)}
  sph('dark',1.8,0,2,-2.8,.9,.9,1.7,tg);const tip=sph('g_red',.6,0,1.4,-5.4,1,1,1,tg);A.push(t=>{tip.scale.setScalar(.8+.3*Math.sin(t*4));tg.rotation.x=.4+Math.sin(t*1.2)*.04})}});
RDX.push({tier:3,name:'SHADE VIPER',tag:'Floating, silent, glowing slits',
 blurb:'No legs at all: it hovers on a point of red light. Swept-back fins and glowing blades. You only see it when it is close.',
 att:'Attack idea: glides side to side, fires narrow lasers, then vanishes in a dash.',
 pal:{black:0x14121A,blackD:0x0A090E,plate:0x2A2432,red:0xE0203A,g_red:0xFF2A44,metal:0x3A3340},
 build(k){const{box,cyl,sph,tor,grp,A,g}=k;
  const hov=grp(0,2.6,0);
  cyl('black',2.0,.15,5.4,0,2.9,0,0,0,0,hov,6);tor('g_red',1.5,.12,0,5.6,0,PI/2,0,0,hov);
  const disc=cyl('g_red',2.2,2.2,.05,0,.05,0,0,0,0,null,12);A.push(t=>{disc.scale.setScalar(.85+.2*Math.sin(t*3))});
  box('black',2.8,3.6,2,0,8.2,0,0,0,0,hov);box('g_red',.14,2.2,.1,-.5,8.4,1.02,0,0,.5,hov);box('g_red',.14,2.2,.1,.5,8.4,1.02,0,0,-.5,hov);
  box('blackD',1.5,1.4,2,0,10.7,.4,0,0,0,hov);
  for(const s of[-1,1]){box('g_red',.75,.2,.1,s*.42,10.8,1.42,0,0,s*.4,hov);
   box('plate',.2,5,1.6,s*(1.8),8,-1.6,-.5,0,s*.2,hov);box('plate',.2,5.4,1.4,s*2.6,7.4,-2.2,-.6,0,s*.35,hov);
   sph('plate',.9,s*1.9,10,0,1,1,1,hov);box('plate',.4,3,.4,s*2.1,7.8,.6,-.6,0,0,hov);box('plate',.3,.7,5,s*2.1,6.6,2.8,.15,0,0,hov);box('g_red',.1,.12,5,s*2.1,6.1,2.9,.15,0,0,hov);cyl('plate',.01,.4,1.4,s*2.1,6.6,5.8,PI/2,0,0,hov,4)}
  A.push(t=>{hov.position.y=2.6+Math.sin(t*2)*.35;hov.rotation.y=Math.sin(t*.7)*.1})}});
RDX.push({tier:4,name:'UBER MEGA BOSS MAN',tag:'The final boss',
 blurb:'A towering gold-and-white super-mech with rail cannons on its shoulders, big wings and a glowing blue visor.',
 att:'Three phases. Rings and lasers first, then walls and lunges, then everything faster.',
 pal:{white:0xE8ECF4,gold:0xE0A820,goldD:0x9A6A10,navy:0x1C2A4C,navyD:0x0E1630,red:0xD02030,g_cyan:0x5AF2FF,g_gold:0xFFC830},
 build(k){const{box,cyl,sph,tor,A}=k;
  for(const s of[-1,1]){
   box('white',1.7,3.2,2,s*1.6,4.3,0);box('navy',1.5,2.6,1.7,s*1.6,1.9,.2);box('gold',1.9,.9,3.4,s*1.6,.45,.9);box('gold',1.9,1,.5,s*1.6,3.2,1.2);
   box('white',1.8,2,.5,s*2.1,6.2,1.5,-.25,0,s*.15);
   box('white',1.5,3,1.5,s*4.3,8,0);box('navy',1.9,3.2,2.2,s*4.6,5.2,.9,-.3);cyl('navyD',.7,.7,3.4,s*4.6,5.2,2.8,PI/2);sph('g_cyan',.55,s*4.6,5.2,4.6);box('gold',2,.5,2.4,s*4.6,6.6,.9);
   box('gold',3,2.4,3.4,s*4.5,10.6,0);box('white',3.2,.5,3.6,s*4.5,12,0);cyl('goldD',.01,.6,2.2,s*5.6,12.4,0,0,0,-s*.4,null,5);
   box('navyD',.9,.9,7,s*3.4,12,-2.6);box('g_gold',.5,.5,.2,s*3.4,12,1.1);
   box('white',.25,6,2.6,s*3,12.6,-2.6,0,0,s*.45);box('gold',.2,4.4,1.8,s*4.4,13,-2.6,0,0,s*.7);
   box('gold',.25,2.4,.5,s*.9,13,0,0,0,-s*.3)}
  box('navy',4.6,1.2,3,0,6.7,0);box('white',4.8,4,3,0,9,0);box('gold',3.6,1.2,.3,0,10,1.6);box('navyD',3.4,1.6,.3,0,8.2,1.6);box('red',1.2,.4,.2,0,9.4,1.7);
  const core=sph('g_cyan',.6,0,8.2,1.8);
  box('white',1.8,1.7,1.8,0,11.8,.2);box('g_cyan',1.5,.32,.15,0,11.9,1.12);box('gold',.35,2.6,.4,0,13.8,.2);tor('g_gold',2.2,.1,0,12.4,-1.2,0,0,0);
  A.push(t=>{core.scale.setScalar(1+.18*Math.sin(t*4))})}});
RDX.forEach(d=>{const k=kit(d.pal);d.build(k);k.g.updateMatrixWorld(true);
 const legs=[new T.Group(),new T.Group()],arms=[new T.Group(),new T.Group()],paul=[new T.Group(),new T.Group()],head=new T.Group(),ms=[];
 k.g.traverse(o=>{if(o.isMesh)ms.push(o)});
 for(const o of ms){const p=new T.Vector3();o.getWorldPosition(p);const s=p.x<0?0:1,ax=Math.abs(p.x);
  if(ax>2.2&&p.y>=9.5)paul[s].attach(o);else if(ax>2.2&&p.y>4)arms[s].attach(o);else if(ax<=2.2&&p.y>11)head.attach(o);else if(p.y<4.6&&ax>.5)legs[s].attach(o)}
 [...arms,...paul,head].forEach(x=>k.g.add(x));
 const piv=[0,1].map(si=>{const g0=arms[si],bb=new T.Box3().setFromObject(g0);let sh,hand;
  if(bb.isEmpty()){sh=new T.Vector3(si?3.4:-3.4,10,0);hand=new T.Vector3(0,-4,1.5)}else{const c=bb.getCenter(new T.Vector3());sh=new T.Vector3(c.x,bb.max.y,c.z);hand=new T.Vector3(0,bb.min.y-bb.max.y+.5,bb.max.z-c.z+.5)}
  const pv=new T.Group();pv.position.copy(sh);k.g.add(pv);pv.attach(g0);return{pv,hand}});
 const lpv=legs.map(g0=>{const pv=new T.Group(),bb=new T.Box3().setFromObject(g0);if(!bb.isEmpty()){const c=bb.getCenter(new T.Vector3());pv.position.set(c.x,bb.max.y,c.z);k.g.add(pv);pv.attach(g0)}return pv});
 const mats=Object.keys(k.cache).filter(n=>n.slice(1,2)!=='_').map(n=>k.cache[n]);mats.forEach(m=>m.emissiveIntensity=0);
 const hbb=new T.Box3().setFromObject(head),hpv=new T.Group();if(!hbb.isEmpty()){const hc=hbb.getCenter(new T.Vector3());hpv.position.set(hc.x,hbb.min.y,hc.z);k.g.add(hpv);hpv.attach(head)}
 d.model={g:k.g,A:k.A,piv,hpv,parts:{body:k.g,legs:lpv,arms,pauldrons:paul,head,armW:[[],[]],weapons2:[],tip:{visible:true}},
  mats:{hull:{emissive:{setHex:h=>mats.forEach(m=>m.emissive.setHex(h))},set emissiveIntensity(v){mats.forEach(m=>m.emissiveIntensity=v*.3)}}}}});
})();
const rival={g:new T.Group(),parts:null,mats:null,A:[],tier:-1,fl:{hit:0,stag:0},lv:{lean:0,twist:0,head:0}};me.fl={hit:0,stag:0};me.lv={lean:0,twist:0,head:0};rival.g.position.set(0,0,36);rival.g.rotation.y=Math.PI;S.add(rival.g);rival.g.visible=false;
RDX.forEach(d=>{d.model.g.visible=false;rival.g.add(d.model.g)});
function setRival(t,v){const ix=t*3+(v||0);RDX.forEach((d,i)=>d.model.g.visible=i===ix);const m=RDX[ix].model;rival.parts=m.parts;rival.mats=m.mats;rival.A=m.A;rival.piv=m.piv;rival.hpv=m.hpv;rival.cue=[null,null];m.piv.forEach(p=>p.pv.rotation.set(0,0,0));m.g.scale.setScalar(t===4?BOSS_S:1);m.parts.legs.forEach(l=>l.rotation.set(0,0,0));rival.aimA=0;rival.tier=t;rival.name=RDX[ix].name}
setRival(0);
const reactorL=new T.PointLight(0x7FF5FF,0,10,2);reactorL.position.set(0,9,-4.5);me.g.add(reactorL);
function loadout(m,w,a,mo,e,isRival){const on={stock:!isRival&&w===0,weapons:w>0,weapons2:w>=3,armour:a>0,mobility:mo>0,reactor:e>0};for(const k in on)(m.parts[k]||[]).forEach(x=>x.visible=on[k])}
loadout(rival,6,6,0,1,true);
const ARENAS=(function(){
const PI=Math.PI;
let HI=false;
function rng(s){return()=>(s=(s*16807)%2147483647)/2147483647}
function std(c,o){return new T.MeshStandardMaterial(Object.assign({color:c,flatShading:true,roughness:.8,metalness:.2},o||{}))}
function bas(c,o){return new T.MeshBasicMaterial(Object.assign({color:c,toneMapped:false},o||{}))}
function add(g,geo,m,x,y,z,ry,rx,rz){const o=new T.Mesh(geo,m);o.position.set(x||0,y||0,z||0);o.rotation.set(rx||0,ry||0,rz||0);g.add(o);return o}
const bx=(g,w,h,d,x,y,z,m,ry,rx,rz)=>add(g,new T.BoxGeometry(w,h,d),m,x,y,z,ry,rx,rz);
const cy=(g,rt,rb,h,x,y,z,m,seg,ry,rx,rz)=>add(g,new T.CylinderGeometry(rt,rb,h,seg||8),m,x,y,z,ry,rx,rz);
function ctex(w,h,fn,rx,ry){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.wrapS=t.wrapT=T.RepeatWrapping;if(rx)t.repeat.set(rx,ry||rx);t.anisotropy=4;t.userData=t.userData||{};t.userData.c=c;return t}
// glowing neon bar: bright core + soft halo (halo hidden on LOW)
function neon(A,w,h,d,x,y,z,col,ry,rx,rz){const core=bx(A.g,w,h,d,x,y,z,bas(col),ry,rx,rz);
 const hm=bas(col,{transparent:true,opacity:.2,blending:T.AdditiveBlending,depthWrite:false});
 const hl=bx(A.g,w+.9,h+.9,d+.9,x,y,z,hm,ry,rx,rz);A.hi.push(hl);return core}
function field(A,col,y){}
const hx=n=>'#'+n.toString(16).padStart(6,'0');
function signTex(text,c1,c2,W,H,bg){c1=hx(c1);c2=hx(c2);return ctex(W,H,(c,w,h)=>{c.fillStyle=bg||'#0a0614';c.fillRect(0,0,w,h);c.strokeStyle=c1;c.lineWidth=Math.max(4,h/22);c.shadowColor=c1;c.shadowBlur=h/5;c.strokeRect(h/10,h/10,w-h/5,h-h/5);
 c.fillStyle=c2;c.shadowColor=c2;c.shadowBlur=h/4;c.font='900 '+Math.floor(h*.46)+'px Impact,"Arial Black",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,w/2,h/2+h*.03)})}
function sign(A,text,c1,c2,w,h,x,y,z,ry){const m=new T.Mesh(new T.PlaneGeometry(w,h),bas(0xffffff,{map:signTex(text,c1,c2,512,Math.round(512*h/w))}));m.position.set(x,y,z);m.rotation.y=ry||0;A.g.add(m);
 const hl=new T.Mesh(new T.PlaneGeometry(w*1.25,h*1.35),bas(c1,{transparent:true,opacity:.18,blending:T.AdditiveBlending,depthWrite:false}));hl.position.set(x,y,z);hl.rotation.y=ry||0;
 hl.position.x+=Math.sin(ry||0)*-.2;hl.position.z+=Math.cos(ry||0)*-.2;A.g.add(hl);A.hi.push(hl);return m}

/* ---------- stadium crowd (instanced people on tiered stands) ---------- */
function stands(A,defs,o){
 const g=A.g,standM=std(o.stand,{roughness:.9,metalness:.3}),neonM=o.neon.map(c=>bas(c)),people=[],r=rng(o.seed||5);
 for(const d of defs){
  const rowD=d.rowD||3.4,rowH=d.rowH||2.4,ang=-Math.atan2(d.a[1],d.a[0]),n=Math.floor(d.len/(o.dens||1.5)),y0=d.y0||0;
  for(let k=0;k<d.rows;k++){
   const h=(k+1)*rowH,bxp=d.p[0]+d.b[0]*k*rowD,bzp=d.p[1]+d.b[1]*k*rowD,top=d.only?y0+k*rowH:y0+h;
   if(!d.only){const m=new T.Mesh(new T.BoxGeometry(d.len,h,rowD),standM);m.position.set(bxp+d.a[0]*d.len/2,y0+h/2,bzp+d.a[1]*d.len/2);m.rotation.y=ang;g.add(m);
    const st=new T.Mesh(new T.BoxGeometry(d.len,.25,.25),neonM[(k+(d.b[0]?1:0))%neonM.length]);st.position.set(bxp+d.a[0]*d.len/2-d.b[0]*rowD/2,y0+h+.1,bzp+d.a[1]*d.len/2-d.b[1]*rowD/2);st.rotation.y=ang;g.add(st)}
   for(let i=0;i<n;i++){const u=(i+.5)*(d.len/n)+(r()-.5)*.4;people.push({x:bxp+d.a[0]*u,z:bzp+d.a[1]*u,y:top,ph:r()*6.28,sp:2+r()*3,col:Math.floor(r()*o.pal.length),face:d.face||0})}}}
 const N=people.length,bodies=new T.InstancedMesh(new T.BoxGeometry(.95,1.5,.65),new T.MeshStandardMaterial({roughness:.9,flatShading:true}),N),heads=new T.InstancedMesh(new T.BoxGeometry(.6,.6,.6),new T.MeshStandardMaterial({roughness:.8,flatShading:true}),N);
 const sk=[0xF1C27D,0xC68642,0x8D5524,0xE0AC69,0xFFDBAC],col=new T.Color();
 people.forEach((p,i)=>{bodies.setColorAt(i,col.setHex(o.pal[p.col]));heads.setColorAt(i,col.setHex(sk[i%5]))});
 bodies.frustumCulled=heads.frustumCulled=false;g.add(bodies,heads);
 const dm=new T.Object3D();let tick=0;
 return{N,update(t,amp,beat){tick++;if(tick%(HI?1:4))return;amp=amp||.3;
  for(let i=0;i<N;i++){const p=people[i],j=Math.max(0,Math.sin(t*p.sp+p.ph+(beat||0)))*amp;
   dm.position.set(p.x,p.y+.75+j,p.z);dm.updateMatrix();bodies.setMatrixAt(i,dm.matrix);dm.position.y=p.y+1.8+j;dm.updateMatrix();heads.setMatrixAt(i,dm.matrix)}
  bodies.instanceMatrix.needsUpdate=true;heads.instanceMatrix.needsUpdate=true}}}

function lights(A,o){const g=A.g;g.add(new T.HemisphereLight(o.hemi[0],o.hemi[1],o.hemi[2]));
 const k=new T.DirectionalLight(o.key[0],o.key[1]);k.position.set(...o.key[2]);k.target.position.set(0,0,18);g.add(k,k.target);k.castShadow=true;k.shadow.mapSize.set(1024,1024);Object.assign(k.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:1,far:160});
 const ps=[];for(const p of o.pts||[]){const l=new T.PointLight(p[0],p[1],p[2],1.7);l.position.set(...p[3]);g.add(l);ps.push(l)}A.pts=ps;return ps}
function floorMesh(A,w,d,m,z){const f=new T.Mesh(new T.PlaneGeometry(w,d),m);f.rotation.x=-PI/2;f.position.set(0,0,z===undefined?18:z);f.receiveShadow=true;A.g.add(f);return f}
function starfield(A,n,rad,seed){const r=rng(seed),p=new Float32Array(n*3),c=new Float32Array(n*3),cc=[[1,1,1],[.6,.9,1],[1,.7,.9],[1,.9,.6]];
 for(let i=0;i<n;i++){const th=r()*PI*2,ph=Math.acos(.2-r()*1.1),s=cc[Math.floor(r()*4)],b=.5+r()*.5;p.set([Math.sin(ph)*Math.cos(th)*rad,Math.cos(ph)*rad*.8+20,Math.abs(Math.sin(ph)*Math.sin(th))*rad+60],i*3);c.set([s[0]*b,s[1]*b,s[2]*b],i*3)}
 const gm=new T.BufferGeometry();gm.setAttribute('position',new T.BufferAttribute(p,3));gm.setAttribute('color',new T.BufferAttribute(c,3));
 const pts=new T.Points(gm,new T.PointsMaterial({size:2.2,sizeAttenuation:false,vertexColors:true,fog:false,toneMapped:false}));pts.frustumCulled=false;A.g.add(pts);return pts}

/* ===== A: ORBITAL RING ===== */
function orbital(A){const g=A.g,r=rng(11);A.bg=0x02040c;A.fog=new T.FogExp2(0x050c1c,.0016);
 lights(A,{hemi:[0x7fb8ff,0x0a1020,.7],key:[0xcfeeff,1.3,[18,40,-10]],pts:[[0x3DF0FF,1.6,70,[0,14,18]],[0xB070FF,1.2,80,[0,14,60]]]});
 const dt=ctex(512,512,(c,w,h)=>{c.fillStyle='#0d1826';c.fillRect(0,0,w,h);c.strokeStyle='#2f6a8f';c.lineWidth=5;c.strokeRect(3,3,w-6,h-6);c.strokeStyle='#18334d';c.lineWidth=2;c.beginPath();c.moveTo(w/2,0);c.lineTo(w/2,h);c.moveTo(0,h/2);c.lineTo(w,h/2);c.stroke();
  c.fillStyle='#35c8e8';for(const[x,y]of[[22,22],[w-22,22],[22,h-22],[w-22,h-22]])c.fillRect(x-5,y-5,10,10);c.fillStyle='#16283c';for(let i=0;i<6;i++)c.fillRect(60+i*60,w/2-26,30,52)},9,11);
 floorMesh(A,90,110,std(0xffffff,{map:dt,roughness:.3,metalness:.7}),20);
 field(A,0x3DF0FF);
 const hex=add(g,new T.RingGeometry(9,9.7,6),bas(0x3DF0FF),0,.07,18,0,-PI/2);const hex2=add(g,new T.RingGeometry(4,4.4,6),bas(0xB070FF),0,.07,18,0,-PI/2);
 // force-field arches over the arena
 const arcs=[];for(const z of[-8,12,32,52]){const a=add(g,new T.TorusGeometry(31,.5,6,32,PI),bas(0x3DF0FF),0,0,z);arcs.push(a);A.hi.push(add(g,new T.TorusGeometry(31,1.5,6,32,PI),bas(0x3DF0FF,{transparent:true,opacity:.12,blending:T.AdditiveBlending,depthWrite:false}),0,0,z))}
 neon(A,.6,.6,62,0,31.5,22,0x3DF0FF);
 // planet, moon, ring station, stars
 const pt=ctex(512,256,(c,w,h)=>{const gr=c.createLinearGradient(0,0,0,h);['#16408a','#2d7ad0','#1a2f6a','#5b3fa8','#2d7ad0','#10285a'].forEach((s,i,a)=>gr.addColorStop(i/(a.length-1),s));c.fillStyle=gr;c.fillRect(0,0,w,h);
  for(let i=0;i<70;i++){c.fillStyle='rgba(255,255,255,'+(.04+r()*.1)+')';c.fillRect(r()*w,r()*h,30+r()*120,2+r()*8)}},1,1);
 const planet=add(g,new T.SphereGeometry(95,36,24),bas(0xffffff,{map:pt,fog:false}),-55,50,330);
 const shade=add(g,new T.SphereGeometry(96,36,24),bas(0x000000,{transparent:true,opacity:.45,fog:false}),-55,50,330);shade.scale.set(1,1,1);
 const atm=add(g,new T.SphereGeometry(103,28,18),bas(0x3DF0FF,{transparent:true,opacity:.14,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,fog:false}),-55,50,330);
 add(g,new T.SphereGeometry(14,16,12),bas(0xd8c8f0,{fog:false}),75,95,300);
 const ring=add(g,new T.TorusGeometry(130,6,8,60),std(0x2a3f5a,{metalness:.7,fog:false}),60,70,260,0,1.15,.35);
 const ringW=add(g,new T.TorusGeometry(130,6.3,8,60),bas(0x3DF0FF,{wireframe:true,fog:false}),60,70,260,0,1.15,.35);
 starfield(A,700,620,7);
 // stands: gallery on all sides, windows to space above
 A.crowd=stands(A,[{p:[-34,56],a:[1,0],b:[0,1],len:68,rows:6},{p:[-31,-6],a:[0,1],b:[-1,0],len:64,rows:5},{p:[31,-6],a:[0,1],b:[1,0],len:64,rows:5},{p:[-34,-36],a:[1,0],b:[0,-1],len:68,rows:4}],
  {stand:0x14233a,neon:[0x3DF0FF,0xB070FF,0xFFFFFF,0x3DF0FF],pal:[0x3DF0FF,0xffffff,0xB070FF,0x7fb8ff,0xFF8AD0,0x8DFF9E,0xFFB347,0x2a3550],seed:3});
 // docking gantries + drifting shuttles
 const sh=[];for(let i=0;i<3;i++){const s=new T.Group();bx(s,10,2.4,4,0,0,0,std(0x7a8aa6,{metalness:.7}));bx(s,3,1.6,3,4,.7,0,std(0x3DF0FF,{emissive:0x3DF0FF,emissiveIntensity:.6}));add(s,new T.SphereGeometry(.5,6,4),bas(0xFF4F4F),-5.2,0,1.6);add(s,new T.SphereGeometry(.5,6,4),bas(0x8DFF9E),-5.2,0,-1.6);s.position.set(-150+i*120,34+i*14,160+i*30);s.userData.v=(i%2?-1:1)*(7+i*2);g.add(s);sh.push(s)}
 A.upd=(t,dt)=>{planet.rotation.y=t*.02;ring.rotation.z=.35+t*.03;ringW.rotation.z=ring.rotation.z;hex.rotation.z=t*.3;hex2.rotation.z=-t*.5;
  sh.forEach(s=>{s.position.x+=s.userData.v*dt;if(Math.abs(s.position.x)>200)s.position.x*=-.98});
  A.pts[0].intensity=1.4+Math.sin(t*2)*.3;A.crowd.update(t,.3+.2*Math.max(0,Math.sin(t*.8)))}}

/* ===== B: NEON UNDERCITY ===== */
function undercity(A){const g=A.g,r=rng(23);A.bg=0x0b0614;A.fog=new T.FogExp2(0x1a0a30,.0105);
 lights(A,{hemi:[0x8a6ad0,0x120818,.8],key:[0xd8c8ff,.7,[-14,40,-12]],pts:[[0xFF3DDC,2.2,70,[-18,10,10]],[0x3DF0FF,2.2,70,[18,10,28]],[0xFFB347,1.2,60,[0,12,50]]]});
 const rt=ctex(512,512,(c,w,h)=>{c.fillStyle='#17121f';c.fillRect(0,0,w,h);for(let i=0;i<40;i++){c.fillStyle='rgba('+(r()<.5?'255,61,220':'61,240,255')+','+(.04+r()*.08)+')';c.beginPath();c.ellipse(r()*w,r()*h,20+r()*70,6+r()*20,0,0,7);c.fill()}
  c.strokeStyle='#e9e3b0';c.lineWidth=6;c.setLineDash([36,30]);c.beginPath();c.moveTo(w/2,0);c.lineTo(w/2,h);c.stroke();c.setLineDash([]);c.strokeStyle='#ffffff55';c.lineWidth=3;c.strokeRect(0,0,w,h)},4,5);
 floorMesh(A,120,150,std(0xffffff,{map:rt,roughness:.22,metalness:.55}),20);
 field(A,0xFF3DDC);neon(A,.4,.1,56,0,.06,18,0x3DF0FF);
 const pal=[['#FFB347','#3DF0FF','#FF3DDC','#fff3c0'],['#3DF0FF','#8DFF9E','#ffffff'],['#FF3DDC','#B070FF','#ffd0f0']],wt=pal.map((p,i)=>ctex(256,512,(c,w,h)=>{const q=rng(40+i);c.fillStyle='#0a0714';c.fillRect(0,0,w,h);for(let y=8;y<h-8;y+=26)for(let x=8;x<w-8;x+=24)if(q()<.5){c.fillStyle=p[Math.floor(q()*p.length)];c.fillRect(x,y,13,15)}}));
 function tower(x,z,w,h,d,k){const t=wt[k%3].clone();t.needsUpdate=true;t.repeat.set(Math.max(1,w/22),Math.max(1,h/40));const m=std(0xffffff,{map:t,emissiveMap:t,emissive:0xffffff,emissiveIntensity:.95,roughness:.9});bx(g,w,h,d,x,h/2,z,m);bx(g,w+1.2,1,d+1.2,x,h,z,std(0x1a1426))}
 for(let i=0;i<7;i++){const z=-30+i*17;tower(-58-r()*6,z,22,50+r()*50,18,i);tower(58+r()*6,z,22,50+r()*50,18,i+1)}
 for(let i=0;i<8;i++)tower(-80+i*23,92+r()*10,20,60+r()*70,18,i);
 for(let i=0;i<9;i++)tower(-120+i*30,170,26,90+r()*90,20,i);
 // signs on the walls facing the arena
 sign(A,'NOODLES',0xFF3DDC,0xFFE1F8,20,9,-46.6,24,6,PI/2);sign(A,'ARCADE',0x3DF0FF,0xE0FFFF,22,9,46.6,30,20,-PI/2);sign(A,'BOT BAR',0xFFB347,0xFFF2D0,18,8,-46.6,16,40,PI/2);
 sign(A,'SCRAP',0xFF3DDC,0x3DF0FF,40,13,0,36,66,PI);sign(A,'ROBO REPAIR',0x8DFF9E,0xE8FFE8,26,8,30,22,66,PI);sign(A,'FIGHT NIGHT',0x3DF0FF,0xFFB347,30,9,-30,22,66,PI);
 // street bleachers + flyover crowd
 A.crowd=stands(A,[{p:[-30,-6],a:[0,1],b:[-1,0],len:62,rows:4,rowH:2.2},{p:[30,-6],a:[0,1],b:[1,0],len:62,rows:4,rowH:2.2},{p:[-34,-34],a:[1,0],b:[0,-1],len:68,rows:3,rowH:2.2},
  {p:[-44,60],a:[1,0],b:[0,1],len:88,rows:3,rowH:2.2,y0:12,only:true}],{stand:0x241a3a,neon:[0xFF3DDC,0x3DF0FF,0xFFB347],pal:[0xFF3DDC,0x3DF0FF,0xFFB347,0x8DFF9E,0xE8E8E8,0x6A5AFF,0xFF5A5A,0x1a1a26],seed:9});
 bx(g,100,2,10,0,11,60,std(0x1a1426,{metalness:.5}));neon(A,100,.3,.3,0,12.3,55,0xFF3DDC);neon(A,100,.3,.3,0,.8+10.2,65,0x3DF0FF);
 for(let x=-48;x<=48;x+=12)bx(g,1.4,11,1.4,x,5.5,60,std(0x241a3a));
 // hover traffic on the flyover and above
 const cars=[];for(let i=0;i<10;i++){const c=new T.Group(),col=[0xFF3DDC,0x3DF0FF,0xFFB347,0x8DFF9E][i%4];bx(c,4.5,1.2,2,0,0,0,std(0x2a2a3a));bx(c,2.2,.8,1.6,-.3,.9,0,std(0x151522));bx(c,.3,.3,1.6,2.2,0,0,bas(0xffffee));bx(c,.3,.3,1.6,-2.2,0,0,bas(0xff3030));bx(c,4.6,.15,2.1,0,-.65,0,bas(col));
  c.position.set(-90+i*20,i<6?14.2:28+i*3,i<6?(i%2?58:62):70+i*5);c.userData.v=(i%2?-1:1)*(10+i*1.5);g.add(c);cars.push(c)}
 // rain + steam
 const NR=600,rp=new Float32Array(NR*6);for(let i=0;i<NR;i++){const x=(r()-.5)*90,y=r()*55,z=-34+r()*100;rp.set([x,y,z,x,y-1.6,z],i*6)}
 const rg=new T.BufferGeometry();rg.setAttribute('position',new T.BufferAttribute(rp,3));const rain=new T.LineSegments(rg,new T.LineBasicMaterial({color:0xa8d8ff,transparent:true,opacity:.4,fog:false}));rain.frustumCulled=false;g.add(rain);
 const steam=[];for(const[x,z]of[[-14,-4],[15,40],[-15,44]]){for(let i=0;i<5;i++){const s=add(g,new T.IcosahedronGeometry(2,1),bas(0xc8b8ff,{transparent:true,opacity:.14,depthWrite:false}),x,0,z);s.userData={x,z,o:i/5};steam.push(s)}}
 A.hi.push(rain);
 A.upd=(t,dt)=>{const a=rg.attributes.position.array;for(let i=0;i<NR;i++){a[i*6+1]-=48*dt;a[i*6+4]-=48*dt;if(a[i*6+1]<0){a[i*6+1]=55;a[i*6+4]=53.4}}rg.attributes.position.needsUpdate=true;
  cars.forEach(c=>{c.position.x+=c.userData.v*dt;if(Math.abs(c.position.x)>110)c.position.x*=-.98;c.rotation.y=c.userData.v>0?0:PI});
  steam.forEach(s=>{const p=(t*.25+s.userData.o)%1;s.position.set(s.userData.x+Math.sin(p*6)*1.2,p*14,s.userData.z);s.scale.setScalar(.6+p*1.8);s.material.opacity=.2*(1-p)});
  A.pts[0].intensity=2+Math.sin(t*9)*.25*(Math.sin(t*.7)>.6?1:.1);A.crowd.update(t,.3)}}

/* ===== C: JUNKYARD COLOSSEUM ===== */
function junkyard(A){const g=A.g,r=rng(31);A.bg=0x3a1a2a;A.fog=new T.Fog(0x8a4a30,70,330);
 lights(A,{hemi:[0xffb080,0x2a1408,.8],key:[0xffd0a0,1.7,[-22,34,-6]],pts:[[0xFF3DDC,1.4,70,[-20,8,40]],[0x3DF0FF,1.4,70,[20,8,40]],[0xFF8A30,1.3,50,[0,6,18]]]});
 const dirt=ctex(512,512,(c,w,h)=>{c.fillStyle='#6b4a30';c.fillRect(0,0,w,h);for(let i=0;i<900;i++){const v=r()*40-20;c.fillStyle='rgb('+(107+v)+','+(74+v)+','+(48+v)+')';c.fillRect(r()*w,r()*h,4+r()*14,3+r()*8)}
  c.strokeStyle='rgba(30,18,10,.55)';c.lineWidth=14;for(let i=0;i<3;i++){c.beginPath();c.ellipse(w/2,h/2,150+i*40,110+i*30,0,0,7);c.stroke()}c.fillStyle='rgba(15,10,12,.5)';for(let i=0;i<5;i++){c.beginPath();c.ellipse(r()*w,r()*h,30+r()*40,14+r()*20,r(),0,7);c.fill()}},3,3);
 floorMesh(A,150,170,std(0xffffff,{map:dirt,roughness:1,metalness:0}),20);
 field(A,0xFFB347);
 const sun=add(g,new T.CircleGeometry(60,32),bas(0xFF9A3A,{fog:false}),0,34,300,PI);add(g,new T.CircleGeometry(95,32),bas(0xFF6A2A,{transparent:true,opacity:.25,fog:false,blending:T.AdditiveBlending,depthWrite:false}),0,34,299,PI);
 // wall of crushed cars (instanced)
 const NC=120,cb=new T.InstancedMesh(new T.BoxGeometry(6.2,1.7,3),new T.MeshStandardMaterial({flatShading:true,roughness:.7,metalness:.5}),NC),cc=new T.InstancedMesh(new T.BoxGeometry(3.2,1.3,2.6),new T.MeshStandardMaterial({color:0x1a1a22,flatShading:true,roughness:.4,metalness:.6}),NC);
 const dm=new T.Object3D(),col=new T.Color(),cols=[0xb83a2a,0x2a6ab8,0xd8b030,0x6a7a86,0x2a8a5a,0xe8e8e8,0x8a4a2a,0xb85a9a];
 for(let i=0;i<NC;i++){const lay=Math.floor(i/40),k=i%40,ang=(k/40)*PI*2,rad=33+r()*2,x=Math.cos(ang)*rad*1.05,z=18+Math.sin(ang)*rad*1.1,y=.9+lay*2.1;
  if(z<-12){dm.position.set(1e4,0,0)}else dm.position.set(x,y,z);dm.rotation.set((r()-.5)*.3,-ang+PI/2+(r()-.5)*.5,(r()-.5)*.35);dm.updateMatrix();cb.setMatrixAt(i,dm.matrix);cb.setColorAt(i,col.setHex(cols[Math.floor(r()*cols.length)]));
  dm.translateY(1.2);dm.updateMatrix();cc.setMatrixAt(i,dm.matrix)}
 g.add(cb,cc);cb.castShadow=false;
 A.crowd=stands(A,[{p:[-40,60],a:[1,0],b:[0,1],len:80,rows:7},{p:[-56,-8],a:[0,1],b:[-1,0],len:70,rows:5},{p:[56,-8],a:[0,1],b:[1,0],len:70,rows:5},{p:[-40,-38],a:[1,0],b:[0,-1],len:80,rows:4}],
  {stand:0x4a3028,neon:[0xFF3DDC,0x3DF0FF,0xFFB347],pal:[0xFFB347,0xe8e8e8,0xFF5A5A,0x3DF0FF,0x8DFF9E,0x6A5AFF,0x4a4a5a,0xFF3DDC],seed:6});
 // burning barrels
 const fl=[];for(const[x,z]of[[-15,-6],[15,-6],[-16,44],[16,44]]){cy(g,1.1,1,2.4,x,1.2,z,std(0x7a3a2a,{metalness:.6}));const f=add(g,new T.ConeGeometry(.9,2.6,6),bas(0xFFA030),x,3.4,z);f.userData.x=x;fl.push(f);const l=new T.PointLight(0xFF8A30,1.6,26,2);l.position.set(x,4,z);g.add(l);f.userData.l=l}
 // tyre stacks
 for(const[x,z]of[[-22,52],[24,50],[-26,30],[27,6]]){for(let i=0;i<4;i++)add(g,new T.TorusGeometry(1.3,.6,6,12),std(0x16161a,{roughness:1}),x,.6+i*1.1,z,r(),PI/2)}
 // crane with magnet + hanging wreck
 const cr=new T.Group();cr.position.set(-34,0,46);g.add(cr);const ms=std(0xc8a020,{metalness:.5});
 for(const[dx,dz]of[[-1,-1],[1,-1],[-1,1],[1,1]])bx(cr,.8,44,.8,dx*2,22,dz*2,ms);for(let y=4;y<44;y+=8){bx(cr,5,.5,.5,0,y,2,ms);bx(cr,5,.5,.5,0,y,-2,ms)}
 const arm=new T.Group();arm.position.y=44;cr.add(arm);bx(arm,50,1.6,1.6,20,0,0,ms);bx(arm,8,3,3,-8,0,0,std(0x555566));
 const hang=new T.Group();hang.position.set(40,0,0);arm.add(hang);cy(hang,.15,.15,16,0,-8,0,std(0x333333));cy(hang,2.4,2.4,1.2,0,-16.4,0,std(0x44445a,{metalness:.8}));const wreck=bx(hang,6,1.8,3,0,-19,0,std(0xb83a2a,{metalness:.5}));bx(hang,3,1.4,2.6,0,-17.7,0,std(0x1a1a22));
 // string lights across the arena
 const NB=4*28,bl=new T.InstancedMesh(new T.SphereGeometry(.45,6,4),bas(0xffffff),NB);let bi=0;const bc=[0xFFB347,0x3DF0FF,0xFF3DDC,0xffffff];
 for(let L=0;L<4;L++){const z=-2+L*16,pts=[];for(let i=0;i<28;i++){const u=i/27,x=-50+u*100,y=34-Math.sin(u*PI)*8;dm.position.set(x,y,z);dm.rotation.set(0,0,0);dm.updateMatrix();bl.setMatrixAt(bi,dm.matrix);bl.setColorAt(bi++,col.setHex(bc[(i+L)%4]));pts.push(new T.Vector3(x,y,z))}
  g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:0x222222})))}
 bl.frustumCulled=false;g.add(bl);
 sign(A,'SCRAP',0xFF3DDC,0xFFE0A0,34,12,0,22,52.5,PI);
 // searchlights
 const sl=[];for(let i=0;i<3;i++){const p=new T.Group();p.position.set(-30+i*30,12,i===1?58:-30);const co=add(p,new T.ConeGeometry(5,70,16,1,true),bas(0xffe8c0,{transparent:true,opacity:.1,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}),0,-35,0);co.position.y=-35;p.userData.i=i;g.add(p);sl.push(p);A.hi.push(p)}
 A.upd=(t,dt)=>{arm.rotation.y=Math.sin(t*.15)*.55;hang.rotation.z=Math.sin(t*.9)*.08;hang.rotation.x=Math.cos(t*.7)*.06;
  fl.forEach((f,i)=>{f.scale.set(1+Math.sin(t*14+i)*.15,1+Math.sin(t*11+i*2)*.25,1);f.userData.l.intensity=1.5+Math.sin(t*13+i)*.4});
  sl.forEach((p,i)=>{p.rotation.x=Math.sin(t*.5+i*2)*.6;p.rotation.z=Math.cos(t*.4+i)*.6});A.crowd.update(t,.35)}}
/* ===== D: DROP ZONE (EDM festival stage) ===== */
function dropzone(A){const g=A.g,r=rng(41);A.bg=0x06020e;A.fog=new T.FogExp2(0x12041c,.0042);
 lights(A,{hemi:[0x8a5aff,0x100620,.6],key:[0xe0d0ff,.7,[0,40,-20]],pts:[[0xFF3DDC,2,80,[-22,12,30]],[0x3DF0FF,2,80,[22,12,30]],[0x8DFF9E,1.2,70,[0,14,70]]]});
 // LED floor, repainted on the beat
 const ft=ctex(256,256,()=>{},4,4),fc=ft.userData.c.getContext('2d');
 function paintFloor(t){const b=(t*128/60)%1,pu=Math.exp(-b*3);for(let y=0;y<8;y++)for(let x=0;x<8;x++){const h=(t*40+(x+y)*22+(x*y)*5)%360;fc.fillStyle='hsl('+h+',100%,'+(10+pu*28*(((x+y+Math.floor(t*2))%3)==0?1:.35))+'%)';fc.fillRect(x*32+1,y*32+1,30,30)}ft.needsUpdate=true}
 paintFloor(0);
 const fm=std(0xffffff,{map:ft,emissiveMap:ft,emissive:0xffffff,emissiveIntensity:.9,roughness:.2,metalness:.5});floorMesh(A,90,110,fm,22);
 field(A,0x3DF0FF);
 // giant LED wall
 const wc=document.createElement('canvas');wc.width=512;wc.height=200;const wx=wc.getContext('2d'),wt=new T.CanvasTexture(wc);wt.encoding=T.sRGBEncoding;
 function paintWall(t){const b=(t*128/60)%1,pu=Math.exp(-b*3);wx.fillStyle='#07020f';wx.fillRect(0,0,512,200);
  for(let i=0;i<48;i++){const h=40+Math.abs(Math.sin(t*3+i*.7)*Math.sin(t*1.3+i*.21))*(70+pu*60);wx.fillStyle='hsl('+((t*30+i*6)%360)+',100%,60%)';wx.fillRect(i*10.6,200-h,9,h)}
  wx.strokeStyle='#fff';wx.lineWidth=3;wx.beginPath();for(let x=0;x<512;x+=8){const y=60+Math.sin(x*.04+t*4)*18*pu+Math.sin(x*.11+t*7)*8;x?wx.lineTo(x,y):wx.moveTo(x,y)}wx.stroke();
  wx.fillStyle='#fff';wx.shadowColor='#FF3DDC';wx.shadowBlur=14;wx.font='900 46px Impact,"Arial Black",sans-serif';wx.textAlign='center';wx.fillText('DROP ZONE',256,76+Math.sin(t*2)*0);wx.shadowBlur=0;
  wx.fillStyle='rgba(0,0,0,.28)';for(let y=0;y<200;y+=3)wx.fillRect(0,y,512,1);wt.needsUpdate=true}
 paintWall(0);
 add(g,new T.PlaneGeometry(96,37.5),bas(0xffffff,{map:wt}),0,28,110,PI);bx(g,100,41.5,2,0,28,111.5,std(0x15101f,{metalness:.6}));
 for(const s of[-1,1]){const p=add(g,new T.PlaneGeometry(26,30),bas(0xffffff,{map:wt}),s*66,22,92,PI+s*.5);bx(g,1,32,1,s*66,22,93,std(0x15101f))}
 // DJ booth with spinning decks and a robot DJ
 bx(g,34,7,12,0,3.5,86,std(0x1a1228,{metalness:.5}));neon(A,34,.4,.4,0,7.3,80,0xFF3DDC);neon(A,34,.4,.4,0,.6,80,0x3DF0FF);bx(g,22,1.4,4,0,7.8,86,std(0x2a2a3a));
 const discs=[-1,1].map(s=>{const d=cy(g,2.4,2.4,.3,s*6,8.6,85.6,std(0x111118),20);cy(d,.6,.6,.35,0,0,0,bas(0xFF3DDC),10);return d});
 const dj=new T.Group();dj.position.set(0,7.2,88);g.add(dj);bx(dj,3.4,4,2.4,0,2.2,0,std(0x6a2a8a,{metalness:.5}));bx(dj,2.4,2,2.2,0,5.2,0,std(0x4a5d78,{metalness:.5}));bx(dj,2,.5,.2,0,5.3,-1.15,bas(0x7FF5FF));cy(dj,.7,.7,.5,-1.5,5.2,0,bas(0xFF3DDC),10,0,0,PI/2);cy(dj,.7,.7,.5,1.5,5.2,0,bas(0xFF3DDC),10,0,0,PI/2);
 const arms=[-1,1].map(s=>{const a=bx(dj,.7,3,.7,s*2.2,3.4,0,std(0x4a5d78));a.userData.s=s;return a});
 // speaker stacks
 for(const s of[-1,1])for(let k=0;k<3;k++){bx(g,7,6,6,s*30,3+k*6.1,66,std(0x121018,{metalness:.4}));cy(g,2.2,2.2,.4,s*30,3+k*6.1,62.9,std(0x333340),16,0,PI/2)}
 // overhead trusses, lights and laser fans
 const tm=std(0x1c1628,{metalness:.7});bx(g,100,1.6,1.6,0,50,70,tm);bx(g,100,1.6,1.6,0,50,30,tm);bx(g,1.6,1.6,70,-50,50,50,tm);bx(g,1.6,1.6,70,50,50,50,tm);for(const x of[-50,50])for(const z of[30,70])bx(g,1.6,50,1.6,x,25,z,tm);
 const lc=[0xFF3DDC,0x3DF0FF,0x8DFF9E,0xFFB347],lasers=[];
 for(let k=0;k<4;k++){const p=new T.Group();p.position.set(-36+k*24,49,k%2?30:70);g.add(p);
  for(let i=0;i<7;i++){const bm=bas(lc[(i+k)%4],{transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false}),l=new T.Mesh(new T.CylinderGeometry(.09,.09,150,4),bm);l.geometry.translate(0,-75,0);const pv=new T.Group();pv.add(l);pv.rotation.z=(i-3)*.28;p.add(pv);}
  p.userData.k=k;lasers.push(p);A.hi.push(p)}
 // crowd, hands up
 A.crowd=stands(A,[{p:[-42,52],a:[1,0],b:[0,1],len:84,rows:4,rowH:1.6,rowD:3},{p:[-34,-8],a:[0,1],b:[-1,0],len:60,rows:6,rowH:1.8},{p:[34,-8],a:[0,1],b:[1,0],len:60,rows:6,rowH:1.8},{p:[-34,-36],a:[1,0],b:[0,-1],len:68,rows:4},{p:[-26,46],a:[1,0],b:[0,-1],len:52,rows:1,only:true,y0:0,rowD:3},{p:[-17,-6],a:[0,1],b:[0,0],len:0,rows:0}].slice(0,5),
  {stand:0x120a1e,neon:[0xFF3DDC,0x3DF0FF,0x8DFF9E,0xFFB347],pal:[0xFF3DDC,0x3DF0FF,0x8DFF9E,0xFFB347,0xffffff,0xB070FF,0xFF5A5A,0x1a1a26],seed:12,dens:1.2});
 // CO2 jets + confetti
 const NJ=3*40,jp=new Float32Array(NJ*3),jg=new T.BufferGeometry();jg.setAttribute('position',new T.BufferAttribute(jp,3));const jets=new T.Points(jg,new T.PointsMaterial({color:0xe8f4ff,size:2.6,transparent:true,opacity:.35,depthWrite:false}));jets.frustumCulled=false;g.add(jets);
 const NF=300,fp=new Float32Array(NF*3),fcg=new Float32Array(NF*3),fg=new T.BufferGeometry();for(let i=0;i<NF;i++){fp.set([(r()-.5)*60,r()*40,r()*80],i*3);const c=new T.Color(lc[i%4]);fcg.set([c.r,c.g,c.b],i*3)}
 fg.setAttribute('position',new T.BufferAttribute(fp,3));fg.setAttribute('color',new T.BufferAttribute(fcg,3));const conf=new T.Points(fg,new T.PointsMaterial({size:.8,vertexColors:true,toneMapped:false}));conf.frustumCulled=false;g.add(conf);A.hi.push(conf);
 let lastPaint=0;
 A.upd=(t,dt)=>{const b=(t*128/60)%1,pu=Math.exp(-b*3.5);if(t-lastPaint>(HI?.1:.35)){lastPaint=t;paintFloor(t);paintWall(t)}
  discs.forEach((d,i)=>d.rotation.y=t*(i?3:-3));arms.forEach(a=>{a.rotation.z=a.userData.s*(.3+pu*.5)});dj.position.y=7.2+pu*.5;
  lasers.forEach(p=>{p.rotation.y=Math.sin(t*.6+p.userData.k)*.8;p.rotation.x=.3+Math.sin(t*.9+p.userData.k*2)*.35});
  for(let j=0;j<3;j++)for(let i=0;i<40;i++){const k=j*40+i,u=((t*.8+i/40)%1),jx=[-12,0,12][j];jp[k*3]=jx*1.8+Math.sin(i*5+t)*(.5+u*3);jp[k*3+1]=u*(8+pu*14);jp[k*3+2]=52+Math.cos(i*3)*(.5+u*2)}jg.attributes.position.needsUpdate=true;
  for(let i=0;i<NF;i++){fp[i*3+1]-=3*dt;fp[i*3]+=Math.sin(t+i)*.02;if(fp[i*3+1]<0)fp[i*3+1]=40}fg.attributes.position.needsUpdate=true;
  A.pts[0].intensity=1.2+pu*2.2;A.pts[1].intensity=1.2+pu*2.2;A.crowd.update(t,.5+pu*1.4)}}

/* ===== E: CRYO DOME (ice + aurora) ===== */
function cryo(A){const g=A.g,r=rng(53);A.bg=0x040a1c;A.fog=new T.FogExp2(0x0a1c40,.0034);
 lights(A,{hemi:[0x9bd0ff,0x14305a,.9],key:[0xe6f6ff,1.4,[-18,40,-14]],pts:[[0x3DF0FF,1.8,70,[0,12,24]],[0xFF8AD0,1.2,70,[20,8,56]],[0x8DFF9E,1,70,[-20,10,50]]]});
 const it=ctex(512,512,(c,w,h)=>{const gr=c.createLinearGradient(0,0,w,h);gr.addColorStop(0,'#bfe6ff');gr.addColorStop(.5,'#8cc8f0');gr.addColorStop(1,'#d8f2ff');c.fillStyle=gr;c.fillRect(0,0,w,h);c.strokeStyle='rgba(255,255,255,.75)';c.lineWidth=2;
  for(let i=0;i<26;i++){c.beginPath();let x=r()*w,y=r()*h;c.moveTo(x,y);for(let k=0;k<5;k++){x+=(r()-.5)*120;y+=(r()-.5)*120;c.lineTo(x,y)}c.stroke()}},2,2);
 floorMesh(A,130,150,std(0xffffff,{map:it,roughness:.12,metalness:.2,emissive:0x1a3a60,emissiveIntensity:.25,color:0xa8c8e8}),20);
 field(A,0x3DF0FF);add(g,new T.RingGeometry(10,10.6,40),bas(0xffffff),0,.07,18,0,-PI/2);
 // geodesic dome frame
 const dome=add(g,new T.IcosahedronGeometry(135,2),bas(0xbfeaff,{wireframe:true,transparent:true,opacity:.28,fog:false}),0,0,18);dome.scale.y=.8;
 // aurora ribbons
 const au=[];for(let k=0;k<3;k++){const gm=new T.PlaneGeometry(260,60,48,1),cl=new Float32Array(gm.attributes.position.count*3),c1=new T.Color([0x30ff9a,0x30d0ff,0xb070ff][k]).multiplyScalar(.5);
  for(let i=0;i<gm.attributes.position.count;i++){const top=gm.attributes.position.getY(i)>0;cl.set(top?[0,0,0]:[c1.r*.9,c1.g*.9,c1.b*.9],i*3)}
  gm.setAttribute('color',new T.BufferAttribute(cl,3));const m=add(g,gm,bas(0xffffff,{vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false}),(k-1)*40,62+k*8,170+k*50);m.userData.k=k;m.userData.base=gm.attributes.position.array.slice();au.push(m)}
 starfield(A,400,640,9);
 // ice shards
 const sm=std(0x9fe8ff,{emissive:0x3DF0FF,emissiveIntensity:.45,transparent:true,opacity:.82,roughness:.2});
 for(let i=0;i<34;i++){const a=r()*PI*2,rad=44+r()*14,x=Math.cos(a)*rad*1.1,z=18+Math.sin(a)*rad*1.2;if(z<-6)continue;const h=8+r()*20;add(g,new T.ConeGeometry(2+r()*3,h,5),sm,x,h/2,z,r()*3,(r()-.5)*.3,(r()-.5)*.3)}
 for(let i=0;i<3;i++){const h=34+i*6;add(g,new T.OctahedronGeometry(7,0),sm,-30+i*30,h,96+i*10).scale.set(.7,2.2,.7)}
 A.crowd=stands(A,[{p:[-36,58],a:[1,0],b:[0,1],len:72,rows:6},{p:[-32,-6],a:[0,1],b:[-1,0],len:64,rows:5},{p:[32,-6],a:[0,1],b:[1,0],len:64,rows:5},{p:[-36,-36],a:[1,0],b:[0,-1],len:72,rows:4}],
  {stand:0x7aa6cf,neon:[0x3DF0FF,0xffffff,0xFF8AD0,0x8DFF9E],pal:[0xFF8A3D,0xFF8AD0,0xffffff,0x3DF0FF,0xFFE04D,0x8DFF9E,0xB070FF,0x2a4a8a],seed:15});
 // snow + steam vents
 const NS=700,sp=new Float32Array(NS*3),sg=new T.BufferGeometry();for(let i=0;i<NS;i++)sp.set([(r()-.5)*100,r()*50,-30+r()*110],i*3);sg.setAttribute('position',new T.BufferAttribute(sp,3));
 const snow=new T.Points(sg,new T.PointsMaterial({color:0xffffff,size:.7,transparent:true,opacity:.85,fog:false}));snow.frustumCulled=false;g.add(snow);A.hi.push(snow);
 const vents=[];for(const[x,z]of[[-15,-4],[15,-4],[-15,42],[15,42]]){cy(g,1.2,1.6,.6,x,.3,z,std(0x24406a));for(let i=0;i<5;i++){const s=add(g,new T.IcosahedronGeometry(1.6,1),bas(0xdff4ff,{transparent:true,opacity:.2,depthWrite:false}),x,0,z);s.userData={x,z,o:i/5};vents.push(s)}}
 A.upd=(t,dt)=>{dome.rotation.y=t*.01;au.forEach(m=>{const p=m.geometry.attributes.position.array,b=m.userData.base,k=m.userData.k;for(let i=0;i<p.length;i+=3){p[i+2]=Math.sin(b[i]*.035+t*.5+k*2)*14;p[i+1]=b[i+1]+Math.sin(b[i]*.05+t*.7+k)*5}m.geometry.attributes.position.needsUpdate=true});
  for(let i=0;i<NS;i++){sp[i*3+1]-=2.4*dt;sp[i*3]+=Math.sin(t*.7+i)*.02;if(sp[i*3+1]<0)sp[i*3+1]=50}sg.attributes.position.needsUpdate=true;
  vents.forEach(s=>{const p=(t*.3+s.userData.o)%1;s.position.set(s.userData.x+Math.sin(p*5)*1,.5+p*12,s.userData.z);s.scale.setScalar(.5+p*2.2);s.material.opacity=.28*(1-p)});
  A.pts[0].intensity=1.6+Math.sin(t*1.3)*.3;A.crowd.update(t,.3)}}

/* ===== F: ABYSS DOME (underwater) ===== */
function abyss(A){const g=A.g,r=rng(67);A.bg=0x03303e;A.fog=new T.FogExp2(0x04465a,.0075);
 lights(A,{hemi:[0x5ad1e6,0x062030,.9],key:[0xb0f4ff,1.4,[10,50,-8]],pts:[[0x8DFF9E,1.4,60,[-18,7,30]],[0xFF5AC8,1.6,60,[18,7,40]],[0x3DF0FF,1.2,70,[0,14,10]]]});
 const sandT=ctex(512,512,(c,w,h)=>{c.fillStyle='#2f7a86';c.fillRect(0,0,w,h);for(let i=0;i<700;i++){const v=r()*30-15;c.fillStyle='rgb('+(47+v)+','+(122+v)+','+(134+v)+')';c.fillRect(r()*w,r()*h,4+r()*14,3+r()*7)}},4,4);
 floorMesh(A,140,160,std(0xffffff,{map:sandT,roughness:1,metalness:0}),20);
 field(A,0x8DFF9E);
 // moving caustic light on the seabed
 const ct=ctex(512,512,(c,w,h)=>{c.fillStyle='#000';c.fillRect(0,0,w,h);c.strokeStyle='rgba(190,255,255,.9)';c.lineWidth=3;c.shadowColor='#bff';c.shadowBlur=8;for(let i=0;i<70;i++){c.beginPath();let x=r()*w,y=r()*h;c.moveTo(x,y);for(let k=0;k<4;k++){x+=(r()-.5)*90;y+=(r()-.5)*90;c.lineTo(x,y)}c.closePath();c.stroke()}},3,3);
 const ca=add(g,new T.PlaneGeometry(140,160),bas(0xffffff,{map:ct,transparent:true,opacity:.5,blending:T.AdditiveBlending,depthWrite:false}),0,.08,18,0,-PI/2);
 const ca2=add(g,new T.PlaneGeometry(140,160),bas(0xffffff,{map:ct.clone(),transparent:true,opacity:.35,blending:T.AdditiveBlending,depthWrite:false}),0,.1,18,0,-PI/2);ca2.material.map.needsUpdate=true;ca2.material.map.repeat.set(2.3,2.3);A.hi.push(ca2);
 // dome frame + sun rays from above
 const dome=add(g,new T.SphereGeometry(140,24,14,0,PI*2,0,PI/2),bas(0x7ae8ff,{wireframe:true,transparent:true,opacity:.22,fog:false}),0,0,18);
 const rays=[];for(let i=0;i<6;i++){const p=new T.Group();p.position.set(-60+i*24,110,70+(i%2)*30);const c=add(p,new T.ConeGeometry(14,130,12,1,true),bas(0xbfffff,{transparent:true,opacity:.07,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false}),0,-65,0);g.add(p);rays.push(p);A.hi.push(p)}
 // coral + kelp
 const cm=[0xFF5AC8,0x8DFF9E,0xFFB347,0x3DF0FF].map(c=>std(c,{emissive:c,emissiveIntensity:.5}));
 for(let i=0;i<40;i++){const a=r()*PI*2,rad=36+r()*14,x=Math.cos(a)*rad*1.15,z=18+Math.sin(a)*rad*1.25;if(z<-8)continue;const k=i%4,h=3+r()*7;add(g,new T.ConeGeometry(.9+r()*1.5,h,5),cm[k],x,h/2,z,r(),(r()-.5)*.4,(r()-.5)*.4)}
 const kelp=[];for(let i=0;i<26;i++){const a=r()*PI*2,rad=34+r()*10,x=Math.cos(a)*rad*1.15,z=18+Math.sin(a)*rad*1.25;if(z<-8)continue;const k=bx(g,.7,16+r()*10,.4,x,0,z,std(0x2aa86a,{emissive:0x0a5a30,emissiveIntensity:.4}));k.geometry.translate(0,k.geometry.parameters.height/2,0);k.userData.o=r()*6;kelp.push(k)}
 A.crowd=stands(A,[{p:[-36,58],a:[1,0],b:[0,1],len:72,rows:6},{p:[-32,-6],a:[0,1],b:[-1,0],len:64,rows:5},{p:[32,-6],a:[0,1],b:[1,0],len:64,rows:5},{p:[-36,-36],a:[1,0],b:[0,-1],len:72,rows:4}],
  {stand:0x0e3a4e,neon:[0x8DFF9E,0x3DF0FF,0xFF5AC8,0xFFB347],pal:[0x8DFF9E,0xFF5AC8,0x3DF0FF,0xFFB347,0xffffff,0xB070FF,0xFFE04D,0x16405a],seed:21});
 // jellyfish lamps
 const jel=[];for(let i=0;i<7;i++){const j=new T.Group(),c=[0xFF5AC8,0x8DFF9E,0xB070FF][i%3];add(j,new T.SphereGeometry(4+r()*2,10,6,0,PI*2,0,PI/2),bas(c,{transparent:true,opacity:.6,blending:T.AdditiveBlending,depthWrite:false}),0,0,0);
  for(let k=0;k<6;k++){const a=k/6*PI*2;cy(j,.12,.05,9,Math.cos(a)*2,-4.5,Math.sin(a)*2,bas(c,{transparent:true,opacity:.5}),4)}j.position.set(-50+i*17,24+r()*18,62+r()*28);j.userData.o=r()*6;g.add(j);jel.push(j)}
 // fish schools
 const NF=60,fish=new T.InstancedMesh(new T.ConeGeometry(.5,1.7,4),bas(0xffffff),NF),dm=new T.Object3D(),fc=new T.Color(),fcol=[0xFFB347,0xFFE04D,0x3DF0FF];
 for(let i=0;i<NF;i++)fish.setColorAt(i,fc.setHex(fcol[i%3]));fish.frustumCulled=false;g.add(fish);
 // whale
 const wh=new T.Group(),wm=std(0x1c5a78,{emissive:0x0a2a40,emissiveIntensity:.6});add(wh,new T.SphereGeometry(1,12,8),wm,0,0,0).scale.set(26,9,9);add(wh,new T.ConeGeometry(4,16,5),wm,-30,0,0,0,0,PI/2);
 bx(wh,.6,9,18,-38,0,0,wm,0,0,0).rotation.x=0;for(let i=0;i<9;i++)add(wh,new T.IcosahedronGeometry(.5,0),bas(0x8DFF9E),-16+i*4,-2+Math.sin(i)*1,4.4);add(wh,new T.IcosahedronGeometry(1.2,0),bas(0xffffff),19,2.5,5);wh.position.set(-200,36,190);g.add(wh);
 // bubbles
 const NB=300,bp=new Float32Array(NB*3),bg=new T.BufferGeometry();for(let i=0;i<NB;i++)bp.set([(r()-.5)*90,r()*60,-30+r()*100],i*3);bg.setAttribute('position',new T.BufferAttribute(bp,3));
 const bub=new T.Points(bg,new T.PointsMaterial({color:0xd8ffff,size:.9,transparent:true,opacity:.6,fog:false}));bub.frustumCulled=false;g.add(bub);A.hi.push(bub);
 A.upd=(t,dt)=>{ct.offset.set(t*.015,t*.01);ca2.material.map.offset.set(-t*.012,t*.02);rays.forEach((p,i)=>{p.rotation.z=Math.sin(t*.2+i)*.12});
  kelp.forEach(k=>{k.rotation.z=Math.sin(t*.8+k.userData.o)*.14});jel.forEach(j=>{j.position.y+=Math.sin(t*.9+j.userData.o)*.02;j.scale.y=1+Math.sin(t*1.8+j.userData.o)*.12});
  for(let i=0;i<NF;i++){const s=Math.floor(i/20),a=t*(.18+s*.07)*(s%2?-1:1)+i*.31,rad=22+s*10+Math.sin(i)*3;dm.position.set(Math.cos(a)*rad*1.3,5+s*5+Math.sin(t+i)*1.2,18+Math.sin(a)*rad);dm.rotation.set(PI/2,0,-a*(s%2?-1:1)+(s%2?PI:0));dm.updateMatrix();fish.setMatrixAt(i,dm.matrix)}fish.instanceMatrix.needsUpdate=true;
  wh.position.x=-200+((t*3.2)%400);wh.rotation.z=Math.sin(t*.5)*.05;
  for(let i=0;i<NB;i++){bp[i*3+1]+=4*dt;if(bp[i*3+1]>60)bp[i*3+1]=0}bg.attributes.position.needsUpdate=true;
  A.pts[0].intensity=1.3+Math.sin(t*1.7)*.3;A.crowd.update(t,.3)}}
const META=[
 {L:'A',name:'ORBITAL RING',tag:'Fight on a space station',tc:0x3DF0FF,build:orbital,
  blurb:'A glowing deck on a giant ring station. A huge planet and a second ring hang in the stars, shuttles fly past.',
  crowd:'Crowd: packed viewing galleries on all sides, cyan and violet neon strips.',vibe:'Music: spacey synth, steady EDM pulse.',twist:'Optional twist: floor panels flash cyan and then shock the player or rival standing on them.'},
 {L:'B',name:'NEON UNDERCITY',tag:'Rainy back-street cage match',tc:0xFF3DDC,build:undercity,
  blurb:'A wet street between tall towers covered in neon signs. Hover traffic zooms over a flyover behind the rival.',
  crowd:'Crowd: street bleachers plus a packed flyover, magenta and cyan glow.',vibe:'Music: dark synthwave, rainy bass.',twist:'Optional twist: sign sparks fall and mark danger spots on the floor.'},
 {L:'C',name:'JUNKYARD COLOSSEUM',tag:'Arena built from crushed cars',tc:0xFFB347,build:junkyard,
  blurb:'A dusty pit ringed by walls of wrecks. A crane swings a car over the fight, burning barrels glow, searchlights sweep.',
  crowd:'Crowd: stacked scrap stands lit by neon tubes and string lights.',vibe:'Music: heavy industrial, clanking breakbeat.',twist:'Optional twist: the crane magnet drops a wreck as a slow, easy-to-see hazard.'},
 {L:'D',name:'DROP ZONE',tag:'EDM festival main stage',tc:0x8DFF9E,build:dropzone,
  blurb:'A glossy LED floor in front of a giant video wall and a robot DJ. Lasers fan out, CO2 jets blast and confetti falls on the beat.',
  crowd:'Crowd: a packed pit and tall stands, jumping to the beat.',vibe:'Music: full-on festival EDM, everything pulses on the kick.',twist:'Optional twist: floor tiles light up on the beat and the lit ones are the safe tiles.'},
 {L:'E',name:'CRYO DOME',tag:'Ice arena under the aurora',tc:0x9fd8ff,build:cryo,
  blurb:'A glassy ice floor inside a frosted dome. Green and purple aurora ripple overhead, ice shards glow, snow falls.',
  crowd:'Crowd: ice terraces with parka-wearing fans and cyan, pink and white neon.',vibe:'Music: icy trance, bright and sparkly.',twist:'Optional twist: slippery ice makes your slide carry on a bit further.'},
 {L:'F',name:'ABYSS DOME',tag:'Fight on the seabed',tc:0x8DFF9E,build:abyss,
  blurb:'A glass dome on the ocean floor. Ripples of light move over the sand, glowing coral and jellyfish lamps, fish swim round, a whale drifts by.',
  crowd:'Crowd: submarine galleries lit in lime, pink and cyan.',vibe:'Music: deep bass, wobbly and wet.',twist:'Optional twist: bubble vents push the mech sideways a little.'}];
const AR=META.map(m=>{const A={g:new T.Group(),hi:[],meta:m};S.add(A.g);A.g.visible=false;try{m.build(A)}catch(e){console.error('arena '+m.L,e);A.err=true}A.hi.forEach(o=>o.visible=false);
 if(A.crowd){const cu=A.crowd.update;A.crowd.update=(t,amp,b)=>cu(t,(amp||.3)*(1+stad.ex*2.2),b)}return A});
return AR})();
const BND_X=11.4,bndC=new T.Color(0xFF8A3D);
const bndCore=new T.MeshBasicMaterial({color:0xFF8A3D,toneMapped:false,fog:false}),bndGlow=[0,1].map(()=>new T.MeshBasicMaterial({color:0xFF8A3D,toneMapped:false,fog:false,transparent:true,opacity:.3,blending:T.AdditiveBlending,depthWrite:false}));
const bnd=new T.Group();
for(const sd of[-1,1]){const c=new T.Mesh(new T.BoxGeometry(.35,.25,56),bndCore);c.position.set(sd*BND_X,.15,13);const gl=new T.Mesh(new T.BoxGeometry(2.4,.12,56),bndGlow[sd<0?0:1]);gl.position.set(sd*BND_X,.1,13);bnd.add(c,gl)}
bnd.visible=false;S.add(bnd);
const ARN=['FOUNDRY',...ARENAS.map(a=>a.meta.name)];
const arenaFor=d=>d>DAYS?0:(d-1)%ARN.length;
let curArena=0;
function setArena(i){if(i===curArena&&setArena.done)return;setArena.done=1;curArena=i;{const tc=i===0?0xFF8A3D:ARENAS[i-1].meta.tc;bndCore.color.setHex(tc);bndGlow.forEach(m=>m.color.setHex(tc))}
 FND.forEach(o=>o.visible=i===0);ARENAS.forEach((A,k)=>A.g.visible=k===i-1);
 if(i===0){S.background=new T.Color(0x140a1c);S.fog=new T.Fog(0x140a1c,110,380);stad.high=false}else{const A=ARENAS[i-1];S.background=new T.Color(A.bg||0);S.fog=A.fog||null}}
/* ---------- weapons ---------- */
const edgeLine=new T.LineBasicMaterial({color:0x0b0608});
const MPOS=[[3.9,5.4,1.6],[-3.9,5.4,1.6],[3.7,11.9,.4],[-3.7,11.9,.4]];
const MATS={slug:new T.MeshStandardMaterial({color:0xFFB347,emissive:0xFF8A3D,emissiveIntensity:1.6,flatShading:true}),arc:new T.MeshStandardMaterial({color:0xD6A8FF,emissive:0xB070FF,emissiveIntensity:2.2,flatShading:true}),pulse:new T.MeshStandardMaterial({color:0x7FF5FF,emissive:0x2DC4E8,emissiveIntensity:2.4,flatShading:true})};
const WCOL={blaster:0x9ff8ff,slug:0xFFB347,rocket:0xFF5030,arc:0xC48BFF};
let mountsGrp=null,mounts=[];
function mk(geo,mat,x,y,z,rx,par){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.x=rx;m.castShadow=true;m.add(new T.LineSegments(new T.EdgesGeometry(geo,30),edgeLine));par.add(m);return m}
const cylG=(r,h,seg=8)=>new T.CylinderGeometry(r,r,h,seg),boxG=(w,h,d)=>new T.BoxGeometry(w,h,d),PI2=Math.PI/2;
function buildMount(type,lvl,pos,sh){
 const g=new T.Group();g.position.set(pos[0],pos[1],pos[2]);const mu=[],D=me.mats.dark,Mt=me.mats.metal,GL=me.mats.glow,RD=me.mats.red,L=lvl;
 if(sh){mk(boxG(2.0,1.1,2.2),Mt,0,-.8,.3,0,g);mk(boxG(1.2,.5,1.4),D,0,-.4,.3,0,g)}else mk(boxG(1.5,1.5,1.8),Mt,0,0,-.6,0,g);
 if(type==='blaster'){const n=L,r=[.16,.22,.27][L-1],len=[2.2,2.9,3.6][L-1];
  for(let i=0;i<n;i++){const ox=(i-(n-1)/2)*.72;mk(cylG(r,len),D,ox,0,len/2,PI2,g);mk(cylG(r*.75,.2),GL,ox,0,len+.05,PI2,g);mu.push([ox,0,len+.25])}
  if(L>=2){mk(cylG(.55,.28,10),MATS.pulse,0,0,.7,PI2,g);mk(cylG(.55,.28,10),MATS.pulse,0,0,1.3,PI2,g);mk(boxG(.3,1.4,1.2),Mt,-1.1,0,.8,0,g);mk(boxG(.3,1.4,1.2),Mt,1.1,0,.8,0,g)}
  if(L>=3){mk(boxG(1.1,1.1,1.1),MATS.pulse,0,.95,.5,0,g);mk(cylG(.7,.35,10),MATS.pulse,0,0,2.0,PI2,g)}}
 else if(type==='slug'){const r=[.42,.5,.6][L-1],len=[2.6,3.4,4.2][L-1];
  mk(cylG(r,len),D,0,0,len/2,PI2,g);mk(cylG(r*1.45,.5),Mt,0,0,.3,PI2,g);
  if(L>=2){mk(boxG(r*2.8,r*2.8,.8),Mt,0,0,len,0,g);mk(cylG(r*1.2,.2),MATS.slug,0,0,len*.45,PI2,g);mk(cylG(r*1.2,.2),MATS.slug,0,0,len*.7,PI2,g)}
  if(L>=3){mk(boxG(1.5,1.3,1.3),Mt,0,.95,.5,0,g);for(const x of[-.55,.55])mk(boxG(.25,.25,1.4),MATS.slug,x,r*1.1,len*.55,0,g)}
  mk(cylG(r*.55,.2),MATS.slug,0,0,len+.5,PI2,g);mu.push([0,0,len+.8])}
 else if(type==='rocket'){const cols=L;
  mk(boxG(cols*.85+.4,1.7,2.2),D,0,0,.6,0,g);mk(boxG(cols*.85+.5,.3,2.3),Mt,0,.95,.6,0,g);if(L>=3){mk(boxG(.25,1.0,1.4),Mt,-(cols*.85+.4)/2-.1,.7,.2,0,g);mk(boxG(.25,1.0,1.4),Mt,(cols*.85+.4)/2+.1,.7,.2,0,g)}
  for(let i=0;i<cols;i++)for(let j=0;j<2;j++){const x=(i-(cols-1)/2)*.85,y=(j-.5)*.78;mk(cylG([.25,.28,.31][L-1],.2,8),L>=2?MATS.slug:RD,x,y,1.75,PI2,g);if(L>=3)mk(cylG(.14,.22,6),GL,x,y,1.95,PI2,g);mu.push([x,y,2.0])}}
 else{mk(cylG(.3,3.2),D,0,0,1.6,PI2,g);for(let i=0;i<L;i++)mk(cylG(.52+.05*i,.26,10),MATS.arc,0,0,.8+i*.75,PI2,g);
  if(L>=2){mk(boxG(.3,1.5,1.4),Mt,-.85,0,1.6,0,g);mk(boxG(.3,1.5,1.4),Mt,.85,0,1.6,0,g)}
  mk(boxG(.5+.25*L,.5+.25*L,.5+.25*L),MATS.arc,0,0,3.35,0,g);if(L>=3){mk(cylG(.9,.3,10),MATS.arc,0,0,3.0,PI2,g)}mu.push([0,0,3.6+.2*L])}
 return{g,mu}}
function rebuildMounts(){
 if(mountsGrp){me.parts.body.remove(mountsGrp);mountsGrp.traverse(o=>{if(o.geometry)o.geometry.dispose()})}
 mountsGrp=new T.Group();me.parts.body.add(mountsGrp);mounts=[];
 for(const s of weapons()){const m=buildMount(s.type,s.lvl,MPOS[s.slot],s.slot>=2);mountsGrp.add(m.g);mounts.push({slot:s.slot,type:s.type,lvl:s.lvl,g:m.g,mu:m.mu})}}
function applyMyLoadout(){applyChassis();syncWounds();const a=lv('armour'),mo=lv('mobility'),e=lv('earner');loadout(me,0,a,mo,e,false);const hasW=weapons().length>0;(me.parts.stock||[]).forEach(x=>x.visible=!hasW);reactorL.intensity=e>0?1.6:0;rebuildMounts()}
const boltG=new T.BoxGeometry(.22,.22,2.4),boltM=new T.MeshBasicMaterial({color:0xBFFBFF});
const glowG=new T.BoxGeometry(.7,.7,3.4),glowM=new T.MeshBasicMaterial({color:0x2DC4E8,transparent:true,opacity:.4,blending:T.AdditiveBlending,depthWrite:false});
const slugG=new T.BoxGeometry(.8,.8,1.8),slugGlowG=new T.BoxGeometry(1.5,1.5,2.8),slugGlowM=new T.MeshBasicMaterial({color:0xFF8A3D,transparent:true,opacity:.4,blending:T.AdditiveBlending,depthWrite:false});
const rockG=new T.CylinderGeometry(.35,.35,1.8,8).rotateX(PI2),rGlowG=new T.BoxGeometry(.9,.9,3.2),rGlowM=new T.MeshBasicMaterial({color:0xFF6030,transparent:true,opacity:.45,blending:T.AdditiveBlending,depthWrite:false});
const beamG=new T.BoxGeometry(.45,.45,1),beamM=new T.MeshBasicMaterial({color:0xD6A8FF,transparent:true,opacity:.75,blending:T.AdditiveBlending,depthWrite:false});
const beamMs=[0xD6A8FF,0xE8C8FF,0xFFFFFF].map(c=>new T.MeshBasicMaterial({color:c,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false}));
const sparkG=new T.BoxGeometry(.2,.2,.2),sparkM=new T.MeshBasicMaterial({color:0xFFD27A});
const bolts=[],hitSparks=[];let flash=0,recoil=0,shake=0;
const muzFlash=new T.PointLight(0x9ff8ff,0,14,2);S.add(muzFlash);
const V=new T.Vector3();
function muzWorld(mount,i){const m=mount.mu[i%mount.mu.length];V.set(m[0],m[1],m[2]);mount.g.localToWorld(V);return V}
function burst(p,n=14,sc=1){for(let i=0;i<n;i++){const m=new T.Mesh(sparkG,sparkM);m.position.copy(p);S.add(m);hitSparks.push({m,v:new T.Vector3((Math.random()-.5)*14*sc,Math.random()*12*sc,(Math.random()-.5)*12*sc-4),life:.35+Math.random()*.2})}}
const AIM=new T.Vector3(),AIMD=new T.Vector3();
function aimPoint(){AIM.set(me.g.position.x+(Math.random()-.5)*.5,8+(Math.random()-.5)*.6,rival.g.position.z);return AIM}
const BOSS_S=1.7;
function zoneMul(dx,y){const bs=F&&F.boss?BOSS_S:1;dx=Math.abs(dx)/bs;y=(y-8.5)/bs+8.5;if(dx<1.3&&y>9.4&&y<11.4)return 2;if(dx<2.9&&y>6.8&&y<11.4)return 1;if(dx<5&&y>5&&y<12)return .6;if(dx<3.2&&y>.3&&y<=6.8)return .5;return 0}
function launch(w){
 const t=w.type,l=w.stock?1:w.lvl,s=WS[t];
 if(w.stock){V.set(3.9,5.2,2.3);me.parts.body.localToWorld(V)}else muzWorld(w.mount,w.i++);
 const b=t==='slug'?new T.Mesh(slugG,MATS.slug):t==='rocket'?new T.Mesh(rockG,me.mats.red):new T.Mesh(boltG,boltM);
 b.add(new T.Mesh(t==='blaster'?glowG:t==='slug'?slugGlowG:rGlowG,t==='blaster'?glowM:t==='slug'?slugGlowM:rGlowM));
 b.position.copy(V);const A=aimPoint();AIMD.copy(A).sub(V).normalize();b.lookAt(A);
 const sc=t==='blaster'?[1,1.35,1.8][l-1]:t==='slug'?[1,1.3,1.7][l-1]:[1,1.25,1.5][l-1];b.scale.set(sc,sc,1+.2*(l-1));
 S.add(b);
 b.userData={t,spd:s.spd,dir:AIMD.clone(),dmg:(w.stock?1.6:s.dmg[l-1])*tune.mydmg,steer:t==='rocket'?[1.2,2,3][l-1]:0,done:false};
 bolts.push(b);F.shots++;
 muzFlash.color.setHex(WCOL[t]);muzFlash.position.copy(V);muzFlash.intensity=5;
 recoil=Math.max(recoil,{blaster:.3,slug:1.1,rocket:.7}[t]);shake=Math.max(shake,{blaster:.15,slug:.55,rocket:.3}[t]);sfx(t,w.stock?0:(w.mount.slot%2?.5:-.5),l)}
function updWeapon(w,dt,rx,rz){
 if(w.type==='arc'){
  if(w.cool>0){w.cool-=dt;w.beam.visible=false;if(w.cool<=0)w.heat=0;return}
  w.heat+=dt;const P=muzWorld(w.mount,0),px=P.x,py=P.y,pz=P.z,cx=me.g.position.x,zm=zoneMul(cx-rx,8)||0,al=zm>0&&Math.abs(cx-rx)<5.1;
  const ex=cx,ey=8,ez=al?rz-1.8:rz+30,len=Math.hypot(ex-px,ey-py,ez-pz),bw=[1,1.7,2.6][w.lvl-1];
  w.beam.visible=true;w.beam.scale.set(bw,bw,len);w.beam.position.set((px+ex)/2,(py+ey)/2,(pz+ez)/2);w.beam.lookAt(ex,ey,ez);
  w.tick+=dt;if(w.tick>=.12){w.tick=0;F.shots++;if(al)F.hits++}
  if(al){F.rHP-=WS.arc.dps[w.lvl-1]*tune.mydmg*Math.min(1,zm)*dt;flash=Math.max(flash,.5);rivalWound(V.set(cx,8,rz-3),_z,'arc');if(Math.random()<.35){V.set(ex,ey,rz-2);burst(V,2,.6)}}
  if(w.heat>=WS.arc.heat[w.lvl-1]){w.cool=1.2;w.beam.visible=false}
  return}
 w.t-=dt;if(w.t<=0){launch(w);w.t=w.stock?.32:WS[w.type].int[w.lvl-1]}}
/* ---------- fight ---------- */
const RING_R=3.1,GAP_R=3.8,rCircle=new T.CircleGeometry(RING_R,32),rRing=new T.RingGeometry(RING_R-.55,RING_R,32),gRing=new T.RingGeometry(GAP_R-.35,GAP_R,28);
const gfDisc=new T.CircleGeometry(GAP_R,28);
const gfM=new T.MeshBasicMaterial({color:0x2BFF6A,toneMapped:false,transparent:true,opacity:.35,depthWrite:false,side:T.DoubleSide});
const orbG=new T.SphereGeometry(1,10,8),orbM=new T.MeshBasicMaterial({color:0xFFB347});
const laserG=new T.BoxGeometry(.8,.8,1),laserM=new T.MeshBasicMaterial({color:0xFF3550,transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false});
const stripM=new T.MeshBasicMaterial({color:0xFF1030,toneMapped:false,transparent:true,opacity:.35,depthWrite:false,side:T.DoubleSide}),gMarkM=new T.MeshBasicMaterial({color:0x8DFF9E,transparent:true,opacity:.9,depthWrite:false});
const xhM=new T.MeshBasicMaterial({color:0x7FF5FF,transparent:true,opacity:.85,depthTest:false,depthWrite:false,side:T.DoubleSide});
const xh=new T.Group();xh.add(new T.Mesh(new T.RingGeometry(1.0,1.18,24),xhM));for(const[x,y,w,h]of[[0,1.5,.16,.6],[0,-1.5,.16,.6],[1.5,0,.6,.16],[-1.5,0,.6,.16]]){const m=new T.Mesh(new T.PlaneGeometry(w,h),xhM);m.position.set(x,y,0);xh.add(m)}xh.renderOrder=20;xh.children.forEach(c=>c.renderOrder=20);xh.visible=false;S.add(xh);
const pmM=new T.MeshBasicMaterial({color:0x4CFF7A,toneMapped:false,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide});
const playerMark=new T.Mesh(new T.RingGeometry(1.6,2.2,28),pmM);{const dm=pmM.clone();dm.opacity=.3;playerMark.add(new T.Mesh(new T.CircleGeometry(1.6,28),dm))}playerMark.rotation.x=-Math.PI/2;playerMark.visible=false;S.add(playerMark);
const clampX=(x,a=8)=>Math.max(-a,Math.min(a,x));
function startFight(opp){
 applyMyLoadout();
 const ws=weapons(),W=ws.length?mounts.map(m=>({type:m.type,lvl:m.lvl,mount:m,t:.15*Math.random(),i:0,heat:0,cool:0,tick:0,beam:null})):[{type:'blaster',lvl:1,stock:true,t:0,i:0}];
 W.forEach(w=>{if(w.type==='arc'){w.beam=new T.Mesh(beamG,beamMs[w.lvl-1]);w.beam.visible=false;S.add(w.beam)}});
 F={opp,W,lasers:[],lunge:null,nextLunge:opp.boss?1e9:opp.type==='deadly'?6+Math.random()*3:opp.type==='hard'?8+Math.random()*4:opp.type==='std'?13+Math.random()*5:1e9,rs:0,ps:0,t:0,phase:opp.boss?'intro':'ready',it:0,bp:0,boss:!!opp.boss,lim:opp.boss?300:FIGHT_LEN,bdmg:opp.dmg,rdy:1.6,hp:startHP(),mhp:maxHP(),rHP:opp.hp,rMax:opp.hp,taken:0,perf:0,shots:0,hits:0,rings:[],nextRing:2.2,ej:0,endT:0,gid:0,gp:{}};
 crackDraw(0);clearRivalDecals();setRival(opp.tier||0,opp.variant||0);mStep=0;if(AC)nextT=AC.currentTime+.1;F.tier=opp.tier||0;
 setArena(arenaFor(G.day));mode='fight';bnd.visible=true;rival.g.visible=true;rival.parts.body.position.z=0;rival.g.rotation.set(0,Math.PI,0);rival.g.position.y=0;
 restoreMech();rival.g.position.z=36;bolts.forEach(b=>S.remove(b));bolts.length=0;slide=slideT=0;playerMark.visible=true;xh.visible=true;
 show('hud');updHud();$('ejT').textContent='HOLD TO EJECT ('+G.ejects+')';$('eject').disabled=G.ejects<=0;
 $('pop').className='cen';$('pop').textContent=opp.boss?'':'READY';sfx('click');
 if(opp.boss){$('eject').disabled=true;$('ejT').textContent='NO EJECT';rival.g.visible=false;$('intro').style.display='block';$('inDark').style.opacity=.92;$('inName').style.opacity=0;$('inFl').style.opacity=0;rival.g.position.y=60}else $('intro').style.display='none'}
const INTRO_LEN=8.6,I_SLAM=2.6,I_IGN=6.0;
document.addEventListener('pointerdown',()=>{if(mode==='fight'&&F&&F.phase==='intro'&&F.it>.6){F.it=Math.max(F.it,INTRO_LEN-.01);if(!F.i3){F.i3=1;crackDraw(1);sfx('boom')}}});
let crN=0;
function crackDraw(n){crN=n;const cv=$('cracks');if(n<=0){cv.style.display='none';return}
 const W=cv.width=innerWidth,H=cv.height=innerHeight,c=cv.getContext('2d');c.clearRect(0,0,W,H);cv.style.display='block';
 let sd=12345;const R=()=>(sd=(sd*16807)%2147483647)/2147483647;
 const org=[[0,0],[1,.97],[1,.1],[0,.92],[.55,0],[.4,1],[1,.5],[0,.5]].slice(0,n===1?2:n===2?5:8);
 const clear=(x,y)=>Math.abs(x/W-.5)<.3&&Math.abs(y/H-.52)<.27;
 for(const[ox,oy]of org){const X=ox*W,Y=oy*H,base=Math.atan2(H*.5-Y,W*.5-X),cr=[];
  const g=c.createRadialGradient(X,Y,0,X,Y,H*.22);g.addColorStop(0,'rgba(255,255,255,.2)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(X-H*.22,Y-H*.22,H*.44,H*.44);
  const nr=6+Math.floor(R()*3);
  for(let k=0;k<nr;k++){let a=base+(k/(nr-1)-.5)*2.3+(R()-.5)*.25,x=X,y=Y,d=0;const L=(.16+R()*.26)*H,pts=[[x,y,0]];
   while(d<L){const st=14+R()*22;a+=(R()-.5)*.55;x+=Math.cos(a)*st;y+=Math.sin(a)*st;d+=st;if(clear(x,y))break;pts.push([x,y,d]);
    if(R()<.12&&d>40){let bx=x,by=y,ba=a+(R()<.5?1:-1)*(.6+R()*.5),bd=0;const bl=L*.3*R();const bp=[[bx,by]];while(bd<bl){const bs=10+R()*14;ba+=(R()-.5)*.6;bx+=Math.cos(ba)*bs;by+=Math.sin(ba)*bs;bd+=bs;if(clear(bx,by))break;bp.push([bx,by])}
     for(const[col,w]of[['rgba(0,0,0,.45)',3],['rgba(230,244,255,.5)',1]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();bp.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.stroke()}}}
   cr.push(pts);
   for(const[col,w]of[['rgba(0,0,0,.5)',3.2],['rgba(235,246,255,.6)',1.3]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.stroke()}}
  const at=(pts,d)=>{for(let i=1;i<pts.length;i++)if(pts[i][2]>=d)return pts[i];return null};
  for(const d of[H*.05,H*.11]){c.strokeStyle='rgba(230,244,255,.35)';c.lineWidth=1;c.beginPath();let first=true;for(const pts of cr){const p=at(pts,d);if(!p){first=true;continue}first?c.moveTo(p[0],p[1]):c.lineTo(p[0],p[1]);first=false}c.stroke()}}}
window.addEventListener('resize',()=>{if(crN>0)crackDraw(crN)});
function introCam(it){const sh=(Math.random()-.5)*shake;
 if(it<I_SLAM){cam.position.set(sh,6,-10);cam.lookAt(0,6,40);cam.up.set(Math.sin(it*1.3)*.07,1,0);cam.fov=60-it*1.6}
 else{const k=Math.min(1,Math.max(0,(it-I_SLAM)/3.4)),e=k*k*(3-2*k);cam.up.set(Math.sin(it*1.1)*.05,1,0);cam.position.set(sh,1.5+e*5,14+e*7);cam.lookAt(0,1+e*17,36);cam.fov=62-e*9}cam.updateProjectionMatrix()}
function introStep(dt){F.it+=dt;const it=F.it;
 [[.3,.5],[.9,.7],[1.4,.9],[1.8,1.1],[2.1,1.3],[2.35,1.6]].forEach(([ts,sk],k)=>{if(it>=ts&&!F['ib'+k]){F['ib'+k]=1;sfx('thud');shake=Math.max(shake,sk)}});
 rival.g.visible=it>=I_SLAM-.8;const u=Math.max(0,Math.min(1,(it-(I_SLAM-.6))/.6));rival.g.position.y=60*(1-u*u);
 if(!F.i2&&it>=I_SLAM){F.i2=1;rival.g.position.y=0;shake=3.4;sfx('boom');sfx('boom');stad.excite(1);for(const x of[-6,-2,2,6])burst(V.set(x,1,36),30,2)}
 if(!F.i3&&it>=I_IGN){F.i3=1;sfx('crit');sfx('boom');sfx('ouch');shake=3;stad.excite(1);crackDraw(1);$('inFl').style.background='#ff2030'}
 $('inDark').style.opacity=it<I_SLAM-.6?.94:Math.max(0,.94-(it-(I_SLAM-.6))*1.1)*(it>I_IGN-.4&&it<I_IGN+.5?(.4+.6*Math.abs(Math.sin(it*40))):1);
 $('inRed').style.opacity=it<I_SLAM?.3+.25*Math.sin(it*7):Math.max(0,.4-(it-I_SLAM)*.12);
 $('inName').style.opacity=it>=I_IGN+.3?Math.min(1,(it-I_IGN-.3)*2.2)*(it>INTRO_LEN-.4?(INTRO_LEN-it)/.4:1):0;$('inFl').style.opacity=it>=I_IGN&&it<I_IGN+.7?Math.max(0,1-(it-I_IGN)*1.5):0;
 if(it>=INTRO_LEN){$('intro').style.display='none';rival.g.position.y=0;rival.g.visible=true;cam.up.set(0,1,0);F.phase='ready';F.rdy=1.3;F.goSnd=0;$('pop').className='cen';$('pop').textContent='READY';mStep=0;if(AC)nextT=AC.currentTime+.05}}
function bossPhase(){const bp=F.bp;popup('PHASE '+(bp+1)+'!');crackDraw(bp+1);sfx('crit');sfx('boom');shake=Math.max(shake,2);stad.excite(1);rival.fl.stag=1.2;F.opp.gap=[1.1,.9,.7][bp]/tune.rrate;F.opp.dmg=F.bdmg*[1,1.25,1.5][bp];F.opp.spd=[1.5,1.8,2.1][bp];if(bp>0)F.nextLunge=bp===1?4:3}
function bossOpp(){const dps=myDpsEst(),hp=Math.round(Math.max(4000,Math.min(12000,dps*.85*200))*tune.rhp/50)*50,op=(.5*curve(DAYS)+.5*power(combatVal()))*2;
 return{type:'deadly',tier:4,variant:0,boss:true,name:'UBER MEGA BOSS MAN',hp,dmg:12*Math.pow(op/10,.35)*2.2*tune.rdmg,gap:1.1/tune.rrate,prize:0,threat:'DEADLY',tl:3,om:1.9,spd:1.4}}
function popup(t,cls=''){const p=$('pop');p.className='cen '+cls;p.textContent=t;clearTimeout(popup.h);popup.h=setTimeout(()=>{if(p.textContent===t)p.textContent=''},900)}
const danger=(g,x)=>g.k==='c'?Math.abs(x-g.x)<RING_R+CHA().hit:Math.abs(x-g.x)>GAP_R-CHA().hit*.7;
const WIND=.45,sm_=x=>x*x*(3-2*x),_mv=new T.Vector3();
function muzzle(k,out){let a=k;if(!rival.parts.arms[a].visible)a=1-k;const p=rival.piv[a];if(!rival.parts.arms[a].visible){return out.set(0,9,2).applyMatrix4(rival.g.matrixWorld)}
 p.pv.updateWorldMatrix(true,false);return out.copy(p.hand).applyMatrix4(p.pv.matrixWorld)}
function armCue(k,Tl,kind,until){const c=rival.cue[k];if(c&&!c.fired&&kind!=='hold')return;rival.cue[k]={t:0,Tl,kind,until,fired:false}}
function animArms(dt,t){let mx=0;for(let k=0;k<2;k++){const c=rival.cue[k],pv=rival.piv[k].pv;
  if(!c){const idle=reduce?0:Math.sin(t*1.7+k*2.1)*.12-.06;pv.rotation.x+=(idle-pv.rotation.x)*.15;continue}
  c.t+=dt;const tt=c.t;let a;
  if(c.kind==='hold'){a=1.9*sm_(Math.min(1,tt/.3));if(tt>=c.until)rival.cue[k]=null}
  else if(tt<c.Tl)a=1.9*sm_(tt/c.Tl);
  else{if(!c.fired){c.fired=1;rival.parts.body.position.z=-.9}const r=Math.min(1,(tt-c.Tl)/.7);a=1.9*(1-sm_(r))+.5*Math.exp(-(tt-c.Tl)*12);if(r>=1)rival.cue[k]=null}
  mx=Math.max(mx,a);pv.rotation.x=-a}rival.aimA=mx}
function mkRing(x,delay,dur,k,gid,mul){
 const grp=new T.Group(),z=me.g.position.z,fm=new T.MeshBasicMaterial({color:0xFF1030,toneMapped:false,transparent:true,opacity:.25,depthWrite:false});let rm,orb=null,geos=[];const vol=[];
 if(k==='c'){rm=new T.MeshBasicMaterial({color:0xFF1030,toneMapped:false,transparent:true,opacity:.9,depthWrite:false});const d=new T.Mesh(rCircle,fm),r=new T.Mesh(rRing,rm);d.rotation.x=r.rotation.x=-PI2;grp.add(d,r);
  orb=new T.Mesh(orbG,orbM);orb.scale.setScalar(1.1);orb.visible=false;S.add(orb)}
 else{rm=new T.MeshBasicMaterial({color:0x8DFF9E,toneMapped:false,transparent:true,opacity:.9,depthWrite:false});
  const l=x-GAP_R+16,r2=16-(x+GAP_R);for(const[w,cx]of[[l,(-16+x-GAP_R)/2],[r2,(16+x+GAP_R)/2]]){if(w<=0)continue;const geo=new T.BoxGeometry(w,.12,5);geos.push(geo);const m=new T.Mesh(geo,fm);m.position.set(cx-x,0,0);grp.add(m)}
  const gr=new T.Mesh(gRing,rm);gr.rotation.x=-PI2;grp.add(gr);
  const gfG=new T.PlaneGeometry(GAP_R*2,5),gf=new T.Mesh(gfG,gfM);gf.rotation.x=-PI2;gf.position.y=.02;grp.add(gf);geos.push(gfG);
  for(let ox=-10.5;ox<=10.6;ox+=3.5){if(Math.abs(ox-x)<GAP_R+.6)continue;const o=new T.Mesh(orbG,orbM);o.scale.setScalar(.9);o.visible=false;S.add(o);vol.push({o,x:ox,a:vol.length%2})}}
 grp.position.set(k==='c'?x:x,.08,z);grp.visible=false;S.add(grp);
 F.armAlt=(F.armAlt||0)^1;const ak=F.armAlt;if(k==='c')armCue(ak,delay+WIND,'fire');else{armCue(0,WIND,'fire');armCue(1,WIND,'fire')}
 F.rings.push({ak,k,x,z,t:-delay-WIND,dur,grp,fm,rm,orb,vol,geos,sx:rival.g.position.x,sampled:false,was:false,gid,mul,shown:false})}
function removeRing(g){S.remove(g.grp);if(g.orb)S.remove(g.orb);g.vol.forEach(v=>S.remove(v.o));g.geos.forEach(x=>x.dispose())}
function mkLaser(gid){
 const o=F.opp,gx=clampX((Math.random()-.5)*12,6),dir=Math.random()<.5?1:-1,z=me.g.position.z;
 const beam=new T.Mesh(laserG,laserM);beam.visible=false;S.add(beam);
 const strip=new T.Mesh(new T.PlaneGeometry(26,1.2),stripM);strip.rotation.x=-PI2;strip.position.set(0,.07,z);S.add(strip);
 const gm=new T.Mesh(gRing,gMarkM);gm.rotation.x=-PI2;gm.position.set(gx,.09,z);S.add(gm);
 const gf=new T.Mesh(gfDisc,gfM);gf.rotation.x=-PI2;gf.position.set(gx,.08,z);S.add(gf);gm.userData.gf=gf;
 const la=muzzle(0,_mv).x<muzzle(1,new T.Vector3()).x?(dir>0?0:1):(dir>0?1:0);armCue(la,0,'hold',1.1+(o.om>1?1.25:1.7));
 F.lasers.push({la,gx,dir,swp:o.om>1?1.25:1.7,warn:1.1,t:0,z,beam,strip,gm,gid,hit:false,crossed:false,x0:slide})}
function removeLaser(L){S.remove(L.beam,L.strip,L.gm,L.gm.userData.gf)}
function spawnPattern(){
 const o=F.opp,gid=++F.gid,L=clampX(slide+(slideT-slide)*6);
 const busy=F.rings.length>0;
 const wts=o.boss?[[3,3,1,0,2],[1,2.5,2,3,3],[.5,2,2.5,3,3]][F.bp]:{easy:[6,1.5,0,0,0],std:[4,2.5,2,1.5,1.2],hard:[2,3,2.5,2.5,2.5],deadly:[1,2.5,2.5,3,3]}[o.type];
 let r=Math.random()*wts.reduce((a,b)=>a+b),k=0;while(k<4&&r>wts[k]){r-=wts[k];k++}
 if(busy&&k>=2&&k!==2){k=Math.random()<.5?0:1}
 if(busy&&k===2)k=0;
 const dur=1.4/Math.max(.8,Math.min(1.3,o.om**.3))*(o.boss?[.95,.85,.75][F.bp]:1);
 if(k===0)mkRing(clampX(L+(Math.random()-.5)*2),0,dur,'c',gid,1);
 else if(k===1){const a=clampX(L+(Math.random()-.5)*2),b=a>0?a-9.5:a+9.5;mkRing(a,0,dur,'c',gid,1);mkRing(b,.08,dur,'c',gid,1)}
 else if(k===2){const dir=Math.random()<.5?1:-1;for(let i=0;i<4;i++)mkRing(dir*(-7.5+i*5),i*.32,1,'c',gid,.7)}
 else if(k===3)mkRing(clampX(L+(Math.random()-.5)*6,6),0,dur+.35,'g',gid,1.2);
 else mkLaser(gid);
 sfx(k===4?'laser':'warn');F.nextRing=o.gap*(k===2?1.5:k>=3?1.4:1)*(.85+Math.random()*.3)}
const LANE_R=3.4,debris=[],smoke=[],smokeM=new T.MeshBasicMaterial({color:0x555060,transparent:true,opacity:.55,depthWrite:false}),dustM=new T.MeshBasicMaterial({color:0x8a6a50,transparent:true,opacity:.5,depthWrite:false});
const _p=new T.Vector3(),_q=new T.Quaternion(),_s=new T.Vector3();
function detach(m,grp,big){if(!grp||!grp.visible)return;if(m.fl)m.fl.stag=1;grp.updateWorldMatrix(true,false);const c=grp.clone(true);grp.matrixWorld.decompose(_p,_q,_s);c.position.copy(_p);c.quaternion.copy(_q);c.scale.copy(_s);c.visible=true;S.add(c);grp.visible=false;
 const out=_p.x>m.g.position.x?1:-1;debris.push({o:c,v:new T.Vector3(out*(3+Math.random()*7),8+Math.random()*8,(Math.random()-.5)*10),w:new T.Vector3(Math.random()*6-3,Math.random()*6-3,Math.random()*6-3),life:3.2});
 burst(_p.clone(),big?30:20,1.4);shake=Math.max(shake,.5);sfx('brk');stad.excite(.8)}
function restoreMech(){for(const m of[me,rival]){[...(m.parts.arms||[]),...(m.parts.pauldrons||[]),m.parts.head].forEach(g=>{if(g)g.visible=true})}
 loadout(rival,6,6,0,1,true);applyMyLoadout()}
function puff(p,m,sc=1.2,vy=4){if(smoke.length>60)return;const s=new T.Mesh(sparkG,m);s.position.copy(p);s.scale.setScalar(sc);S.add(s);smoke.push({m:s,v:new T.Vector3((Math.random()-.5)*2,vy,(Math.random()-.5)*2),life:.9,sc})}
function startLunge(){const l=Math.max(-8,Math.min(8,slide+(slideT-slide)*5)),z0=36,z1=me.g.position.z;
 const strip=new T.Mesh(new T.PlaneGeometry(LANE_R*2,Math.abs(z0-z1)),stripM);strip.rotation.x=-PI2;strip.position.set(l,.07,(z0+z1)/2);S.add(strip);
 F.lunge={t:0,x:l,warn:1.0,chg:.55,hold:.25,ret:.9,strip,sampled:false,was:false,done:false};sfx('laser')}
function updLunge(dt,W){const L=F.lunge;L.t+=dt;const a=L.warn,b=a+L.chg,c=b+L.hold,d=c+L.ret;let w=0,zo=0;
 {const ang=L.t<a?.9*sm_(L.t/a):L.t<b?.9-1.9*sm_((L.t-a)/(b-a)):L.t<c?-1:-1+sm_((L.t-c)/(d-c)),cr=L.t<a?1-.1*sm_(L.t/a):1;rival.piv.forEach(p=>p.pv.rotation.x=-ang*-1);rival.cue=[null,null];rival.parts.body.scale.y=cr}
 if(L.t<a){w=L.t/a;L.strip.material.opacity=.15+.2*(.5+.5*Math.sin(L.t*22))}
 else if(L.t<b){w=1;zo=-17*((L.t-a)/L.chg)**2}
 else if(L.t<c){w=1;zo=-17}
 else if(L.t<d){w=1-(L.t-c)/L.ret;zo=-17*(1-(L.t-c)/L.ret)}
 else{S.remove(L.strip);F.lunge=null;rival.g.position.z=36;rival.parts.body.scale.y=1;return}
 if(!L.sampled&&L.t>=b-W){L.sampled=true;L.was=Math.abs(slide-L.x)<LANE_R}
 if(!L.done&&L.t>=b){L.done=true;const inside=Math.abs(slide-L.x)<LANE_R;V.set(L.x,1,36+zo);burst(V,30,1.6);shake=1.6;sfx('boom');
  if(inside){const dm=F.opp.dmg*1.5*(.85+Math.random()*.3);F.hp-=dm;F.taken+=dm;sfx('ouch');$('fr').style.opacity=1;setTimeout(()=>$('fr').style.opacity=0,160)}
  else if(L.was){F.perf++;popup('PERFECT! +'+Math.min(50,10*F.perf)+'%','sm');sfx('perfect');stad.excite(1)}}
 L.w=w;rival.g.position.z=36+zo}
function breakaway(dt){
 const rf=F.rHP/F.rMax,pf=F.hp/F.mhp,R=rival.parts,Mp=me.parts;
 if(F.rs<1&&rf<.75){F.rs=1;detach(rival,R.pauldrons[Math.random()<.5?0:1])}
 if(F.rs<2&&rf<.5){F.rs=2;const k=Math.random()<.5?0:1;detach(rival,R.arms[k],true);R.armW[k].forEach(x=>x.visible=false)}
 if(F.rs<3&&rf<.25){F.rs=3;(R.weapons2||[]).forEach(x=>detach(rival,x));detach(rival,R.pauldrons.find(p=>p.visible))}
 if(F.ps<1&&pf<.75){F.ps=1;detach(me,Mp.pauldrons[Math.random()<.5?0:1])}
 if(F.ps<2&&pf<.5){F.ps=2;detach(me,Mp.pauldrons.find(p=>p.visible))}
 if(F.ps<3&&pf<.25){F.ps=3;detach(me,Mp.head,true)}
 F.smk=(F.smk||0)-dt;
 if(F.smk<=0){F.smk=.07;if(rf<.5){V.set(rival.g.position.x+(Math.random()-.5)*3,9+Math.random()*2,rival.g.position.z);puff(V,smokeM)}if(pf<.5){V.set(me.g.position.x+(Math.random()-.5)*3,9+Math.random()*2,me.g.position.z);puff(V,smokeM)}
  if(rf<.25&&Math.random()<.5){V.set(rival.g.position.x+(Math.random()-.5)*4,6+Math.random()*5,rival.g.position.z-1);burst(V,2,.6)}}}
function updateFight(dt){
 if(F.phase==='intro'){introStep(dt);return}
 if(F.phase==='ready'){F.rdy-=dt;if(F.rdy<.6&&!F.goSnd){F.goSnd=1;$('pop').textContent='FIGHT!';sfx('go')}if(F.rdy<=0){F.phase='go';$('pop').textContent=''}return}
 if(F.phase!=='go')return;
 F.t+=dt;if(F.boss){const fr=F.rHP/F.rMax,np=fr>.667?0:fr>.333?1:2;if(np>F.bp){F.bp=np;bossPhase()}}
 const W=.4*tune.dodge*(1+.12*lv('mobility')),rx=rival.g.position.x,rz=rival.g.position.z;
 for(const w of F.W)updWeapon(w,dt,rx,rz);
 const major=!!F.lunge||F.lasers.length>0||F.rings.some(g=>g.k==='g');
 const lungeDue=!F.lunge&&F.nextLunge<=0;
 F.nextRing-=dt;if(F.nextRing<=0){if(major||lungeDue||(F.boss&&F.rings.length>=2))F.nextRing=.2;else spawnPattern()}
 F.nextLunge-=dt;if(lungeDue&&!F.lasers.length&&!F.rings.length){startLunge();F.nextRing=Math.max(F.nextRing,1)+F.opp.gap;F.nextLunge=(F.opp.boss?[1e9,8,5.5][F.bp]:F.opp.type==='deadly'?7:F.opp.type==='hard'?9:15)/F.opp.spd+Math.random()*4}
 if(F.lunge)updLunge(dt,W);
 breakaway(dt);
 for(let i=F.rings.length-1;i>=0;i--){const g=F.rings[i];g.t+=dt;if(g.t<0)continue;
  if(!g.shown){g.shown=1;g.grp.visible=true;if(g.orb)g.orb.visible=true;g.m0=[muzzle(0,new T.Vector3()),muzzle(1,new T.Vector3())]}
  const u=Math.min(1,g.t/g.dur),pulse=.5+.5*Math.sin(g.t*(10+u*20));
  if(g.k==='c'){g.rm.opacity=.35+pulse*.65;g.fm.opacity=.2+u*.45;{const m=g.m0[g.ak];g.orb.position.set(m.x+(g.x-m.x)*u,m.y+Math.sin(Math.PI*u)*14*(1-u*.2)-u*m.y,m.z+(g.z-m.z)*u)}}
  else{g.fm.opacity=.3+u*.4+pulse*.15;for(const v of g.vol){const m=g.m0[v.a];v.o.visible=true;v.o.position.set(m.x+(v.x-m.x)*u,m.y+Math.sin(Math.PI*u)*12*(1-u*.2)-u*m.y,m.z+(g.z-m.z)*u)}}
  if(!g.sampled&&g.t>=g.dur-W){g.sampled=true;g.was=danger(g,slide)}
  if(g.t>=g.dur){
   const dang=danger(g,slide);V.set(g.k==='c'?g.x:slide,1,g.z);burst(V,g.k==='c'?18:10,1.2);
   if(dang){const d=F.opp.dmg*(.85+Math.random()*.3)*g.mul;F.hp-=d;F.taken+=d;shake=1.3;stad.excite(.9);sfx('ouch');$('fr').style.opacity=1;setTimeout(()=>$('fr').style.opacity=0,160)}
   else{sfx('thud');if(g.was&&!F.gp[g.gid]){F.gp[g.gid]=1;F.perf++;popup('PERFECT! +'+Math.min(50,10*F.perf)+'%','sm');sfx('perfect');stad.excite(1)}}
   removeRing(g);F.rings.splice(i,1)}}
 for(let i=F.lasers.length-1;i>=0;i--){const L=F.lasers[i];L.t+=dt;
  if(L.t<L.warn){L.strip.material.opacity=.12+.2*(.5+.5*Math.sin(L.t*20));if(L.t<dt*1.5)L.x0=slide;continue}
  const u=(L.t-L.warn)/L.swp;if(u>=1){removeLaser(L);F.lasers.splice(i,1);continue}
  L.strip.visible=false;const bx=L.dir>0?-11+22*u:11-22*u,off=Math.abs(bx-L.gx)<GAP_R;
  L.beam.visible=!off;if(!off){const mp=muzzle(L.la,_mv),sx=mp.x,sy=mp.y,sz=mp.z,ex=bx,ey=.4,ez=L.z-2,len=Math.hypot(ex-sx,ey-sy,ez-sz);L.beam.position.set((sx+ex)/2,(sy+ey)/2,(sz+ez)/2);L.beam.scale.set(1,1,len);L.beam.lookAt(ex,ey,ez);if(Math.random()<.5){V.set(ex,.6,ez);burst(V,2,.5)}}
  if(!off&&!L.hit&&Math.abs(bx-slide)<1.8){L.hit=true;const d=F.opp.dmg*(.85+Math.random()*.3)*.8;F.hp-=d;F.taken+=d;shake=1.2;sfx('ouch');$('fr').style.opacity=1;setTimeout(()=>$('fr').style.opacity=0,160)}
  if(!L.crossed&&(L.dir>0?bx>=slide:bx<=slide)){L.crossed=true;if(!L.hit&&Math.abs(slide-L.x0)>2&&!F.gp[L.gid]){F.gp[L.gid]=1;F.perf++;popup('PERFECT! +'+Math.min(50,10*F.perf)+'%','sm');sfx('perfect')}}}
 for(let i=bolts.length-1;i>=0;i--){const b=bolts[i],u=b.userData;b.position.addScaledVector(u.dir,u.spd*dt);
  if(u.steer){b.position.x+=(rx-b.position.x)*Math.min(1,u.steer*dt);b.position.y+=(8.5-b.position.y)*Math.min(1,u.steer*dt)}
  if(!u.done&&b.position.z>=rz-1.8){u.done=true;const zm=zoneMul(b.position.x-rx,b.position.y);
   if(zm>0){F.hits++;F.rHP-=u.dmg*zm*(F.boss&&u.t==='rocket'?.6:1);flash=zm>1?1.4:1;rival.fl.hit=Math.min(1.5,rival.fl.hit+(zm>1?.5:.2)*(u.t==='slug'||u.t==='rocket'?2:1));rivalWound(b.position,u.dir,u.t);stad.excite(.55);
    if(u.t==='blaster'){burst(b.position,zm>1?22:14);rival.parts.body.position.z=-.6;sfx(zm>1?'crit':'hit')}
    else if(u.t==='slug'){burst(b.position,26,1.3);shake=Math.max(shake,.5);rival.parts.body.position.z=-1.8;sfx(zm>1?'crit':'hitslug')}
    else{burst(b.position,36,1.6);shake=Math.max(shake,.7);rival.parts.body.position.z=-1.2;sfx('rockethit')}
    S.remove(b);bolts.splice(i,1);continue}}
  if(b.position.z>110){S.remove(b);bolts.splice(i,1)}}
 if(F.lastHp===undefined)F.lastHp=F.hp;if(F.hp<F.lastHp-.5){wound(F.lastHp-F.hp);me.fl.hit=Math.min(1.6,me.fl.hit+(F.lastHp-F.hp)/18)}F.lastHp=F.hp;
 const dg=F.rings.some(g=>g.t>=0&&danger(g,slide));const dg2=dg||F.lasers.some(L=>!L.crossed&&!L.hit&&Math.abs(slide-L.gx)>GAP_R-CHA().hit*.7)||(F.lunge&&!F.lunge.done&&Math.abs(slide-F.lunge.x)<LANE_R+CHA().hit);pmM.color.setHex(dg2?0xFF1030:0x4CFF7A);playerMark.children[0].material.color.setHex(dg2?0xFF1030:0x4CFF7A);me.mats.hull.emissive.setHex(dg2?0xff2030:0);me.mats.hull.emissiveIntensity=dg2?.35+.15*Math.sin(F.t*30):0;
 arcHum(F.W.some(w=>w.beam&&w.beam.visible));
 if(ejHeld&&G.ejects>0&&!F.boss){F.ej+=dt;$('ejI').style.width=Math.min(100,F.ej*100)+'%';if(F.ej>=1)return endFight('eject')}
 else{F.ej=0;$('ejI').style.width='0'}
 if(F.hp<=0)return endFight('destroyed');
 if(F.rHP<=0)return endFight('win');
 if(F.t>=F.lim)return endFight(F.hp/F.mhp>F.rHP/F.rMax?'win':'buzzer');
 updHud()}
function updHud(){
 $('hpB').style.width=Math.max(0,F.hp/F.mhp*100)+'%';$('rhB').style.width=Math.max(0,F.rHP/F.rMax*100)+'%';
 $('hpT').textContent=Math.max(0,Math.ceil(F.hp));$('rhT').textContent=Math.max(0,Math.ceil(F.rHP));
 $('tm').textContent=Math.max(0,Math.ceil(F.lim-F.t));$('bill').textContent=fmt(F.taken*hpRate())+' CR';
 $('acc').textContent=(F.shots?Math.round(F.hits/F.shots*100):0)+'%'}
function endFight(kind){
 $('intro').style.display='none';
 F.phase='end';F.kind=kind;F.rings.forEach(removeRing);F.rings=[];F.W.forEach(w=>{if(w.beam){S.remove(w.beam)}});F.lasers.forEach(removeLaser);F.lasers=[];if(F.lunge){S.remove(F.lunge.strip);F.lunge=null}rival.g.position.z=36;arcHum(false);if(kind==='win'){for(const k of[0,1])detach(rival,rival.parts.arms[k],true);detach(rival,rival.parts.head,true);burst(new T.Vector3(rival.g.position.x,8,rival.g.position.z),60,2);stad.excite(1)}else if(kind==='destroyed'){me.parts.pauldrons.forEach(p=>detach(me,p));detach(me,me.parts.head,true)}playerMark.visible=false;xh.visible=false;me.mats.hull.emissiveIntensity=0;updHud();
 $('pop').className='cen';$('pop').textContent=kind==='win'?'VICTORY':kind==='destroyed'?'DESTROYED':kind==='eject'?'EJECTED':'BUZZER: YOU LOSE';
 if(kind==='eject'){G.ejects--;sfx('eject')}else if(kind==='win')sfx('win');else if(kind==='destroyed'){sfx('boom');sfx('lose')}else sfx('lose');
 setTimeout(showResult,1500)}
function showResult(){
 crackDraw(0);if(F.boss)return showBossResult();
 const k=F.kind,L=[];let prize=0,bonus=0;
 G.fights++;G.shots+=F.shots;G.hits+=F.hits;G.perf+=F.perf;
 const val=mechVal();
 if(k==='win'){const base=F.opp.prize;bonus=base*Math.min(.5,.1*F.perf);prize=base+bonus;G.cash+=prize;G.winnings+=base;G.bonus+=bonus;G.wins++;
  L.push(['PRIZE (to cash)','+'+fmt(base)]);if(bonus)L.push(['STYLE BONUS ('+F.perf+' perfect)','+'+fmt(bonus)])}
 else L.push(['PRIZE','0']);
 if(k==='destroyed'){const lost=G.slots.reduce((a,s)=>a+(s?s.val:0),0)+G.cash;G.destroyed++;G.slots=[null,null,null,null];G.bill=0;G.hpLoss=0;G.cash=0;G.wounds=[];L.push(['DESTROYED: MECH + CASH LOST','-'+fmt(lost)]);L.push(['','Free stripped mech issued'])}
 else if(k==='eject'){const b=EJECT_COST*val;G.bill+=b;G.hpLoss=Math.max(G.hpLoss+F.taken,maxHP()*.5);L.push(['EJECT REPAIR BILL (35%)','-'+fmt(b)])}
 else{const b=F.taken*hpRate();G.bill+=b;G.hpLoss+=F.taken;L.push(['DAMAGE TAKEN '+Math.round(F.taken)+' HP','repair bill '+fmt(b)])}
 const ep=earnerPay();G.cash+=ep;G.earned+=ep;const vb=G.vault,int=vb*INTEREST;G.vault+=int;G.interest+=int;
 G.slots.forEach(s=>{if(s&&s.type==='earner')s.val*=1-EARN_DECAY});
 if(ep)L.push(['EARNERS (to cash)','+'+fmt(ep)]);L.push(['VAULT INTEREST ('+fmt(vb)+' x '+Math.round(INTEREST*100)+'%)','+'+fmt(int)]);L.push(['INTEREST SO FAR THIS RUN','+'+fmt(G.interest)]);
 if(F.shots)L.push(['ACCURACY',Math.round(F.hits/F.shots*100)+'%']);
 const title={win:'VICTORY',buzzer:'LOST ON THE BUZZER',eject:'EJECTED',destroyed:'DESTROYED'}[k];
 G.day++;if(G.day>DAYS){G.day=DAYS+1}
 bolts.forEach(b=>S.remove(b));bolts.length=0;
 $('resSheet').innerHTML=`<h1 style="color:${k==='win'?'var(--green)':'var(--red)'}">${title}</h1><div class="hr"></div><table class="big">${L.map(r=>`<tr><td class="muted">${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table><div class="hr"></div><div class="stat">CASH <b>${fmt(G.cash)}</b> · VAULT <b>${fmt(G.vault)}</b> · MECH <b>${fmt(mechVal())}</b></div><button class="pri" data-act="afterRes" style="width:100%;margin-top:10px">${G.done?'SEE SCORE CARD':'BACK TO BASE'}</button>`;
 show('res');mode='garage';rival.g.visible=false;me.g.rotation.set(0,0,0);if(!G.done)save();else if(!testMode)store.del('sc_save')}
function showBossResult(){
 const k=F.kind,L=[];G.shots+=F.shots;G.hits+=F.hits;G.perf+=F.perf;bolts.forEach(b=>S.remove(b));bolts.length=0;restoreMech();me.g.rotation.set(0,0,0);rival.g.position.y=0;
 let title,btn='BACK TO BASE';
 if(k==='win'){const sc=G.vault+G.cash+mechVal(),b=Math.round(sc*.25);G.cash+=b;G.bossBonus=b;G.champ=true;G.done=true;title='BOSS DEFEATED';L.push(['BOSS BONUS (+25%)','+'+fmt(b)]);L.push(['BADGE','CHAMPION']);btn='SEE SCORE CARD'}
 else{G.bossTries=(G.bossTries===undefined?3:G.bossTries)-1;const bill=Math.min(F.taken,maxHP())*hpRate();G.bill+=bill;G.hpLoss=Math.min(G.hpLoss+F.taken,maxHP()*.5);title=k==='buzzer'?'OUT OF TIME':'BOSS WINS';L.push(['BOSS HP LEFT',Math.max(0,Math.round(F.rHP))+' / '+Math.round(F.rMax)]);L.push(['DAMAGE TAKEN '+Math.round(F.taken)+' HP','repair bill '+fmt(bill)]);L.push(['ATTEMPTS LEFT',String(G.bossTries)]);L.push(['','Your run is safe: nothing lost but the repair bill']);if(G.bossTries<=0){G.done=true;btn='SEE SCORE CARD'}}
 if(F.shots)L.push(['ACCURACY',Math.round(F.hits/F.shots*100)+'%']);
 $('resSheet').innerHTML=`<h1 style="color:${k==='win'?'var(--green)':'var(--red)'}">${title}</h1><div class="hr"></div><table class="big">${L.map(r=>`<tr><td class="muted">${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table><div class="hr"></div><div class="stat">CASH <b>${fmt(G.cash)}</b> · VAULT <b>${fmt(G.vault)}</b> · MECH <b>${fmt(mechVal())}</b></div><button class="pri" data-act="afterRes" style="width:100%;margin-top:10px">${btn}</button>`;
 show('res');mode='garage';rival.g.visible=false;if(!G.done)save();else if(!testMode)store.del('sc_save')}
/* ---------- screens ---------- */
const scrs=['menu','base','pre','hud','res','end','pick'];
function show(id){document.body.classList.toggle('has-peek',id==='pick'||id==='base'||id==='pre');if(id!=='pick'&&id!=='base'&&id!=='pre')document.body.classList.remove('peeking');if(G)setArena(arenaFor(G.day));scrs.forEach(s=>$('s-'+s).classList.toggle('on',s===id));$('pop').textContent='';if(id!=='hud')bnd.visible=false;if(id!=='hud'){mode=id==='menu'?'menu':'garage';rival.g.visible=false}}
const gfxTxt=()=>'GRAPHICS: '+(stad.high?'HIGH':'LOW');
const sndTxt=()=>'SOUND: '+(sndOn?'ON':'OFF');
function renderPick(){
 const c=G.chassis,d=CHS[c],bars=n=>'■'.repeat(n)+'<span style="opacity:.25">'+'■'.repeat(5-n)+'</span>';
 $('pickSheet').innerHTML=`<div class="row">${CHK.map(k=>`<button class="${c===k?'sel':''}" data-act="pickC" data-c="${k}" style="font-size:8px;padding:8px 2px;line-height:1.5">${CHS[k].n}</button>`).join('')}</div>
 <div style="margin:6px 0 4px"><b style="color:var(--accent)">${d.tag}</b> <span class="muted sm2">${d.d}</span><br><span class="sm2">ARMOUR ${bars(d.bar[0])} · SPEED ${bars(d.bar[1])} · DODGE ${bars(d.bar[2])}</span></div>
 <div class="row">${PAINTS.map((p,i)=>`<button data-act="pickP" data-p="${i}" class="${(G.paint||0)===i?'sel':''}" style="flex:1;min-height:30px;background:#${p[1].toString(16).padStart(6,'0')};border-bottom:5px solid #${p[2].toString(16).padStart(6,'0')}" aria-label="${p[0]}"></button>`).join('')}</div>
 <div class="row" style="margin-top:6px"><button data-act="menu">BACK</button><button class="pri" data-act="begin" style="flex:2">START RUN</button></div>`;
 applyMyLoadout();show('pick')}
function menu(){
 const sv=load();
 $('menuSheet').innerHTML=`<div class="muted" style="margin-bottom:8px">10 fights, then a final boss. Prizes land as cash on your mech. Bank cash in the vault (4% a fight) or invest it. Highest score wins.</div>
 ${sv?`<button class="pri" data-act="cont" style="width:100%;margin-bottom:6px">CONTINUE RUN · DAY ${sv.day}/${DAYS}</button>`:''}
 <button class="${sv?'':'pri'}" data-act="new" style="width:100%;margin-bottom:6px">NEW RUN</button>
 <button data-act="testBoss" style="width:100%;margin-bottom:6px;border-color:var(--red);color:var(--red)">BOSS TEST</button>
 <div class="row"><button data-act="pix" id="pixB">PIXEL: ${pixTxt()}</button><button data-act="snd">${sndTxt()}</button></div><div class="row" style="margin-top:6px"><button data-act="how">HOW TO PLAY</button><button data-act="tune">TUNING</button></div>`;
 show('menu');applyMyLoadout()}
let tab='m';
const sstat=(t,l)=>{if(isW(t)){const w=WS[t];return t==='arc'?`${w.dps[l-1]} dmg/s`:`${w.dmg[l-1]} dmg · ${(1/w.int[l-1]).toFixed(1)}/s`}return t==='armour'?`+${20*l} health`:t==='mobility'?`+${12*l}% speed`:`pays ${fmt(COST.earner.slice(0,l).reduce((a,b)=>a+b,0)*EARN_YIELD)}/fight`};
function statRows(t,l){
 if(t==='arc')return[['DAMAGE / SEC',WS.arc.dps[l-1]],['OVERHEAT AFTER',WS.arc.heat[l-1]+'s'],['BEAM WIDTH',['thin','wide','huge'][l-1]]];
 if(isW(t)){const w=WS[t];return[['DAMAGE / SHOT',w.dmg[l-1]],['SHOTS / SEC',(1/w.int[l-1]).toFixed(1)],['DAMAGE / SEC',(w.dmg[l-1]/w.int[l-1]).toFixed(1)]]}
 if(t==='armour')return[['EXTRA HEALTH','+'+20*l]];
 if(t==='mobility')return[['SLIDE SPEED','+'+12*l+'%'],['DODGE WINDOW','+'+12*l+'%']];
 return[['PAYS / FIGHT',fmt(COST.earner.slice(0,l).reduce((a,b)=>a+b,0)*EARN_YIELD)],['LOSES VALUE','6% a fight']]}
function renderBase(){
 applyMyLoadout();
 $('baseTop').innerHTML=`<div class="row"><div class="stat">DAY <b>${G.day>DAYS?'FINAL BOSS':G.day+'/'+DAYS}</b><br>${G.code}</div><div class="stat" style="text-align:right">CASH <b style="color:var(--accent)">${fmt(G.cash)}</b> · VAULT <b style="color:var(--green)">${fmt(G.vault)}</b><br>MECH <b>${fmt(mechVal())}</b></div></div>`;
 let body='';
 if(tab==='m'){
  body=G.slots.map((s,i)=>s?`<button class="slotr" data-act="slot" data-i="${i}"><span><b>${NAME[s.type]}</b><br><span class="muted sm2">${sstat(s.type,s.lvl)}</span></span><span class="lvl">${'■'.repeat(s.lvl)}${'□'.repeat(3-s.lvl)}</span></button>`:`<button class="slotr muted" data-act="slot" data-i="${i}"><span>EMPTY SLOT ${i+1}</span><span class="lvl">+ ADD</span></button>`).join('')+`<div class="stat" style="margin-top:6px">HEALTH <b>${Math.round(startHP())}/${maxHP()}</b> · EJECTS <b>${G.ejects}</b></div>`}
 else if(tab==='b'){
  const e=p=>`<span style="color:var(--green)">+${fmt(G.cash*p*INTEREST)}/fight</span>`,fe=p=>`<span style="color:var(--muted)">no fee</span>`;
  body=`<div class="two"><div class="mini"><div class="muted sm2">CASH (at risk)</div><b style="color:var(--accent)">${fmt(G.cash)}</b><div class="muted sm2">earns 0</div></div><div class="mini"><div class="muted sm2">VAULT (safe)</div><b style="color:var(--green)">${fmt(G.vault)}</b><div class="sm2" style="color:var(--green)">+${fmt(G.vault*INTEREST)} next fight</div></div></div>
  ${G.cash>=1?`<div class="stat" style="margin:8px 0 4px">BANK CASH</div><div class="row"><button data-act="deposit" data-p=".25">25%<br><span class="sm2">${e(.25)}</span></button><button data-act="deposit" data-p=".5">HALF<br><span class="sm2">${e(.5)}</span></button><button class="pri" data-act="deposit" data-p="1">ALL<br><span class="sm2">${e(1)}</span></button></div>`:'<div class="muted" style="margin:8px 0">No cash to bank. Win a fight to earn some.</div>'}
  ${G.vault>=1?`<div class="stat" style="margin:8px 0 4px">TAKE OUT (FREE)</div><div class="row"><button data-act="withdraw" data-p=".25">25%<br><span class="sm2">${fe(.25)}</span></button><button data-act="withdraw" data-p=".5">HALF<br><span class="sm2">${fe(.5)}</span></button><button data-act="withdraw" data-p="1">ALL<br><span class="sm2">${fe(1)}</span></button></div>`:''}`}
 else{
  body=G.bill>0?`<div class="two"><div class="mini"><div class="muted sm2">HEALTH</div><b>${Math.round(startHP())}/${maxHP()}</b></div><div class="mini"><div class="muted sm2">REPAIR BILL</div><b style="color:var(--red)">${fmt(G.bill)}</b></div></div><button class="pri" data-act="repair" style="width:100%;margin-top:8px" ${funds()<1?'disabled':''}>REPAIR ${funds()>=G.bill?'ALL':'PART'} · ${fmt(Math.min(G.bill,funds()))} CR</button><div class="muted" style="margin-top:8px">Or skip it and carry the damage into the next fight. Unrepaired damage also lowers your mech value.</div>`:`<div class="two"><div class="mini"><div class="muted sm2">HEALTH</div><b>${Math.round(startHP())}/${maxHP()}</b></div><div class="mini"><div class="muted sm2">REPAIR BILL</div><b>0</b></div></div><div class="muted" style="margin-top:8px">All clear. Damage you take in a fight adds to the repair bill.</div>`}
 $('baseSheet').innerHTML=`<div class="tabs"><button data-act="tab" data-t="m" class="${tab==='m'?'on':''}">MECH</button><button data-act="tab" data-t="b" class="${tab==='b'?'on':''}">BANK${G.cash>=1?' •':''}</button><button data-act="tab" data-t="r" class="${tab==='r'?'on':''}">REPAIR${G.bill>0?' •':''}</button></div><div class="tbody">${body}</div>${G.day>DAYS?`<button class="pri" data-act="boss" style="width:100%;margin-top:8px;min-height:50px;font-size:12px">FACE THE BOSS ▶ (${G.bossTries===undefined?3:G.bossTries} TRIES)</button><button class="sm" data-act="skipBoss" style="width:100%;margin-top:6px">SKIP BOSS · SCORE CARD</button>`:`<button class="pri" data-act="pre" style="width:100%;margin-top:8px;min-height:50px;font-size:12px">FIGHT ▶</button>`}<div class="row" style="margin-top:6px"><button class="sm" data-act="snd">${sndTxt()}</button><button class="sm" data-act="how">HOW TO PLAY</button><button class="sm" data-act="menu">MENU</button></div>`;
 show('base')}
function renderPre(){
 const opps=['easy','std','hard','deadly'].map(t=>opponent(t,G.day));
 $('preTop').innerHTML=`<div class="row"><div class="stat">DAY <b>${G.day}/${DAYS}</b> · <span style="color:var(--cyan)">${ARN[arenaFor(G.day)]}</span></div><div class="stat" style="text-align:right">YOUR HEALTH <b>${Math.round(startHP())}/${maxHP()}</b></div></div>`;
 $('preSheet').innerHTML=`<h2>PICK A RIVAL</h2>${opps.map(o=>`<button class="card ${sel===o.type?'sel':''}" data-act="opp" data-t="${o.type}"><span style="color:var(--accent)">${o.name}</span> · THREAT <span style="color:${{LOW:'var(--green)',MEDIUM:'var(--accent)',HIGH:'var(--orange)',DEADLY:'var(--red)'}[o.threat]}">${o.threat}</span><br>PRIZE <b>${fmt(o.prize)}</b> · RIVAL HP <b>${Math.round(o.hp)}</b><br><span class="muted ps" style="font-size:9px">Up to +50% for perfect dodges</span></button>`).join('')}
 <div class="row"><button data-act="base">BACK</button><button class="pri" data-act="fight" style="flex:2">FIGHT!</button></div>`;
 show('pre');pre.o=opps}
const pre={o:[]};
function pixTxt(){return pixI?pixLevels[pixI]+'×':'OFF'}
function endCard(){
 const mv=mechVal(),score=G.vault+G.cash+mv,acc=G.shots?Math.round(G.hits/G.shots*100):0;
 const w=weapons().reduce((a,s)=>a+s.lvl,0),a=lv('armour'),share=score?(G.vault)/score:1;
 const badge0=G.destroyed?'THE HIGH ROLLER':share>=.7?'THE BANKER':a>w+1?'THE TANK':w>a+3?'GLASS CANNON':'THE ALL-ROUNDER';
 const badge=(G.champ?'🏆 CHAMPION · ':'')+badge0;
 $('endSheet').innerHTML=`<h1 style="text-align:center">SCORE CARD</h1><div class="stat" style="text-align:center">${G.code} · BRUISER</div>
 <div class="ps" style="font-size:22px;text-align:center;color:var(--accent);margin:10px 0;text-shadow:3px 3px 0 #000">${fmt(score)}</div>
 <div class="stat" style="text-align:center;color:var(--green)">${badge}</div><div class="hr"></div>
 <table class="big"><tr><td class="muted">Vault</td><td>${fmt(G.vault)}</td></tr><tr><td class="muted">Cash on mech</td><td>${fmt(G.cash)}</td></tr><tr><td class="muted">Mech value</td><td>${fmt(mv)}</td></tr><tr><td class="muted">Fight winnings</td><td>${fmt(G.winnings)}</td></tr>${G.champ?`<tr><td class="muted">Boss bonus</td><td>${fmt(G.bossBonus)}</td></tr>`:''}<tr><td class="muted">Style bonus</td><td>${fmt(G.bonus)}</td></tr><tr><td class="muted">Interest earned</td><td>${fmt(G.interest)}</td></tr><tr><td class="muted">Earner income</td><td>${fmt(G.earned)}</td></tr><tr><td class="muted">Wins</td><td>${G.wins}/${G.fights}</td></tr><tr><td class="muted">Perfect dodges</td><td>${G.perf}</td></tr><tr><td class="muted">ACCURACY</td><td style="color:var(--cyan)">${acc}%</td></tr><tr><td class="muted">Times destroyed</td><td>${G.destroyed}</td></tr><tr><td class="muted">Ejects used</td><td>${3-G.ejects}</td></tr></table>
 <div class="muted" style="text-align:center;margin:6px 0">Screenshot this and compare in the group chat.</div>
 <div class="row"><button data-act="again">SAME CODE</button><button class="pri" data-act="new">NEW CODE</button></div><button data-act="menu" style="width:100%;margin-top:6px">MENU</button>`;
 show('end');sfx('win')}
function modal(html){$('modalSheet').innerHTML=html;$('modal').classList.add('on')}
const closeModal=()=>$('modal').classList.remove('on');
function slotModal(i){
 const s=G.slots[i];
 if(!s){modal(`<h2>SLOT ${i+1}: PICK A PART</h2>${Object.keys(COST).map(t=>`<button class="card" data-act="buy" data-i="${i}" data-t="${t}" ${funds()<COST[t][0]?'disabled':''}><b style="color:var(--accent)">${NAME[t]}</b> · ${fmt(COST[t][0])} CR<br><span class="muted">${DESC[t]}</span><br><span class="muted sm2">Level 1: ${sstat(t,1)}</span></button>`).join('')}<button data-act="close" style="width:100%">CANCEL</button>`)}
 else{const nx=s.lvl<3,c=nx?COST[s.type][s.lvl]:0,a=statRows(s.type,s.lvl),b=nx?statRows(s.type,s.lvl+1):null;
  modal(`<h2>${NAME[s.type]}</h2><div class="muted">${DESC[s.type]}</div><div class="hr"></div><table class="big"><tr><td class="muted">LEVEL</td><td>${s.lvl}</td>${nx?`<td style="color:var(--green)">→ ${s.lvl+1}</td>`:'<td>MAX</td>'}</tr>${a.map((r,k)=>`<tr><td class="muted">${r[0]}</td><td>${r[1]}</td>${b?`<td style="color:var(--green)">→ ${b[k][1]}</td>`:'<td></td>'}</tr>`).join('')}</table>${nx?`<button class="pri card" data-act="up" data-i="${i}" ${funds()<c?'disabled':''}>UPGRADE TO LEVEL ${s.lvl+1} · ${fmt(c)} CR</button>`:''}<button class="card" data-act="sell" data-i="${i}">SELL FOR ${fmt(s.val*SELL)} CASH</button><button data-act="close" style="width:100%">CLOSE</button>`)}}
/* first-time guide */
const HOW=[['1 · AIM AND SLIDE','Drag anywhere to slide left and right. Your guns fire on their own and all aim at the <b style="color:var(--cyan)">crosshair</b>. Line it up with the rival\'s torso (it turns green). Torso and cockpit hit hard. Legs and arms hit weak.'],
 ['2 · DODGE','Red rings, walls and lasers hurt. Slide clear before they land. Green gaps are safe. Dodge at the last moment for a <b style="color:var(--green)">PERFECT</b>: up to +50% prize.'],
 ['3 · MONEY','Prizes land as <b style="color:var(--accent)">CASH</b> on your mech. If you are destroyed the cash and your upgrades are lost. Bank cash in the <b style="color:var(--green)">VAULT</b>: safe, and it earns 4% every fight.'],
 ['4 · YOUR MECH','Four slots for weapons, armour, mobility or earners. Damage adds to a repair bill: pay it, or carry it into the next fight. Hold EJECT to escape (3 per run). Highest score after 10 fights wins.']];
let howI=0;
function showHow(){howI=0;drawHow();$('how').classList.add('on')}
function drawHow(){const h=HOW[howI];$('howSheet').innerHTML=`<h2>HOW TO PLAY</h2><h1 style="margin:6px 0">${h[0]}</h1><div class="big" style="min-height:130px">${h[1]}</div><div class="step">${HOW.map((_,i)=>`<i class="${i<=howI?'on':''}"></i>`).join('')}</div><div class="row"><button data-act="howEnd">${howI?'CLOSE':'SKIP'}</button><button class="pri" data-act="howNext" style="flex:2">${howI===HOW.length-1?'GOT IT':'NEXT ▶'}</button></div>`}
function tuneModal(){
 $('tuneSheet').innerHTML=`<h2>TUNING</h2><div class="muted">Change the fight dynamics. These affect scores, so use the same settings when comparing.</div>${Object.keys(TUNE_DEF).map(k=>`<div style="margin-top:8px"><div class="stat">${TUNE_LABEL[k]} <b id="tv_${k}">×${tune[k].toFixed(2)}</b></div><input type="range" min=".5" max="2" step=".05" value="${tune[k]}" data-k="${k}"></div>`).join('')}<button data-act="testBoss" style="width:100%;margin-top:10px;border-color:var(--red)">TEST: JUMP TO BOSS (your saved run is untouched)</button><div class="row" style="margin-top:12px"><button data-act="tuneReset">RESET</button><button class="pri" data-act="tuneClose">DONE</button></div>`;
 $('tune').classList.add('on')}
document.addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.k;if(k){tune[k]=+e.target.value;$('tv_'+k).textContent='×'+tune[k].toFixed(2);store.set('sc_tune',JSON.stringify(tune))}});
/* ---------- actions ---------- */
const A={
 peek(){const on=document.body.classList.toggle('peeking');document.querySelectorAll('.peekb').forEach(b=>b.textContent=on?'SHOW MENU':'VIEW MECH')},
 new(){newRun(newCode());sel='std';tab='m';renderPick()},
 pickC(el){G.chassis=el.dataset.c;renderPick()},pickP(el){G.paint=+el.dataset.p;renderPick()},
 begin(){G.hpLoss=0;renderBase();if(!store.get('sc_seen'))showHow()},
 cont(){G=load();renderBase()},
 again(){newRun(G.code);tab='m';renderPick()},
 menu(){menu()},
 pix(){pixI=(pixI+1)%pixLevels.length;document.body.classList.toggle('pix',pixI>0);resize();const b=$('pixB');if(b)b.textContent='PIXEL: '+pixTxt()},
 tab(el){tab=el.dataset.t;renderBase()},
 how(){showHow()},howNext(){if(howI<HOW.length-1){howI++;drawHow()}else A.howEnd()},howEnd(){$('how').classList.remove('on');store.set('sc_seen','1')},
 gfx(){stad.high=!stad.high;store.set('sc_gfx',stad.high?'h':'l');resize();const b=$('gfxB');if(b)b.textContent=gfxTxt()},
 snd(){sndOn=!sndOn;if(MG)MG.gain.value=sndOn?.8:0;document.querySelectorAll('[data-act=snd]').forEach(b=>b.textContent=sndTxt());if(sndOn)sfx('click')},
 testBoss(){$('tune').classList.remove('on');const ch=(G&&G.chassis)||'bruiser',pt=(G&&G.paint)||0;newRun('TEST-BOSS');testMode=true;G.chassis=ch;G.paint=pt;G.day=DAYS+1;G.vault=3000;
  const mk=(t,l)=>({type:t,lvl:l,paid:0,val:COST[t].slice(0,l).reduce((a,b)=>a+b,0)});G.slots=[mk('blaster',2),mk('slug',2),mk('rocket',2),mk('armour',2)];sel='std';tab='m';renderBase();popup('TEST MODE: not saved','sm')},
 tune(){tuneModal()},tuneClose(){$('tune').classList.remove('on')},
 tuneReset(){tune=Object.assign({},TUNE_DEF);store.set('sc_tune',JSON.stringify(tune));tuneModal()},
 slot(el){slotModal(+el.dataset.i)},close(){closeModal()},
 buy(el){const i=+el.dataset.i,t=el.dataset.t,c=COST[t][0];if(funds()<c)return;spend(c);G.slots[i]={type:t,lvl:1,paid:c,val:c};sfx('coin');closeModal();renderBase()},
 up(el){const i=+el.dataset.i,s=G.slots[i],c=COST[s.type][s.lvl];if(funds()<c)return;spend(c);s.lvl++;s.paid+=c;s.val+=c;sfx('coin');closeModal();renderBase()},
 sell(el){const i=+el.dataset.i,s=G.slots[i];G.cash+=s.val*SELL;G.slots[i]=null;closeModal();renderBase()},
 withdraw(el){const amt=G.vault*+el.dataset.p,fee=amt*FEE;G.vault-=amt;G.cash+=amt-fee;sfx('coin');renderBase();popup('TOOK OUT '+fmt(amt)+' (no fee)','sm')},
 deposit(el){const amt=G.cash*+el.dataset.p;G.cash-=amt;G.vault+=amt;if(G.cash<1){G.vault+=G.cash;G.cash=0}sfx('coin');renderBase();popup('BANKED '+fmt(amt),'sm')},
 repair(){const amt=Math.min(G.bill,funds()),f=amt/G.bill;spend(amt);G.bill-=amt;G.hpLoss*=1-f;if(G.bill<.5){G.bill=0;G.hpLoss=0}healWounds(G.bill<.5?0:1-f);sfx('coin');renderBase()},
 boss(){startFight(bossOpp())},skipBoss(){G.done=true;if(!testMode)store.del('sc_save');endCard()},
 pre(){renderPre()},base(){renderBase()},
 opp(el){sel=el.dataset.t;renderPre()},
 fight(){startFight(pre.o.find(o=>o.type===sel))},
 afterRes(){if(G.done)endCard();else renderBase()},
 noop(){}
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el||el.disabled)return;const f=A[el.dataset.act];if(f){if(!['buy','up','deposit','withdraw','repair','snd'].includes(el.dataset.act))sfx('click');f(el)}});
let ejHeld=false;const ejB=$('eject');
ejB.addEventListener('pointerdown',e=>{e.preventDefault();ejHeld=true});
['pointerup','pointercancel','pointerleave'].forEach(n=>ejB.addEventListener(n,()=>ejHeld=false));
ejB.addEventListener('contextmenu',e=>e.preventDefault());
/* ---------- camera + input ---------- */
let yaw=.6,pitch=.12,dist=48,gdist=50,slide=0,slideT=0;
const pts=new Map();
R.domElement.addEventListener('pointerdown',e=>{pts.set(e.pointerId,{x:e.clientX,y:e.clientY});R.domElement.setPointerCapture(e.pointerId)});
R.domElement.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p.x;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(mode==='fight'){if(F&&F.phase==='go')slideT=Math.max(-9,Math.min(9,slideT-dx*.045*CHA().slide*(1+.12*lv('mobility'))))}else{yaw-=dx*.008}});
const up=e=>pts.delete(e.pointerId);R.domElement.addEventListener('pointerup',up);R.domElement.addEventListener('pointercancel',up);
const pixLevels=[1,3,5];let pixI=0;
function resize(){const w=host.clientWidth,h=host.clientHeight,px=pixLevels[pixI];
 if(px>1){R.setPixelRatio(1);R.setSize(Math.ceil(w/px),Math.ceil(h/px),false)}else{R.setPixelRatio(Math.min(devicePixelRatio,stad.high?2:1.25));R.setSize(w,h,false)}
 cam.aspect=w/h;cam.updateProjectionMatrix()}
new ResizeObserver(resize).observe(host);resize();
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let last=performance.now(),clockT=0;
function frame(now){
 const dt=Math.min((now-last)/1000,.05);last=now;clockT+=dt;step(dt,clockT);R.render(S,cam);requestAnimationFrame(frame)}
const LG={me:{ph:0,amp:0,sg:1},r:{ph:0,amp:0,sg:1}};
function liveBody(m,dt,t,vx,tw,sgn){
 const L=m.lv,f=m.fl,k=Math.min(1,dt*7),b=m.parts.body;
 L.lean+=(Math.max(-.14,Math.min(.14,-vx*.012*sgn))-L.lean)*k;L.twist+=(Math.max(-.4,Math.min(.4,tw))-L.twist)*k;L.head+=(Math.max(-.6,Math.min(.6,tw*1.6))-L.head)*k;
 f.hit*=Math.max(0,1-dt*5);f.stag=Math.max(0,f.stag-dt*.8);
 const wob=Math.sin(t*15)*f.stag*.1,br=reduce?0:Math.sin(t*2.4)*.006;
 b.rotation.set(-f.hit*.1-(m.aimA||0)*.08+Math.sin(t*35)*f.hit*.01,L.twist+(Math.sin(t*11)*f.stag*.05),L.lean+wob);
 b.position.y-=f.stag*.5*(.6+.4*Math.abs(Math.sin(t*9)));b.scale.y=(b.scale.y===undefined?1:b.scale.y)*0+1+br;
 const hd=m===me?m.parts.head:m.hpv;if(hd){hd.rotation.y=L.head-L.twist*.6;hd.rotation.x=f.hit*.18+Math.sin(t*1.3)*.02}}
function legsAnim(m,speed,dt,key){const st=LG[key];st.ph+=dt*(5+speed*.9);st.amp+=(Math.min(m===me?.5:.85,speed*(m===me?.05:.15))-st.amp)*Math.min(1,dt*10);const sn=Math.sin(st.ph);
 m.parts.legs[0].rotation.x=sn*st.amp;m.parts.legs[1].rotation.x=-sn*st.amp;m.parts.body.position.y+=Math.abs(sn)*.35*st.amp/.5;
 const sg=sn>=0?1:-1;if(sg!==st.sg){st.sg=sg;if(st.amp>.2){sfx(m===me?'step':'stepr',Math.max(-.6,Math.min(.6,-m.g.position.x/14)));shake=Math.max(shake,m===me?.06*CHA().sc[0]:.03);for(const dx of[-1.6,1.6]){V.set(m.g.position.x+dx,.4,m.g.position.z+(m===rival?0:0));puff(V,dustM,.9,1.6)}}}}
function step(dt,t){
 const fighting=mode==='fight';
 if(curArena===0)stad.update(t,dt);else{stad.decay(dt);const A=ARENAS[curArena-1];if(A.upd&&!A.err&&!reduce)try{A.upd(t,dt)}catch(e){console.error(e);A.upd=null}}
 for(let i=debris.length-1;i>=0;i--){const d=debris[i];d.life-=dt;d.v.y-=30*dt;d.o.position.addScaledVector(d.v,dt);d.o.rotation.x+=d.w.x*dt;d.o.rotation.y+=d.w.y*dt;d.o.rotation.z+=d.w.z*dt;if(d.o.position.y<.8){d.o.position.y=.8;d.v.y*=-.3;d.v.x*=.6;d.v.z*=.6;d.w.multiplyScalar(.6)}if(d.life<.4)d.o.scale.multiplyScalar(.9);if(d.life<=0){S.remove(d.o);debris.splice(i,1)}}
 for(let i=smoke.length-1;i>=0;i--){const p=smoke[i];p.life-=dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(p.sc*(1+(1-p.life/.9)*2.2));if(p.life<=0){S.remove(p.m);smoke.splice(i,1)}}
 me.parts.body.position.y=reduce?0:Math.sin(t*2)*.08;rival.parts.body.position.y=reduce?0:Math.sin(t*2+1)*.08;
 const pulse=1.6+Math.sin(t*4)*.8;(me.parts.coils||[]).forEach(c=>c.material.emissiveIntensity=pulse);
 me.parts.tip.visible=Math.sin(t*3)>0;rival.A.forEach(f=>f(t));
 lava.intensity=2+Math.sin(t*1.7)*.5;
 for(let i=0;i<SP;i++){let y=spP[i*3+1]+spV[i];if(y>30)y=0;spP[i*3+1]=y}spG.attributes.position.needsUpdate=true;
 if(fighting&&F){
  animArms(dt,t);updateFight(dt);
  const lead=F.phase==='go'||F.phase==='ready';
  const spd_=F.opp.spd||1,bx_=Math.sin(F.t*.7*spd_)*6+Math.sin(F.t*1.9*spd_)*1.5;rival.g.position.x=F.lunge?bx_+(F.lunge.x-bx_)*(F.lunge.w||0):bx_;
  if(F.phase==='end'){F.endT+=dt;if(F.kind==='win'){rival.g.rotation.z=Math.min(.6,F.endT*.5);rival.g.position.y=-Math.min(3,F.endT*2)}else if(F.kind==='destroyed'){me.g.rotation.x=Math.min(.5,F.endT*.4)}}
  bndGlow[0].opacity=.25+Math.max(0,(-slide-6)/3)*.55;bndGlow[1].opacity=.25+Math.max(0,(slide-6)/3)*.55;
  const sm=.12+.015*lv('mobility');slide+=(slideT-slide)*sm;const vel=slideT-slide;
  const back=gdist*(cam.aspect<.8?1:.7);
  me.g.position.set(slide,0,-back*.25);playerMark.position.set(slide,.1,-back*.25);legsAnim(me,Math.abs(slide-(step.ps===undefined?slide:step.ps))/Math.max(dt,.001),dt,'me');step.ps=slide;legsAnim(rival,Math.abs(rival.g.position.x-(step.pr===undefined?rival.g.position.x:step.pr))/Math.max(dt,.001),dt,'r');step.pr=rival.g.position.x;xh.position.set(slide,8,rival.g.position.z-2.2);xh.scale.setScalar(2.4);xhM.color.setHex(Math.abs(slide-rival.g.position.x)<2.9?0x8DFF9E:0x7FF5FF);me.g.rotation.z=-vel*.03;me.g.rotation.y=0;
  cam.position.set(slide*.5+(Math.random()-.5)*shake,10+back*.33+(Math.random()-.5)*shake,-back);cam.up.set(Math.sin(-vel*.02),1,0);cam.lookAt(slide*.25,4,26);cam.fov=58;if(F.phase==='intro')introCam(F.it);
 } else {
  me.g.position.set(0,0,0);me.g.rotation.set(0,0,0);legsAnim(me,0,dt,'me');step.ps=undefined;
  if(mode!=='fight')yaw+=reduce?0:.004;
  const tall=cam.aspect<.8,d=(tall?dist:dist*.75)*(1+(CHA().sc[0]-1)*.9),ly=mode==='menu'?3:(mode==='garage'?(document.body.classList.contains('peeking')?(tall?0:4):(tall?-1.5:4)):4);
  cam.up.set(0,1,0);{const cl=v=>Math.max(-27,Math.min(27,v));cam.position.set(cl(Math.sin(yaw)*Math.cos(pitch)*d),7+Math.sin(pitch)*d,cl(Math.cos(yaw)*Math.cos(pitch)*d))}cam.lookAt(0,ly,0);cam.fov=40;
 }
 cam.updateProjectionMatrix();
 for(let i=hitSparks.length-1;i>=0;i--){const p=hitSparks[i];p.life-=dt;p.v.y-=30*dt;p.m.position.addScaledVector(p.v,dt);if(p.life<=0){S.remove(p.m);hitSparks.splice(i,1)}}
 muzFlash.intensity*=.7;flash*=.85;recoil*=.8;shake*=.8;
 rival.mats.hull.emissive.setHex(0xffffff);rival.mats.hull.emissiveIntensity=flash*.9;
 if(fighting&&F){const rxx=rival.g.position.x;liveBody(me,dt,t,slideT-slide,(rxx-slide)*.02,1);if(!F.lunge||F.lunge.t<0)liveBody(rival,dt,t,(rxx-(step.prx===undefined?rxx:step.prx))/Math.max(dt,.001)*.25,-(slide-rxx)*.025,-1);else{rival.parts.body.rotation.set(-rival.fl.hit*.1,0,0)}step.prx=rxx}
 me.parts.body.position.z=-recoil;rival.parts.body.position.z*=.85}
window.__sc={get playerX(){return slide},get G(){return G},get F(){return F},A,step,startFight,opponent,rival,setRival,setArena,render:()=>R.render(S,cam),bossOpp,showResult,setSlide:v=>{slideT=slide=v}};
stad.high=false;newRun(newCode());menu();requestAnimationFrame(frame);

/* ===== TRIAL: new-look graphics =====
   These files are added after src/js only in the trial build (node tools/build.mjs --trial).
   The fight rules stay exactly as they are; this layer hides the old models and draws new ones on top. */
/* ---------- packs: one small file per mech or arena in a/, loaded only when needed ---------- */
const PACKS={},PWAIT={};
window.SCP=(n,d)=>{PACKS[n]=d;if(PWAIT[n]){PWAIT[n].ok(d);delete PWAIT[n]}};
function need(n){if(PACKS[n])return Promise.resolve(PACKS[n]);if(PWAIT[n])return PWAIT[n].pr;
 const w={};w.pr=new Promise((ok,no)=>{w.ok=ok;w.no=no});PWAIT[n]=w;
 const go=k=>{const s=document.createElement('script');s.src=(/^round/.test(n)?'u/':'../solo/u/')+n+'.js'+(k?'?r='+k:'');s.onload=()=>s.remove();s.onerror=()=>{s.remove();if(k<2)setTimeout(()=>go(k+1),600);else{delete PWAIT[n];w.no(new Error('Could not load '+n))}};document.head.append(s)};go(0);return w.pr}
const lin=h=>new T.Color(h).convertSRGBToLinear();
// paint class -> [colour, roughness, metalness, glow, brightness]
const PAINT0={hull:[0x9FA9BA,.40,.4,0],accent:[0x2DC4E8,.4,.3,0],dark:[0x343948,.55,.6,0],metal:[0x8A92A6,.34,.85,0],hazard:[0xF2B233,.6,.1,0],mark:[0x20242F,.7,0,0],
 glow:[0x7FF5FF,.3,0,1],glow2:[0xFFD060,.3,0,1],red:[0xFF3550,.3,0,1],slugC:[0xFF9A3D,.3,0,1],arcC:[0xB878FF,.3,0,1],black:[0x23242E,.38,.5,0],gold:[0xE0A52A,.3,.8,0],
 hull2:[0x5A6272,.45,.4,0],bone:[0xE6DCC4,.6,0,0],rubber:[0x16171C,.85,0,0],glass:[0x0A141C,.06,.6,0]};
const unb64=s=>{const r=atob(s),u=new Uint8Array(r.length);for(let i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u.buffer};
/* Unpack one joint's mesh. */
function geoOf(pk,m){if(!pk.buf){pk.buf=unb64(pk.bin);pk.bin=null}
 const b=pk.buf,NV=pk.nv,P=new Uint16Array(b,0,NV*3),U=new Uint16Array(b,NV*6,NV*2),I=new Uint16Array(b,NV*10,pk.ni),Q=new Int8Array(b,NV*10+pk.ni*2,NV*3);
 const p=new Float32Array(m.nv*3);for(let i=0;i<p.length;i++){const k=i%3;p[i]=m.lo[k]+P[m.v0*3+i]/65535*(m.hi[k]-m.lo[k])}
 const g=new T.BufferGeometry(),at=(n,a,s,q)=>g.setAttribute(n,new T.BufferAttribute(a,s,q));
 at('position',p,3);at('normal',Q.slice(m.v0*3,(m.v0+m.nv)*3),3,true);at('uv',U.slice(m.v0*2,(m.v0+m.nv)*2),2,true);
 at('color',new Float32Array(m.nv*3),3);at('aP',new Float32Array(m.nv*3),3);g.setIndex(new T.BufferAttribute(I.slice(m.i0,m.i0+m.ni),1));g.userData.ranges=m.r;g.computeBoundingSphere();g.computeBoundingBox();return g}
function paintGeo(g,pal){const c=g.attributes.color,p=g.attributes.aP;
 for(const[cl,s,n]of g.userData.ranges){const d=pal[cl]||PAINT0[cl],q=lin(d[0]).multiplyScalar(d[4]||1);for(let i=s;i<s+n;i++){c.setXYZ(i,q.r,q.g,q.b);p.setXYZ(i,d[1],d[2],d[3])}}
 c.needsUpdate=p.needsUpdate=true}
/* One material per mech. Two textures: masks (R shade, G bare metal, B dirt) and fine relief. Colour comes from the paint class. */
const ENV={value:null},MATSALL=new Set();
function mechMat(maskUrl,reliefUrl){
 const tex=u=>{const im=new Image(),tx=new T.Texture(im);tx.flipY=false;tx.anisotropy=4;im.onload=()=>{tx.needsUpdate=true};im.src=u;return tx};
 const m=new T.MeshStandardMaterial({vertexColors:true,envMapIntensity:1,map:tex(maskUrl),normalMap:tex(reliefUrl)});m.normalScale.set(1,-1);m.envMap=ENV.value;
 const U=m.userData.u={uWear:{value:new T.Vector3(.36,1.4,0)},uSoot:{value:0},uPulse:{value:1.5},uFlash:{value:new T.Color(0,0,0)},uRim:{value:new T.Color(0,0,0)}};
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,U);
  s.vertexShader='attribute vec3 aP;varying vec3 vP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvP=aP;');
  s.fragmentShader='varying vec3 vP;uniform float uSoot,uPulse;uniform vec3 uWear;uniform vec3 uFlash,uRim;\n'+s.fragmentShader
   .replace('#include <map_fragment>','vec3 mk=texture2D(map,vUv).rgb;float lit=step(.5,vP.z);float wear=smoothstep(.05,uWear.x,mk.g)*(1.-lit);float dirt=clamp(mk.b*(uWear.y+uSoot*1.1)+uSoot*.45*(1.-mk.r*.6),0.,1.)*(1.-lit*.8);')
   .replace('#include <color_fragment>','diffuseColor.rgb=mix(mix(vColor,vec3(.50,.51,.53),wear*.85),mix(vec3(.045,.036,.03),vec3(.14,.045,.014),uWear.z),dirt*mix(.66,.9,uWear.z))*mk.r;')
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(mix(mix(vP.x+(mk.b-.3)*.25,.28,wear),.95,dirt*.7),.05,1.);')
   .replace('#include <metalnessmap_fragment>','float metalnessFactor=mix(mix(vP.y,.95,wear),.05,dirt*.7);')
   .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=vColor*lit*uPulse*mix(.40,1.6,min(vColor.r,min(vColor.g,vColor.b))/max(vColor.r,max(vColor.g,vColor.b)))+uFlash*(.35+.65*mk.r);{float f=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);totalEmissiveRadiance+=uRim*f*f*f*mk.r*(.55+.45*normal.y);}')
   .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=mk.r;reflectedLight.indirectSpecular*=mk.r;')};
 MATSALL.add(m);return m}
const dropMat=m=>{MATSALL.delete(m);m.map.dispose();m.normalMap.dispose();m.dispose()};
/* A small hand-made light studio, used for reflections until an arena has loaded. */
function makeEnv(){
 const s=new T.Scene(),box=(c,k,w,h,d,x,y,z)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:new T.Color(c).convertSRGBToLinear().multiplyScalar(k),side:T.DoubleSide}));m.position.set(x,y,z);s.add(m)};
 box(0x2a2230,1,60,40,60,0,8,0);box(0xEAF2FF,9,16,.5,10,0,24,-8);box(0xBFD8FF,5,14,6,.5,4,13,-28);box(0xFFC890,5,10,8,.5,10,12,28);
 box(0xFF3DDC,3,.5,5,18,-28,9,4);box(0x3DF0FF,3,.5,5,18,28,9,4);box(0xFF7A2A,1.6,34,.5,30,0,-10,6);
 const p=new T.PMREMGenerator(R),t=p.fromScene(s,.03).texture;p.dispose();return t}
/* ---------- rig: joints, springs, planted feet ---------- */
class Sp{constructor(k,c){this.x=0;this.v=0;this.k=k;this.c=c}hit(v){this.v+=v}
 to(g,dt){const n=dt>.02?3:dt>.01?2:1,h=dt/n;for(let i=0;i<n;i++){this.v+=((g-this.x)*this.k-this.v*this.c)*h;this.x+=this.v*h}return this.x}}
const _a=new T.Vector3(),_b=new T.Vector3(),_c=new T.Vector3(),_e=new T.Vector3(),_f=new T.Vector3(),_m1=new T.Matrix4(),_m2=new T.Matrix4(),_q1=new T.Quaternion(),_q2=new T.Quaternion(),_q3=new T.Quaternion(),_eu=new T.Euler();
const clamp=(x,a,b)=>x<a?a:x>b?b:x,ease=u=>u*u*(3-2*u);
// Must be a right-handed frame: a mirrored one gives a half-length quaternion, and the legs then miss the feet they are meant to reach.
// `side` is the knee's hinge line, shared by thigh and shin, so nothing flips over when the knee comes up past level.
function limbQ(out,dir,side){_e.copy(dir).normalize();_f.copy(side);_c.crossVectors(_f,_e);_m1.makeBasis(_f,_e,_c);return out.setFromRotationMatrix(_m1)}
/* Loose and powered parts, listed per mech in 19-mechs.js. Each returns a function run every frame. */
const MV={
 // hangs and swings from the body's movement: ears, antennae, tails, cables, fins
 dangle(r,n,amp=1,k=70,c=5,rest=[0,0,0]){const X=new Sp(k,c),Z=new Sp(k,c);n.rotation.set(...rest);return(dt,t,q)=>{X.hit(-r.az*amp*1.2+r.sp.pitch.v*dt*amp*2);Z.hit(r.ax*amp*1.2);n.rotation.set(rest[0]+clamp(X.to(Math.sin(t*1.9+n.id)*.02*q,dt),-1,1),rest[1],rest[2]+clamp(Z.to(Math.sin(t*1.5+n.id)*.025*q,dt),-1,1))}},
 sine(r,n,ax,amp,hz,ph=0,base=0){return(dt,t,q)=>{n.rotation[ax]=base+Math.sin(t*hz+ph)*amp*q}},
 bob(r,n,ax,amp,hz,ph=0){const b=n.position[ax];return(dt,t,q)=>{n.position[ax]=b+Math.sin(t*hz+ph)*amp*q}},
 spin(r,n,ax,slow,fast=slow,k=0){let v=slow;return dt=>{v+=((r.cue[k]>.05||r.cue[1-k]>.4?fast:slow)-v)*Math.min(1,dt*4);n.rotation[ax]+=v*dt}},
 // opens while that weapon is charging
 open(r,n,ax,ang,k=0){let u=0;return dt=>{u+=(Math.min(1,r.cue[k]*1.6)-u)*Math.min(1,dt*9);n.rotation[ax]=ang*u}},
 slide(r,n,ax,d,k=0){const b=n.position[ax];let u=0;return dt=>{u+=(Math.min(1,r.cue[k]*1.5)-u)*Math.min(1,dt*8);n.position[ax]=b+d*u}},
 recoil(r,n,Q,d=.9){const b=n.position.z;return()=>{n.position.z=b-clamp(r.sp['kick'+Q].x,0,1.4)*d}},
 swell(r,n,amp,hz){return(dt,t,q)=>n.scale.setScalar(1+amp*Math.sin(t*hz)*q+r.cue[0]*amp*1.5)}};
class Rig{
 constructor(name,cfg){
  const pk=PACKS[name],o=this.o=Object.assign({crouch:.4,ank:1.05,pace:1,stomp:.03,reach:1.85,stagger:.32,scale:1,lean:1,turn:.95},cfg.rig);this.name=name;this.cfg=cfg;this.root=new T.Group();this.n={};this.rest={};this.pal=Object.assign({},PAINT0,cfg.pal);
  this.mat=mechMat(pk.mask,pk.relief);if(cfg.wear)this.mat.userData.u.uWear.value.set(...cfg.wear);this.geos=[];const list=[];
  for(const d of pk.nodes){let ob;if(d.m){const g=geoOf(pk,d.m);paintGeo(g,this.pal);this.geos.push(g);ob=new T.Mesh(g,this.mat);ob.castShadow=ob.receiveShadow=true}else ob=new T.Object3D();
   ob.name=d.n;ob.position.fromArray(d.t);this.n[d.n]=ob;list.push(ob);(d.p<0?this.root:list[d.p]).add(ob)}
  for(const k in this.n){const q=this.n[k];this.rest[k]={p:q.position.clone(),par:q.parent}}
  if(cfg.rim)this.mat.userData.u.uRim.value.setRGB(...cfg.rim);this.root.scale.setScalar(o.scale);
  // leg lengths, knee direction and rest frames for the knee solver; works for two, four or six legs and for knees that bend backwards
  this.legs=Object.keys(this.n).filter(k=>/^thigh/.test(k)).map(k=>{const S=k.slice(5),th=this.n[k],sh=this.n['shin'+S],ft=this.n['foot'+S],hp=this.n.hips.position,d1=sh.position.clone(),d2=ft.position.clone();
   const R0=d1.clone().add(d2),pole=d1.clone().addScaledVector(R0,-d1.dot(R0)/R0.lengthSq());if(pole.length()<.05)pole.set(0,0,1);pole.normalize();const side=R0.clone().cross(pole).normalize();
   const hx=hp.x+th.position.x+R0.x,hz=hp.z+th.position.z+R0.z,s=hx<0?-1:1;
   return{S,s,th,sh,ft,pole,ox:hx,oz:S.length>1?hz:s*o.stagger,ank:hp.y+th.position.y+R0.y,grp:S.length>1?(/^(FR|BL|ML)$/.test(S)?0:1):s<0?0:1,L1:d1.length(),L2:d2.length(),r1:limbQ(new T.Quaternion(),d1,side).invert(),r2:limbQ(new T.Quaternion(),d2,side).invert(),
    jx:0,jz:0,yw:0,yf:0,w:new T.Vector3(),from:new T.Vector3(),tx:0,tz:0,e:0,age:1,held:0,u:1,dur:.4,swing:false,leap:false,want:0,lift:0,tilt:0,skid:0}});
  this.stance=this.legs.length?Math.abs(this.legs[0].ox):0;
  this.vx=this.vz=this.gx=this.lx=this.brake=this.still=this.gap=this.sink=0;this.run=0;this.fid=0;this.fidT=2;this.sp={lean:new Sp(90,11),hipY:new Sp(70,15),shX:new Sp(46,8.5),shZ:new Sp(46,8.5),rise:new Sp(190,17),swing:new Sp(75,8),pitch:new Sp(120,12),yaw:new Sp(80,12),drop:new Sp(140,13),head:new Sp(60,11),sway:new Sp(60,10),hp:new Sp(160,14),armL:new Sp(170,15),armR:new Sp(170,15),kickL:new Sp(260,20),kickR:new Sp(260,20)};
  this.cue=[0,0];this.ax=this.az=0;this.y=0;this.mv=(cfg.mv||[]).filter(m=>this.n[m[1]]).map(m=>MV[m[0]](this,this.n[m[1]],...m.slice(2)));
  this.broken={};this.dead=0;this.first=true;this.age=0}
 dispose(){S.remove(this.root);this.geos.forEach(g=>g.dispose());dropMat(this.mat);if(this.mir)this.mir.drop()}
 paint(pal){Object.assign(this.pal,pal);this.geos.forEach(g=>paintGeo(g,this.pal))}
 world(n,out){n.updateWorldMatrix(true,false);return out.setFromMatrixPosition(n.matrixWorld)}
 reset(){this.run=0;for(const l of this.legs)l.jx=l.jz=l.want=0;for(const k in this.rest){const q=this.n[k];q.visible=true;q.scale.setScalar(1)}this.broken={};this.dead=0;this.first=true;this.fire=null;for(const k in this.sp){this.sp[k].x=this.sp[k].v=0}this.onReset&&this.onReset(this)}
 hit(p){const d=(Math.random()<.5?-1:1);this.sp.pitch.hit(-1.5*p);this.sp.yaw.hit(d*1.6*p);this.sp.lean.hit(d*.9*p);this.sp.head.hit(-d*2.5*p);this.sp.drop.hit(-3*p)}
 // Shove the body: springs carry it off its feet, and the feet have to step after it. x and z are in world directions.
 shove(x,z){this.sp.shX.hit(x);this.sp.shZ.hit(z)}
 // Standing still, a machine this heavy now and then shifts its weight and re-sets a foot.
 fidget(dt){if((this.fidT-=dt)>0||this.dead||reduce)return;this.fidT=2.6+Math.random()*3;if(this.run>.12||!(this.live||this.idle))return;const l=this.legs[this.fid++%this.legs.length];if(!l||this.legs.length>2)return;
  l.jx=l.s*(Math.random()*.75-.1);l.jz=(Math.random()-.5)*1.1;l.want=1;this.sp.sway.hit(-l.s*1.2)}
 // Feet stay where they are planted until the body has really left them behind, then take one long stride to where the body is going to be.
 // Too fast to walk (a dodge): both feet push off, trail the body through the air and come down one after the other. So the number of steps
 // follows the distance covered and never the speed of the thumb. The slide itself is the game's: nothing here changes it.
 feet(dt,x,z,yaw,hy){
  const c=Math.cos(yaw),s=Math.sin(yaw),ch=Math.cos(hy),sh=Math.sin(hy),sp=Math.hypot(this.vx,this.vz),o=this.o,K=o.scale,two=this.legs.length===2,fast=clamp((sp/K-4)/12,0,1),R_=o.reach*(two?1.45:2.2)*K,walk=(.47-.1*fast)*o.pace*Math.sqrt(K);
  // how far the body will still travel in d seconds, given how hard it is braking now
  const go=(v,d)=>v*(this.brake>.3?(1-Math.exp(-this.brake*d))/this.brake:d);
  this.still=sp<1.5?this.still+dt:0;this.gap+=dt;let airs=0,early=1,worst=null,we=0;
  for(const l of this.legs){
   if(sp>6){l.jx*=1-Math.min(1,dt*9);l.jz*=1-Math.min(1,dt*9)}
   const ax=(l.ox*(1-this.run*.2)+l.jx)*K,az=(l.oz+l.jz)*K,lx=ax*ch+az*sh,lz=az*ch-ax*sh,hx=x+lx*c+lz*s,hz=z-lx*s+lz*c;l.hx=hx;l.hz=hz;l.skid=0;
   if(this.first){l.w.set(hx,this.y,hz);l.swing=l.leap=false;l.u=1;l.yw=hy;l.want=0}
   if(l.swing){
    if(l.leap&&l.u>.55&&sp>22*K&&l.held<.22)l.held+=dt;else l.u+=dt/l.dur;   // stay up until the dodge has nearly run out
    const u=Math.min(1,l.u),k=ease(u),d=l.dur*(1-u)+walk*.62,cl=o.reach*4*K,tx=hx+clamp(go(this.vx,d),-cl,cl),tz=hz+clamp(go(this.vz,d),-cl,cl),f=Math.min(1,dt*14);
    l.tx+=(tx-l.tx)*f;l.tz+=(tz-l.tz)*f;l.w.x=l.from.x+(l.tx-l.from.x)*k;l.w.z=l.from.z+(l.tz-l.from.z)*k;
    if(two){const m=this.legs[l===this.legs[0]?1:0],ux=ch*c-sh*s,uz=-ch*s-sh*c,gap=Math.abs(l.ox)*1.15*K-l.s*((l.w.x-m.w.x)*ux+(l.w.z-m.w.z)*uz);if(gap>0){const q=l.s*gap*ease(Math.min(1,u*2.5));l.w.x+=ux*q;l.w.z+=uz*q}}   // legs never tangle: side-on it shuffles, hips turned it strides past
    const ex=l.w.x-hx,ez=l.w.z-hz,e=Math.hypot(ex,ez);if(e>R_){l.w.x=hx+ex*R_/e;l.w.z=hz+ez*R_/e}
    l.w.y=(u<.45?ease(u/.45):Math.cos((u-.45)/.55*Math.PI/2))*l.lift*K;l.tilt=(u<.45?Math.sin(u/.45*Math.PI)*(.45+fast*.3):-Math.sin((u-.45)/.55*Math.PI)*(.2+fast*.12));l.yw=l.yf+(hy-l.yf)*k;
    if(l.u>=1){l.swing=false;l.w.y=0;l.tilt=0;l.age=0;this.gap=0;this.sp.drop.hit(-(1.8+(l.leap?2.4:fast*1.2))*(two?1:.4));this.sp.lean.hit(l.s*.4*(two?1:.3));this.land(l,l.leap?20:sp);l.leap=false}else{airs++;early=Math.min(early,l.u)}}
   else{l.age+=dt;const dx=hx-l.w.x,dz=hz-l.w.z,d=Math.hypot(dx,dz);l.e=d/K;
    if(d>R_){if(sp>(two?5:14)*K&&!this.dead){this.lift(l,hy,walk*(dx*this.vx+dz*this.vz>0&&l.s*this.vx*c<0?1.3:1),.95,1);airs++;continue}const k=(d-R_)/d;l.w.x+=dx*k;l.w.z+=dz*k;l.skid=1}
    // the leading foot goes first
    if(l.age>.12&&(l.want||l.e>(this.still>.35?.5:o.reach*.62))){const e=l.e+(l.want?1:0)+(two&&l.s*(this.vx*c-this.vz*s)>0?.3:0);if(e>we){we=e;worst=l}}}}
  // normally one foot at a time; at a jog the next one goes just before it would start to drag
  const jog=two&&worst&&worst.e*K>R_*.78&&early>.35;
  if(worst&&!this.dead&&(jog||!airs&&this.gap>.09*(1-fast)*o.pace))for(const l of this.legs)if(l===worst||(!two&&l.grp===worst.grp&&l.e>.2))this.lift(l,hy,walk,(l.want&&sp<2?.75:1.05+fast*.5)*(two?1:.7),0);
  this.first=false}
 lift(l,hy,dur,h,leap){l.swing=true;l.leap=!!leap;l.u=0;l.held=0;l.from.copy(l.w);l.tx=l.hx;l.tz=l.hz;l.yf=l.yw;l.dur=dur;l.lift=h;l.want=0;this.sp.rise.hit(leap?3:1.2)}
 land(l,sp){if(!this.root.visible||!this.live)return;footDown(this,l);FX.dust(l.w.x,.25,l.w.z,3,.8*this.o.scale);shake=Math.max(shake,this.o.stomp*(.6+Math.min(1,sp*.05)))}
 pose(dt,t,x,z,yaw,a){
  this.age+=dt;const S=this.sp,n=this.n,o=this.o;if(this.first){this.px=x;this.pz=z}
  const ivx=(x-this.px)/Math.max(dt,.001),ivz=(z-this.pz)/Math.max(dt,.001);this.px=x;this.pz=z;const k=Math.min(1,dt*14);const pvx=this.vx,pvz=this.vz;this.vx+=(clamp(ivx,-60,60)-this.vx)*k;this.vz+=(clamp(ivz,-60,60)-this.vz)*k;
  const v2=this.vx*this.vx+this.vz*this.vz;if(dt>0)this.brake+=((v2>4?clamp(-(this.vx*(this.vx-pvx)+this.vz*(this.vz-pvz))/dt/v2,0,8):0)-this.brake)*Math.min(1,dt*18);
  this.root.position.set(x,this.y,z);this.root.rotation.y=yaw;this.root.updateMatrixWorld();
  const cy=Math.cos(yaw),sy=Math.sin(yaw),rvx=this.vx*cy-this.vz*sy,rvz=this.vx*sy+this.vz*cy,isTwo=this.legs.length===2;
  // the hips turn to face the way it is going while the chest stays on target
  this.gx+=(rvx-this.gx)*Math.min(1,dt*5);this.lx+=(rvx-this.lx)*Math.min(1,dt*9);const gs=Math.abs(this.gx);   // slow averages, so a twitchy thumb doesn't twitch the whole machine
  this.run+=((isTwo&&!this.dead?clamp((gs-2)/12,0,1):0)-this.run)*Math.min(1,dt*9);const hy=S.hipY.to(clamp(this.gx/9,-1,1)*o.turn*this.run,dt),shx=clamp(S.shX.to(0,dt),-2.4,2.4),shz=clamp(S.shZ.to(0,dt),-2.4,2.4);this.fidget(dt);
  this.feet(dt,x+shx*o.scale,z+shz*o.scale,yaw,hy);const bx=shx*cy-shz*sy,bz=shx*sy+shz*cy;
  const lvx=this.lx*o.lean,lvz=(this.vx*sy+this.vz*cy)*o.lean,q=reduce?0:1;
  this.ax=clamp(((this.vx-pvx)*cy-(this.vz-pvz)*sy),-9,9);this.az=clamp(((this.vx-pvx)*sy+(this.vz-pvz)*cy),-9,9);const two=this.legs.length===2,hov=!this.legs.length;
  // whole-body weight: lean into the slide, sink when the feet spread, shift onto the planted foot
  const swingL=!two?0:this.legs[1].swing?-1:this.legs[0].swing?1:0,sway=S.sway.to(swingL*(.42-.12*this.run),dt);
  const spread=two?Math.abs(this.legs[0].w.x-this.legs[1].w.x)/2/o.scale-this.stance:0,busy=Math.min(1,Math.abs(lvx)*.05);
  const drop=S.drop.to(-(o.crouch+(two&&this.live?.4:0)+Math.max(0,spread)*.28+busy*.25+(a.drop||0))+(hov?Math.sin(t*2)*.35+Math.sin(t*3.3)*.12:Math.sin(t*2.1)*.07)*q,dt)+S.rise.to(0,dt);
  const lean=S.lean.to(clamp(-lvx*.0125-this.ax*.014,-.42,.42)-bx*.05,dt),pitch=S.pitch.to((a.pitch||0)+clamp(lvz*.012,-.2,.3)+bz*.07+this.run*.09,dt),tw=S.yaw.to((a.yaw||0)+clamp(lvx*.008,-.22,.22),dt);
  const H=n.hips;H.position.set(this.rest.hips.p.x+sway+lean*-1.2+bx,this.rest.hips.p.y+drop,this.rest.hips.p.z+(a.fwd||0)+bz);
  // hips roll towards the lifted leg; everything above is set from the ground up so the turn below never swings the guns off target
  H.quaternion.setFromEuler(_eu.set(pitch*.3,0,lean*.45+(two?swingL*.1:0))).multiply(_q1.setFromAxisAngle(_b.set(0,1,0),tw*.35+hy));
  // sink to stay within reach of the feet on the ground, quickly but never in one jump
  let over=0;for(const l of this.legs){if(l.swing)continue;const f=_a.copy(l.w);f.y+=this.y;this.root.worldToLocal(f);_b.copy(l.th.position).applyQuaternion(H.quaternion);const hx=H.position.x+_b.x,d=Math.hypot(f.x-hx,f.z-H.position.z-_b.z),mx=Math.sqrt(Math.max(4,(l.L1+l.L2)**2*.985-d*d));const top=f.y+l.ank+mx-_b.y;over=Math.max(over,H.position.y-top)}
  this.sink+=(over-this.sink)*Math.min(1,dt*(over>this.sink?22:7));H.position.y-=this.sink;
  H.updateMatrix();
  for(const l of this.legs){if(!l.th.visible)continue;if(this.y>.3){l.w.y=0;l.w.x=l.hx;l.w.z=l.hz}
   const A=_a.copy(l.w);A.y+=this.y;this.root.worldToLocal(A);A.y+=l.ank;_m2.copy(H.matrix).invert();A.applyMatrix4(_m2).sub(l.th.position);
   const D=clamp(A.length(),Math.abs(l.L1-l.L2)+.1,(l.L1+l.L2)*.999);A.setLength(D);_b.copy(A).normalize();
   const ca=clamp((l.L1*l.L1+D*D-l.L2*l.L2)/(2*l.L1*D),-1,1),al=l.L1*ca,h=l.L1*Math.sqrt(1-ca*ca);
   const pole=_v1.copy(l.pole);pole.addScaledVector(_b,-pole.dot(_b)).normalize();
   const K=_v2.copy(_b).multiplyScalar(al).addScaledVector(pole,h),side=_v3.crossVectors(_b,pole).normalize();
   limbQ(_q1,K,side).multiply(l.r1);l.th.quaternion.copy(_q1);
   limbQ(_q2,_v4.copy(A).sub(K),side).multiply(l.r2);l.sh.quaternion.copy(_q1).invert().multiply(_q2);
   // keep the sole flat to the floor
   _q3.copy(H.quaternion).multiply(_q2).invert();l.ft.quaternion.copy(_q3).multiply(_q1.setFromEuler(_eu.set(l.tilt,l.yw,0,'YXZ')))}
  _eu.order='XYZ';n.torso.quaternion.copy(H.quaternion).invert().multiply(_q1.setFromEuler(_eu.set(pitch*1.1+Math.sin(t*2.1+.6)*.012*q,tw*1.1+S.swing.x*.1,lean*1.2-sway*.14)));
  n.torso.position.y=this.rest.torso.p.y+Math.sin(t*2.1)*.03*q;
  if(n.head&&n.head.visible){n.head.rotation.set(-pitch*.5+S.hp.to(0,dt),S.head.to((a.look||0)-tw,dt),-lean*.7)}
  // shoulder plates lag a touch behind the body
  for(const[Q,s]of[['R',-1],['L',1]]){const p=n['pauld'+Q];if(p)p.rotation.set(-S['kick'+Q].x*.05,0,lean*-.18+s*Math.max(0,-drop-o.crouch)*.07)}
  this.arms(dt,t,a);for(const f of this.mv)f(dt,t,q)}
 arms(dt,t,a){const n=this.n,S=this.sp,q=reduce?0:1,sg=S.swing.to(0,dt),L=this.legs,pump=L.length===2?this.run*((L[0].swing?Math.sin(Math.PI*Math.min(1,L[0].u)):0)-(L[1].swing?Math.sin(Math.PI*Math.min(1,L[1].u)):0)):0;S.swing.hit(-this.ax*.22);
  for(const[Q,s]of[['R',-1],['L',1]]){const r=S['arm'+Q].to(a['arm'+Q]||0,dt),kk=S['kick'+Q].to(0,dt),u=n['armU'+Q],f=n['armF'+Q];if(!u)continue;
   u.rotation.set(-r*.55+kk*.10+Math.sin(t*2.1+s)*.012*q-S.pitch.x*.5+s*pump*.2,(a['armY'+Q]||0)+sg*.16,s*(.03+Math.max(0,s*-S.lean.x)*.55+Math.max(0,s*sg)*.3+this.run*.1));if(f)f.rotation.set(-r*.5-kk*.045-S.pitch.x*.4+(a['foreX'+Q]||0),(a['foreY'+Q]||0),0);
   u.position.z=this.rest['armU'+Q].p.z-kk*.16}}
 // ---- falling apart ----
 breakPart(name,power=1){const g=this.n[name];if(!g||!g.visible||this.broken[name])return false;this.broken[name]=1;SCRAP.from(this,g,power);g.visible=false;return true}
 stump(name,out){return this.world(this.n[name],out)}
}
const _v1=new T.Vector3(),_v2=new T.Vector3(),_v3=new T.Vector3(),_v4=new T.Vector3();
/* Called at the exact moment a foot lands. World +x is the left of the screen. */
function footDown(rig,leg){if(mode==='fight')sfx(rig===NM?'step':'stepr',Math.max(-.6,Math.min(.6,-leg.w.x/14)))}
/* ---------- every mech: colours, stance, what moves, how it attacks ----------
  wear: [edge wear (lower = more), dirt, rust 0..1].
 pal: paint class -> [colour, roughness, metalness, glow]. mv: loose or powered parts (see MV in 21-rig.js).
 arm: which arm fires mz0 and mz1 (null = the body does). raise: how far that arm lifts to fire. shot: what its bombs look like.
 pose: idle / wind (about to charge) / go (charging) / hit. */
const LV=(c,r=.3)=>[c,r,0,1],PT=(c,r=.42,m=.3)=>[c,r,m,0];
const PLAYERS={
 bruiser:{rig:{crouch:.42,stomp:.07,reach:1.75},rim:[.10,.18,.26]},
 strider:{rig:{crouch:.5,stomp:.04,reach:1.9,pace:.8,lean:1.35},rim:[.10,.18,.26],mv:[['dangle','finR',.25,120,6],['dangle','finL',.25,120,6]]},
 juggernaut:{rig:{crouch:.35,stomp:.13,reach:1.5,pace:1.25,lean:.65},rim:[.10,.18,.26]}};
const IDLE={armL:.1,armR:.1};
const RIVALS={
 pompom:{wear:[.4,1.1,0],pal:{hull:PT(0xE77FA8,.34,.15),accent:PT(0xB8447A,.36,.2),hull2:PT(0xEFE4E4,.45,.05),gold:PT(0xE36A16,.42,.1),black:PT(0x3C8F45,.5,.1),glow:LV(0x8FE8FF)},rim:[.35,.18,.28],rig:{stomp:.02},shot:['heart',0xFF7AB0],raise:.5,
  mv:[['dangle','earR',1.1,46,4,[0,0,.14]],['dangle','earL',1.1,46,4,[0,0,-.14]],['dangle','tipR',1.6,34,3.4,[.12,0,.18]],['dangle','tipL',1.6,34,3.4,[.3,0,-.5]],['dangle','tail',.8,90,6],['recoil','gun','L',.8]]},
 beetle:{wear:[.4,1.1,0],pal:{hull:PT(0x2487DA,.2,.35),accent:PT(0x27345A,.35,.3),hull2:PT(0x4A6E9C,.45,.5),gold:PT(0xF0C230,.3,.1),glow:LV(0xBFF2FF),glow2:LV(0xFFE27A)},rim:[.16,.26,.36],rig:{reach:1.3,crouch:.2,lean:.6,pace:.8},shot:['bubble',0xBFEFFF],raise:.25,
  mv:[['open','wingR','z',-.5,0],['open','wingL','z',.5,1],['spin','fanR','y',3,30,0],['spin','fanL','y',-3,-30,1],['dangle','antR',1.6,40,2.6],['dangle','antL',1.6,40,2.6]]},
 duck:{pal:{hull:PT(0xF3BC1C,.28,.08),hull2:PT(0xEEE4CC,.5,.05),gold:PT(0xE56C12,.38,.1),black:PT(0xC22A2A,.35,.05),accent:PT(0x7444D8,.4,.1),glow:LV(0x9FEAFF)},rim:[.36,.28,.12],rig:{stomp:.02,crouch:.15,lean:1.5,reach:1.6},shot:['water',0x7FD6FF],raise:.4,
  mv:[['open','beak','x',.42,0],['dangle','hat',.7,80,4],['dangle','tail',1,70,4]]},
 rustbucket:{wear:[.2,2.3,1],pal:{hull:PT(0xB04A22,.68,.25),hull2:PT(0x70341C,.75,.3),metal:PT(0x8A807A,.5,.8),bone:PT(0xA88858,.7,.2),gold:PT(0xA9772A,.5,.6),glow2:LV(0xFFC23A)},rim:[.26,.16,.1],shot:['shell',0xFFB347],raise:.45,puff:1,
  mv:[['open','jawa','z',.4,0],['open','jawb','z',-.4,0],['dangle','ant',1.6,40,3],['recoil','gun','L',.9],['dangle','chimney',.15,160,8]]},
 sentry:{pal:{hull:PT(0x8197B8,.32,.6),hull2:PT(0x3E4F70,.4,.45),gold:PT(0xE9AE22,.42,.15),glow:LV(0x7FF5FF)},rim:[.16,.24,.34],shot:['plasma',0x6FEFFF],raise:.3,guard:'R',arm:[null,'L'],pose:{idle:{armR:.12,armL:.2},go:{armR:.95,armL:-.5},hit:{armR:.95}},
  mv:[['sine','scan','y',.5,1.5],['spin','radar','y',1.6],['spin','barrels','z',1,38,1],['dangle','ant',1.5,46,3]]},
 patchwork:{wear:[.24,1.9,.7],pal:{hull:PT(0x5F7834,.55,.25),hull2:PT(0x74492A,.65,.25),accent:PT(0xA32E22,.42,.2),gold:PT(0xD59A20,.48,.15),glow2:LV(0xFFE98A),glow:LV(0x9FD8FF)},rim:[.22,.24,.14],shot:['shell',0xFFD070],raise:.42,pose:{idle:{armR:.15,armL:0},go:{armL:.9,armR:.5}},
  mv:[['dangle','cable',2.4,20,1.2],['dangle','head',.25,120,7],['dangle','ant',1.6,40,3],['recoil','gun','R',.8]]},
 crab:{wear:[.26,1.7,.4],pal:{hull:PT(0x46505E,.42,.55),hull2:PT(0x7A4A22,.5,.4),glow2:LV(0xFFB020)},rim:[.24,.2,.14],rig:{reach:1.5,crouch:.25,lean:.45,stomp:.05,pace:1.1},shot:['shell',0xFFA030],raise:.3,arm:[null,null],pose:{go:{armL:.6,armR:.6,pitch:.25},hit:{pitch:.15}},
  mv:[['recoil','barrelR','R',1.5],['recoil','barrelL','L',1.5],['sine','clawRa','y',.18,2.2,0,.1],['sine','clawRb','y',-.18,2.2,0,-.1],['sine','clawLa','y',.18,2.2,1,.1],['sine','clawLb','y',-.18,2.2,1,-.1],['sine','turretR','y',.05,.9],['sine','turretL','y',.05,.9,2]]},
 hound:{pal:{hull:PT(0x54308C,.36,.4),accent:PT(0x2E1A52,.4,.4),bone:PT(0xDCCFB0,.5,.02),glow:LV(0x7CFF5A)},rim:[.26,.2,.38],rig:{crouch:.3,lean:1.2,pace:.85},shot:['plasma',0x8CFF6A],raise:1.0,hold:'mzH',pose:{idle:{armL:.25,armR:.25,pitch:.06},wind:{drop:1.1,pitch:.22,armL:-.9,armR:-.9},go:{pitch:.42,armL:1.5,armR:1.5}},
  mv:[['open','jaw','x',.5,0],['open','jaw','x',.5,1],['dangle','tail0',.5,60,4,[-.05,0,0]],['dangle','tail1',.6,50,3.6,[-.08,0,0]],['dangle','tail2',.7,44,3.2,[-.1,0,0]],['dangle','tail3',.8,40,3,[-.1,0,0]],['dangle','tail4',.9,36,2.8,[-.1,0,0]]]},
 warden:{pal:{metal:PT(0x5C6070,.36,.85),glow:LV(0xFFD060),dark:PT(0x2B2D3A,.55,.6)},rim:[.42,.28,.12],rig:{stagger:.4,reach:1.9,pace:1.18},shot:['rocket',0xFFB347],raise:.85,mz:['mzPod','mzCan'],arm:[null,'L'],hold:'emblem',guard:'R',pose:{idle:{armR:.16},wind:{armR:.9},go:{armR:1,armL:-.9},hit:{armR:1}},
  mv:[['open','pod','x',-.28,0],['recoil','cannon','L',1]]},
 needle:{pal:{hull:PT(0xA81024,.24,.55),accent:PT(0x5E0A18,.3,.5),black:PT(0x120E16,.28,.6),metal:PT(0x8C8894,.22,.95)},rim:[.4,.1,.14],rig:{crouch:.35,lean:1.5,pace:.75,reach:2},shot:['plasma',0xFF4050],raise:1.3,pose:{idle:{armL:.2,armR:.2},wind:{drop:.9,armL:-1.2,armR:-1.2},go:{pitch:.55,armL:1.4,armR:1.4}},
  mv:[['dangle','finR',.4,90,5],['dangle','finL',.4,90,5]]},
 mantis:{pal:{hull:PT(0x9A0E28,.22,.4),black:PT(0x18101A,.3,.5),bone:PT(0xE2D4B6,.35,.05),glass:[0x3A1420,.12,.5,0]},rim:[.4,.12,.16],rig:{reach:1.5,crouch:.2,lean:.8,pace:.8},shot:['plasma',0xFF5A4A],raise:1.0,pose:{idle:{armL:-.1,armR:-.1},wind:{armL:-.8,armR:-.8,drop:.6},go:{armL:1.7,armR:1.7,pitch:.35}},
  mv:[['dangle','antR',1.4,34,2.6],['dangle','antL',1.4,34,2.6],['dangle','tail',.35,70,5],['open','wingR','z',-.9,0],['open','wingL','z',.9,1],['sine','mandR','z',.2,5],['sine','mandL','z',-.2,5],['sine','scytheR','x',.08,1.3],['sine','scytheL','x',.08,1.3,1.5]]},
 viper:{pal:{hull:PT(0x1E1B28,.26,.7),black:PT(0x0D0B12,.3,.6),metal:PT(0x56505F,.28,.9),glow:LV(0xFF2A44)},rim:[.5,.1,.16],rig:{crouch:0,lean:1.7},shot:['plasma',0xFF2A44],raise:1.1,hold:'mzH',pose:{idle:{armL:.2,armR:.2},wind:{armL:-1,armR:-1,drop:.8},go:{armL:1.5,armR:1.5,pitch:.6}},
  mv:[...[0,1,2,3,4,5].map(i=>['bob','vane'+i,'y',.12,2.2,i]),['open','fin0R','x',-.35,0],['open','fin0L','x',-.35,1],['open','fin1R','x',-.2,0],['open','fin1L','x',-.2,1],['sine','fin2R','z',.05,1.1],['sine','fin2L','z',-.05,1.1]]},
 boss:{wear:[.5,.9,0],pal:{hull:PT(0xD8DDE6,.3,.35),gold:PT(0xD99A1C,.24,.95),hull2:PT(0x1B2B50,.32,.5),accent:PT(0xB01C2C,.35,.3),black:PT(0x0E1630,.35,.5),glow:LV(0x5AF2FF),glow2:LV(0xFFC830)},rim:[.26,.3,.42],rig:{crouch:.4,scale:1.7,lean:.6,pace:1.35,stomp:.3,reach:1.7,stagger:.5},shot:['plasma',0xFFD050],raise:.45,hold:'core',pose:{idle:{armL:.25,armR:.25},wind:{armL:-.9,armR:-.9},go:{armL:1.3,armR:1.3}},
  mv:[['open','wingR','z',-.35,0],['open','wingL','z',.35,1],['open','wing2R','z',-.3,0],['open','wing2L','z',.3,1],['slide','railR','z',1.2,0],['slide','railL','z',1.2,1],['spin','halo','z',.5,3],['swell','coreG',.05,4],['open','ventR','x',-.6,0],['open','ventL','x',-.6,1]]}};
const RKEY=['pompom','beetle','duck','rustbucket','sentry','patchwork','crab','hound','warden','needle','mantis','viper','boss'];
/* ---------- effects: every spark, flame, puff and flash is one draw call from our own simulated sprite sheet (tools/fx) ---------- */
const FX=(()=>{
 const MAX=620,tx=u=>{const im=new Image(),t=new T.Texture(im);t.generateMipmaps=true;im.onload=()=>{t.needsUpdate=true};im.src=u;return t};
 const q=new T.InstancedBufferGeometry();q.setAttribute('position',new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3));q.setIndex([0,1,2,0,2,3]);
 const at=(n,k)=>{const a=new T.InstancedBufferAttribute(new Float32Array(MAX*k),k);a.setUsage(T.DynamicDrawUsage);q.setAttribute(n,a);return a.array},iP=at('iP',4),iV=at('iV',4),iC=at('iC',4),iU=at('iU',4),iR=at('iR',2);
 const m=new T.ShaderMaterial({uniforms:{c:{value:null},a:{value:null}},transparent:true,depthWrite:false,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  vertexShader:`attribute vec4 iP,iV,iC,iU;attribute vec2 iR;varying vec2 vU;varying vec4 vC;varying float vA;
void main(){vU=iU.xy+(position.xy+.5)*iU.zw;vC=iC;vA=iR.y;vec4 c=viewMatrix*vec4(iP.xyz,1.);float s=iP.w;
 if(iV.w>0.){vec3 d=(viewMatrix*vec4(iV.xyz,0.)).xyz*iV.w;vec2 n=normalize(d.xy+vec2(1e-4,0.));c.xyz+=d*position.x;c.xy+=vec2(-n.y,n.x)*position.y*s;float w=length(d.xy);c.xy+=n*position.x*max(0.,s-w);}
 else{float k=cos(iR.x),l=sin(iR.x);c.xy+=mat2(k,l,-l,k)*position.xy*s;}
 gl_Position=projectionMatrix*c;vec4 z=projectionMatrix*vec4(c.xy,min(c.z+s*.32,-1.),1.);gl_Position.z=z.z/z.w*gl_Position.w;}`,
  fragmentShader:`uniform sampler2D c,a;varying vec2 vU;varying vec4 vC;varying float vA;void main(){vec3 t=texture2D(c,vU).rgb;float k=texture2D(a,vU).r;gl_FragColor=vec4(t*vC.rgb*vC.a,k*vC.a*(1.-vA));}`});
 const mesh=new T.Mesh(q,m);mesh.frustumCulled=false;mesh.renderOrder=12;mesh.visible=false;S.add(mesh);
 need('fx').then(d=>{m.uniforms.c.value=tx(d.c);m.uniforms.a.value=tx(d.a)});
 const X=1/2048,Y=1/2048,R4=(x,y,w,n=2)=>[(x+n)*X,1-(y+w-n)*Y,(w-2*n)*X,(w-2*n)*Y],EX=[],SM=[],FL=[];
 for(let i=0;i<36;i++)EX.push(R4(i%6*256,(i/6|0)*256,256,1));for(let i=0;i<8;i++)SM.push(R4(1536+i%2*256,(i/2|0)*256,256));for(let i=0;i<4;i++)FL.push(R4(1536+i%2*256,1024+(i/2|0)*256,256));
 const GL=R4(0,1536,256),ST=R4(256,1536,256),RI=R4(512,1536,256),FE=R4(768,1536,256);
 const P=[],free=[];let inst=[];const rn=a=>(Math.random()-.5)*2*a,cc=new T.Color();
 // k: 0 one picture, 1 explosion frames, 2 stretched along its path
 function emit(k,uv,x,y,z,vx,vy,vz,L,s0,s1,r,g,b,a,add,G=0,D=0,rot=0,sp=0){if(P.length>MAX-70)P.shift();const p={k,uv,x,y,z,vx,vy,vz,l:L,L,s0,s1,r,g,b,a,add,G,D,rot,sp};P.push(p);return p}
 const v3=new T.Vector3(),ord=[];
 const api={mesh,emit,P,
  now(uv,x,y,z,s,r,g,b,a,vx=0,vy=0,vz=0,w=0){inst.push({uv,x,y,z,s,r,g,b,a,vx,vy,vz,w})},GL,ST,RI,FE,FL,SM,
  step(dt){const cp=cam.position,fw=cam.getWorldDirection(v3),fx=fw.x,fy=fw.y,fz=fw.z;let n=0;ord.length=0;
   for(let i=P.length-1;i>=0;i--){const p=P[i];p.l-=dt;if(p.l<=0){P.splice(i,1);continue}p.vy-=p.G*dt;const d=Math.max(0,1-p.D*dt);p.vx*=d;p.vy*=d;p.vz*=d;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.rot+=p.sp*dt;
    if(p.G>0&&p.y<.1){p.y=.1;p.vy*=-.38;p.vx*=.7;p.vz*=.7}p.q=(p.x-cp.x)*fx+(p.y-cp.y)*fy+(p.z-cp.z)*fz;ord.push(p)}
   for(const p of inst){p.k=3;p.q=(p.x-cp.x)*fx+(p.y-cp.y)*fy+(p.z-cp.z)*fz;ord.push(p)}inst=[];
   ord.sort((a,b)=>b.q-a.q);
   for(const p of ord){if(n>=MAX)break;let uv=p.uv,s=p.s,a=p.a,add=1,w=p.w,rot=0;
    if(p.k!==3){const u=1-p.l/p.L;s=p.s0+(p.s1-p.s0)*(1-(1-u)*(1-u));add=p.add;rot=p.rot;w=p.k===2?.045:0;if(p.k===1)uv=EX[Math.min(35,u*36|0)];else if(p.k===4){uv=EX[3+Math.min(12,u*13|0)];a*=1-u*u}else a*=add>.5?1-u*u:Math.min(1,u*9)*(1-u)}
    iP.set([p.x,p.y,p.z,s],n*4);iV.set([p.vx,p.vy,p.vz,w],n*4);iC.set([p.r,p.g,p.b,a],n*4);iU.set(uv,n*4);iR[n*2]=rot;iR[n*2+1]=add;n++}
   q.instanceCount=n;for(const k of['iP','iV','iC','iU','iR'])q.attributes[k].needsUpdate=true;api.n=n},
  show(v){mesh.visible=v&&!!m.uniforms.c.value},clear(){P.length=0},
  glow(x,y,z,vx,vy,vz,L,s0,s1,r,g,b,a){emit(0,GL,x,y,z,vx,vy,vz,L,s0,s1,r,g,b,a,1)},
  flash(x,y,z,s,hex,L=.09){cc.setHex(hex);emit(0,GL,x,y,z,0,0,0,L*1.3,s*1.5,s*1.9,cc.r,cc.g,cc.b,.8,1);emit(0,FE,x,y,z,0,0,0,L,s*1.7,s*1.2,cc.r*.6+.4,cc.g*.6+.4,cc.b*.6+.4,.9,1)},
  muzzle(x,y,z,s,hex,dz=1){cc.setHex(hex);const k=Math.random()*4|0;emit(0,FL[k],x,y,z,0,0,0,.075,s*1.5,s*1.9,1,1,1,1,1,0,0,rn(3.1));emit(2,ST,x,y,z+dz*s*.5,0,0,dz*s*16,.06,s*.7,s*.5,cc.r,cc.g,cc.b,1,1);emit(0,GL,x,y,z,0,0,0,.12,s*2.6,s*3.2,cc.r,cc.g,cc.b,.55,1);lit(x,y,z+dz,hex,s*1.5)},
  sparks(x,y,z,n,v,dz=0){for(let i=0;i<n;i++){const h=.45+Math.random()*.4;emit(2,ST,x,y,z,rn(v),Math.random()*v*.95,rn(v)+dz,.25+Math.random()*.55,.16,.06,1,h,h*.35,1,1,30,.5)}},
  dust(x,y,z,n,s){for(let i=0;i<n;i++){const c=.7+Math.random()*.2,d=AIR.dust;emit(0,SM[Math.random()*8|0],x+rn(.9),y+.2,z+rn(.9),rn(2.8),.6+Math.random()*1.3,rn(2.8),.6+Math.random()*.6,s*1.4,s*4.2,d[0]*c,d[1]*c,d[2]*c,.5,0,0,2,rn(3),rn(.6))}},
  smoke(x,y,z,s,g=.2,up=3,a=.6){const c=g*2;emit(0,SM[Math.random()*8|0],x+rn(.3),y,z+rn(.3),rn(.7),up,rn(.7),1+Math.random()*.7,s*1.3,s*4.2,c,c,c*1.02,a,0,0,.6,rn(3),rn(.5))},
  fire(x,y,z,s){emit(4,null,x,y,z,rn(.6),2+Math.random()*1.5,rn(.6),.5,s*3.4,s*2.2,1,1,1,.9,.5,0,0,rn(3))},
  boom(x,y,z,s){lit(x,y+1,z,0xFF9A40,s*9);emit(0,GL,x,y,z,0,0,0,.22,s*8,s*11,1,.72,.4,.9,1);emit(0,FE,x,y,z,0,0,0,.13,s*10,s*7,1,.9,.75,1,1);emit(0,RI,x,y,z,0,0,0,.28,s*2,s*10,1,.75,.5,.35,1);
   emit(1,null,x,y+s*.5,z,0,1.2,0,1.15,s*6.5,s*8.5,1,1,1,1,0,0,0,rn(.35));for(let i=0;i<3;i++)emit(1,null,x+rn(s*1.3),y+rn(s),z+rn(s),rn(s*2),1+Math.random()*2,rn(s*2),.75+Math.random()*.5,s*3,s*5,1,1,1,1,0,0,1,rn(3));
   for(let i=0;i<4;i++)api.smoke(x+rn(s),y+rn(s*.5),z+rn(s),s*1.1,.13,2.4,.6);api.sparks(x,y,z,Math.round(14*s),11*Math.sqrt(s))},
  zap(x,y,z,n,hex,v=9){cc.setHex(hex);for(let i=0;i<n;i++)emit(2,ST,x,y,z,rn(v),rn(v)+v*.3,rn(v)-v*.4,.12+Math.random()*.22,.2,.08,cc.r,cc.g,cc.b,1,1,14,1);emit(0,GL,x,y,z,0,0,0,.14,1.8,3.2,cc.r,cc.g,cc.b,.9,1);emit(0,FE,x,y,z,0,0,0,.08,3,2,1,1,1,.8,1)}};
 // one real light that follows the biggest recent flash, so blasts light up the armour
 const bl=new T.PointLight(0xFF9A40,0,34,1.6);S.add(bl);function lit(x,y,z,hex,k){if(k<bl.intensity*.6)return;bl.color.setHex(hex);bl.position.set(x,y,z);bl.intensity=Math.min(16,k)}
 api.light=bl;api.lit=lit;return api})();
const AIR={dust:[.8,.68,.58]};
/* ---------- beams: a hot core, a soft halo and crawling arcs, worked out in the shader ---------- */
const BEAMG=(()=>{const g=new T.BufferGeometry(),p=[],u=[],ix=[];[0,Math.PI/2].forEach((a,k)=>{const c=Math.cos(a),s=Math.sin(a);for(const[e,z]of[[-1,-.5],[1,-.5],[1,.5],[-1,.5]]){p.push(e*c,e*s,z);u.push(e,z+.5)}ix.push(k*4,k*4+1,k*4+2,k*4,k*4+2,k*4+3)});g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(u,2));g.setIndex(ix);return g})();
const beamT={value:0},beamMat=(hex,jag,w)=>new T.ShaderMaterial({uniforms:{t:beamT,c:{value:new T.Color(hex)},j:{value:jag},w:{value:w}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
 vertexShader:'varying vec2 u;varying float L;uniform float w;void main(){u=uv;L=length((modelMatrix*vec4(0.,0.,1.,0.)).xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy*w,position.z,1.);}',
 fragmentShader:`varying vec2 u;varying float L;uniform float t,j;uniform vec3 c;
float h(float n){return fract(sin(n*127.1)*43758.5);}float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f)*2.-1.;}
void main(){float z=u.y*L,e=smoothstep(0.,.06,u.y)*smoothstep(0.,.03,1.-u.y);float a=0.;
 for(int k=0;k<2;k++){float s=float(k)*17.3,o=(n1(z*.55+t*23.+s)*.5+n1(z*1.7-t*37.+s)*.28)*j*e,d=abs(u.x-o);a+=exp(-d*d*(j>0.?420.:90.))*(k==0?1.:.55);}
 float hal=exp(-u.x*u.x*7.)*(.36+.1*n1(z*.4-t*30.)),f=1.-smoothstep(.75,1.,abs(u.x));gl_FragColor=vec4((vec3(1.)*a*.95+c*(hal+a*.8))*f,1.);}`});
const BM={arc:[beamMat(0xA060FF,.55,.9),beamMat(0xB070FF,.6,1.0),beamMat(0xC090FF,.65,1.1)],red:beamMat(0xFF2036,0,1.5)};
/* small physical bits: spent cases, chips of floor and armour */
function Bits(geo,mat,N){const m=new T.InstancedMesh(geo,mat,N),p=[],d=new T.Object3D();m.frustumCulled=false;m.castShadow=true;S.add(m);for(let i=0;i<N;i++)p.push({y:-9,x:0,z:0,vx:0,vy:0,vz:0,r:0,w:0,s:1});let h=0;
 return{m,throw(x,y,z,vx,vy,vz,s=1,w=12){const q=p[h];h=(h+1)%N;Object.assign(q,{x,y,z,vx,vy,vz,s,w:w*(Math.random()<.5?-1:1),r:Math.random()*6})},clear(){p.forEach(q=>q.y=-9)},
  step(dt){for(let i=0;i<N;i++){const q=p[i];if(q.y>-5){q.vy-=32*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;q.r+=q.w*dt;if(q.y<.16*q.s){q.y=.16*q.s;q.vy*=-.35;q.vx*=.6;q.vz*=.6;q.w*=.5}}d.position.set(q.x,q.y,q.z);d.rotation.set(q.r,q.r*.6,q.r*.3);d.scale.setScalar(q.y>-5?q.s:0);d.updateMatrix();m.setMatrixAt(i,d.matrix)}m.instanceMatrix.needsUpdate=true}}}
const CASES=Bits(new T.CylinderGeometry(.16,.18,.7,10).rotateX(Math.PI/2),new T.MeshStandardMaterial({color:0x8A5A1C,metalness:.9,roughness:.28}),16),CHIPS=Bits(new T.DodecahedronGeometry(.24,0).scale(1,.6,1.3),new T.MeshStandardMaterial({color:0x100D0B,roughness:.9,flatShading:true}),60);
/* burn marks left on the floor */
const BURN=(()=>{const N=18,m=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:DECT[1],transparent:true,opacity:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),N),d=new T.Object3D();m.frustumCulled=false;m.renderOrder=2;S.add(m);let h=0;
 const put=(i,x,z,s)=>{d.position.set(x,.03+i*.001,z);d.rotation.y=Math.random()*6;d.scale.setScalar(s);d.updateMatrix();m.setMatrixAt(i,d.matrix);m.instanceMatrix.needsUpdate=true};const clear=()=>{for(let i=0;i<N;i++)put(i,0,0,0)};clear();
 return{m,clear,at(x,z,s){put(h,x,z,s);h=(h+1)%N}}})();
/* shock ring for big blasts */
const ringM=new T.MeshBasicMaterial({color:0xFFC890,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}),shock=new T.Mesh(new T.RingGeometry(.82,1,48),ringM);shock.rotation.x=-Math.PI/2;shock.visible=false;S.add(shock);let shT=1;
function shockAt(x,z){shock.position.set(x,.2,z);shT=0;shock.visible=true}
/* ---------- broken parts: simple rigid boxes that tumble, bounce and come to rest ---------- */
const SCRAP=(()=>{const list=[],MAX=26,cn=new T.Vector3(),r_=new T.Vector3(),vv=new T.Vector3(),dq=new T.Quaternion();
 function visBox(o,bb,inv){o.updateWorldMatrix(true,true);const m=new T.Matrix4(),b=new T.Box3();o.traverse(q=>{if(!q.isMesh||!q.geometry.boundingBox||q.userData.decal)return;for(let p=q;p&&p!==o;p=p.parent)if(!p.visible)return;b.copy(q.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv,q.matrixWorld));bb.union(b)})}
 function strip(o){for(let i=o.children.length-1;i>=0;i--){const c=o.children[i];if(!c.visible)o.remove(c);else strip(c)}}
 function from(rig,node,power){
  node.updateWorldMatrix(true,true);const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3();node.matrixWorld.decompose(p,q,s);
  const bb=new T.Box3();visBox(node,bb,new T.Matrix4().copy(node.matrixWorld).invert());if(bb.isEmpty())return;
  const c=bb.getCenter(new T.Vector3()),half=bb.getSize(new T.Vector3()).multiplyScalar(.46),o=new T.Group(),cl=node.clone(true);strip(cl);cl.position.copy(c).negate();cl.quaternion.identity();cl.visible=true;o.add(cl);
  o.position.copy(c).applyQuaternion(q).add(p);o.quaternion.copy(q);S.add(o);
  const out=new T.Vector3(o.position.x-rig.root.position.x,0,o.position.z-rig.root.position.z);if(out.length()<.4)out.set(Math.random()-.5,0,Math.random()-.5);out.normalize();
  const m=Math.max(1,half.x*half.y*half.z*8);
  list.push({o,h:half,v:new T.Vector3(out.x*(4+Math.random()*5)*power+rig.vx*.3,(7+Math.random()*6)*power,out.z*(2+Math.random()*3)*power+(Math.random()-.5)*3),w:new T.Vector3((Math.random()-.5)*7,(Math.random()-.5)*5,(Math.random()-.5)*7).multiplyScalar(power),m,I:(half.x*half.x+half.y*half.y+half.z*half.z)*.75,rest:0,smoke:2.5+Math.random()*2,t:0});
  while(list.length>MAX){const d=list.shift();S.remove(d.o)}}
 function sub(d,dt){d.v.y-=32*dt;d.o.position.addScaledVector(d.v,dt);const a=d.w.length()*dt;if(a>1e-5){dq.setFromAxisAngle(cn.copy(d.w).normalize(),a);d.o.quaternion.premultiply(dq)}
  let deep=0,hits=0;for(let i=0;i<8;i++){r_.set(i&1?d.h.x:-d.h.x,i&2?d.h.y:-d.h.y,i&4?d.h.z:-d.h.z).applyQuaternion(d.o.quaternion);const y=d.o.position.y+r_.y;if(y>=0)continue;deep=Math.max(deep,-y);
   vv.crossVectors(d.w,r_).add(d.v);if(vv.y>=0)continue;hits++;const e=vv.y<-5?.28:0,j=-(1+e)*vv.y/(1+(r_.x*r_.x+r_.z*r_.z)/d.I);
   if(vv.y<-9&&d.t>.15){FX.sparks(d.o.position.x+r_.x,.2,d.o.position.z+r_.z,4,6);FX.dust(d.o.position.x,.3,d.o.position.z,2,.9);shake=Math.max(shake,.25);if(mode==='fight')sfx('clank',clamp(-d.o.position.x/14,-.7,.7))}
   const vt=Math.hypot(vv.x,vv.z)||1,jt=Math.min(j*.55,vt*.5/(1+r_.lengthSq()/d.I)),ix=-vv.x/vt*jt,iz=-vv.z/vt*jt;d.v.x+=ix;d.v.y+=j;d.v.z+=iz;cn.set(ix,j,iz);d.w.add(vv.crossVectors(r_,cn).multiplyScalar(1/d.I))}
  if(deep>0)d.o.position.y+=deep*.6;if(hits){d.w.multiplyScalar(1-2.5*dt);d.v.x*=1-1.5*dt;d.v.z*=1-1.5*dt}
  if(hits>=1&&d.v.lengthSq()<.6&&d.w.lengthSq()<.35)d.rest+=dt;else d.rest=Math.max(0,d.rest-dt)}
 return{list,from,clear(){list.forEach(d=>S.remove(d.o));list.length=0},
  step(dt,show){for(const d of list){d.o.visible=show;d.t+=dt;if(d.rest<.35){sub(d,dt/2);sub(d,dt/2)}if(show&&d.smoke>0){d.smoke-=dt;if(Math.random()<dt*7)FX.smoke(d.o.position.x,d.o.position.y+.4,d.o.position.z,.6,.12,2.4,.45)}}}}})();
/* ---------- battle marks that wrap the new curved panels ---------- */
DECM[1].opacity=.72;   // soot lets the paint show through
const MARKS=(()=>{const rc=new T.Raycaster(),o_=new T.Vector3(),d_=new T.Vector3(),A_=new T.Vector3(),n_=new T.Vector3(),inv=new T.Matrix3(),ux=new T.Vector3(),uy=new T.Vector3();
 function mark(rig,from,dir,kind,size){
  const ms=[];rig.root.traverse(q=>{if(q.isMesh&&!q.userData.decal){for(let p=q;p&&p!==rig.root;p=p.parent)if(!p.visible)return;ms.push(q)}});
  rig.root.updateMatrixWorld(true);rc.set(from,dir);const h=rc.intersectObjects(ms,false)[0];if(!h||!h.face)return null;
  const me_=h.object,g=me_.geometry,P=g.attributes.position,I=g.index,c=me_.worldToLocal(h.point.clone()),n=h.face.normal;
  // soot on soot turns to solid black: a mark that would sit on an old one is skipped (one lift direction per mark keeps its seams shut)
  if((rig.marks||[]).some(m=>m.parent===me_&&m.userData.kind===kind&&m.userData.at.distanceTo(c)<size*.6))return h.point;
  ux.set(0,1,0);if(Math.abs(n.y)>.9)ux.set(1,0,0);ux.cross(n).normalize();const rot=Math.random()*6.28;ux.applyAxisAngle(n,rot);uy.crossVectors(n,ux);
  const pos=[],uv=[],r2=size*size*.55,T3=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
  for(let i=0;i<I.count&&pos.length<540;i+=3){let near=false;for(let k=0;k<3;k++){T3[k].fromBufferAttribute(P,I.getX(i+k)).sub(c)}
   n_.crossVectors(A_.copy(T3[1]).sub(T3[0]),d_.copy(T3[2]).sub(T3[0])).normalize();if(n_.dot(n)<.35)continue;
   const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const v of T3){const a=[v.dot(ux),v.dot(uy),v.dot(n)];for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[k]);hi[k]=Math.max(hi[k],a[k])}}
   near=lo[0]<size/2&&hi[0]>-size/2&&lo[1]<size/2&&hi[1]>-size/2&&lo[2]<size*.45&&hi[2]>-size*.45;if(!near)continue;
   for(const v of T3){pos.push(v.x+c.x+n.x*.03,v.y+c.y+n.y*.03,v.z+c.z+n.z*.03);uv.push(v.dot(ux)/size+.5,v.dot(uy)/size+.5)}}
  if(!pos.length)return null;const G2=new T.BufferGeometry();G2.setAttribute('position',new T.Float32BufferAttribute(pos,3));G2.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const m=new T.Mesh(G2,DECM[kind]);m.userData.decal=1;m.userData.at=c;m.userData.kind=kind;m.renderOrder=5;me_.add(m);rig.marks=rig.marks||[];rig.marks.push(m);
  while(rig.marks.length>14){const x=rig.marks.shift();if(x.parent)x.parent.remove(x);x.geometry.dispose()}return h.point}
 return{mark,clear(rig){(rig.marks||[]).forEach(m=>{if(m.parent)m.parent.remove(m);m.geometry.dispose()});rig.marks=[]}}})();
/* ---------- the two fighters ---------- */
const LOOK={sharp:true};
const mePal=()=>{const p=PAINTS[(G&&G.paint)||0]||PAINTS[0];return{hull:PT(p[1],.4,.35),accent:[p[2],.36,.3,0,.72]}};
let NM=null,NR=null;const RIGS={};
function makeRig(n){if(RIGS[n]){RIGS[n].used=performance.now();return RIGS[n]}
 const pl=!!PLAYERS[n],r=RIGS[n]=new Rig(n,pl?Object.assign({},PLAYERS[n],{pal:mePal()}):RIVALS[n]);r.isMe=pl;r.root.visible=false;r.used=performance.now();
 const f=r.reset.bind(r);r.reset=()=>{r.blown=r.guard=r.ph=r.fell=r.cheer=r.stamp=r.set=r.hurt=r.perf=0;for(const i of[1,2,3,4])r['p'+i+'_']=0;f()};S.add(r.root);
 // phones have limited memory: keep the two in use and one spare
 const spare=Object.values(RIGS).filter(q=>q!==r&&q!==NM&&q!==NR).sort((a,b)=>a.used-b.used);while(spare.length>1){const q=spare.shift();delete RIGS[q.name];q.dispose()}
 return r}
/* bolt-on weapons: one shared set of models */
const WPN={n:{},mat:null};
function buildWeapons(){const pk=PACKS.weapons;WPN.mat=mechMat(pk.mask,pk.relief);WPN.geos=[];const L=[];
 for(const d of pk.nodes){let o;if(d.m){const g=geoOf(pk,d.m);paintGeo(g,Object.assign({},PAINT0,mePal()));WPN.geos.push(g);o=new T.Mesh(g,WPN.mat);o.castShadow=o.receiveShadow=true}else o=new T.Object3D();o.name=d.n;o.position.fromArray(d.t);WPN.n[d.n]=o;L.push(o);if(d.p>=0)L[d.p].add(o)}
 WPN.mat.userData.u.uRim.value.setRGB(.1,.18,.26)}
let guns=[];const SOCK=['sock0','sock1','sock2','sock3'],KICK=['L','R',null,null];
function dressUp(){
 if(!NM||!WPN.mat)return;const n=NM.n;guns.forEach(g=>g.o.parent&&g.o.parent.remove(g.o));guns=[];const ws=weapons();
 for(const w of ws){const key=`w_${w.type}_${w.lvl}`,o=WPN.n[key].clone(true);o.position.set(0,0,0);n[SOCK[w.slot]].add(o);
  const mz=[];let b=null;o.traverse(q=>{if(q.name.slice(0,3)==='mz_')mz.push(q);if(q.name===key+'_b')b=q});mz.sort((a,c)=>a.name<c.name?-1:1);
  guns.push({slot:w.slot,type:w.type,lvl:w.lvl,o,b,mz,sp:new Sp(300,17),spin:0})}
 const on=(re,v)=>{for(const k in n)if(re.test(k))n[k].visible=v};
 on(/^armour_/,lv('armour')>0);on(/^mobility_/,lv('mobility')>0);on(/^reactor_/,lv('earner')>0);
 const has=s=>ws.some(w=>w.slot===s);n.stock.visible=!ws.length;n.fistL.visible=!has(0)&&ws.length>0;n.fistR.visible=!has(1);n.brk2.visible=has(2);n.brk3.visible=has(3);
 const pk=(G.paint||0)+'';if(NM.pk!==pk){NM.pk=pk;NM.paint(mePal())}if(WPN.pk!==pk){WPN.pk=pk;const p=Object.assign({},PAINT0,mePal());WPN.geos.forEach(g=>paintGeo(g,p))}NM.mirDirty=1}
const gunOf=s=>guns.find(g=>g.slot===s);
async function setPlayer(){const n=(G&&G.chassis)||'bruiser';if(NM&&NM.name===n)return dressUp();await Promise.all([need(n),need('weapons')]);if(((G&&G.chassis)||'bruiser')!==n)return setPlayer();
 if(!WPN.mat)buildWeapons();if(NM)NM.root.visible=false;NM=makeRig(n);NM.pk=null;NM.onReset=dressUp;NM.reset()}
let foeWant='';async function setFoe(k){foeWant=k;if(NR&&NR.name===k)return;await need(k);if(foeWant!==k)return;if(NR)NR.root.visible=false;NR=makeRig(k);NR.reset()}
/* ---------- hooks: where the old game asks for a muzzle, a burst or a break, answer with the new models ---------- */
const old={step,launch,startFight,endFight,applyMyLoadout,showResult,restoreMech,updWeapon,setRival};
muzWorld=(m,i)=>{const g=gunOf(m.slot);return g?NM.world(g.mz[i%g.mz.length],V):V.set(me.g.position.x,7,me.g.position.z+3)};
muzzle=(k,out)=>{const c=rival.cue[k],C=NR.cfg,hold=c&&c.kind==='hold'&&C.hold&&NR.n[C.hold],A_=C.arm||['R','L'];let a=k;if(!hold){if(A_[a]&&NR.broken['armU'+A_[a]])a=1-a;if(A_[a]&&NR.broken['armU'+A_[a]])return NR.world(NR.n.torso,out)}
 return NR.world(hold||NR.n[(C.mz||['mz0','mz1'])[a]]||NR.n.torso,out)};
launch=w=>{old.launch(w);const b=bolts[bolts.length-1],t=w.type,L=w.stock?1:w.lvl;b.children.slice().forEach(c=>b.remove(c));b.scale.setScalar(1);
 if(t==='blaster')b.visible=false;else{const s=WPN.n[t==='slug'?'p_slug':'p_rocket'];b.geometry=s.geometry;b.material=WPN.mat;b.castShadow=true;b.scale.setScalar(t==='slug'?.85+.2*L:.9+.14*L)}b.userData.L=L;
 if(w.stock){NM.world(NM.n.stock,V);V.z+=2;b.position.copy(V);FX.muzzle(V.x,V.y,V.z,1,WCOL[t]);NM.sp.kickL.hit(5);return}
 const g=gunOf(w.mount.slot);if(!g)return;const p=b.position;g.sp.hit({blaster:-9,slug:-26,rocket:-10}[t]*(.8+.2*L));
 const K=KICK[g.slot],s=g.slot%2?-1:1,f={blaster:1,slug:5,rocket:2.6}[t]*(.8+.2*L);if(K)NM.sp['kick'+K].hit(f*5);NM.sp.pitch.hit(-f*(K?.16:.3));NM.sp.yaw.hit(s*f*.16);NM.sp.drop.hit(-f*.5);NM.shove(-s*f*.35,-f*1.5);   // the whole machine rides the kick, and a heavy one makes it step back
 FX.muzzle(p.x,p.y,p.z+.3,{blaster:.9,slug:2.6,rocket:1.7}[t]*(.8+.2*L),WCOL[t]);
 if(t==='slug'){FX.sparks(p.x,p.y,p.z,6,7,10);for(let i=0;i<3;i++)FX.smoke(p.x,p.y,p.z+i*.6,.6,.32,1.3,.4);NM.world(g.o,_v3);CASES.throw(_v3.x+s*.8,_v3.y,_v3.z+.3,s*(5+Math.random()*3),7+Math.random()*3,-2-Math.random()*3)}
 if(t==='rocket'){NM.world(g.o,_v1);for(let i=0;i<4;i++)FX.smoke(_v1.x,_v1.y,_v1.z-.6-i*.5,.7,.42,1,.5);FX.fire(_v1.x,_v1.y,_v1.z-.8,.5)}};
let lastHit=null;
burst=(p,n=14,sc=1)=>{const floor=p.y<=1.01;
 if(sc>1.05){const s=sc*.72;FX.boom(p.x,p.y+(floor?.6:0),p.z,s);if(floor){BURN.at(p.x,p.z,5.5*s);FX.dust(p.x,.3,p.z,6,1.5*s);for(let i=0;i<7;i++)CHIPS.throw(p.x,.4,p.z,(Math.random()-.5)*16,7+Math.random()*10,(Math.random()-.5)*14,.6+Math.random()*1.3)}
  else for(let i=0;i<4;i++)CHIPS.throw(p.x,p.y,p.z-1,(Math.random()-.5)*14,4+Math.random()*8,-3-Math.random()*8,.5+Math.random()*.7)}
 else{FX.sparks(p.x,p.y,p.z,Math.max(1,Math.round(n*.45)),9*sc,-4);if(n>6)FX.zap(p.x,p.y,p.z-.4,4,0x8FF4FF)}};
puff=(p,m,sc)=>{if(m===smokeM&&Math.random()<.6)FX.smoke(p.x,p.y,p.z,.9,.17,3.4,.6)};
legsAnim=()=>{};
detach=(m,grp,big)=>{if(!grp||!grp.visible)return;grp.visible=false;if(F&&F.phase==='end')return;
 const rig=m===me?NM:NR,P=m.parts;let nm=null;const pi=P.pauldrons.indexOf(grp),ai=P.arms.indexOf(grp);if(pi>=0)nm='pauld'+'RL'[pi];else if(ai>=0)nm='armU'+'RL'[ai];else if(grp===P.head)nm='head';
 if(!nm)return;if(!rig.n[nm]||rig.broken[nm])nm=['pauldL','pauldR','armUL','armUR','head'].find(q=>rig.n[q]&&!rig.broken[q]);if(!nm)return;rig.world(rig.n[nm],V);const x=V.x,y=V.y,z=V.z;if(!rig.breakPart(nm,big?1.15:1))return;FX.boom(x,y,z,big?1.5:1.05);rig.hit(big?2.6:1.8);rig.sp.drop.hit(-7);shake=Math.max(shake,.6);sfx('brk');stad.excite(.8)};
restoreMech=()=>{old.restoreMech();if(NM)NM.reset();if(NR)NR.reset()};
rebuildMounts=()=>{mounts=weapons().map(s=>({slot:s.slot,type:s.type,lvl:s.lvl,g:me.g,mu:[[0,0,0]]}))};
applyMyLoadout=()=>{old.applyMyLoadout();setPlayer()};
wound=d=>{const w=clamp(d/9,.7,2);NM.hit(w*1.15);NM.shove((Math.random()<.5?-1:1)*(4+Math.random()*5)*w,-12*w);const n=clamp(Math.round(d/8),1,2);for(let i=0;i<n;i++){const back=Math.random()<.65;_v1.set(NM.root.position.x+(Math.random()-.5)*5,6.5+Math.random()*5,NM.root.position.z+(back?-20:20));_v2.set(0,0,back?1:-1);MARKS.mark(NM,_v1,_v2,Math.random()<.4?1:0,1.5+Math.random()*1.1)}};
rivalWound=(pos,dir,type)=>{const tt=F.t;if(tt-(F.rwT||0)<(type==='blaster'?.7:.4))return;F.rwT=tt;
 _v1.copy(pos).addScaledVector(dir,-6);_v1.x+=(Math.random()-.5)*2;_v1.y+=(Math.random()-.5)*2.4;const h=MARKS.mark(NR,_v1,_v2.copy(dir).normalize(),type==='blaster'?0:1,(type==='rocket'?2.8:2.1)/NR.o.scale);if(h&&type!=='arc')FX.smoke(h.x,h.y,h.z-.4,.5,.2,2,.4)};
setRival=(t,v)=>{old.setRival(t,v);rival.g.scale.setScalar(1);setFoe(RKEY[t*3+(v||0)])};
/* a fight waits until both mechs and the arena are on the phone */
const loadUI=on=>{let d=$('loading');if(!d){d=document.createElement('div');d.id='loading';d.innerHTML='<div><b>LOADING</b><i></i></div>';document.body.append(d)}d.classList.toggle('on',on)};
startFight=o=>{const key=RKEY[(o.tier||0)*3+(o.variant||0)],go=()=>{SCRAP.clear();if(NR)MARKS.clear(NR);BURN.clear();CHIPS.clear();CASES.clear();FX.clear();old.startFight(o);MARKS.clear(NM);MARKS.clear(NR);fightClock=0;FPS.begin()};
 if(NM&&NR&&NR.name===key&&NM.name===((G&&G.chassis)||'bruiser')&&arenaReady(arenaFor(G.day)))return go();
 loadUI(true);PLACE.hold=true;return Promise.all([setPlayer(),setFoe(key),loadArena(arenaFor(G.day))]).then(()=>{PLACE.hold=false;loadUI(false);go()},e=>{PLACE.hold=false;loadUI(false);alertBar('Could not load that fight. Check your connection and try again.');console.error(e)})};
const alertBar=t=>{const p=$('pop');p.className='cen sm';p.textContent=t;setTimeout(()=>{if(p.textContent===t)p.textContent=''},4000)};
/* the old end stings are held back: a dying mech now sounds like one, and the fanfare waits for the wreck to land */
Object.assign(SV,{fail:[.6,.12],wreck:[.95,.3,0,.3],clank:[.46,.16,120]});const sfx0=sfx;let hold=false;sfx=(n,p,l)=>{if(!(hold&&(n==='boom'||n==='win'||n==='lose')))sfx0(n,p,l)};
const hushMusic=s=>{if(!AC)return;const g=MD.gain,t=AC.currentTime;g.cancelScheduledValues(t);g.setTargetAtTime(.1,t,.08);g.setTargetAtTime(1,t+s,.5)};
endFight=k=>{hold=true;try{old.endFight(k)}finally{hold=false}if(k==='buzzer')sfx('fail');FPS.end();bolts.forEach(b=>S.remove(b));bolts.length=0;if(k==='win')NR.dead=.001;else if(k==='destroyed')NM.dead=.001};
showResult=()=>setTimeout(trialResult,F.kind==='win'||F.kind==='destroyed'?4300:900);
updWeapon=(w,dt,rx,rz)=>{old.updWeapon(w,dt,rx,rz);if(w.beam){if(!w.beam.sk){w.beam.sk=1;w.beam.geometry=BEAMG;w.beam.material=BM.arc[w.lvl-1]}if(w.beam.visible){const b=w.beam,L=b.scale.z;b.scale.set(1,1,L);b.updateMatrixWorld();_v1.set(0,0,-.5).applyMatrix4(b.matrixWorld);FX.now(FX.GL,_v1.x,_v1.y,_v1.z,2.6+Math.random(),.7,.45,1,.9);_v1.set(0,0,.5).applyMatrix4(b.matrixWorld);if(_v1.z<rz+2){FX.now(FX.GL,_v1.x,_v1.y,_v1.z-.6,4+Math.random()*2,.7,.4,1,.9);FX.now(FX.FE,_v1.x,_v1.y,_v1.z-.8,3+Math.random()*2,1,.9,1,1);FX.lit(_v1.x,_v1.y,_v1.z-2,0xB070FF,6);if(Math.random()<dt*40)FX.zap(_v1.x,_v1.y,_v1.z-.6,2,0xD0A0FF)}}}};
/* ---------- dying: knees go, reactor pops, then everything comes apart ---------- */
let slow=0,fightClock=0;
function dying(rig,dt,a){const d=rig.dead+=dt,p=rig.root.position,K=rig.o.scale,pop=(at,i,s)=>{if(d>=at&&!rig['p'+i+'_']){rig['p'+i+'_']=1;const s_=Math.random()<.5?-1:1;FX.boom(p.x+s_*(1+Math.random()*2)*K,(6+Math.random()*5)*K,p.z+(rig===NR?-1.6:-1.4),s*K);rig.hit(2.4);shake=Math.max(shake,.7);sfx('rockethit')}};
 if(!rig.fell){rig.fell=1;sfx('fail',clamp(-p.x/14,-.6,.6));hushMusic(3.4)}
 pop(.05,1,1.1);pop(.32,2,1);pop(.55,3,1.2);pop(.78,4,1.3);
 const k=ease(Math.min(1,d/1.05));a.drop=(a.drop||0)+k*2.1;a.pitch=(a.pitch||0)+k*.42;a.armL=a.armR=-k*.5;
 if(d<1.15&&Math.random()<dt*24)FX.fire(p.x+(Math.random()-.5)*2.5*K,(7+Math.random()*3-k*2)*K,p.z,1.5*K);
 if(d>=1.15&&!rig.blown){rig.blown=1;const c=rig.world(rig.n.torso,new T.Vector3());c.y+=2;
  const limbs=rig.legs.flatMap(l=>[['shin'+l.S,.55],['thigh'+l.S,.7]]);for(const[nm,pw]of[['head',1.5],['pauldL',1.3],['pauldR',1.3],['armUL',1.35],['armUR',1.35],...limbs,['torso',.8],['hips',.45]])rig.breakPart(nm,pw);
  FX.boom(c.x,c.y,c.z,3*K);FX.boom(c.x+1.5*K,c.y-2,c.z,1.8*K);FX.boom(c.x-1.5*K,c.y-1,c.z,1.8*K);for(let i=0;i<30;i++)CHIPS.throw(c.x,c.y,c.z,(Math.random()-.5)*26,6+Math.random()*16,(Math.random()-.5)*22,.6+Math.random()*1.4);BURN.at(c.x,c.z,14*K);shockAt(c.x,c.z);shake=2.4;slow=.55;sfx('wreck');stad.excite(1);if(rig===NR)rig.cheer=1}
 if(rig.cheer&&d>2){rig.cheer=0;sfx('win')}
 if(rig.blown&&Math.random()<dt*12)FX.smoke(p.x+(Math.random()-.5)*2,.8,p.z+(Math.random()-.5)*2,1.6,.16,5,.7);if(rig.blown&&d<4&&Math.random()<dt*7)FX.fire(p.x+(Math.random()-.5)*3*K,.8,p.z+(Math.random()-.5)*2,1.3*K)}
/* ---------- what is in the air ---------- */
const _pv=new T.Vector3(),shotGeo=k=>k==='rocket'?WPN.n.p_rocket.geometry:WPN.n.p_shell.geometry;
function bombLook(o,dt,x0){const C=NR.cfg.shot||['shell',0xFFB347],k=C[0],p=o.position;if(!o.sk){o.sk=1;o.pp=p.clone();o.solid=k==='shell'||k==='rocket';if(o.solid){o.geometry=shotGeo(k);o.material=WPN.mat;o.castShadow=true}else o.scale.setScalar(.001);o.c=new T.Color(C[1])}
 if(!o.visible)return;const c=o.c;_pv.copy(p).sub(o.pp);const sp=_pv.length()/Math.max(dt,.001);
 if(o.solid){o.scale.setScalar(1.25);if(sp>.5){_v1.copy(p).add(_pv);o.lookAt(_v1)}FX.now(FX.GL,p.x,p.y,p.z,2.4,1,.5,.2,.55);if(Math.random()<dt*(k==='rocket'?50:28))FX.smoke(p.x-_pv.x*2,p.y-_pv.y*2,p.z-_pv.z*2,.5,.3,.3,.45);if(k==='rocket')FX.now(FX.FE,p.x-_pv.x*4,p.y-_pv.y*4,p.z-_pv.z*4,3+Math.random(),1,.75,.4,1)}
 else if(k==='bubble'){for(let i=0;i<3;i++){const a=i*2.1+fightClock*3;FX.now(FX.RI,p.x+Math.cos(a)*.7,p.y+Math.sin(a)*.6,p.z,1.7+i*.4,c.r*.7,c.g*.9,c.b,.9);FX.now(FX.FE,p.x+Math.cos(a)*.7+.3,p.y+Math.sin(a)*.6+.4,p.z,.9,1,1,1,.9)}}
 else if(k==='water'){FX.now(FX.GL,p.x,p.y,p.z,3,c.r*.5,c.g*.8,c.b,.9);FX.now(FX.ST,p.x,p.y,p.z,1.2,.6,.9,1,.9,-_pv.x*30,-_pv.y*30,-_pv.z*30,.12);if(Math.random()<dt*60)FX.emit(0,FX.GL,p.x,p.y,p.z,(Math.random()-.5)*4,1,(Math.random()-.5)*4,.4,.7,.2,.4,.75,1,.9,1,18)}
 else{const j=.8+Math.random()*.4;FX.now(FX.GL,p.x,p.y,p.z,4.4*j,c.r,c.g,c.b,.9);FX.now(FX.FE,p.x,p.y,p.z,2.6*j,1,1,1,1);FX.now(FX.ST,p.x-_pv.x*2,p.y-_pv.y*2,p.z-_pv.z*2,1.1,c.r,c.g,c.b,.9,-_pv.x/Math.max(dt,.001),-_pv.y/Math.max(dt,.001),-_pv.z/Math.max(dt,.001),.09);if(k==='heart'&&Math.random()<dt*30)FX.glow(p.x,p.y,p.z,(Math.random()-.5)*3,1,(Math.random()-.5)*3,.6,1.1,.2,c.r,c.g,c.b,.9)}
 o.pp.copy(p)}
/* warning marks on the floor: painted-light targets instead of flat discs */
const TGT=(()=>{const mk=f=>{const c=document.createElement('canvas');c.width=c.height=256;f(c.getContext('2d'));const t=new T.CanvasTexture(c);t.anisotropy=4;return t};
 return{disc:mk(g=>{const r=g.createRadialGradient(128,128,10,128,128,128);r.addColorStop(0,'rgba(255,255,255,.35)');r.addColorStop(.7,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,1)');g.fillStyle=r;g.fillRect(0,0,256,256);g.globalCompositeOperation='destination-out';g.lineWidth=9;for(let i=-256;i<512;i+=34){g.beginPath();g.moveTo(i,0);g.lineTo(i+256,256);g.strokeStyle='rgba(0,0,0,.45)';g.stroke()}g.globalCompositeOperation='source-over';g.strokeStyle='#fff';g.lineWidth=5;for(let i=0;i<4;i++){g.save();g.translate(128,128);g.rotate(i*Math.PI/2);g.beginPath();g.moveTo(-15,-78);g.lineTo(0,-58);g.lineTo(15,-78);g.stroke();g.beginPath();g.moveTo(-15,-60);g.lineTo(0,-40);g.lineTo(15,-60);g.stroke();g.restore()}}),
  ring:mk(g=>{g.strokeStyle='#fff';g.lineWidth=7;g.beginPath();g.arc(128,128,122,0,7);g.stroke();g.lineWidth=20;for(let i=0;i<24;i++){g.beginPath();g.arc(128,128,114,i*Math.PI/12,i*Math.PI/12+.11);g.stroke()}})}})();
const inG=new T.RingGeometry(.94,1,40);
function airborne(dt){
 for(const q of bolts){const u=q.userData,p=q.position,L=u.L||1,d=u.dir;
  if(u.t==='blaster'){const s=.75+.25*L;FX.now(FX.ST,p.x,p.y,p.z,.95*s,.25,.8,1,1,d.x*90,d.y*90,d.z*90,.055*s);FX.now(FX.ST,p.x,p.y,p.z,.34*s,1,1,1,1,d.x*90,d.y*90,d.z*90,.042*s);FX.now(FX.GL,p.x,p.y,p.z,2*s,.2,.7,1,.6)}
  else if(u.t==='slug'){FX.now(FX.ST,p.x-d.x*2.4,p.y-d.y*2.4,p.z-d.z*2.4,1.5+.3*L,1,.5,.16,.9,d.x*55,d.y*55,d.z*55,.12);FX.now(FX.GL,p.x,p.y,p.z,2.8,1,.55,.2,.7);if(Math.random()<dt*40)FX.emit(0,FX.SM[Math.random()*8|0],p.x,p.y,p.z-1,0,.4,0,.5,.6,1.7,.7,.7,.7,.22,0,0,0,Math.random()*6)}
  else{q.lookAt(_v1.copy(p).add(d));q.rotateZ(fightClock*5);FX.now(FX.FE,p.x-d.x*1.7,p.y-d.y*1.7,p.z-d.z*1.7,2.6+Math.random()*1.2,1,.8,.5,1);FX.now(FX.ST,p.x-d.x*2.6,p.y-d.y*2.6,p.z-d.z*2.6,1.1,1,.6,.2,1,d.x*38,d.y*38,d.z*38,.075);if(Math.random()<dt*75)FX.smoke(p.x-d.x*3,p.y-d.y*3,p.z-d.z*3,.55,.36,.5,.55)}}
 for(const g of F.rings){if(!g.sk){g.sk=1;if(g.k==='c'){g.fm.map=TGT.disc;g.rm.map=TGT.ring;g.fm.needsUpdate=g.rm.needsUpdate=true;g.fm.toneMapped=g.rm.toneMapped=false;g.in=new T.Mesh(inG,g.rm);g.in.rotation.x=-Math.PI/2;g.in.position.y=.03;g.grp.add(g.in)}}
  if(g.t<0)continue;if(g.in){const u=clamp(g.t/g.dur,0,1);g.in.scale.setScalar(RING_R*(1.75-.75*u));g.grp.rotation.y=g.t*1.1}
  if(g.orb)bombLook(g.orb,dt);for(const v of g.vol)bombLook(v.o,dt)}
 for(const L of F.lasers){if(!L.sk){L.sk=1;L.beam.geometry=BEAMG;L.beam.material=BM.red}if(L.beam.visible){const n=L.beam.scale.z;L.beam.updateMatrixWorld();_v1.set(0,0,.5).applyMatrix4(L.beam.matrixWorld);FX.now(FX.GL,_v1.x,_v1.y+.4,_v1.z,5+Math.random()*2,1,.2,.2,1);FX.now(FX.FE,_v1.x,_v1.y+.5,_v1.z,4+Math.random()*2,1,.8,.7,1);FX.lit(_v1.x,1.5,_v1.z,0xFF3040,9);if(Math.random()<dt*50){FX.sparks(_v1.x,.4,_v1.z,2,8);FX.smoke(_v1.x,.3,_v1.z,.5,.25,2,.35)}if(Math.random()<dt*14)BURN.at(_v1.x,_v1.z,1.8)}}}
/* ---------- per-frame: read the fight, drive the rigs ---------- */
/* the winner squares up, throws its arms high and stamps */
function salute(rig,a,u){if(u<0)return;const k=ease(clamp(u/.35,0,1)),j=Math.sin(Math.min(u,1.4)*9)*.12*Math.max(0,1.4-u);a.armL=(a.armL||0)*(1-k)+((rig===NM?4.3:2.5)+j)*k;a.armR=(a.armR||0)*(1-k)+((rig===NM?4.3:2.5)-j)*k;a.foreXL=a.foreXR=(rig===NM?1.9:.25)*k;a.pitch=(a.pitch||0)-.2*k;a.drop=(a.drop||0)-.25*k;a.look=0;a.yaw=0;if(!rig.stamp){rig.stamp=1;rig.sp.drop.hit(-8);rig.legs.forEach(l=>l.want=1)}}
let viewR=false;const cueWas=[0,0],P_=(o,b)=>{for(const k in o)b[k]=o[k]};
step=(dt,t)=>{
 if(slow>0){slow-=dt;dt*=.3}
 old.step(dt,t);const fight=mode==='fight'&&F;me.g.visible=rival.g.visible=false;beamT.value=t%97;if(!NM)return;
 NM.root.visible=(!!fight||!viewR)&&!NM.blown;if(NR)NR.root.visible=(!!fight&&!(F.phase==='intro'&&F.it<I_SLAM-.8)||(!fight&&viewR))&&!NR.blown;FX.show(true);
 if(shT<1){shT=Math.min(1,shT+dt*1.7);shock.scale.setScalar(2+shT*24);ringM.opacity=(1-shT)*.8;if(shT>=1)shock.visible=false}
 if(!fight)garageCam();SCRAP.step(dt,!!fight);
 if(fight&&NR)driveFight(dt,t);else{NM.live=false;NM.y=0;NM.idle=!viewR;if(!viewR){const w=(t%8)/8,u=w>.6&&w<.9?Math.sin((w-.6)/.3*Math.PI):0;NM.pose(dt,t,0,0,0,{look:Math.sin(t*.5)*.35,pitch:.02-u*.05,yaw:u*.16,armR:u*1.5,foreXR:-u*.5,drop:-u*.1})}NM.mat.userData.u.uSoot.value=0;NM.mat.userData.u.uFlash.value.setRGB(0,0,0);
  if(NR){NR.live=false;NR.idle=viewR;NR.y=0;NR.cue[0]=NR.cue[1]=0;const w=(t%6)/6;if(viewR){NR.cue[0]=w>.6&&w<.72?1:0;NR.cue[1]=w>.8&&w<.92?1:0;const a=Object.assign({look:Math.sin(t*.5)*.3},IDLE,(NR.cfg.pose||{}).idle);NR.pose(dt,t,0,0,0,a)}NR.mat.userData.u.uSoot.value=0;NR.mat.userData.u.uFlash.value.setRGB(0,0,0)}}
 for(const g of guns){g.sp.to(0,dt);if(g.b){g.b.position.z=clamp(g.sp.x,-1.1,.2);if(g.type==='arc'){const w=fight&&F.W.find(w=>w.mount&&w.mount.slot===g.slot);g.spin+=((w&&w.beam&&w.beam.visible?16:.6)-g.spin)*Math.min(1,dt*5);g.b.rotation.z+=g.spin*dt}}}
 const pu=.8+Math.sin(t*4)*.15;NM.mat.userData.u.uPulse.value=WPN.mat.userData.u.uPulse.value=pu;WPN.mat.userData.u.uSoot.value=NM.mat.userData.u.uSoot.value*.6;WPN.mat.userData.u.uFlash.value.copy(NM.mat.userData.u.uFlash.value);if(NR)NR.mat.userData.u.uPulse.value=.85+Math.sin(t*3)*.2;
 CASES.step(dt);CHIPS.step(dt);FX.light.intensity*=Math.max(0,1-dt*9);arenaStep(dt,t);FX.step(dt)};
function driveFight(dt,t){
 fightClock+=dt;NM.live=NR.live=true;const C=NR.cfg,rx=rival.g.position.x,rz=F.lunge||F.phase!=='end'?rival.g.position.z:36,mz=me.g.position.z;NM.y=0;NR.y=F.phase==='intro'?Math.max(0,rival.g.position.y):0;
 // --- player
 const aim=Math.atan2(rx-slide,rz-mz),a={pitch:.05,yaw:aim*.55,armL:.95,armR:.95,foreXL:1.0,foreXR:1.0,look:aim*1.6};
 if(F.phase==='intro'||F.phase==='ready'){const k=F.phase==='ready'?ease(clamp(F.rdy/.55,0,1)):1;a.drop=1.15*k;a.pitch+=.2*k;a.armL-=.7*k;a.armR-=.7*k;a.look*=1-k;NM.set=1}   // powered down low, then up onto its feet for GO
 else if(NM.set){NM.set=0;NM.sp.drop.hit(7);NM.sp.pitch.hit(-1.4);NM.legs.forEach(l=>l.want=1)}
 if(F.W.some(w=>w.beam&&w.beam.visible)){a.pitch+=.09;NM.sp.shZ.hit(-dt*9);NM.sp.yaw.hit((Math.random()-.5)*dt*16)}                       // leaning into the beam
 if((F.perf||0)>(NM.perf||0)&&!NM.dead){NM.sp.drop.hit(-9);NM.sp.pitch.hit(1.6);NM.sp.lean.hit(-Math.sign(NM.vx||1)*1.4)}NM.perf=F.perf||0;   // ducks a near miss
 for(const[rig,q,hp]of[[NM,a,F.hp/F.mhp]])if(hp<.35&&!rig.dead){q.drop=(q.drop||0)+.45;q.pitch+=.1;q.armL-=.18;rig.hurt=(rig.hurt||0)-dt;if(rig.hurt<0){rig.hurt=.7+Math.random()*1.3;rig.sp.yaw.hit((Math.random()-.5)*3);rig.sp.drop.hit(-5);rig.sp.lean.hit((Math.random()-.5)*2)}}   // hurt: sags and falters
 if(F.phase==='end'&&NR.blown&&!NM.dead)salute(NM,a,NR.dead-1.9);
 if(NM.dead)dying(NM,dt,a);
 NM.pose(dt,t,slide,mz,0,a);
 const sp=Math.abs(NM.vx),jets=lv('mobility')>0;
 if(sp>15&&!NM.dead){for(const l of NM.legs){if(l.skid&&Math.random()<dt*40){FX.sparks(l.w.x,.2,l.w.z,2,6);FX.dust(l.w.x,.2,l.w.z,1,.9)}
   if(jets&&!NM.blown){NM.world(NM.n['jet'+l.S+(Math.random()<.5?0:1)],V);FX.now(FX.FE,V.x,V.y,V.z,2+Math.random(),.6,.9,1,1);if(Math.random()<dt*70)FX.glow(V.x,V.y,V.z,-NM.vx*.25,-5,-2,.2,1.7,.5,.35,.8,1,.9)}}}
 if(!NM.blown&&Math.random()<dt*(3+sp*.4)){NM.world(NM.n['exh'+(Math.random()<.5?'L':'R')],V);FX.smoke(V.x,V.y,V.z,.4,.22,3.2,.28)}
 // --- rival
 const L=F.lunge,pz=C.pose||{},b=Object.assign({pitch:.04,look:-Math.atan2(slide-rx,rz-mz)*1.4},IDLE,pz.idle),dead=NR.dead>0,A_=C.arm||['R','L'],raise=C.raise||.5;
 if(NR.guard>0)NR.guard-=dt;if(flash>.8)NR.guard=.5;if(NR.guard>0&&C.guard){b['armY'+C.guard]=.3;b['arm'+C.guard]=.12}
 if(C.guard)b['armY'+C.guard]=b['armY'+C.guard]||.16;NR.cue[0]*=1-Math.min(1,dt*6);NR.cue[1]*=1-Math.min(1,dt*6);
 if(!dead){
  if(L){const A=L.warn,B=A+L.chg,D=B+L.hold;
   if(L.t<A){const k=ease(L.t/A),w=Object.assign({drop:.75,pitch:-.12,armL:-.5,armR:-.5},pz.wind);for(const q in w)b[q]=(b[q]||0)*(1-k)+w[q]*k;NR.cue[0]=NR.cue[1]=k*.6;if(Math.random()<dt*20)FX.dust(rx,.3,rz+1.5,1,1);if(!NR.legs.length||C===RIVALS.boss)NR.world(NR.n.hips,V),FX.glow(V.x,V.y-3,V.z+1,0,-4,3,.3,2,.6,1,.3,.3,.7)}
   else if(L.t<B){P_(Object.assign({pitch:.5,drop:.35,armL:.9,armR:.9},pz.go),b);if(Math.random()<dt*60)FX.dust(rx+(Math.random()-.5)*4,.3,rz+1,1,1.4)}
   else if(L.t<D){P_(Object.assign({pitch:.3,drop:.5,armL:1.2,armR:1.2},pz.go,{pitch:.3},pz.hit),b);if(!L.bash){L.bash=1;NR.sp.kickR.hit(-40);NR.sp.kickL.hit(-40);NR.sp.pitch.hit(3)}}}
  for(let k=0;k<2;k++){const c=rival.cue[k];if(!c){cueWas[k]=0;continue}let Q=A_[k];if(Q&&NR.broken['armU'+Q])Q=A_[1-k]&&!NR.broken['armU'+A_[1-k]]?A_[1-k]:null;const KQ=Q||'RL'[k];
   if(c.kind==='hold'){const Z=F.lasers.find(q=>q.la===k),tx=Z?(Z.t<Z.warn?(Z.dir>0?-11:11):clamp(Z.beam.visible?Z.beam.position.x*2-V_l(k).x:Z.gx,-12,12)):0,an=clamp(-Math.atan2(tx-rx,rz-mz),-.4,.4);NR.cue[k]=1;
    if(Q&&!C.hold){b['armY'+Q]=an*.6;b['foreY'+Q]=an*.5;b['arm'+Q]=raise;b.yaw=an*.35;NR.sp['kick'+KQ].x=Math.max(NR.sp['kick'+KQ].x,.4+Math.random()*.3)}else{b.yaw=an*.8;b.pitch=.1}
    muzzle(k,V);if(Z){const h=Z.t<Z.warn,s=h?1.2+Z.t*3:5+Math.random()*2;FX.now(FX.GL,V.x,V.y,V.z-.3,s,1,.2,.25,1);FX.now(FX.FE,V.x,V.y,V.z-.4,s*.8,1,.7,.7,1);if(!h)FX.lit(V.x,V.y,V.z-1,0xFF3040,7)}}
   else{const up=c.t<c.Tl?ease(c.t/c.Tl):Math.max(0,1-(c.t-c.Tl)/.7);NR.cue[k]=Math.max(NR.cue[k],up);if(Q){b['arm'+Q]=(b['arm'+Q]||0)*(1-up)+raise*up;b.drop=Math.max(b.drop||0,.25*up);b.yaw=(Q==='R'?-1:1)*.12*up}else{b.pitch=-.14*up;b.drop=Math.max(b.drop||0,.3*up)}
    const S_=C.shot||['shell',0xFFB347],col=new T.Color(S_[1]);
    if(c.t<c.Tl&&c.Tl-c.t<.45){muzzle(k,V);const s=1+2.6*(1-(c.Tl-c.t)/.45);FX.now(FX.GL,V.x,V.y,V.z,s,col.r,col.g,col.b,.9)}
    if(c.fired&&!cueWas[k]){cueWas[k]=1;muzzle(k,V);FX.muzzle(V.x,V.y,V.z,2.2*NR.o.scale,S_[1],-1);if(S_[0]==='shell'||S_[0]==='rocket'){FX.sparks(V.x,V.y,V.z,6,7,-6);for(let i=0;i<4;i++)FX.smoke(V.x,V.y,V.z+i*.3,.8,.35,1.6,.45)}else FX.zap(V.x,V.y,V.z,6,S_[1],7);NR.sp['kick'+KQ].hit(34);NR.sp.pitch.hit(-1.5/NR.o.scale);NR.sp.drop.hit(-2)}
    if(!c.fired)cueWas[k]=0}}}
 else dying(NR,dt,b);
 if(F.phase==='end'&&NM.blown&&!dead)salute(NR,b,NM.dead-1.9);
 NR.pose(dt,t,rx,rz,Math.PI,b);
 if(NR.n.hov&&!NR.blown){NR.world(NR.n.hov,V);FX.now(FX.GL,V.x,V.y,V.z,5+Math.random(),1,.15,.25,.8);FX.now(FX.GL,V.x,.5,V.z,7,1,.12,.2,.5);if(Math.random()<dt*14)FX.dust(V.x,.2,V.z,1,.8)}
 if(!NR.blown&&NR.n.exhL&&Math.random()<dt*(C.puff?9:3)){NR.world(NR.n['exh'+(Math.random()<.5?'L':'R')],V);FX.smoke(V.x,V.y,V.z,C.puff?.6:.4,C.puff?.14:.22,3,C.puff?.5:.28)}
 // hits push the rival around
 const h=rival.fl.hit,dh=h-(NR.ph||0);if(dh>.04&&!dead){NR.hit(dh*(dh>.35?2.2:1.1)/NR.o.scale);if(!L)NR.shove((Math.random()-.5)*8*dh/NR.o.scale,11*dh/NR.o.scale)}NR.ph=h;
 // wounds that keep hurting: stumps spark, engines smoke
 for(const[rig,hp]of[[NM,F.hp/F.mhp],[NR,F.rHP/F.rMax]]){const u=rig.mat.userData.u;u.uSoot.value+=((1-clamp(hp,0,1))*.9-u.uSoot.value)*Math.min(1,dt*2);if(rig.dead)continue;
  for(const nm in rig.broken){if(Math.random()<dt*4){rig.stump(nm,V);FX.sparks(V.x,V.y,V.z,5,5);if(Math.random()<.5)FX.zap(V.x,V.y,V.z,3,0x9FD8FF,6)}if(Math.random()<dt*4){rig.stump(nm,V);FX.smoke(V.x,V.y,V.z,.6,.15,3,.55)}if(hp<.3&&Math.random()<dt*3){rig.stump(nm,V);FX.fire(V.x,V.y,V.z,.8)}}}
 const dg=me.mats.hull.emissiveIntensity;NM.mat.userData.u.uFlash.value.setRGB(dg*.13,dg*.004,dg*.008);const fw=dead?0:Math.min(1,flash)*.045;NR.mat.userData.u.uFlash.value.setRGB(fw,fw*.9,fw*.7);
 airborne(dt)}
const V_l=k=>muzzle(k,_v4);
/* ---------- trial screens and the FPS readout ---------- */
{const st=document.createElement('style');st.textContent=`#fps{position:fixed;left:8px;bottom:calc(max(14px,env(safe-area-inset-bottom)) + 58px);font:600 10px/1.5 var(--head);color:var(--green);text-shadow:1px 1px 0 #000;pointer-events:none;z-index:6;white-space:pre}
body.garage #fps{bottom:auto;top:calc(max(8px,env(safe-area-inset-top)) + 8px)}#trialSheet .row{margin-top:6px}#trialSheet button{font-size:9px;min-height:42px;padding:6px 4px}#trialSheet .pri{font-size:13px;min-height:50px}
#trialSheet .pick{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;margin-top:6px;align-items:stretch}#trialSheet .pick div{display:grid;align-content:center;text-align:center;background:rgba(255,255,255,.05);border-radius:6px;font:600 12px/1.25 var(--head);padding:4px}#trialSheet .pick small{font:400 11px/1.2 var(--body,inherit);opacity:.65}
#loading{position:fixed;inset:0;display:none;place-items:center;background:rgba(6,5,8,.93);z-index:30;color:#fff;font:700 14px var(--head);letter-spacing:.12em}#loading.on{display:grid}#loading i{display:block;height:3px;margin-top:10px;background:linear-gradient(90deg,transparent,var(--green),transparent);background-size:50% 100%;animation:ld 1s linear infinite}@keyframes ld{from{background-position:-60% 0}to{background-position:160% 0}}
@media (min-aspect-ratio:1/1){#trialSheet,#s-res .sheet{left:auto!important;right:max(8px,env(safe-area-inset-right));top:8px;bottom:8px!important;margin:0;width:min(46vw,400px);max-height:none!important}#s-trial .top{right:calc(min(46vw,400px) + 16px);max-width:none}}`;document.head.append(st);
 const d=document.createElement('div');d.className='scr';d.id='s-trial';d.style.inset='0';d.innerHTML='<div class="top" style="text-align:center;pointer-events:none"><h1 style="font-size:15px;line-height:1.3" id="trialName"></h1><div class="muted" style="font-size:13px" id="trialTag"></div></div><div class="sheet" id="trialSheet" style="max-height:52vh"></div>';document.body.append(d);
 const f=document.createElement('div');f.id='fps';document.body.append(f);scrs.push('trial')}
/* the glow and film colour cost the most, so a slow phone loses them first (src/realism fills these in) */
let setLens=()=>{},easeOff=()=>false,tooSlow=false;
/* phone on its side: the menu stands on the right, so the mech moves over to the left */
function sideView(on){const w=host.clientWidth,h=host.clientHeight;if(on&&w>=h)cam.setViewOffset(w,h,Math.min(w*.46,400)/2,0,w,h);else if(cam.view){cam.clearViewOffset();cam.aspect=w/h;cam.updateProjectionMatrix()}}
{const s0=step;step=(dt,t)=>{s0(dt,t);sideView(mode!=='fight'&&['s-trial','s-res','s-dmenu'].some(i=>$(i)&&$(i).classList.contains('on')))}}
/* LOW, MID and ULTRA are three separate builds (src/looks/loader.js); the menu picks travel with the reload */
const LK=window.SCLOOK,lookState=()=>[G.chassis||'bruiser',foe,arenaD,kit,G.paint||0].join('.');
const lookRow=()=>LK?`<div class="row" role="group" aria-label="Graphics">${LK.NAMES.map(n=>`<button data-act="tGfx" data-i="${n}" class="${LK.cur===n?'sel':''}">${n.toUpperCase()}</button>`).join('')}</div>`:'';
const FPS=(()=>{let last=0,n=0,t0=0,cur=0,on=false,secs=[],lowT=0,cap=1.75;
 const want=()=>Math.min(devicePixelRatio||1,LOOK.sharp?cap:1.25);
 function res(){if(pixI)return;R.setPixelRatio(want());R.setSize(host.clientWidth,host.clientHeight,false)}
 new ResizeObserver(res).observe(host);
 function tick(now){requestAnimationFrame(tick);if(document.hidden){t0=now;n=0;return}n++;if(now-t0>=1000){cur=Math.round(n*1000/(now-t0));if(now-t0<1600){if(on)secs.push(cur);
    // protect the fight: if it runs slow for 3 seconds, draw fewer pixels
    lowT=cur<42?lowT+1:0;if(on&&lowT>=2&&LOOK.sharp&&easeOff()){lowT=0}else if(on&&lowT>=3&&LOOK.sharp&&cap>1){cap=Math.max(1,cap-.25);lowT=0;res()}else if(on&&lowT>=4&&LOOK.sharp){LOOK.sharp=false;lowT=0;tooSlow=true;applyDetail()}}
   n=0;t0=now;$('fps').textContent='FPS '+cur+'\n'+want().toFixed(2)+'x'}}
 requestAnimationFrame(tick);
 return{res,begin(){secs=[];on=true},end(){on=false},stats(){const s=secs.slice(1);if(!s.length)return null;return{avg:Math.round(s.reduce((a,b)=>a+b,0)/s.length),low:Math.min(...s),px:want()}}}})();
const KITS=[['STARTER',[['blaster',1],null,null,null]],['MEDIUM',[['blaster',2],['slug',1],['armour',1],['mobility',1]]],['HEAVY',[['slug',3],['blaster',3],['rocket',3],['arc',3]]],['BOLT-ONS',[['rocket',2],['arc',2],['armour',2],['earner',2]]]];
let kit=1,arenaD=1,foe=8;const runs=[],TIERN=['EASY','STANDARD','HARD','DEADLY','FINAL BOSS'];
function setKit(i){kit=i;const mk=q=>q&&{type:q[0],lvl:q[1],paid:0,val:COST[q[0]].slice(0,q[1]).reduce((a,b)=>a+b,0)};G.slots=KITS[i][1].map(mk);G.hpLoss=0;G.bill=0;G.wounds=[];G.ejects=3;G.cash=0;G.done=false;applyMyLoadout()}
const slotTxt=()=>KITS[kit][1].map(q=>q?SHORT[q[0]]+' '+q[1]:'').filter(Boolean).join(' + ');
const foeName=()=>RDX[foe]?RDX[foe].name:'';
/* nothing from the arena floor or air may follow the mech into the garage */
function sweep(){SCRAP.clear();BURN.clear();CHIPS.clear();CASES.clear();CHIPS.step(0);CASES.step(0);FX.clear();shock.visible=false}
function trialMenu(){
 if(LK&&tooSlow&&LK.slower(lookState()))return;
 sweep();if(NM)MARKS.clear(NM);if(NR)MARKS.clear(NR);G.day=arenaD;if(NM)NM.reset();if(NR)NR.reset();mode='garage';
 const pick=(a,big,small)=>`<div class="pick"><button data-act="${a}" data-i="-1" aria-label="Previous">◀</button><div>${big}<small>${small}</small></div><button data-act="${a}" data-i="1" aria-label="Next">▶</button></div>`;
 $('trialName').textContent=viewR?foeName():CHA().n;$('trialTag').textContent=viewR?TIERN[foe/3|0]+' rival':slotTxt().toLowerCase();
 $('trialSheet').innerHTML=`<button class="pri" data-act="tGo" style="width:100%">FIGHT</button>${pick('tMe',CHA().n,'your mech')}${pick('tFoe',foeName(),TIERN[foe/3|0].toLowerCase()+' rival')}${pick('tArena',ARN[arenaD-1],'arena')}
 <div class="row">${KITS.map((k,i)=>`<button data-act="tKit" data-i="${i}" class="${kit===i?'sel':''}">${k[0]}</button>`).join('')}</div>
 <div class="row" id="trialMisc"><button data-act="tPaint">PAINT: ${PAINTS[G.paint||0][0]}</button>${LK?'':`<button data-act="tSharp">DETAIL: ${LOOK.sharp?'SHARP':'FAST'}</button>`}<button data-act="snd">${sndTxt()}</button></div>
 ${LK?`<h2 style="margin-top:8px">GRAPHICS</h2>${lookRow()}`:''}
 <div class="muted" style="font-size:12px;margin-top:6px">${LK&&LK.note?'<b>Graphics were turned down because this phone was struggling. You can change it back.</b> ':''}Drag to turn the mech. Nothing here touches your real run.</div>`;
 show('trial');document.body.classList.add('garage')}
const foeType=()=>['easy','std','hard','deadly'][foe/3|0];
Object.assign(A,{
 tGo(){viewR=false;document.body.classList.remove('garage');setKit(kit);G.day=arenaD;let o;if(foe===12)o=bossOpp();else{o=opponent(foeType(),4);o.variant=foe%3;o.name=foeName()}const p=startFight(o);return p},
 tKit(el){viewR=false;setKit(+el.dataset.i);trialMenu()},tMe(el){viewR=false;G.chassis=CHK[(CHK.indexOf(G.chassis||'bruiser')+ +el.dataset.i+3)%3];applyMyLoadout();trialMenu()},
 tFoe(el){viewR=true;foe=(foe+ +el.dataset.i+RKEY.length)%RKEY.length;setRival(foe/3|0,foe%3);trialMenu()},
 tPaint(){viewR=false;G.paint=((G.paint||0)+1)%PAINTS.length;applyMyLoadout();trialMenu()},tArena(el){arenaD=(arenaD-1+ +el.dataset.i+ARN.length)%ARN.length+1;trialMenu()},tSharp(){LOOK.sharp=!LOOK.sharp;applyDetail();trialMenu()},tGfx(el){const k=el.dataset.i;if(LK&&k!==LK.cur)LK.set(k,lookState())},tBack(){viewR=false;trialMenu()}});
function applyDetail(){setLens(LOOK.sharp);sun.shadow.mapSize.set(LOOK.sharp?2048:1024,LOOK.sharp?2048:1024);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}applyEnv();FPS.res()}
function trialResult(){
 crackDraw(0);const k=F.kind,s=FPS.stats();if(k==='destroyed')viewR=true;   // the winner poses
 bolts.forEach(b=>S.remove(b));bolts.length=0;sweep();
 if(s)runs.push(`${foeName()}, ${LK?LK.cur:LOOK.sharp?'sharp':'fast'}, ${ARN[arenaD-1].toLowerCase()}: <b>${s.avg} FPS</b>, lowest ${s.low} (${s.px.toFixed(2)}x)`);
 $('resSheet').innerHTML=`<h1 style="color:${k==='win'?'var(--green)':'var(--red)'}">${{win:'VICTORY',buzzer:'LOST ON THE BUZZER',eject:'EJECTED',destroyed:'DESTROYED'}[k]}</h1><div class="hr"></div><h2>SPEED ON THIS PHONE</h2><div class="big">${runs.slice(-4).map(r=>`<div style="margin:4px 0">${r}</div>`).join('')||'Fight was too short to measure.'}</div><div class="muted" style="font-size:13px;margin-top:4px">Tell us these numbers. A screenshot is perfect.</div><div class="row" style="margin-top:10px"><button data-act="tBack">MENU</button><button class="pri" data-act="tGo" style="flex:2">FIGHT AGAIN</button></div>`;
 show('res');mode='garage';document.body.classList.add('garage')}
/* ---------- start ---------- */
function trialBoot(){newRun('TRIAL');testMode=true;
 if(LK&&LK.state){const q=LK.state.split('.'),n=(i,m)=>clamp(q[i]|0,0,m);if(CHK.includes(q[0]))G.chassis=q[0];foe=n(1,RKEY.length-1);arenaD=clamp(q[2]|0,1,ARN.length);kit=n(3,KITS.length-1);G.paint=n(4,PAINTS.length-1)}
 setKit(kit);setRival(foe/3|0,foe%3);loadArena(-1);trialMenu();
 Object.defineProperties(window.__sc,Object.getOwnPropertyDescriptors({get NM(){return NM},get NR(){return NR},LOOK,FX,R,T,trialMenu,A,get mode(){return mode},cam,S,get step(){return step},startFight:o=>startFight(o),endFight:k=>endFight(k),setKit,get slow(){return slow},sl:x=>{slideT=x},SCRAP,BURN,CHIPS,PLACE,RKEY,setPlayer,setFoe,loadArena,PACKS,CROWD,roster:()=>({mechs:CHK.length,rivals:RDX.length,keys:RKEY.length,arenas:ARN.length}),view:(r,y)=>{viewR=r;yaw=y},pick:(m,f,a)=>{G.chassis=m;foe=f;arenaD=a}}))}
/* ---------- places: each arena is ray-traced in Blender from the fight camera's seat, then wrapped back over its own shape ----------
 So the phone draws one textured surface instead of a whole stadium, and spends its time on the mechs.
 pack: plate (what the camera sees), wide (all round, for landscape), env (small, for reflections in the armour),
 grid / wgrid (where each part of the picture sits in 3D), info (lights, crowd rows, screens, weather). */
const PLACE={g:new T.Group(),cur:-9,want:-9,info:{}};S.add(PLACE.g);
FND.forEach(o=>S.remove(o));ARENAS.forEach(A=>S.remove(A.g));stad.update=()=>{};
const hemi=new T.HemisphereLight(0xffffff,0x221a16,.35),sun=new T.DirectionalLight(0xffffff,2);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-20,right:20,top:34,bottom:-34,near:5,far:120});sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;sun.shadow.radius=2.4;S.add(hemi,sun,sun.target);
const shadowM=new T.ShadowMaterial({opacity:.55,depthWrite:false,fog:false}),shadowFl=new T.Mesh(new T.PlaneGeometry(90,110).rotateX(-Math.PI/2),shadowM);shadowFl.receiveShadow=true;shadowFl.position.set(0,.015,14);shadowFl.renderOrder=1;S.add(shadowFl);
/* e: soft edge for the main picture. Its uv is carried in screen space (times w, then divided) so straight beams stay straight where depth jumps. */
const picM=e=>new T.ShaderMaterial({uniforms:{m:{value:null},k:{value:1},e:{value:e}},blending:T.CustomBlending,depthWrite:false,depthTest:false,side:T.DoubleSide,vertexShader:'varying vec3 q;uniform float e;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);float w=e>0.?gl_Position.w:1.;q=vec3(uv*w,w);}',fragmentShader:'uniform sampler2D m;uniform float k,e;varying vec3 q;void main(){vec2 u=q.xy/q.z;gl_FragColor=vec4(texture2D(m,u).rgb*k,e>0.?smoothstep(0.,e,u.x)*smoothstep(0.,e,1.-u.x)*smoothstep(0.,e,1.-u.y):1.);}'});
const plate=new T.Mesh(new T.BufferGeometry(),picM(.06)),wide=new T.Mesh(new T.BufferGeometry(),picM(0));plate.renderOrder=-9;wide.renderOrder=-10;for(const m of[plate,wide]){m.frustumCulled=false;PLACE.g.add(m)}
const imgTex=(u,mip)=>new Promise((ok,no)=>{const im=new Image(),t=new T.Texture(im);t.generateMipmaps=!!mip;t.minFilter=mip?T.LinearMipmapLinearFilter:T.LinearFilter;t.anisotropy=mip?4:1;im.onload=()=>{t.needsUpdate=true;ok(t)};im.onerror=()=>no(new Error('picture'));im.src=u});
/* grid: nx,ny then x,y,z of every corner as 16-bit numbers */
function gridGeo(d){const a=new Int16Array(unb64(d.b)),k=d.k,n=(d.nx+1)*(d.ny+1),p=new Float32Array(n*3),u=new Float32Array(n*2),I=[];for(let i=0;i<n*3;i++)p[i]=a[i]*k;
 for(let j=0;j<=d.ny;j++)for(let i=0;i<=d.nx;i++){const q=j*(d.nx+1)+i;u[q*2]=i/d.nx;u[q*2+1]=1-j/d.ny;if(i<d.nx&&j<d.ny)I.push(q,q+d.nx+1,q+1,q+1,q+d.nx+1,q+d.nx+2)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('uv',new T.BufferAttribute(u,2));g.setIndex(new T.BufferAttribute(new Uint16Array(I),1));return g}
const ENVS={};let pmrem=null;
/* reflections: the arena's own surroundings, with its lamps pushed back up to real brightness */
function envFrom(tx,boost){pmrem=pmrem||new T.PMREMGenerator(R);const s=new T.Scene(),m=new T.Mesh(new T.SphereGeometry(50,40,24),new T.ShaderMaterial({uniforms:{m:{value:tx},b:{value:boost}},side:T.BackSide,vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform sampler2D m;uniform float b;varying vec3 d;void main(){vec3 n=normalize(d);vec2 u=vec2(.5-atan(n.x,n.z)/6.28318,asin(clamp(n.y,-1.,1.))/3.14159+.5);vec3 c=pow(texture2D(m,u).rgb,vec3(2.2));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*(1.+b*l*l*l),1.);\n#include <encodings_fragment>\n}'}));s.add(m);
 const t=pmrem.fromScene(s,.012).texture;m.geometry.dispose();m.material.dispose();tx.dispose();return t}
const arenaReady=i=>PLACE.cur===i;
const LANDS=()=>cam.aspect>=.8;
const PNAME=i=>i<0?'garage':'arena'+i;
async function loadArena(i){PLACE.want=i;const ld=LANDS();if(PLACE.cur===i&&PLACE.land===ld)return;let pk=null;try{pk=await need(PNAME(i))}catch(e){console.error(e)}if(PLACE.want!==i||(PLACE.cur===i&&PLACE.land===ld))return;PLACE.land=ld;const side=ld&&pk&&pk.land;
 if(!pk){PLACE.cur=i;PLACE.info={};if(!ENV.value){ENV.value=makeEnv();applyEnv()}return}
 const[a,b,e]=await Promise.all([imgTex(side?pk.land:pk.plate,1),pk.wide?imgTex(pk.wide):null,ENVS[i]?null:imgTex(pk.env)]);if(PLACE.want!==i){a.dispose();b&&b.dispose();return}
 for(const[m,t,g]of[[plate,a,side?pk.lgrid:pk.grid],[wide,b,pk.wgrid]]){if(m.material.uniforms.m.value)m.material.uniforms.m.value.dispose();m.geometry.dispose();m.visible=!!t;if(t){m.material.uniforms.m.value=t;m.geometry=gridGeo(g)}}
 const q=PLACE.info=pk.info;PLACE.cur=i;if(!ENVS[i])ENVS[i]=envFrom(e,q.boost===undefined?7:q.boost);ENV.value=ENVS[i];applyEnv();
 hemi.color.setHex(q.hemi[0]);hemi.groundColor.setHex(q.hemi[1]);hemi.intensity=q.hemi[2];sun.color.setHex(q.key[0]);sun.intensity=q.key[1]*.78;sun.position.set(...q.key[2]);sun.target.position.set(0,0,12);sun.position.z+=12;shadowM.opacity=q.shade||.55;S.background=new T.Color(q.bg||0);S.fog=null;AIR.dust=q.dust||[.8,.68,.58];
 CROWD.build(q);LIVE.build(q)}
function applyEnv(){for(const m of MATSALL){m.envMap=LOOK.sharp?ENV.value:ENV.value;m.envMapIntensity=PLACE.info.envI||1;m.needsUpdate=true}for(const b of[CASES,CHIPS]){b.m.material.envMap=ENV.value;b.m.material.envMapIntensity=.5;b.m.material.needsUpdate=true}}
bnd.children.forEach((o,i)=>{o.scale.x=i%2?.36:.5;o.scale.y=.3});
setArena=i=>{curArena=i;const tc=i===0?0xFF8A3D:ARENAS[i-1].meta.tc;bndCore.color.setHex(tc);bndGlow.forEach(m=>m.color.setHex(tc))};
/* ---------- crowd: our own rendered people, moved entirely by the graphics chip ---------- */
const CROWD=(()=>{let mesh=null,tex=null;const U={m:{value:null},t:{value:0},ex:{value:.3},l0:{value:new T.Color(1,1,1)},l1:{value:new T.Color(1,1,1)}};
 const mat=new T.ShaderMaterial({uniforms:U,vertexShader:`attribute vec4 iA;attribute vec4 iB;uniform float t,ex;varying vec2 u;varying vec3 col;varying float sh;uniform vec3 l0,l1;
void main(){float ph=iB.x,sp=2.+fract(ph*7.3)*3.,hop=max(0.,sin(t*sp+ph*40.)),up=step(.62-ex*.55,fract(ph*3.7+floor(t*.5+ph)*.31));vec3 p=iA.xyz;p.y+=hop*(.06+ex*.75);
 float fr=up>.5?(sin(t*sp*1.6+ph*9.)>0.?2.:3.):(fract(ph*5.1+floor(t*.7+ph*3.)*.37)>.5?1.:0.);
 vec4 c=viewMatrix*vec4(p,1.);c.xy+=vec2(position.x*1.45,(position.y+.5)*2.2)*iA.w;gl_Position=projectionMatrix*c;u=vec2((floor(iB.y)*4.+fr+position.x+.5)/16.,1.-(floor(iB.z)+.5-position.y)/2.);
 vec3 h=clamp(abs(fract(iB.w+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);col=mix(vec3(1.),h,.22)*(.55+.75*pow(fract(ph*11.),1.6));sh=mix(.55,1.1,fract(ph*17.));col*=1.;vec3 L=mix(l0,l1,smoothstep(-34.,34.,p.x+12.*sin(t*.5+p.z*.06)));sh*=1.;col=col;vL=L*sh*(1.+ex*.5);}`.replace('varying float sh;','varying float sh;varying vec3 vL;'),
  fragmentShader:'uniform sampler2D m;varying vec2 u;varying vec3 col,vL;void main(){vec4 c=texture2D(m,u);if(c.a<.5)discard;float cloth=step(c.g+.10,c.b*1.)*step(c.r+.10,c.b);vec3 q=mix(c.rgb,vec3(c.b)*col*1.15,cloth);gl_FragColor=vec4(q*vL*1.7,1.);}'});
 return{U,build(q){if(mesh){PLACE.g.remove(mesh);mesh.geometry.dispose();mesh=null}if(!q.crowd||!q.crowd.length)return;const d=[],r=mulberry(q.seed||5);
   for(const c of q.crowd){const[x,z,ax,az,bx_,bz,len,rows,rowD,rowH,y0,sp]=c;for(let k=0;k<rows;k++)for(let i=0;i<len/sp;i++){if(r()<(q.empty||.1))continue;const s=(i+.5+(r()-.5)*.5)*sp;d.push([x+ax*s+bx_*k*rowD,y0+k*rowH,z+az*s+bz*k*rowD,.98+r()*.24,r(),r()*4|0,r()*2|0,r()])}}
   d.sort((a,b)=>b[2]-a[2]);const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3));g.setIndex([0,1,2,0,2,3]);
   g.setAttribute('iA',new T.InstancedBufferAttribute(new Float32Array(d.flatMap(q=>q.slice(0,4))),4));g.setAttribute('iB',new T.InstancedBufferAttribute(new Float32Array(d.flatMap(q=>q.slice(4))),4));g.instanceCount=d.length;mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.renderOrder=-5;this.at=d;U.l0.value.setRGB(...(q.crowdL||[1,1,1]));U.l1.value.setRGB(...(q.crowdR||q.crowdL||[1,1,1]));PLACE.g.add(mesh);
   if(!tex)need('crowd').then(p=>imgTex(p.img,1)).then(t=>{tex=U.m.value=t})},
  step(dt,t){U.t.value=t%600;U.ex.value+=(clamp(stad.ex,0,1)-U.ex.value)*Math.min(1,dt*5);stad.decay(dt);if(mesh&&this.at&&Math.random()<dt*(1.5+stad.ex*16)){const p=this.at[Math.random()*this.at.length|0];FX.emit(0,FX.FE,p[0],p[1]+1.6,p[2]-.3,0,0,0,.12,4,2.4,1,1,1,1,1)}}}})();
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* ---------- things that move in the arena: screens, weather, lamps, traffic, fish ---------- */
const LIVE=(()=>{let items=[];const g=new T.Group();PLACE.g.add(g);
 const cv=document.createElement('canvas');cv.width=512;cv.height=192;const cx=cv.getContext('2d'),st=new T.CanvasTexture(cv);
 // points drifting through a box, looped in the shader
 const drift=(o)=>{const N=o.n,p=new Float32Array(N*3),r=mulberry(9);for(let i=0;i<N*3;i++)p[i]=r();const ge=new T.BufferGeometry();ge.setAttribute('position',new T.BufferAttribute(p,3));const lines=o.len>0;if(lines){const q=new Float32Array(N*6),e=new Float32Array(N*2);for(let i=0;i<N;i++){q.set([p[i*3],p[i*3+1],p[i*3+2],p[i*3],p[i*3+1],p[i*3+2]],i*6);e[i*2+1]=1}ge.setAttribute('position',new T.BufferAttribute(q,3));ge.setAttribute('e',new T.BufferAttribute(e,1))}
  const m=new T.ShaderMaterial({uniforms:{t:beamT,v:{value:new T.Vector3(...o.v)},lo:{value:new T.Vector3(...o.lo)},sz:{value:new T.Vector3(...o.size)},c:{value:new T.Color(o.c)},a:{value:o.a},s:{value:o.s||1},w:{value:o.wob||0},len:{value:o.len||0}},transparent:true,depthWrite:false,blending:o.solid?T.NormalBlending:T.AdditiveBlending,
   vertexShader:(lines?'attribute float e;':'const float e=0.;')+'uniform float t,s,w,len;uniform vec3 v,lo,sz;varying float f;void main(){vec3 q=fract(position+v*t*(.7+.6*fract(position.x*91.))/sz);q=lo+q*sz;q.x+=sin(t*1.3+position.y*40.)*w;q+=v*len*e*.02;f=fract(position.z*57.);vec4 c=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*c;gl_PointSize=clamp(s*'+(innerHeight*1.4).toFixed(0)+'./-c.z,1.,26.);}',
   fragmentShader:'uniform vec3 c;uniform float a;varying float f;void main(){'+(lines?'float d=1.;':'vec2 p=gl_PointCoord-.5;float d=smoothstep(.5,.1,length(p));')+'gl_FragColor=vec4(c,a*d*(.4+.6*f));}'});
  const o_=lines?new T.LineSegments(ge,m):new T.Points(ge,m);o_.frustumCulled=false;o_.renderOrder=6;return o_};
 const K={
  screen(o){const m=new T.Mesh(new T.PlaneGeometry(o.w,o.h),new T.MeshBasicMaterial({map:st,toneMapped:false,fog:false,depthWrite:false}));m.position.set(...o.p);m.rotation.y=o.ry===undefined?Math.PI:o.ry;m.renderOrder=-6;g.add(m);return{lap:1}},
  drift(o){g.add(drift(o));return null},
  // glow that breathes or flickers over a baked lamp
  lamp(o){return{step(dt,t){const k=o.f==='fire'?.7+.3*Math.sin(t*13+o.p[0])*Math.sin(t*7.7):o.f==='bad'?(Math.sin(t*9)*Math.sin(t*2.3)>.55?.15:1):.75+.25*Math.sin(t*(o.hz||2)+o.p[0]);FX.now(FX.GL,o.p[0],o.p[1],o.p[2],o.s,o.c[0]*k,o.c[1]*k,o.c[2]*k,o.a||.6);if(o.f==='fire'&&Math.random()<dt*7)FX.fire(o.p[0],o.p[1],o.p[2],o.s*.22)}}},
  beam(o){const m=new T.MeshBasicMaterial({color:o.c,transparent:true,opacity:o.a||.08,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false,toneMapped:false});m.onBeforeCompile=s=>{s.vertexShader='varying float hh;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nhh=uv.y;');s.fragmentShader='varying float hh;\n'+s.fragmentShader.replace('#include <color_fragment>','diffuseColor.a*=hh*hh;')};
   const c=new T.Mesh(new T.ConeGeometry(o.r||4,o.L||70,18,1,true).translate(0,-(o.L||70)/2,0),m),p=new T.Group();p.position.set(...o.p);p.add(c);c.renderOrder=-4;g.add(p);return{step(dt,t){p.rotation.x=(o.x||0)+Math.sin(t*.55+o.p[0])*.35;p.rotation.z=Math.cos(t*.43+o.p[0]*2)*.45}}},
  laser(o){const L=[];for(let i=0;i<7;i++){const b=new T.Mesh(BEAMG,beamMat([0xFF3DDC,0x3DF0FF,0x8DFF9E][(i+o.i)%3],0,.35));b.scale.set(1,1,130);b.frustumCulled=false;b.renderOrder=-3;g.add(b);L.push(b)}const e=new T.Vector3();return{step(dt,t){L.forEach((b,i)=>{const a=(i-3)*.2+Math.sin(t*.7+o.i*2)*.5,e_=.25+Math.sin(t*.9+o.i)*.28;e.set(o.p[0]+Math.sin(a)*65,o.p[1]-Math.sin(e_)*50+8,o.p[2]-Math.cos(a)*65);b.position.set(o.p[0],o.p[1],o.p[2]).add(e).multiplyScalar(.5);b.lookAt(e);b.visible=(t*2.13|0)%8!==i})}}},
  // moving sprites on a track: cars, shuttles
  traffic(o){const r=mulberry(4),A=[];for(let i=0;i<o.n;i++)A.push({u:r(),v:(i%2?-1:1)*(.7+r()*.6),y:r(),c:o.cols[i%o.cols.length]});return{step(dt,t){for(const q of A){const u=(q.u+t*o.sp*q.v/o.len+99)%1,x=(u-.5)*o.len,y=o.p[1]+(q.v>0?0:o.dy)+q.y*o.jit,z=o.p[2]+(q.v>0?0:o.dz||0);FX.now(FX.GL,x,y,z,o.s*2.2,q.c[0],q.c[1],q.c[2],.7);FX.now(FX.ST,x,y,z,o.s*.7,1,.95,.85,.9,q.v*o.sp*3,0,0,.12);FX.now(FX.ST,x-q.v*o.s*1.5,y,z,o.s*.5,1,.15,.1,.9,-q.v*o.sp*4,0,0,.12)}}}},
  fish(o){const ge=new T.InstancedBufferGeometry();ge.setAttribute('position',new T.BufferAttribute(new Float32Array([.9,0,0,.1,.3,0,.1,-.3,0,-.7,0,0,-1.2,.34,0,-1.2,-.34,0]),3));ge.setIndex([0,1,2,1,3,2,3,4,5]);const n=o.n,a=new Float32Array(n*4),r=mulberry(3);for(let i=0;i<n;i++)a.set([r(),r(),r(),i],i*4);ge.setAttribute('iA',new T.InstancedBufferAttribute(a,4));ge.instanceCount=n;
   const m=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{t:beamT},vertexShader:'attribute vec4 iA;uniform float t;varying float l;void main(){float k=floor(iA.w/24.),dir=mod(k,2.)*2.-1.,a=t*(.1+.05*k)*dir+iA.x*1.5+k*2.;float R=34.+k*13.+iA.y*9.;vec3 p=vec3(cos(a)*R*1.2,14.+k*8.+iA.z*8.+sin(t+iA.w)*.6,40.+sin(a)*R*.55);vec2 f=vec2(-sin(a),cos(a)*.5)*dir;f=normalize(f);vec3 q=position*1.5;q.z+=sin(t*9.+iA.w-position.x*2.)*.22*(1.-position.x);vec3 w=vec3(f.x*q.x-f.y*q.z,q.y,f.y*q.x+f.x*q.z);l=.35+.65*fract(iA.w*.37);gl_Position=projectionMatrix*viewMatrix*vec4(p+w,1.);}',fragmentShader:'varying float l;void main(){gl_FragColor=vec4(vec3(.45,.75,.8)*l,1.);}'});const M_=new T.Mesh(ge,m);M_.frustumCulled=false;M_.renderOrder=-5;g.add(M_);return null}};
 let tk=0;const draw=(t,q)=>{const W=512,H=192,gr=cx.createLinearGradient(0,0,W,0),b=(t*2.13)%1,pu=Math.exp(-b*3.5),c=q.scr||['#FFB347','#FF5A2A'];cx.fillStyle='#07050a';cx.fillRect(0,0,W,H);gr.addColorStop(0,c[0]);gr.addColorStop(1,c[1]);
   if(q.eq){for(let i=0;i<40;i++){const h=20+Math.abs(Math.sin(t*3+i*.7)*Math.sin(t*1.3+i*.21))*(80+pu*50);cx.fillStyle='hsl('+((t*30+i*7)%360)+',95%,'+(38+pu*22)+'%)';cx.fillRect(i*12.8,H-h,10.5,h)}}
   cx.textAlign='center';cx.fillStyle=gr;cx.font='900 '+(q.eq?56:50)+'px Orbitron,Impact,sans-serif';const fight=mode==='fight'&&F&&F.phase!=='intro',l1=fight?(F.phase==='end'?(F.kind==='win'?'VICTORY':'K.O.'):((F.opp&&F.opp.name)||'FIGHT')):'SCRAP CAPITAL';cx.fillText(l1,W/2,q.eq?82:78,W-30);
   if(!q.eq){cx.font='700 34px Orbitron,sans-serif';cx.fillStyle='#e8f6ff';cx.fillText(fight?'ROUND '+(G?G.day:1)+'   '+Math.max(0,Math.ceil(F.lim-F.t))+'s':'TONIGHT: LIVE',W/2,128);if(fight){cx.fillStyle='#26303a';cx.fillRect(40,150,432,14);cx.fillStyle=c[1];const w=432*clamp(F.rHP/F.rMax,0,1);cx.fillRect(472-w,150,w,14)}}
   cx.fillStyle='rgba(0,0,0,.32)';for(let y=0;y<H;y+=3)cx.fillRect(0,y,W,1);st.needsUpdate=true};
 return{g,build(q){g.children.slice().forEach(c=>{g.remove(c);c.traverse(o=>{if(o.geometry&&o.geometry!==BEAMG)o.geometry.dispose()})});items=(q.live||[]).map(o=>K[o.k](o)).filter(Boolean);tk=99},
  step(dt,t){tk+=dt;const q=PLACE.info;if(tk>(q.eq?.1:.25)&&items.some(i=>i.lap)){tk=0;draw(t,q)}for(const i of items)if(i.step)i.step(dt,t)}}})();
/* ---------- wet floors: the fighters are drawn once more, upside down and faint, under the ground ---------- */
/* in the duel only your own mech has a reflection: the camera is further back and the arena costs more to draw */
const MIR=(()=>{const list=new Map(),flip=new T.Matrix4().makeScale(1,-1,1);
 const mats=new Map(),mk=r=>{const m=new T.ShaderMaterial({uniforms:{m:{value:r.map},k:{value:.3}},transparent:true,side:T.DoubleSide,vertexShader:'attribute vec3 aP;varying vec2 u;varying vec3 c;varying float h,g;void main(){u=uv;c=color;g=aP.z;vec4 w=modelMatrix*vec4(position,1.);h=-w.y;gl_Position=projectionMatrix*viewMatrix*w;}',vertexColors:true,
  fragmentShader:'uniform sampler2D m;uniform float k;varying vec2 u;varying vec3 c;varying float h,g;void main(){if(h<0.)discard;vec3 q=texture2D(m,u).rgb;vec3 o=mix(c,vec3(.05),q.b*.5)*q.r*(g>.5?1.4:.5);gl_FragColor=vec4(pow(o,vec3(.4545)),k*exp(-h*.20)*.85);}'});return m};
 const root=new T.Group();root.matrixAutoUpdate=false;S.add(root);
 return{step(){const k=LOOK.sharp?PLACE.info.wet||0:0;let used=new Set();if(k>0&&mode==='fight')for(const r of F&&F.duel?[NM]:[NM,NR]){if(!r||!r.root.visible)continue;r.root.updateMatrixWorld(true);(function go(o){if(!o.visible||o.userData.decal)return;if(o.isMesh){let q=list.get(o);if(!q){let mt=mats.get(o.material);if(!mt)mats.set(o.material,mt=mk(o.material));q=new T.Mesh(o.geometry,mt);q.matrixAutoUpdate=false;q.frustumCulled=false;q.renderOrder=.5;list.set(o,q);root.add(q)}q.material.uniforms.k.value=k;q.matrix.multiplyMatrices(flip,o.matrixWorld);used.add(o)}o.children.forEach(go)})(r.root)}
  for(const[o,q]of list)if(!used.has(o)){root.remove(q);list.delete(o)}}}})();
/* ---------- garage: the camera stays put in the workshop and the mech turns on its stand ---------- */
/* boss entrance: stand back far enough to see how big it is */
introCam=it=>{const sh=(Math.random()-.5)*shake;if(it<I_SLAM){cam.position.set(sh,6,-10);cam.lookAt(0,8,40);cam.up.set(Math.sin(it*1.3)*.07,1,0);cam.fov=60-it*1.6}
 else{const k=clamp((it-I_SLAM)/4.2,0,1),e=k*k*(3-2*k);cam.up.set(Math.sin(it*1.1)*.05,1,0);cam.position.set(sh+7-e*9,1.6+e*3.4,1-e*5);cam.lookAt(0,9+e*4.5,36);cam.fov=66-e*6}cam.updateProjectionMatrix()};
function garageCam(){const tall=cam.aspect<.8,who=viewR&&NR?NR:NM,s=who.o.scale;cam.up.set(0,1,0);cam.position.set(0,9.5,-41);cam.fov=tall?47:32;cam.lookAt(0,tall?3.2:6.5,0);cam.updateProjectionMatrix();who.root.scale.setScalar(s>1?1.12:s);who.spin=yaw}
function arenaStep(dt,t){const f=mode==='fight'&&F;wide.visible=!!PACKS[PNAME(PLACE.cur)];const intro=f&&F.phase==='intro';plate.visible=wide.visible&&!intro;if(intro)xh.visible=false;if(!f&&!PLACE.hold&&PLACE.want!==-1)loadArena(-1);if(PLACE.cur>-9&&PLACE.want===PLACE.cur&&PLACE.land!==LANDS())loadArena(PLACE.cur);sun.shadow.camera.top=f?34:20;for(const r of[NM,NR])if(r&&r.root.visible){if(!f)r.root.rotation.y=Math.PI*.82+yaw-.6;else if(r.root.scale.x!==r.o.scale)r.root.scale.setScalar(r.o.scale)}
 if(!f)step.wasG=1;CROWD.step(dt,t);LIVE.step(dt,t);MIR.step()}
/* ===== FILM LOOK: battered surfaces, light and lens =====
   In the trial (node tools/build.mjs --trial). Every part can be switched off on its own through REAL,
   so the cost of each one can be measured: ?off=surface,light,lens,fx */
const REAL=Object.assign({surface:1,light:1,lens:1,fx:1},window.__LOOK||{});
for(const k of(new URLSearchParams(location.search).get('off')||'').split(','))if(k in REAL)REAL[k]=0;
/* one small set of close-up textures shared by every mech: paint chips, scratches, smears, stencils */
const DETAIL={d:{value:null},s:{value:null}},LIGHT={fogC:{value:new T.Color(0,0,0)},fog:{value:new T.Vector2(1e4,0)},bounce:{value:new T.Color(0,0,0)},dust:{value:new T.Color(.3,.27,.22)}};
if(REAL.surface)need('real').then(p=>{for(const[k,u]of[['d',p.d],['s',p.s]])imgTex(u,1).then(t=>{t.flipY=k==='s';t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;DETAIL[k].value=t})});
if(REAL.surface){
 let seed=1;const geo0=geoOf;geoOf=(pk,m)=>{const g=geo0(pk,m),a=new Float32Array(m.nv);a.fill((seed=(seed*37+11)%389)/4);g.setAttribute('aS',new T.BufferAttribute(a,1));return g};
 const mech0=mechMat,px1='data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
 mechMat=(maskUrl,reliefUrl)=>{
  const old=mech0(px1,px1);MATSALL.delete(old);   // today's shader, kept for the speed test
  const tex=u=>{const im=new Image(),tx=new T.Texture(im);tx.flipY=false;tx.anisotropy=8;im.onload=()=>{tx.needsUpdate=true};im.src=u;return tx};
  const m=new T.MeshStandardMaterial({vertexColors:true,envMapIntensity:1,map:tex(maskUrl),normalMap:tex(reliefUrl)});m.normalScale.set(1.35,-1.35);m.envMap=ENV.value;
  const U=m.userData.u={uWear:{value:new T.Vector3(.36,1.4,0)},uSoot:{value:0},uPulse:{value:1.5},uFlash:{value:new T.Color(0,0,0)},uRim:{value:new T.Color(0,0,0)},uCore:{value:new T.Vector4(0,-99,0,1)},uCoreC:{value:new T.Color(0,0,0)},
   uDet:DETAIL.d,uSten:DETAIL.s,uFogC:LIGHT.fogC,uFog:LIGHT.fog,uBounce:LIGHT.bounce,uDust:LIGHT.dust};
  m.customProgramCacheKey=()=>REAL.surface?'real':'now';m.onBeforeCompile=s=>{if(!REAL.surface){old.onBeforeCompile(s);Object.assign(s.uniforms,U);return}Object.assign(s.uniforms,U);
   s.vertexShader='attribute vec3 aP;attribute float aS;varying vec3 vP,oP,oN,wP;varying float vS;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvP=aP;vS=aS;oP=position;oN=normal;wP=(modelMatrix*vec4(position,1.)).xyz;');
   s.fragmentShader=`varying vec3 vP,oP,oN,wP;varying float vS;uniform float uSoot,uPulse;uniform vec3 uWear,uFlash,uRim,uCoreC,uFogC,uBounce,uDust;uniform vec4 uCore;uniform vec2 uFog;uniform sampler2D uDet,uSten;
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}\n`+s.fragmentShader
    .replace('#include <map_fragment>',`vec3 mk=texture2D(map,vUv).rgb;float lit=step(.5,vP.z),paint=(1.-smoothstep(.5,.75,vP.y))*(1.-lit)*step(vP.x,.6);
 // look straight at the nearest flat side of the part, so markings and scratches never stretch
 vec3 an=abs(oN),px=dFdx(oP),py=dFdy(oP);vec2 q,gx,gy;float sg;if(an.x>an.y&&an.x>an.z){q=oP.zy;gx=px.zy;gy=py.zy;sg=-sign(oN.x);}else if(an.y>an.z){q=oP.xz;gx=px.xz;gy=py.xz;sg=-sign(oN.y);}else{q=oP.xy;gx=px.xy;gy=py.xy;sg=sign(oN.z);}
 q+=vS;vec3 dt=texture2DGradEXT(uDet,q*.21,gx*.21,gy*.21).rgb,d2=texture2DGradEXT(uDet,q.yx*.83+.37,gx.yx*.83,gy.yx*.83).rgb,d3=texture2DGradEXT(uDet,q*.067+.6,gx*.067,gy*.067).rgb;
 float gone=mk.g*.95+(dt.r-.5)*.72+(d2.r-.5)*.42+(d3.r-.5)*.40+uSoot*.10-(uWear.x-.36)*.6;
 float wear=smoothstep(.47,.53,gone)*(1.-lit),primer=smoothstep(.37,.42,gone)*(1.-wear)*(1.-lit),scr=smoothstep(.45,.95,dt.g+d2.g*.45)*(1.-lit)*(1.-wear)*smoothstep(.35,.6,dt.b+mk.g*.5);
 float dirt=clamp(mk.b*(uWear.y+uSoot*1.1)*(.35+dt.b*.9+d3.r*.7)+uSoot*.45*(1.-mk.r*.6),0.,1.)*(1.-lit*.8);
 // stencilled warnings, one in every few plates
 vec2 cs=vec2(2.3,1.15),cq=q*vec2(sg,1.)+vec2(.35,.2),ci=floor(cq/cs),cu=cq/cs-ci;float hh=h31(vec3(ci,floor(vS*4.+.5)+sg*3.)),h2=fract(hh*57.31),mark=0.;
 if(hh<.55){vec2 e=(cu-vec2(.14+.1*h2,.16))/vec2(.68,.68);if(e.x>0.&&e.x<1.&&e.y>0.&&e.y<1.){float id=floor(fract(hh*91.7)*16.);vec2 k=vec2(sg,1.)*vec2(.25,.25)/(cs*.68);mark=texture2DGradEXT(uSten,vec2((mod(id,4.)+e.x)*.25,1.-(floor(id/4.)+1.-e.y)*.25),gx*k,gy*k).r;}}
 mark*=paint*(1.-wear)*(1.-primer)*step(.30,dt.r);`)
    .replace('#include <color_fragment>',`vec3 base=vColor;float lum=dot(base,vec3(.3,.59,.11));
 base*=mix(1.,(.42+.62*dt.b)*(.55+.80*d3.b)*(.82+.36*d2.b),paint);base=mix(base,vec3(lum)*vec3(.80,.95,1.12),paint*(.12+.38*step(max(base.r,max(base.g,base.b))-min(base.r,min(base.g,base.b)),.14)));base*=mix(1.,.80+.4*dt.r,step(.5,vP.y));           // faded and sun-bleached unevenly
 vec3 ink=lum>.20?vec3(.035,.037,.045):(h2>.62?vec3(.78,.42,.05):vec3(.62,.63,.60));base=mix(base,ink,mark*.82);
 base=mix(base,mix(vec3(.17,.055,.025),vec3(.045,.043,.045),step(.35,uWear.z)<.5?d2.b:.2),primer*.8);base=mix(base,vec3(.47,.46,.45)*(.55+.6*d2.r),wear*.92);base=mix(base,base*1.5+.045,scr*.6*paint);
 vec3 wn=normalize(cross(dFdx(wP),dFdy(wP)));float dusty=smoothstep(.45,1.,wn.y)*smoothstep(.35,.75,dt.b)*.42*(1.-lit)+smoothstep(4.5,0.,wP.y)*smoothstep(.3,.8,dt.b)*.38*(1.-lit);
 base=mix(base,mix(vec3(.030,.024,.020),vec3(.14,.045,.014),max(uWear.z,smoothstep(.55,.9,d2.b)*.35)),dirt*mix(.74,.9,uWear.z));base=mix(base,uDust,dusty);
 diffuseColor.rgb=base*mk.r;`)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(mix(mix(mix(vP.x*.88+(dt.b-.5)*.46+(d3.b-.5)*.3+(d2.r-.5)*.14,.72,primer),.24+d2.b*.25,wear),.95,max(dirt*.65,dusty)),.09,1.);')
    .replace('#include <metalnessmap_fragment>','float metalnessFactor=mix(mix(vP.y,.96,wear)*(1.-primer*.8),.03,max(dirt*.75,dusty));')
    .replace('#include <emissivemap_fragment>','float hot=min(vColor.r,min(vColor.g,vColor.b))/max(vColor.r,max(vColor.g,vColor.b));totalEmissiveRadiance+=vColor*lit*uPulse*mix(.55,.80,hot)*(.7+.6*mk.r)+uFlash*(.35+.65*mk.r);{float f=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);totalEmissiveRadiance+=uRim*f*f*f*mk.r*.7*(.55+.45*normal.y);}')
    .replace('#include <aomap_fragment>',`float occ=mk.r*mk.r;reflectedLight.indirectDiffuse*=mk.r;reflectedLight.indirectSpecular*=occ;reflectedLight.directDiffuse*=smoothstep(.02,.42,mk.r);reflectedLight.directSpecular*=smoothstep(.05,.5,mk.r);
 // a thin gloss coat on clean paint: sharp reflections on top of the dull colour
 #ifdef USE_ENVMAP
 {float f=.04+.55*pow(1.-clamp(dot(normal,geometry.viewDir),0.,1.),5.);reflectedLight.indirectSpecular+=getLightProbeIndirectRadiance(geometry.viewDir,normal,.12+dt.b*.22,maxMipLevel)*f*paint*(1.-wear)*(1.-dirt)*(1.-dusty)*occ*1.15;}
 #endif
 vec3 gn=inverseTransformDirection(normal,viewMatrix);reflectedLight.indirectDiffuse+=diffuseColor.rgb*uBounce*clamp(.55-gn.y*.6,0.,1.)*exp(-wP.y*.16);   // colour thrown up by the floor
 {vec3 L=uCore.xyz-wP;float D=length(L);reflectedLight.directDiffuse+=(diffuseColor.rgb+.03)*uCoreC*(clamp(dot(gn,L/D),0.,1.)*.75+.25)*exp(-D*D/(uCore.w*uCore.w))*mk.r*(1.-lit);}`)
    .replace('#include <tonemapping_fragment>','gl_FragColor.rgb=mix(gl_FragColor.rgb,uFogC,uFog.y*(1.-exp(-max(0.,length(vViewPosition)-38.)/uFog.x))*(1.-lit*.6));\n#include <tonemapping_fragment>')};
  MATSALL.add(m);return m};
 // weathered service paint: the same colours, deeper and less like a toy
 // (pale greys take the most weathering; strong and dark colours keep their strength, so every mech is still the colour its designer chose)
 const ss=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)},keep=h=>{const r=h>>16&255,g=h>>8&255,b=h&255,m=Math.max(r,g,b)/255,s=1-Math.min(r,g,b)/255/m;const grey=m<.5?1.05:.62,strong=1.75-.93*ss(.55,.92,m);return grey+(strong-grey)*ss(.3,.62,s)};
 const paint0=paintGeo;paintGeo=(g,pal)=>{const q={};for(const k in Object.assign({},PAINT0,pal)){const d=(pal[k]||PAINT0[k]).slice();if(!d[3]&&k!=='rubber'&&k!=='mark'&&k!=='glass'){d[4]=(d[4]||1)*(d[2]>.7?.80:keep(d[0]));d[1]=Math.max(.24,d[1]*.95)}q[k]=d}paint0(g,q)}}
/* ---------- light: stronger key, coloured light from behind, real contact shadows, blasts that light the whole room ---------- */
const kick=new T.DirectionalLight(0xffffff,0);kick.position.set(14,26,70);kick.target.position.set(0,6,12);
/* per place: [key x, sky x, reflections x, backlight colour, strength, haze colour, haze length, haze max, floor bounce] */
const MOOD={'-1':[2.1,.22,.9,0x6FD0F0,1.7,0x000000,1e4,0,[.10,.085,.07]],0:[.85,.25,.55,0xFF8A3C,1.5,0x54301C,150,.55,[.30,.13,.05]],2:[1.05,.75,1.1,0xE060C8,1.0,0x2A1C52,120,.6,[.14,.06,.22]],
 1:[1.0,.45,.8,0x9CC4FF,1.6,0x24344E,190,.4,[.10,.13,.18]],3:[1.05,.5,.7,0xFFB060,1.4,0x7A4E2C,170,.5,[.30,.17,.08]],4:[.95,.6,1.0,0xB050FF,1.7,0x24123F,120,.55,[.14,.05,.20]],5:[1.0,.5,.8,0xBFE0FF,1.6,0x5F7C94,150,.5,[.12,.19,.25]],6:[1.0,.6,.85,0x50F0E0,1.5,0x0C3A48,120,.6,[.05,.17,.18]]},MOOD0=[1.3,.5,.9,0xCFE0FF,1.4,0x202428,200,.35,[.12,.11,.10]];
const SPOTS=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,2,32,32,32);r.addColorStop(0,'rgba(0,0,0,1)');r.addColorStop(.45,'rgba(0,0,0,.62)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,64,64);
 const m=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,opacity:.8,depthWrite:false,toneMapped:false}),16),d=new T.Object3D();m.frustumCulled=false;m.renderOrder=1.5;
 return{m,step(){let i=0;const put=(x,z,a,b,ry=0)=>{d.position.set(x,.035+i*.002,z);d.rotation.y=ry;d.scale.set(a,1,b);d.updateMatrix();m.setMatrixAt(i++,d.matrix)};
  for(const r of[NM,NR]){if(!r||!r.root.visible||r.y>.5)continue;const K=r.o.scale,p=r.root.position;put(p.x,p.z,11*K,9*K);r.root.updateMatrixWorld(true);if(r.legs.length)for(const l of r.legs){if(i>14||!l.ft.visible)continue;r.world(l.ft,V);const up=Math.max(0,V.y-l.ank*K)/K,s=Math.max(0,1-up*.35);put(V.x,V.z,4.6*K*s,5.6*K*s,r.root.rotation.y)}}
  while(i<16)put(0,0,0,0);m.instanceMatrix.needsUpdate=true}}})();
if(REAL.light){
 S.add(kick,kick.target,SPOTS.m);sun.shadow.radius=3.2;R.toneMappingExposure=1.15;
 const app0=applyEnv,app1=q=>{sun.intensity=q.key[1]*.78;hemi.intensity=q.hemi[2];kick.intensity=0;LIGHT.fog.value.set(1e4,0);LIGHT.bounce.value.setRGB(0,0,0)};applyEnv=()=>{app0();const q=PLACE.info;if(!q.key)return;const M=MOOD[PLACE.cur]||MOOD0;if(!REAL.light){app1(q);return}sun.intensity=q.key[1]*.78*M[0];hemi.intensity=q.hemi[2]*M[1];kick.color.setHex(M[3]);kick.intensity=M[4];for(const m of MATSALL)m.envMapIntensity=(q.envI||1)*M[2];
  LIGHT.fogC.value.setHex(M[5]).convertSRGBToLinear();LIGHT.fog.value.set(M[6],M[7]);LIGHT.bounce.value.setRGB(...M[8]);const u=q.dust||[.6,.5,.4];LIGHT.dust.value.setRGB(u[0]*u[0]*.55,u[1]*u[1]*.55,u[2]*u[2]*.55)};
 // the room itself: the picture remembers where each bit of it is, so a blast can light the real floor and walls
 const relit=m=>{m.userData.old=m.material;const e=m.material.uniforms.e.value,u=m.material.uniforms;Object.assign(u,{bp:{value:FX.light.position},bc:{value:new T.Color(0,0,0)}});m.material=new T.ShaderMaterial({uniforms:u,blending:T.CustomBlending,depthWrite:false,depthTest:false,side:T.DoubleSide,
  vertexShader:'varying vec3 q,w;uniform float e;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);float W=e>0.?gl_Position.w:1.;q=vec3(uv*W,W);}',
  fragmentShader:`uniform sampler2D m;uniform float k,e;uniform vec3 bp,bc;varying vec3 q,w;void main(){vec2 u=q.xy/q.z;vec3 c=texture2D(m,u).rgb*k;vec3 L=bp-w;float D=dot(L,L),fl=smoothstep(1.5,.2,w.y);float a=(fl*clamp(L.y+1.,0.,9.)/sqrt(D+4.)*1.5+(1.-fl)*.8)*36./(D+30.);
 vec3 l=c*c;l+=(l*2.6+.012)*bc*a;gl_FragColor=vec4(sqrt(l/(1.+l*.12)),e>0.?smoothstep(0.,e,u.x)*smoothstep(0.,e,1.-u.x)*smoothstep(0.,e,1.-u.y):1.);}`});m.userData.lit=m.material};relit(plate);relit(wide);
 const arena0=arenaStep;arenaStep=(dt,t)=>{arena0(dt,t);SPOTS.m.visible=!!REAL.light;SPOTS.step();FX.light.intensity=Math.min(FX.light.intensity,9);const b=FX.light,i=Math.min(1.7,b.intensity*.13);for(const m of[plate,wide])m.material.uniforms.bc.value.copy(b.color).multiplyScalar(i);
  for(const r of[NM,NR]){if(!r)continue;const u=r.mat.userData.u;if(!u.uCore)continue;const n=r.n.coreG||r.n.core||r.n.emblem;if(!n){u.uCoreC.value.setRGB(0,0,0);continue}r.world(n,V);u.uCore.value.set(V.x,V.y,V.z,2.0*r.o.scale);const g=lin((r.pal.glow||[0x7FF5FF])[0]);u.uCoreC.value.copy(g).multiplyScalar(1.1*u.uPulse.value)}}}
/* ---------- lens: glow round bright things, film colour, soft grain, heat shimmer ----------
 Uses plain 8-bit pictures all the way through (no half-float targets), the safest kind on phones. */
const LENS=(()=>{
 if(!REAL.lens)return null;const q=new T.Mesh(new T.PlaneGeometry(2,2),null),sc=new T.Scene(),c2=new T.OrthographicCamera(-1,1,1,-1,0,1);q.frustumCulled=false;sc.add(q);
 const mat=(f,u)=>new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 v;uniform sampler2D m;uniform vec2 px;\n'+f});
 const U=()=>({m:{value:null},px:{value:new T.Vector2()}});
 const pre=mat('vec3 g(vec2 o){vec3 c=texture2D(m,v+o*px).rgb;c*=c;float b=max(c.r,max(c.g,c.b));return c*smoothstep(.55,1.,b)*b;}void main(){gl_FragColor=vec4(sqrt((g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.25),1.);}',U());
 const dn=mat('vec3 g(vec2 o){vec3 c=texture2D(m,v+o*px).rgb;return c*c;}void main(){gl_FragColor=vec4(sqrt(g(vec2(0.))*.5+(g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.125),1.);}',U());
 const up=mat('uniform sampler2D n;uniform float a;vec3 g(vec2 o){vec3 c=texture2D(m,v+o*px).rgb;return c*c;}void main(){vec3 s=(g(vec2(-1.,0.))+g(vec2(1.,0.))+g(vec2(0.,1.))+g(vec2(0.,-1.)))*.166+(g(vec2(-.7,-.7))+g(vec2(.7,-.7))+g(vec2(-.7,.7))+g(vec2(.7,.7)))*.084;vec3 b=texture2D(n,v).rgb;gl_FragColor=vec4(sqrt(b*b+s*a),1.);}',Object.assign(U(),{n:{value:null},a:{value:.75}}));
 const end=mat(`uniform sampler2D b;uniform float t,k,sat,con;uniform vec3 lo,hi;uniform vec4 h0,h1;
float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec2 heat(vec4 h){vec2 d=(v-h.xy)*vec2(px.y/px.x,1.);float w=h.w*exp(-dot(d,d)/(h.z*h.z));return w*vec2(sin(v.y*160.-t*19.)+sin(v.y*71.+v.x*60.-t*13.),cos(v.x*120.+t*11.))*.0007;}
void main(){vec2 u=v+heat(h0)+heat(h1);vec3 c=texture2D(m,u).rgb,n=(texture2D(m,u+vec2(px.x,0.)).rgb+texture2D(m,u-vec2(px.x,0.)).rgb+texture2D(m,u+vec2(0.,px.y)).rgb+texture2D(m,u-vec2(0.,px.y)).rgb)*.25;
 c=max(vec3(0.),c+(c-n)*.38);c*=c;vec3 g=texture2D(b,u).rgb;g*=g;g*=k;c=c+g-c*min(g,vec3(1.))*.7;
 float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,sat);c=mix(c*lo,c*hi,smoothstep(.02,.55,l));c=pow(max(c,0.),vec3(con))*1.10;
 vec2 e=v-.5;c*=1.-dot(e,e)*.75;c=sqrt(clamp(c,0.,1.));c+=(r(v*917.+fract(t))-.5)*.030*(1.-l*.6);gl_FragColor=vec4(c,1.);}`,Object.assign(U(),{b:{value:null},t:{value:0},k:{value:1},sat:{value:1},con:{value:1.1},lo:{value:new T.Vector3(1,1,1)},hi:{value:new T.Vector3(1,1,1)},h0:{value:new T.Vector4(0,0,1,0)},h1:{value:new T.Vector4(0,0,1,0)}}));
 let W=0,H=0,A=null,B=[],D=[];const o={minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false,depthBuffer:false,stencilBuffer:false};
 const size=new T.Vector2(),r0=R.render.bind(R);
 function fit(){R.getDrawingBufferSize(size);if(size.x===W&&size.y===H)return;W=size.x;H=size.y;[A,...B,...D].forEach(x=>x&&x.dispose());A=new T.WebGLMultisampleRenderTarget(W,H,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,stencilBuffer:true});A.samples=4;/* a stencil buffer also buys 24-bit depth; the default 16-bit one makes thin parts flicker through each other */A.texture.encoding=T.sRGBEncoding;A.texture.generateMipmaps=false;
  B=[];D=[];for(let i=0;i<5;i++){const w=Math.max(2,W>>(i+2)),h=Math.max(2,H>>(i+2));D.push(new T.WebGLRenderTarget(w,h,o));if(i<4)B.push(new T.WebGLRenderTarget(w,h,o))}}
 const pass=(m,src,dst)=>{m.uniforms.m.value=src.texture;m.uniforms.px.value.set(1/src.width,1/src.height);q.material=m;R.setRenderTarget(dst);r0(sc,c2)};
 /* film colour per place: glow, saturation, contrast, shadow tint, highlight tint */
 const GR={'-1':[.60,.92,1.14,[.80,.98,1.10],[1.05,1.0,.93]],0:[.42,.96,1.12,[.78,.98,1.12],[1.12,1.0,.86]],2:[.42,.98,1.14,[.80,.96,1.14],[1.08,.98,.98]],
  1:[.42,.90,1.14,[.82,.96,1.12],[1.05,1.0,.95]],3:[.40,.94,1.14,[.82,.96,1.08],[1.10,1.0,.86]],4:[.40,.98,1.12,[.84,.94,1.12],[1.06,.98,1.0]],5:[.40,.90,1.14,[.84,.96,1.10],[1.05,1.0,.95]],6:[.42,.94,1.14,[.80,1.0,1.08],[1.08,1.0,.90]]},G0=[.85,.92,1.12,[.88,1,1.06],[1.06,1,.94]];
 const heat=[];const sp=new T.Vector3();
 R.render=(s,c)=>{if(s!==S||c!==cam||pixI||!REAL.lens||!R.capabilities.isWebGL2)return r0(s,c);fit();R.info.autoReset=false;R.info.reset();R.setRenderTarget(A);r0(S,cam);
  pass(pre,A,D[0]);for(let i=1;i<5;i++)pass(dn,D[i-1],D[i]);let last=D[4];for(let i=3;i>=0;i--){up.uniforms.n.value=D[i].texture;pass(up,last,B[i]);last=B[i]}
  const g=GR[PLACE.cur]||G0,u=end.uniforms;u.b.value=B[0].texture;u.t.value=clockT%50;u.k.value=g[0];u.sat.value=g[1];u.con.value=g[2];u.lo.value.set(...g[3]);u.hi.value.set(...g[4]);
  for(let i=0;i<2;i++){const h=heat[i],z=u['h'+i].value;if(!h||h.l<=0){z.w=0;continue}sp.set(h.x,h.y,h.z).project(cam);z.set(sp.x*.5+.5,sp.y*.5+.5,.04+.02*h.s,Math.min(1,h.l*1.6)*(sp.z<1?1:0))}
  pass(end,A,null);R.info.autoReset=true};
 return{heat,at(x,y,z,s){heat.unshift({x,y,z,s,l:1.1});heat.length=Math.min(heat.length,2)},step(dt){heat.forEach(h=>{h.l-=dt;h.y+=dt*3})}}})();
/* the bright film lights sit right behind the fight read-outs, so they get a soft dark band to stay readable */
{const s=document.createElement('style');s.textContent='#s-hud::before{content:"";position:absolute;left:0;right:0;top:0;height:92px;background:linear-gradient(rgba(6,5,8,.72),rgba(6,5,8,.5) 60%,transparent)}';document.head.append(s)}
/* ---------- effects: hotter blasts with flying embers and smoke trails, and fire that shows in a wet floor ---------- */
if(REAL.fx){
 const rr=mulberry(77);   // its own dice, so the fight plays out exactly as it does without the look test
 const boom0=FX.boom,st0=FX.step,trails=[],rn=a=>(rr()-.5)*2*a;
 FX.boom=(x,y,z,s)=>{boom0(x,y,z,s);for(let i=Math.max(0,FX.P.length-90);i<FX.P.length;i++){const p=FX.P[i];if(p.k===1&&p.l===p.L){p.g=.87;p.b=.76}}FX.lit(x,y+2,z,0xFF8A34,9);if(LENS)LENS.at(x,y+1,z,s);
  for(let i=0;i<Math.round(5*Math.min(2,s));i++)trails.push({x,y,z,vx:rn(13)*Math.sqrt(s),vy:7+rr()*13,vz:rn(12)*Math.sqrt(s),l:.7+rr()*.5,s:s*(.35+rr()*.3)});while(trails.length>18)trails.shift();
  for(let i=0;i<Math.round(16*s);i++)FX.emit(2,FX.ST,x,y,z,rn(15),4+rr()*17,rn(13),.5+rr()*.9,.13,.05,1,.5,.16,1,1,24,.8);
  if(y<4)for(let i=0;i<8;i++){const a=i/8*6.283;FX.emit(0,FX.SM[i%8],x+Math.cos(a)*s,.7,z+Math.sin(a)*s,Math.cos(a)*11*s,.8,Math.sin(a)*11*s,.8+rr()*.5,s*1.4,s*4.4,AIR.dust[0]*.55,AIR.dust[1]*.55,AIR.dust[2]*.55,.5,0,0,3.4,rn(3),rn(.5))}};
 FX.step=dt=>{for(let i=trails.length-1;i>=0;i--){const q=trails[i];q.l-=dt;if(q.l<=0||q.y<.2){trails.splice(i,1);continue}q.vy-=22*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;FX.now(FX.GL,q.x,q.y,q.z,q.s*2.6,1,.5,.16,Math.min(1,q.l*2));if(rr()<dt*46)FX.smoke(q.x,q.y,q.z,q.s*.62,.16,.6,.42)}
  if(LENS)LENS.step(dt);st0(dt)};
 // the same sprites again, upside down and stretched, inside the wet floor
 const m0=FX.mesh.material,m=new T.ShaderMaterial({uniforms:Object.assign({},m0.uniforms,{w:{value:.3}}),transparent:true,depthWrite:false,depthTest:false,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  vertexShader:m0.vertexShader.replace('varying float vA;','varying float vA,vH;').replace('vec4(iP.xyz,1.)','vec4(iP.x,-iP.y,iP.z,1.)').replace('vec4(iV.xyz,0.)','vec4(iV.x,-iV.y,iV.z,0.)').replace('void main(){','void main(){vH=exp(-iP.y*.10);'),
  fragmentShader:m0.fragmentShader.replace('varying float vA;','varying float vA,vH;uniform float w;').replace(/gl_FragColor=(.*?);}/,'gl_FragColor=($1)*w*vH;}')}),mesh=new T.Mesh(FX.mesh.geometry,m);
 mesh.frustumCulled=false;mesh.renderOrder=.6;S.add(mesh);const show0=FX.show;FX.show=v=>{show0(v);const k=PLACE.info.wet||0;mesh.visible=FX.mesh.visible&&k>0&&mode==='fight';m.uniforms.w.value=Math.min(.55,k*1.1+.08)}}
/* a fuller, quieter crowd: closer together and in everyday colours */
if(REAL.light){const b0=CROWD.build;CROWD.build=function(q){b0.call(this,q.crowd?Object.assign({},q,{crowd:q.crowd.map(c=>{c=c.slice();c[11]*=.7;return c}),empty:.05}):q)}}
/* ---------- speed test: freeze a busy fight and draw it several times per frame until the phone can't keep up ----------
 A phone stops at 60 frames a second however easy the picture is, so this measures how long one picture really takes. */
const SPEED=(()=>{
 const set=o=>{Object.assign(REAL,o);for(const m of[plate,wide])m.material=REAL.light?m.userData.lit:m.userData.old;applyEnv();for(const m of MATSALL)m.needsUpdate=true},next=()=>new Promise(r=>requestAnimationFrame(r));
 const frames=async(k,n)=>{for(let i=0;i<4;i++){for(let j=0;j<k;j++)R.render(S,cam);await next()}const t=performance.now();let i=0;while(i<n&&(i<3||performance.now()-t<2500)){for(let j=0;j<k;j++)R.render(S,cam);await next();i++}return(performance.now()-t)/i};   // the game itself draws one more each frame, hence k + 1 below
 const cost=async()=>{const one=await frames(1,30);let k=1,ms=one;while(k<24&&ms<Math.max(34,one*1.9)){k=Math.ceil(k*1.6);ms=await frames(k,22)}return ms/(k+1)};
 const LOOKS=[['Today\u2019s look',{surface:0,light:0,lens:0}],['+ battered metal',{surface:1,light:0,lens:0}],['+ film light and shadows',{surface:1,light:1,lens:0}],['+ glow and film colour (everything)',{surface:1,light:1,lens:1}]];
 let busy=false;
 async function run(){if(busy)return;busy=true;const box=document.createElement('div');box.style.cssText='position:fixed;left:10px;right:10px;bottom:16px;z-index:40;background:rgba(8,8,12,.92);color:#fff;border:1px solid #7a4a1c;border-radius:8px;padding:12px;font:600 15px/1.45 var(--body,sans-serif)';box.textContent='Speed test: getting a fight ready...';document.body.append(box);
  try{await A.tGo();skipIntro();let t=0;for(let i=0;i<420;i++){F.hp=F.mhp;F.rHP=F.rMax;step(1/60,t+=1/60)}hushed=true;FPS.end();const out=[];
   for(const[n,o]of LOOKS){box.textContent='Speed test: '+n+'...';set(o);await next();out.push([n,await cost()])}
   set(LOOKS[3][1]);const last=out[3][1];box.innerHTML='<b style="color:var(--green)">SPEED TEST RESULT</b> ('+R.getPixelRatio().toFixed(2)+'x)'+out.map(q=>'<div>'+q[0]+': <b>'+q[1].toFixed(1)+' ms</b></div>').join('')+'<div style="opacity:.75;font-size:13px;margin-top:4px">A smooth 60 a second needs each picture under 16.7 ms. '+(last<11?'Plenty of room.':last<16?'Just fits.':'Too slow at this setting.')+' Please send a screenshot.</div><div class="row" style="margin-top:8px"><button id="spX">CLOSE</button></div>';
   document.getElementById('spX').onclick=()=>{box.remove();hushed=false;busy=false;trialMenu()}}
  catch(e){box.textContent='The speed test could not run: '+e.message;hushed=false;busy=false;set(LOOKS[3][1]);setTimeout(()=>box.remove(),6000)}}
 return{run,set,cost,frames}})();
let hushed=false;const skipIntro=()=>{let t=0;while(F&&F.phase!=='go'&&t<20){step(1/60,t+=1/60)}};
/* the test holds the world still between pictures */
{const s0=step;step=(dt,t)=>{if(hushed)return;s0(dt,t)}}
{const m0=trialMenu;trialMenu=()=>{m0();const s=$('trialMisc');if(s)s.insertAdjacentHTML('beforeend','<button data-act="tSpeed">SPEED TEST</button>')}}
A.tSpeed=()=>SPEED.run();
setLens=v=>{REAL.lens=v?1:0};easeOff=()=>{if(!REAL.lens||(window.SCLOOK&&SCLOOK.own))return false;REAL.lens=0;return true};
trialBoot();

/* ---------- two phones on the same Wi-Fi ----------
  The HOST phone runs the rules (30-sim.js) for both players, the GUEST phone sends only its thumbs ({tx,ax,ay} 30 times a second, and a
  button tap when it happens) and draws the state it is sent (30 snapshots a second, plus the events: hits, attacks, round ends).
  The guest also moves its own mech and crosshair a little ahead of the host so its thumbs feel instant, and eases back to the host's truth.
  Link, seats, pings and re-joining come from the multiplayer-link kit (window.ML); nothing duel-specific lives in the kit. */
const NET={li:null,stage:'off',role:null,hs:null,gs:null,c:null,peer:null,pair:null,linked:false,my:{ready:false},fr:{ch:'bruiser',p:0,r:0,has:false},rin:{mx:0,mz:0,aim:0},rxT:0,pend:0,pdash:null,q:0,lastQ:-1,lastSnap:0,lastIn:0,evOut:[],gLd:false,waitBegin:false,tally:{you:0,them:0},rm:{me:false,fr:false},stale:0,lost:false,bannerKey:''};
const nowMs=()=>performance.now(),r2=v=>Math.round(v*100)/100,finN=(v,a,b,d)=>typeof v==='number'&&isFinite(v)?Math.max(a,Math.min(b,v)):d;
function netSend(d,fast){const c=NET.c;return !!c&&c.state==='open'&&c.send(d,{fast:!!fast})}
function netBanner(html,key){key=key||html;if(NET.bannerKey===key)return;NET.bannerKey=key;let el=document.getElementById('dNet');
 if(!el){el=document.createElement('div');el.id='dNet';el.style.cssText='position:fixed;left:0;right:0;top:30%;z-index:9000;text-align:center;font:700 13px/1.6 var(--head,monospace);color:#fff;text-shadow:2px 2px 0 #000;background:rgba(0,0,0,.72);padding:14px 10px;display:none';
  el.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(!b)return;const k=b.dataset.n;if(k==='quit')netQuit(true);else if(k==='scan')netRescan()});document.body.append(el)}
 el.innerHTML=html;el.style.display=html?'block':'none'}
const NB='<button data-n="quit" style="margin-top:8px;padding:10px 16px;font:inherit">QUIT TO MENU</button>';
/* ---- link ---- */
function netPair(role){if(!window.ML){alertBar('Still loading the link. Try again in a moment.');return}
 NET.role=role==='host'?'host':'guest';NET.pair=ML.pairPhones({role,title:role==='host'?'HOST A DUEL':'JOIN A DUEL',onPeer:netLinked,onCancel:()=>{if(!NET.linked)NET.stage='choose';duelMenu()}})}
function netLinked(peer){NET.peer=peer;NET.pair=null;
 if(NET.role==='host'){if(!NET.hs){NET.hs=new ML.HostSession({name:'Host'});NET.c=NET.hs.start();netWire(NET.c)}NET.hs.addPeer(peer)}
 else{if(!NET.gs){NET.gs=new ML.GuestSession({name:'Guest'});NET.c=NET.gs.start();netWire(NET.c)}NET.gs.attach(peer)}
 NET.stage='lobby';if(NET.lost){NET.lost=false}NET.rxT=nowMs();if(!DM.on)duelMenu()}
function netWire(c){
 c.on('message',(from,d)=>netMsg(d));
 c.on('players',()=>{if(NET.stage==='lobby'&&!DM.on)duelMenu()});
 c.on('open',()=>{NET.linked=true;NET.rxT=nowMs();NET.lost=false;if(DM.on){netBanner('')}else{netPick();duelMenu()}});
 c.on('back',()=>{NET.rxT=nowMs();netBanner('')});
 c.on('leave',(id,why)=>{if(why!=='left')netLost('YOUR FRIEND\'S PHONE LEFT THE LINK.')});
 c.on('drop',()=>{if(DM.on&&NET.role==='host')netLost('YOUR FRIEND\'S LINK DROPPED.')});
 c.on('reconnecting',()=>{if(DM.on&&NET.role==='guest')netLost('THE LINK DROPPED.')});
 c.on('closed',code=>{if(NET.stage!=='off')netLost('THE LINK WAS LOST.',code)})}
function netFriendHere(){const c=NET.c;return !!c&&c.list().some(p=>p.id!==c.id&&p.up)}
function netLost(msg,code){if(NET.lost||NET.stage==='off')return;
 if(!DM.on&&!DM.fin){alertBar('Your friend left. Pick HOST or JOIN to link up again.');netQuit(false);return}
 NET.lost=true;const can=!code||code==='lost';
 netBanner(msg+'<br><span style="font-weight:400">'+(can?'Scan again to carry on (your fight is paused).':'Start again from the menu.')+'</span><br>'+(can?'<button data-n="scan" style="margin:8px 6px;padding:10px 16px;font:inherit">SCAN AGAIN</button>':'')+NB)}
function netRescan(){netBanner('');NET.pair=ML.pairPhones({role:NET.role==='host'?'host':'join',title:'LINK AGAIN',onPeer:p=>{NET.lost=false;NET.stale=0;netLinked(p);netBanner('')},onCancel:()=>{NET.lost=true;NET.bannerKey='';netLost('THE LINK WAS LOST.')}})}
function netQuit(send){if(send)netSend({k:'bye'});setTimeout(()=>{try{NET.hs&&NET.hs.stop();NET.gs&&NET.gs.stop()}catch(e){}},send?150:0);
 NET.hs=NET.gs=NET.c=NET.peer=null;NET.stage='off';NET.linked=false;NET.my.ready=false;NET.fr={ch:'bruiser',p:0,r:0,has:false};NET.rm={me:false,fr:false};NET.lost=false;NET.stale=0;NET.tally={you:0,them:0};NET.waitBegin=false;
 netBanner('');DM.net=false;DM.fpaint=null;DM.seat=0;DM.on=false;DM.fin=false;duelMenu()}
function netToLobby(send){if(send)netSend({k:'menu'});NET.rm={me:false,fr:false};NET.my.ready=false;NET.fr.r=0;DM.net=false;DM.on=false;NET.stage='lobby';duelMenu()}
/* ---- lobby ---- */
function netPick(){netSend({k:'pk',ch:G.chassis||'bruiser',p:G.paint||0,r:NET.my.ready?1:0,ar:DM.arena})}
function netSheet(pick){const host=NET.role==='host';
 if(NET.stage==='choose'){$('dTag').textContent='both phones on the same Wi-Fi';
  $('dSheet').innerHTML=`<div class="muted" style="font-size:13px;margin-bottom:8px">One of you hosts, the other joins. You scan each other's code with the camera, once each way. Then you pick mechs and fight.</div><button class="pri" data-act="nHost" style="width:100%">I'M HOSTING</button><button class="pri" data-act="nJoin" style="width:100%;margin-top:6px">I'M JOINING</button><button data-act="nQuit" style="width:100%;margin-top:6px">BACK</button>`;return}
 const here=netFriendHere(),fr=NET.fr,ms=NET.c&&NET.c.latency;
 $('dTag').textContent=(here?'linked'+(ms!=null?' · '+ms+' ms':''):'waiting for your friend…')+'  ·  you '+NET.tally.you+' : '+NET.tally.them+' friend';
 $('dSheet').innerHTML=`<div class="muted" style="font-size:13px;margin-bottom:4px">FRIEND: ${here&&fr.has?CHS[fr.ch].n+' · '+(fr.r?'READY':'picking'):'joining…'}</div>${pick('dMe',CHA().n,'your mech')}${host&&ROUNDS.length>1?pick('dArena',ARN[DM.arena-1],'arena'):host?`<div class="muted" style="font-size:13px;margin-top:6px">Arena: ${ARN[DM.arena-1]}</div>`:`<div class="muted" style="font-size:13px;margin-top:6px">Arena: ${ARN[DM.arena-1]} (the host picks)</div>`}
 <div class="row"><button data-act="dPaint">PAINT: ${PAINTS[G.paint||0][0]}</button><button data-act="snd">${sndTxt()}</button></div>
 <button class="pri" data-act="nReady" style="width:100%;margin-top:6px"${here?'':' disabled'}>${NET.my.ready?'WAITING… TAP TO CANCEL':'READY'}</button><button data-act="nQuit" style="width:100%;margin-top:6px">LEAVE</button>
 <div class="muted" style="font-size:12px;margin-top:6px">Both mechs have equal stats. Best of 3 rounds.</div>`}
function netCheckStart(){if(NET.role==='host'&&NET.my.ready&&NET.fr.r&&netFriendHere()&&!DM.on&&NET.stage==='lobby')netGo()}
function netGo(){const seed=(Date.now()&0xffffff)||1;NET.mn=(NET.mn||0)+1;netLaunch(seed,true)}
function wl(src,w,m){(NET.wl||(NET.wl=[])).push([src,(w||[]).join(),m.sd,m.q|0,DM.S.round,Math.round(performance.now())]);if(NET.wl.length>60)NET.wl.shift()}
function netLaunch(seed,send){(NET.ll||(NET.ll=[])).push({seed,send,fin:DM.fin,mn:NET.mn|0,t:Math.round(performance.now())});NET.rm={me:false,fr:false};NET.my.ready=false;NET.gLd=false;NET.evOut=[];NET.lastQ=-1;NET.q=0;NET.rin={mx:0,mz:0,aim:0};NET.pend=0;NET.pdash=null;NET.stale=0;
 DM.net=true;DM.seed=seed;DM.endT=0;/* the old finished sim must not run its end-of-match timer under the new seed */DM.foe=NET.fr.ch;DM.fpaint=NET.fr.p;DM.fin=false;NET.rxT=nowMs();netBanner('');
 if(send)netSend({k:'go',ar:DM.arena,seed,mn:NET.mn});duelGo()}
function netRematch(){if(NET.rm.me)return;NET.rm.me=true;netSend({k:'rm'});const b=document.getElementById('dRm');if(b)b.textContent='WAITING FOR FRIEND…';if(NET.role==='host'&&NET.rm.fr)netGo()}
function netBegun(){if(NET.role==='guest')netSend({k:'ld'})}
/* ---- messages ----
  End-of-round, end-of-match and event messages carry the match's seed. After a link is dropped and scanned again the kit can hand a phone messages from an EARLIER match; without the seed a replayed 'end' showed the old result sheet in the middle of a new match. */
function netMsg(d){if(!d||typeof d!=='object')return;NET.rxT=nowMs();const Sm=DM.S;
 switch(d.k){
 case'pk':{NET.fr.ch=CHK.includes(d.ch)?d.ch:'bruiser';NET.fr.p=finN(d.p,0,PAINTS.length-1,0)|0;NET.fr.r=d.r?1:0;NET.fr.has=true;if(NET.role==='guest'&&ROUNDS.includes(d.ar))DM.arena=d.ar;
  if(NET.stage==='lobby'&&!DM.on)duelMenu();netCheckStart();break}
 case'go':if(NET.role==='guest'&&!DM.on||DM.fin){if(d.mn>(NET.mn||0)||d.mn===undefined){NET.mn=d.mn|0;DM.arena=ROUNDS.includes(d.ar)?d.ar:ROUNDS[0];netLaunch(finN(d.seed,1,1e9,1)|0,false)}}break;
 case'ld':NET.gLd=true;if(NET.waitBegin){NET.waitBegin=false;duelBegin()}break;
 case'in':if(NET.role==='host'){NET.rin={mx:finN(d.mx,-1,1,0),mz:finN(d.mz,-1,1,0),aim:finN(d.aim,0,4,0)|0}}break;
 case'use':if(NET.role==='host')NET.pend=1;break;
 case'dash':if(NET.role==='host')NET.pdash=[finN(d.dx,-1,1,0),finN(d.dz,-1,1,0)];break;
 case's':if(NET.role==='guest')netApply(d);break;
 case'ev':if(NET.role==='guest'&&DM.on&&Array.isArray(d.e)&&d.sd===DM.seed){Sm.ev.length=0;for(const e of d.e)if(e&&typeof e==='object'){Sm.ev.push(e);if(e.k==='end'&&Array.isArray(e.w))Sm.wins=e.w.slice(0,2);wl('ev',e.w,d)}duelEvents()}break;
 case'rnd':if(NET.role==='guest'&&DM.on&&d.sd===DM.seed){resetRound();Sm.bolts.length=0;Sm.atk.length=0;Sm.phase='ready';Sm.rdy=1.6;DM.rdyShown=0}break;
 case'end':if(NET.role==='guest'&&DM.on&&!DM.fin&&d.sd===DM.seed){if(Array.isArray(d.w)){Sm.wins=d.w.slice(0,2);wl('end',d.w,d)}duelMatchEnd()}break;
 case'rm':NET.rm.fr=true;if(NET.role==='host'&&NET.rm.me)netGo();break;
 case'menu':if(DM.on||DM.fin||NET.stage==='lobby')netToLobby(false);break;
 case'bye':alertBar('Your friend left the game.');netQuit(false);break}}
/* ---- host: the other player's input, events out, snapshots out ---- */
function netRemote(){const u=NET.pend,d=NET.pdash;NET.pend=0;NET.pdash=null;return{mx:NET.rin.mx,mz:NET.rin.mz,aim:NET.rin.aim,use:u,dash:d?1:0,dmx:d?d[0]:0,dmz:d?d[1]:0}}
const rndEv=e=>{const o={};for(const k in e)o[k]=typeof e[k]==='number'?r2(e[k]):e[k];return o};
function netOut(ev){for(const e of ev)NET.evOut.push(rndEv(e))}
const KI=['combo','laser','rocket'];
function netSnap(){const Sm=DM.S;return{k:'s',sd:DM.seed,mn:NET.mn|0,q:++NET.q,t:r2(Sm.t),ph:Sm.phase==='go'?1:Sm.phase==='ready'?0:2,rd:r2(Sm.rdy),rn:Sm.round,w:Sm.wins,wi:Sm.winner,kd:Sm.kind,
 P:Sm.P.map(p=>[r2(p.x),r2(p.z),r2(p.vx),r2(p.vz),r2(p.hp),r2(p.part.head),r2(p.part.armL),r2(p.part.armR),r2(p.part.legs),r2(p.ch),r2(p.lock),r2(p.dashCd),p.aim,p.hits,p.shots,r2(p.dashT),r2(p.dx),r2(p.dz)]),
 b:Sm.bolts.map(b=>[b.id,b.from,r2(b.t),r2(b.at),r2(b.ex),r2(b.ey),r2(b.ez)]),
 a:Sm.atk.map(a=>[a.id,KI.indexOf(a.k),a.from,r2(a.t),r2(a.pw),a.g.map(r2),a.dir,a.hit?1:0,a.dd.slice(),a.done?1:0])}}
function netTick(dt){const t=nowMs(),g=NET.role==='guest';
 if(!g){if(NET.evOut.length){netSend({k:'ev',e:NET.evOut,sd:DM.seed});NET.evOut=[]}if(t-NET.lastSnap>=33){NET.lastSnap=t;netSend(netSnap(),true)}}
 else if(t-NET.lastIn>=33){NET.lastIn=t;const li=NET.li||localInput();netSend({k:'in',mx:r2(li.mx),mz:r2(li.mz),aim:li.aim},true)}}
/* ---- guest: take a snapshot, move ahead of it between snapshots ---- */
function netApply(s){const Sm=DM.S;if(!DM.on||!s||!Array.isArray(s.P)||s.P.length!==2||s.q<=NET.lastQ)return;
 // the host is already playing a new match but this phone is still on the old result sheet (the 'go' message did not get through): join it
 // snapshots from an EARLIER match can be replayed after a re-link: never let them overwrite this one
 if(s.mn<(NET.mn||0)||(s.sd!==DM.seed&&s.mn===(NET.mn||0)))return;
 // this match is already over on this phone: late snapshots must not change the result it shows
 if(DM.fin&&s.sd===DM.seed)return;
 if(DM.fin&&s.mn>(NET.mn||0)){NET.mn=s.mn;DM.arena=DM.arena;netLaunch(s.sd,false);return}
 NET.lastQ=s.q;
 const ph=['ready','go','end'][s.ph]||'ready';Sm.phase=ph;Sm.rdy=s.rd;Sm.round=s.rn;Sm.wins=s.w;wl('s',s.w,s);Sm.winner=s.wi;Sm.kind=s.kd;if(ph!=='go'||Math.abs(Sm.t-s.t)>.12)Sm.t=s.t;
 s.P.forEach((q,i)=>{const p=Sm.P[i],mine=i===DM.my,e=Math.hypot(q[0]-p.x,q[1]-p.z);
  if(e>6||ph!=='go'){p.x=q[0];p.z=q[1]}else{const k=mine?.2:.55;p.x+=(q[0]-p.x)*k;p.z+=(q[1]-p.z)*k}
  p.vx=q[2];p.vz=q[3];p.hp=q[4];p.part.head=q[5];p.part.armL=q[6];p.part.armR=q[7];p.part.legs=q[8];p.ch=q[9];p.lock=q[10];p.dashCd=q[11];if(!mine)p.aim=q[12];p.hits=q[13];p.shots=q[14];p.dashT=q[15];p.dx=q[16];p.dz=q[17]});
 const bi=new Set(s.b.map(b=>b[0]));Sm.bolts=Sm.bolts.filter(b=>bi.has(b.id));
 for(const b of s.b){const o=Sm.bolts.find(x=>x.id===b[0]);if(!o)Sm.bolts.push({id:b[0],from:b[1],t:b[2],at:b[3],ex:b[4],ey:b[5],ez:b[6]});else if(Math.abs(o.t-b[2])>.1)o.t=b[2]}
 const ai=new Set(s.a.map(a=>a[0]));Sm.atk=Sm.atk.filter(a=>ai.has(a.id));
 for(const q of s.a){let a=Sm.atk.find(x=>x.id===q[0]);
  if(!a){a=Sm.makeAtk(KI[q[1]],q[2],q[3],q[5].slice(),q[6]);a.id=q[0];a.pw=q[4];Sm.atk.push(a)}
  else{if(Math.abs(a.t-q[3])>.15)a.t=q[3];a.g=q[5].slice()}
  a.hit=!!q[7];a.dd=q[8].slice();a.done=!!q[9]}}
function netGuestAdvance(dt){const Sm=DM.S,I=DM.my,D=Sm.D;
 if(Sm.phase==='go')Sm.t+=dt;else{NET.li=null;if(Sm.phase==='ready')Sm.rdy-=dt}
 for(const b of Sm.bolts)b.t+=dt;
 for(const a of Sm.atk){a.t+=dt;if(a.k==='laser'){const L=D.LASER;a.bang=a.t>=L.warn&&a.t<=L.warn+L.sweep?a.g[2]+a.dir*(-L.half+2*L.half*(a.t-L.warn)/L.sweep):undefined}
  if(a.k==='combo'&&a.t>=a.warn)a.done=true}
 const li=NET.li=localInput();
 for(let i=0;i<2;i++){const p=Sm.P[i];p.lock-=dt;
  if(Sm.phase!=='go')continue;
  if(i===I){Sm.move(i,dt,li);Sm.sep();p.aim=li.aim}
  else{p.x+=p.vx*dt;p.z+=p.vz*dt;Sm.fit(i)}}
 if(li.dash&&Sm.phase==='go')netSend({k:'dash',dx:r2(li.dmx),dz:r2(li.dmz)});
 if(li.use&&Sm.phase==='go'&&Sm.ready(I)){netSend({k:'use'});DU.use=0;Sm.P[I].lock=D.LOCK}}
/* ---- pause when the other phone goes quiet ---- */
function netFrozen(dt){if(!NET.c||!DM.on||NET.lost)return false;const quiet=nowMs()-NET.rxT;
 if(quiet>900){NET.stale+=dt;const s=Math.floor(NET.stale);netBanner('YOUR FRIEND\'S PHONE WENT QUIET…<br><span style="font-weight:400">The fight is paused and waits for them.</span>'+(NET.stale>5?'<br>'+NB:''),'q'+(NET.stale>5?1:0));return true}
 if(NET.stale){NET.stale=0;netBanner('')}return false}
/* ---------- two-player duel: the rules (no drawing in here) ----------
  The arena is a round floor. Every position is a real (x,z) on it, the same on both phones; each phone just looks from behind its own mech
  towards the other one. A player's input is {mx,mz,dash,aim,use}: mx slides round the other mech (circling), mz closes in or backs off,
  dash is a quick flick, aim picks the part to shoot at, use is the one attack button. The host runs this and the guest phone draws the result.
  Every number in DUEL is a DRAFT for the product owner (see docs/DUEL.md). */
const DUEL={
 HP:100,ROUND:45,WIN_ROUNDS:2,MAX_ROUNDS:5,
 R0:30,R1:17,SHRINK_AT:30,               // arena radius, and how small it gets by the end: it shrinks from SHRINK_AT seconds on
 START:13,MINSEP:11,HALF:3,              // starting distance from the middle, closest two mechs can get, half-width of a mech
 WALK:20,BACK:.7,ORBIT:24,               // closing in, backing off (x WALK), circling: units per second
 DASH_V:64,DASH_T:.17,DASH_CD:1.4,       // a dash covers about 11 units
 FIRE:.2,FLIGHT:.28,LEAD:.75,SPREAD:.9,BOLT:.6,    // shot every .2 s, travel time, how much of a mover's speed the guns lead by, random miss, base damage
 NEAR:.6,NEAR_D0:10,NEAR_D1:40,          // the closer the two are, the harder shots hit (up to +60%)
 // hit zones: [how close the shot must land to the mech's middle, damage x, charge x]
 ZONES:{body:[4.2,1,1],head:[2.5,2.2,2],arm:[3,.6,.7],legs:[3.2,.5,.7]},
 PART_CAP:16,LEG_SLOW:.5,ARM_WEAK:.5,    // damage a part takes before it is wrecked; wrecked legs: half speed; wrecked arms: attacks do half damage
 COST:60,CHARGE:2.2,CHARGE_CAP:1.3,LOCK:1.0,   // one meter; only hits that connect fill it
 CLOSE:13,FAR:25,                        // under CLOSE the button is a punch combo, over FAR it is rockets, in between a laser sweep
 COMBO:{dmg:6,reach:13,at:[.4,.7,1],rush:34,kb:[3,3,9]},   // three punches: it rushes you, each punch lands if you are within reach, the last knocks you back
 LASER:{dmg:14,warn:.8,lock:.25,sweep:.8,half:.36,len:46,w:2.8},
 ROCKET:{dmg:9,r:5.5,at:[1,1.3,1.6],lead:[0,.4,.8]}
};
const PARTY={body:8.4,head:10.4,arm:8.6,legs:3.4},AIMS=['body','head','armL','armR','legs'];
const dClamp=(v,a,b)=>v<a?a:v>b?b:v;
function duelZone(a){return a===1?'head':a===2||a===3?'arm':a===4?'legs':'body'}
function duelRng(seed){let a=seed>>>0||1;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function DuelSim(opt={}){
 const D=Object.assign({},DUEL,opt.rules||{}),rnd=opt.rng||duelRng(opt.seed||1),ev=[];
 const mk=i=>({x:0,z:i?D.START:-D.START,vx:0,vz:0,dashT:0,dashCd:0,dx:0,dz:0,hp:D.HP,part:{head:0,armL:0,armR:0,legs:0},ch:D.COST,fire:.1,lock:0,aim:0,hits:0,shots:0,dealt:0,atkDealt:0,used:0});
 const S={D,nid:0,t:0,phase:'ready',rdy:1.6,P:[mk(0),mk(1)],bolts:[],atk:[],ev,winner:-1,kind:'',round:0,wins:[0,0],shrinkSaid:false};
 const frac=(p,k)=>Math.min(1,p.part[k]/D.PART_CAP);
 S.legMul=i=>1-D.LEG_SLOW*frac(S.P[i],'legs');S.armMul=i=>1-D.ARM_WEAK*(frac(S.P[i],'armL')+frac(S.P[i],'armR'))/2;
 S.radius=(t=S.t)=>t<D.SHRINK_AT?D.R0:D.R0-(D.R0-D.R1)*Math.min(1,(t-D.SHRINK_AT)/(D.ROUND-D.SHRINK_AT));
 S.dist=()=>Math.hypot(S.P[0].x-S.P[1].x,S.P[0].z-S.P[1].z);
 /* the direction from player i to the other one, and the right-hand direction on i's screen */
 S.frame=i=>{const p=S.P[i],o=S.P[1-i];let fx=o.x-p.x,fz=o.z-p.z;const d=Math.hypot(fx,fz)||1;fx/=d;fz/=d;return{fx,fz,rx:-fz,rz:fx,d}};
 /* which attack the button would make from here */
 S.kindFor=()=>{const d=S.dist();return d<D.CLOSE?'combo':d>D.FAR?'rocket':'laser'};
 S.start=()=>{S.t=0;S.phase='go';S.bolts.length=0;S.atk.length=0;S.winner=-1;S.kind='';S.round++;S.shrinkSaid=false;
  for(let i=0;i<2;i++)Object.assign(S.P[i],mk(i));ev.push({k:'start'})};
 S.ready=i=>S.P[i].ch>=D.COST&&S.P[i].lock<=0&&S.phase==='go';
 const AT=(k,i,t,g,extra)=>Object.assign({id:++S.nid,k,from:i,to:1-i,t,g,pw:S.armMul(i),done:false,hit:false,dd:[0,0,0]},extra);
 S.makeAtk=(k,i,t,g,dir)=>{const d=k==='combo'?D.COMBO:k==='laser'?D.LASER:D.ROCKET;
  return AT(k,i,t,g,{warn:k==='combo'?D.COMBO.at[0]:k==='rocket'?0:d.warn,dir:dir||1,dur:k==='combo'?D.COMBO.at[2]+.45:k==='laser'?d.warn+d.sweep+.4:D.ROCKET.at[2]+.5})};
 function useAttack(i){const me=S.P[i],op=S.P[1-i],F=S.frame(i),k=S.kindFor();me.ch-=D.COST;me.lock=D.LOCK;me.used++;let a;
  if(k==='combo')a=S.makeAtk(k,i,0,[me.x,me.z,D.COMBO.reach]);
  else if(k==='laser')a=S.makeAtk(k,i,0,[me.x,me.z,Math.atan2(F.fx,F.fz)],rnd()<.5?1:-1);
  else{const g=[];for(const l of D.ROCKET.lead){g.push(op.x+op.vx*l,op.z+op.vz*l)}a=S.makeAtk(k,i,0,g)}
  S.atk.push(a);ev.push({k:'atk',i,a:k})}
 function boltHit(b){const j=1-b.from,op=S.P[j],me=S.P[b.from],Z=D.ZONES[b.zone];me.shots++;
  const miss=()=>ev.push({k:'miss',i:b.from,x:b.ex,y:b.ey,z:b.ez});
  if(Math.hypot(op.x-(b.tx+b.rx),op.z-(b.tz+b.rz))>=Z[0]){miss();return}
  const F=S.frame(b.from),near=1+D.NEAR*dClamp(1-(F.d-D.NEAR_D0)/(D.NEAR_D1-D.NEAR_D0),0,1),d=D.BOLT*Z[1]*near*S.armMul(b.from);
  me.hits++;me.dealt+=d;op.hp-=d;const pk=b.zone==='arm'?b.arm:b.zone;op.part[pk]+=d;
  me.ch=Math.min(D.COST*D.CHARGE_CAP,me.ch+D.CHARGE*Z[2]);
  ev.push({k:'hit',i:b.from,j,z:b.zone,pk,x:op.x-F.fx*3.2+(b.arm==='armR'?F.rx*4.2:b.arm==='armL'?-F.rx*4.2:0),y:b.ey,pz:op.z-F.fz*3.2+(b.arm==='armR'?F.rz*4.2:b.arm==='armL'?-F.rz*4.2:0),d})}
 function hurt(a,j,d,x,z){const op=S.P[j];op.hp-=d;S.P[a.from].dealt+=d;S.P[a.from].atkDealt+=d;ev.push({k:'ahit',i:a.from,j,a:a.k,d,x,z})}
 /* one mech moves: circle (mx), close in or back off (mz), or dash. Used by the host for both players and by a guest phone to move its own mech ahead of the host */
 S.move=(i,dt,u)=>{const p=S.P[i],F=S.frame(i),ox=p.x,oz=p.z;p.dashCd-=dt;
  if(u.dash&&p.dashCd<=0&&p.dashT<=0&&S.phase==='go'){let dx=(u.dmx!==undefined?u.dmx:u.mx||0),dz=(u.dmz!==undefined?u.dmz:u.mz||0);if(Math.hypot(dx,dz)<.2){dx=0;dz=-1}
   const l=Math.hypot(dx,dz);dx/=l;dz/=l;p.dx=F.rx*dx+F.fx*dz;p.dz=F.rz*dx+F.fz*dz;p.dashT=D.DASH_T;p.dashCd=D.DASH_CD;ev.push({k:'dash',i})}
  if(p.dashT>0){p.dashT-=dt;p.x+=p.dx*D.DASH_V*dt;p.z+=p.dz*D.DASH_V*dt}
  else{let mx=dClamp(u.mx||0,-1,1),mz=dClamp(u.mz||0,-1,1);const m=Math.hypot(mx,mz);if(m>1){mx/=m;mz/=m}const lm=S.legMul(i),o=S.P[1-i];
   const nd=Math.max(D.MINSEP,F.d-(mz>0?mz:mz*D.BACK)*D.WALK*lm*dt),qx=-F.fx*F.d+F.rx*mx*D.ORBIT*lm*dt,qz=-F.fz*F.d+F.rz*mx*D.ORBIT*lm*dt,ql=Math.hypot(qx,qz)||1;
   p.x=o.x+qx/ql*nd;p.z=o.z+qz/ql*nd}
  S.fit(i);p.vx=(p.x-ox)/(dt||1);p.vz=(p.z-oz)/(dt||1)};
 /* stay on the floor, and never inside each other */
 S.fit=i=>{const p=S.P[i],R=S.radius()-D.HALF,r=Math.hypot(p.x,p.z);if(r>R){p.x*=R/r;p.z*=R/r}};
 S.sep=()=>{const a=S.P[0],b=S.P[1],d=Math.hypot(a.x-b.x,a.z-b.z);if(d<D.MINSEP&&d>1e-6){const dx=a.x-b.x,dz=a.z-b.z,k=(D.MINSEP-d)/2/d;a.x+=dx*k;a.z+=dz*k;b.x-=dx*k;b.z-=dz*k;S.fit(0);S.fit(1)}};
 S.step=(dt,inp)=>{ev.length=0;
  if(S.phase==='ready'){S.rdy-=dt;if(S.rdy<=0)S.start();return S}
  if(S.phase!=='go')return S;
  S.t+=dt;
  if(!S.shrinkSaid&&S.t>=D.SHRINK_AT){S.shrinkSaid=true;ev.push({k:'shrink'})}
  for(let i=0;i<2;i++){const u=inp[i]||{};S.move(i,dt,u)}
  S.sep();
  for(let i=0;i<2;i++){const p=S.P[i],u=inp[i]||{},o=S.P[1-i],F=S.frame(i);
   p.aim=u.aim===undefined?p.aim:dClamp(u.aim|0,0,4);p.lock-=dt;p.fire-=dt;
   if(p.fire<=0){p.fire+=D.FIRE;const zone=duelZone(p.aim),sp=D.SPREAD*(.5+F.d/30),ang=rnd()*6.2832,rr=Math.sqrt(rnd())*sp,arm=p.aim===2?'armL':'armR',lead=D.FLIGHT*D.LEAD,
     rx=Math.cos(ang)*rr,rz=Math.sin(ang)*rr,tx=o.x+o.vx*lead,tz=o.z+o.vz*lead,side=zone==='arm'?(p.aim===3?1:-1)*4.2:0;
    S.bolts.push({id:++S.nid,from:i,t:0,at:D.FLIGHT,zone,arm,tx,tz,rx,rz,ex:tx+rx+F.rx*side,ey:PARTY[zone],ez:tz+rz+F.rz*side,aim:p.aim});ev.push({k:'shot',i})}
   if(u.use&&S.ready(i))useAttack(i)}
  for(let k=S.bolts.length-1;k>=0;k--){const b=S.bolts[k];b.t+=dt;if(b.t>=b.at){boltHit(b);S.bolts.splice(k,1)}}
  for(let k=S.atk.length-1;k>=0;k--){const a=S.atk[k],op=S.P[a.to],me=S.P[a.from];a.t+=dt;
   if(a.k==='combo'){const C=D.COMBO;
    if(!a.dd[2]){const F=S.frame(a.from);if(F.d>D.MINSEP+.4){me.x+=F.fx*C.rush*dt;me.z+=F.fz*C.rush*dt;S.fit(a.from);S.sep()}}
    for(let n=0;n<3;n++)if(!a.dd[n]&&a.t>=C.at[n]){a.dd[n]=1;const F=S.frame(a.from),hit=F.d<C.reach;
     if(hit){hurt(a,a.to,C.dmg*a.pw,op.x,op.z);op.x+=F.fx*C.kb[n];op.z+=F.fz*C.kb[n];S.fit(a.to)}else ev.push({k:'amiss',i:a.from,a:'combo'});
     ev.push({k:'boom',x:op.x,z:op.z,r:3,i:a.from,j:a.to,hit,big:n===2})}
    if(a.dd[2])a.done=true}
   else if(a.k==='laser'){const L=D.LASER;if(a.t<L.warn-L.lock){a.g[0]=me.x;a.g[1]=me.z;a.g[2]=Math.atan2(op.x-me.x,op.z-me.z)}
    if(a.t>=L.warn&&a.t<=L.warn+L.sweep){const u=(a.t-L.warn)/L.sweep,ang=a.g[2]+a.dir*(-L.half+2*L.half*u),qx=op.x-a.g[0],qz=op.z-a.g[1],ql=Math.hypot(qx,qz);a.bang=ang;
     let df=Math.atan2(qx,qz)-ang;df=Math.atan2(Math.sin(df),Math.cos(df));if(!a.hit&&ql<L.len&&Math.abs(df)*ql<L.w/2+D.HALF*.5){a.hit=true;hurt(a,a.to,L.dmg*a.pw,op.x,op.z)}}
    else a.bang=undefined}
   else{for(let n=0;n<3;n++){if(!a.dd[n]&&a.t>=D.ROCKET.at[n]){a.dd[n]=1;const x=a.g[n*2],z=a.g[n*2+1],hit=Math.hypot(op.x-x,op.z-z)<D.ROCKET.r+D.HALF*.4;if(hit)hurt(a,a.to,D.ROCKET.dmg*a.pw,x,z);else ev.push({k:'amiss',i:a.from,a:'rocket'});ev.push({k:'boom',x,z,r:D.ROCKET.r,i:a.from,j:a.to,hit,big:false})}}}
   if(a.t>=a.dur)S.atk.splice(k,1)}
  const h0=S.P[0].hp,h1=S.P[1].hp;
  if(h0<=0||h1<=0){S.phase='end';S.kind='ko';S.winner=h0<=0&&h1<=0?(h0>h1?0:1):h0<=0?1:0;finish()}
  else if(S.t>=D.ROUND){S.phase='end';S.kind='time';S.winner=h0>h1+.01?0:h1>h0+.01?1:S.P[0].dealt>S.P[1].dealt+.01?0:S.P[1].dealt>S.P[0].dealt+.01?1:-1;finish()}
  return S};
 function finish(){if(S.winner>=0)S.wins[S.winner]++;ev.push({k:'end',winner:S.winner,kind:S.kind,w:S.wins.slice()})}
 S.over=()=>S.wins[0]>=D.WIN_ROUNDS||S.wins[1]>=D.WIN_ROUNDS||S.round>=D.MAX_ROUNDS;
 S.next=()=>{S.phase='ready';S.rdy=1.6};
 S.threats=j=>S.atk.filter(a=>a.to===j);
 return S}
/* ---------- the computer player: the same inputs a thumb would give ----------
  skill 0..1 sets reaction time, how often it goes for the cockpit, and how well it dodges.
  opt.range: 'close' keeps hugging, 'far' keeps away, anything else mixes; opt.aim: 'body' never leaves the body. (Used to test the rules.) */
function DuelBot(i,skill=.6,rnd=Math.random,opt={}){
 const B={i,skill,react:.6-.42*skill,seen:new Map(),t:0,wait:1+rnd()*1.5,dirT:0,dir:1,mx:0,mz:0,aim:0,aimT:0,want:20,wantT:0};
 B.step=(dt,S)=>{const me=S.P[i],op=S.P[1-i],D=S.D,F=S.frame(i);B.t+=dt;
  // where it wants to stand
  B.wantT-=dt;if(B.wantT<=0){B.wantT=2+rnd()*3;B.want=opt.range==='close'?D.MINSEP+1:opt.range==='far'?34:11+rnd()*20}
  B.dirT-=dt;if(B.dirT<=0){B.dirT=.5+rnd()*(2.4-1.4*skill);B.dir=rnd()<.5?-1:1}
  const wall=Math.hypot(me.x,me.z)>S.radius()-6;
  B.mz=dClamp((F.d-B.want)/5,-1,1);B.mx=B.dir*(.55+.45*skill);
  // aim: the cockpit now and then if it is good; a leg or an arm once in a while
  B.aimT-=dt;if(B.aimT<=0){B.aimT=.7+rnd()*1.2;const r=rnd();const still=Math.hypot(op.vx,op.vz)<4+10*skill;B.aim=opt.aim==='body'?0:r<.2+.7*skill&&still?1:r<.85?0:r<.93?(rnd()<.5?2:3):4}
  // danger: only after it has seen the warning for its reaction time
  let esc=null,dash=0;const th=S.threats(i);
  for(const a of th){let seen=B.seen.get(a);if(seen===undefined){seen=B.t;B.seen.set(a,seen)}if(B.t-seen<B.react)continue;
   if(a.k==='combo'){if(!a.done){const dx=me.x-a.g[0],dz=me.z-a.g[1],l=Math.hypot(dx,dz)||1,fr=S.frame(a.from);if(fr.d<D.COMBO.reach+8)esc={x:dx/l,z:dz/l,urgent:D.COMBO.at[0]-a.t}}}
   else if(a.k==='rocket'){for(let n=0;n<3;n++)if(!a.dd[n]){const dx=me.x-a.g[n*2],dz=me.z-a.g[n*2+1],l=Math.hypot(dx,dz)||1;if(l<D.ROCKET.r+D.HALF+1.5){esc={x:dx/l,z:dz/l,urgent:D.ROCKET.at[n]-a.t};break}}}
   else if(a.k==='laser'&&!a.hit){const L=D.LASER,qx=me.x-a.g[0],qz=me.z-a.g[1],ql=Math.hypot(qx,qz);let df=Math.atan2(qx,qz)-a.g[2];df=Math.atan2(Math.sin(df),Math.cos(df));
    if(ql<L.len&&Math.abs(df)<L.half+(L.w/2+D.HALF)/ql+.12){const s=df>=0?1:-1;esc={x:Math.cos(a.g[2])*s,z:-Math.sin(a.g[2])*s,urgent:L.warn+L.sweep*.5-a.t}}}}
  if(esc){B.mx=esc.x*F.rx+esc.z*F.rz;B.mz=esc.x*F.fx+esc.z*F.fz;if(esc.urgent<.4&&me.dashCd<=0&&skill>.2)dash=1}
  else if(wall){const toC=-1/(Math.hypot(me.x,me.z)||1),m=me.x*toC,n=me.z*toC;B.mx=B.mx*.5+(m*F.rx+n*F.rz);B.mz=B.mz*.5+(m*F.fx+n*F.fz)}
  let use=0;B.wait-=dt;if(B.wait<=0&&S.ready(i)){use=1;B.wait=.3+rnd()*1.2}
  return{mx:B.mx,mz:B.mz,dash,aim:B.aim,use,dmx:B.mx,dmz:B.mz}};
 return B}
/* ---------- duel arena: a real round floor you can circle ----------
  The parts that matter to the fight are the same in all three graphics looks and are drawn here: the edge of the floor, the ring it shrinks to
  and the wall that closes in. What stands around them is up to the look:
    MID and ULTRA: 31b-round-pictures.js, round arenas rendered in Blender (tools/blender/arenas/round.py)
    LOW:           low/31a-round-low.js, simple shapes built in code */
const DA=(()=>{const g=new T.Group();g.visible=false;S.add(g);
 const walls=new T.Mesh(new T.CylinderGeometry(1,1,6,64,1,true),new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,uniforms:{c:{value:new T.Color(1,.45,.1)},a:{value:.25}},vertexShader:'varying float h;void main(){h=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform vec3 c;uniform float a;varying float h;void main(){gl_FragColor=vec4(c*h*h,a*h*h);}'}));walls.position.y=3;walls.renderOrder=3;g.add(walls);
 // painted lines: hazard dashes at the edge, red dashes where the floor will shrink to
 const line=(R,w,n,fill,col,a)=>{const m=new T.MeshBasicMaterial({color:col,transparent:true,opacity:a,depthWrite:false,toneMapped:false,fog:false});if(!n){const o=new T.Mesh(new T.RingGeometry(R-w/2,R+w/2,96),m);o.rotation.x=-Math.PI/2;o.position.y=.045;o.renderOrder=1.2;g.add(o);return}
  const im=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),m,n),d=new T.Object3D(),L=2*Math.PI*R/n*fill;for(let i=0;i<n;i++){const t=i/n*6.28318;d.position.set(Math.sin(t)*R,.05,Math.cos(t)*R);d.rotation.y=t;d.scale.set(L,1,w);d.updateMatrix();im.setMatrixAt(i,d.matrix)}im.frustumCulled=false;im.renderOrder=1.2;g.add(im)};
 line(DUEL.R0+1.2,1.5,44,.5,0xD9A92E,.8);line(DUEL.R0+1.2,.3,0,0,0x14110E,.7);line(DUEL.R1,.4,38,.5,0xFF5A40,.8);
 return{g,round:null,/* the arena for this look: {load(i), show(on,i), step(dt)} */
  load(i){return this.round.load(i)},
  /* each time a duel starts */
  show(on,i){g.visible=on;this.round.show(on,i);
   if(on){Object.assign(sun.shadow.camera,{left:-38,right:38,top:38,bottom:-38,near:5,far:170});shadowFl.position.set(0,.02,0);shadowFl.scale.set(1.15,1,1)}else{Object.assign(sun.shadow.camera,{left:-20,right:20,top:34,bottom:-34,near:5,far:120});shadowFl.position.set(0,.015,14);shadowFl.scale.set(1,1,1)}sun.shadow.camera.updateProjectionMatrix()},
  step(dt){if(g.visible)this.round.step(dt)},
  /* the edge of the floor you can stand on: it closes in during the last seconds */
  edge(R,hot){walls.scale.set(R,1,R);walls.material.uniforms.a.value=.18+hot*.5;walls.material.uniforms.c.value.setRGB(1,.45-.3*hot,.1-.06*hot)}}})();
/* which arenas have been made round so far (filled in by tools/build.mjs from assets/rounds), as numbers for DM.arena */
const ROUNDS=window.SCROUNDS||[4];
/* ---------- MID and ULTRA: round arenas rendered in Blender ----------
  The duel camera always sits at the same height and only moves sideways, so each arena is three pictures wrapped round fixed shapes:
  the pit (barrier, boards and stands, cut out), the backdrop behind it, and the floor from above.
  The sizes here must match tools/blender/arenas/round.py. */
DA.round=(()=>{const FR=58,EYE=22,NEAR=[-24,4],FAR=[-16,40],g=new T.Group();DA.g.add(g);let cur=-1,pack=null,hold=null;const ENV2={};
 const bc={value:new T.Color(0,0,0)},bp={value:new T.Vector3()};
 // blasts light up the real walls and floor
 const glow='vec3 lit(vec3 c,vec3 w,vec3 n){vec3 L=bp-w;float D=dot(L,L);vec3 l=c*c;l+=(l*2.4+.01)*bc*(n.y>.5?clamp(L.y+1.,0.,9.)/sqrt(D+4.)*1.5:.8)*36./(D+30.);return sqrt(l/(1.+l*.1));}\n';
 // CustomBlending keeps these in the first drawing pass, behind the crowd and the mechs, and still lets the cut-out edges blend
 const picM=()=>new T.ShaderMaterial({uniforms:{m:{value:null},bc,bp},blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,depthWrite:false,depthTest:false,side:T.DoubleSide,vertexShader:'varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform sampler2D m;uniform vec3 bc,bp;varying vec2 u;varying vec3 w;\n'+glow+'void main(){vec4 c=texture2D(m,u);gl_FragColor=vec4(lit(c.rgb,w,vec3(0.)),c.a);}'});
 /* a lathed wall: prof is [radius, height] from the bottom up. Where a point lands in the picture depends on its angle up or down from EYE. */
 const wrap=(prof,lat)=>{const p=[],u=[],I=[],n=60,P=[];for(let i=0;i<prof.length-1;i++){const[a,b]=[prof[i],prof[i+1]];for(let k=0;k<6;k++)P.push([a[0]+(b[0]-a[0])*k/6,a[1]+(b[1]-a[1])*k/6])}P.push(prof[prof.length-1]);
  for(let h=0;h<2;h++)for(let i=0;i<=n;i++){const lo=-Math.PI+(h+i/n)*Math.PI;for(const[r,y]of P){p.push(-Math.sin(lo)*r,y,Math.cos(lo)*r);const e=clamp((Math.atan2(y-EYE,r)*57.29578-lat[0])/(lat[1]-lat[0]),.004,.996);u.push(clamp(i/n,.0002,.9998),(1-h)*.5+e*.5)}}
  const q=P.length;for(let h=0;h<2;h++)for(let i=0;i<n;i++)for(let j=0;j<q-1;j++){const a=(h*(n+1)+i)*q+j;I.push(a,a+q,a+1,a+1,a+q,a+q+1)}
  const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(p,3));G.setAttribute('uv',new T.Float32BufferAttribute(u,2));G.setIndex(I);return G};
 const mesh=(geo,mat,o)=>{const m=new T.Mesh(geo,mat);m.frustumCulled=false;m.renderOrder=o;g.add(m);return m};
 const back=mesh(wrap([[150,-22],[150,20],[150,60],[150,130],[60,260],[.1,300]],FAR),picM(),-10),pit=mesh(wrap([[55.4,0],[57,.4],[57,3],[60.4,3.4],[60.6,5.4],[78,16.6],[78.4,26]],NEAR),picM(),-9);
 const fm=new T.ShaderMaterial({uniforms:{m:{value:null},gl:{value:null},ev:{value:null},wet:{value:.3},bc,bp},depthWrite:false,vertexShader:'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform sampler2D m,gl,ev;uniform vec3 bc,bp;uniform float wet;varying vec3 w;\n'+glow+`void main(){vec2 u=vec2(.5-w.x/116.,.5+w.z/116.);vec3 c=texture2D(m,u).rgb;
 // close up, the picture's own grain at a smaller size keeps the floor crisp
 vec2 d=u*6.3;vec3 hi=texture2D(m,.25+.5*abs(fract(d*.5)*2.-1.)).rgb,lo=texture2D(m,.25+.5*abs(fract(d*.5)*2.-1.),6.).rgb;float k=dot(hi,vec3(.33))/max(.05,dot(lo,vec3(.33)));c*=mix(1.,clamp(k,.6,1.4),.35*smoothstep(75.,20.,distance(w,cameraPosition)));
 // puddles and polished plates mirror the sky and the lamps
 float s=smoothstep(.35,.95,texture2D(gl,u).r);vec3 v=normalize(w-cameraPosition);v.y=-v.y;vec3 q=v*90.+w;q.y-=9.;q=normalize(q);vec3 e=texture2D(ev,vec2(.5-atan(q.x,q.z)/6.28318,asin(q.y)/3.14159+.5),1.5).rgb;float f=.05+.95*pow(1.-max(0.,v.y),4.);
 c=sqrt(c*c*(1.-s*.35)+e*e*s*f*wet);gl_FragColor=vec4(lit(c,w,vec3(0.,1.,0.)),1.);}`});
 const floor=mesh(new T.CircleGeometry(FR,64).rotateX(-Math.PI/2),fm,-8);
 return{pit,back,floor,get cur(){return cur},
  async load(i){const n='round'+i;const pk=await need(n);if(cur===i)return;const[a,b,c,d,e,e2]=await Promise.all([imgTex(pk.ring,1),imgTex(pk.back,1),imgTex(pk.floor,1),imgTex(pk.gloss,1),imgTex(pk.env,1),ENV2[i]?null:imgTex(pk.env)]);
   for(const[m,k,t]of[[pit,'m',a],[back,'m',b],[floor,'m',c],[floor,'gl',d],[floor,'ev',e]]){const v=m.material.uniforms[k];if(v.value)v.value.dispose();v.value=t;t.anisotropy=m===floor?8:4}
   e.wrapS=T.RepeatWrapping;if(!ENV2[i])ENV2[i]=envFrom(e2,pk.info.boost===undefined?7:pk.info.boost);pack=pk;cur=i},
  show(on,i){if(!on){if(hold){PLACE.cur=-9;PLACE.want=-9;hold=null}return}
   const q=hold=PLACE.info=Object.assign({},pack.info);PLACE.cur=PLACE.want=i;PLACE.land=LANDS();ENV.value=ENV2[i];applyEnv();
   hemi.color.setHex(q.hemi[0]);hemi.groundColor.setHex(q.hemi[1]);if(typeof REAL==='undefined')hemi.intensity=q.hemi[2],sun.intensity=q.key[1]*.78;sun.color.setHex(q.key[0]);
   sun.target.position.set(0,0,0);sun.position.set(...q.key[2]).setLength(80);shadowM.opacity=q.shade||.55;S.background=new T.Color(q.bg||0);S.fog=null;AIR.dust=q.dust||[.8,.68,.58];fm.uniforms.wet.value=.35+1.3*(q.wet||0);
   const crowd=[],M=40;for(let k=0;k<M;k++){const a0=k/M*6.28318,a1=(k+1)/M*6.28318,R=62.5,x0=Math.cos(a0)*R,z0=Math.sin(a0)*R,x1=Math.cos(a1)*R,z1=Math.sin(a1)*R,L=Math.hypot(x1-x0,z1-z0),am=(a0+a1)/2;crowd.push([x0,z0,(x1-x0)/L,(z1-z0)/L,Math.cos(am),Math.sin(am),L*1.06,7,2.5,1.7,4.5,1.6])}
   q.crowd=crowd;if(typeof REAL!=='undefined')q.crowdL=q.crowdR=q.crowdL.map(v=>v*1.7);   // these stands are nearer than the solo ones, so they get more light
   CROWD.build(q);LIVE.build(q)},
  step(){PLACE.land=LANDS();bp.value.copy(FX.light.position);bc.value.copy(FX.light.color).multiplyScalar(Math.min(1.7,FX.light.intensity*.13))}}})();
/* ---------- duel: the match on screen ----------
  Plays the rules in 30-sim.js on the round arena in 31-arena3d.js with the trial's models and effects. The camera sits behind your own mech
  looking at the other one and turns with you as you circle. The computer stands in for the second phone: a linked phone sends the same inputs
  ({mx,mz,dash,aim,use}) instead of DuelBot. mode stays 'fight' so the camera, music and shadows all work, and F is a stand-in the other code can read. */
const DM={on:false,S:null,my:0,bot:null,skill:.55,foe:'strider',arena:4,rigs:[null,null],guns:[[],[]],gi:[0,0],foeRig:null,pw:[{},{}],vis:[],acc:0,endT:0,tally:{you:0,cpu:0},seen:{},tHit:[0,0],hint:0,lvl:1,camYaw:0,camVx:0};
{try{const q=JSON.parse(store.get('sc_duel_tally')||'null');if(q&&q.you>=0)DM.tally=q}catch(e){}}
const DU={mx:0,mz:0,aim:0,dash:0,dmx:0,dmz:0,use:0,useT:0,sid:-1,aid:-1,sx:0,sy:0,ax:0,ay:0,hist:[],stickOn:false};
const DKIT=[{slot:0,type:'blaster',lvl:2},{slot:1,type:'slug',lvl:1}];   // same guns on both mechs: the duel is equal, only the paint differs
const foePal=()=>{const p=PAINTS[DM.fpaint!=null?DM.fpaint%PAINTS.length:(((G&&G.paint)||0)+3)%PAINTS.length];return{hull:PT(p[1],.4,.35),accent:[p[2],.36,.3,0,.72]}};
function makeDuelRig(n){const r=new Rig(n,Object.assign({},PLAYERS[n],{pal:foePal()}));r.isMe=true;r.root.visible=false;r.used=performance.now()+1e12;
 const f=r.reset.bind(r);r.reset=()=>{r.blown=0;r.guard=0;r.ph=0;for(const i of[1,2,3,4])r['p'+i+'_']=0;f()};S.add(r.root);return r}
/* the same bolt-on parts the player's mech wears, for the second mech */
function dressRig(rig,ws){const n=rig.n,out=[];const pk=((G&&G.paint)||0)+3;
 for(const w of ws){const key=`w_${w.type}_${w.lvl}`,o=WPN.n[key].clone(true);o.position.set(0,0,0);n[SOCK[w.slot]].add(o);const mz=[];let b=null;o.traverse(q=>{if(q.name.slice(0,3)==='mz_')mz.push(q);if(q.name===key+'_b')b=q});mz.sort((a,c)=>a.name<c.name?-1:1);out.push({slot:w.slot,type:w.type,lvl:w.lvl,o,b,mz,sp:new Sp(300,17),spin:0})}
 const on=(re,v)=>{for(const k in n)if(re.test(k))n[k].visible=v};on(/^armour_/,true);on(/^mobility_/,true);on(/^reactor_/,false);
 const has=s=>ws.some(w=>w.slot===s);n.stock.visible=false;n.fistL.visible=!has(0);n.fistR.visible=!has(1);n.brk2.visible=false;n.brk3.visible=false;rig.paint(foePal());return out}
/* ---------- thumbs ----------
  Left thumb: a floating stick. Up closes in, down backs off, left and right circle the other mech. A quick flick is a dash.
  Right thumb: slide up for the cockpit, left or right for an arm, down for the legs. Let go and the aim drifts back to the body.
  The big button is the attack. */
const STICK_R=54,FLICK_PX=26,FLICK_MS=130,AIM_PX=16;
{const el=R.domElement,hid=()=>{DM.hint=0;const h=$('dHint');if(h)h.style.display='none'};
 const setStick=(on,x,y)=>{const s=$('dStick');if(!s)return;s.style.display=on?'block':'none';if(on){s.style.left=x+'px';s.style.top=y+'px'}};
 const knob=(dx,dy)=>{const k=$('dKnob');if(k)k.style.transform=`translate(${dx}px,${dy}px)`};
 const down=e=>{if(!DM.on||!DM.S||DM.S.phase==='end')return;const left=e.clientX<innerWidth*.5;
  if(left&&DU.sid<0){DU.sid=e.pointerId;DU.sx=e.clientX;DU.sy=e.clientY;DU.hist=[[performance.now(),e.clientX,e.clientY]];setStick(true,e.clientX,e.clientY);knob(0,0);hid()}
  else if(!left&&DU.aid<0){DU.aid=e.pointerId;DU.ax=e.clientX;DU.ay=e.clientY;hid()}};
 const move=e=>{if(!DM.on)return;
  if(e.pointerId===DU.sid){const now=performance.now(),H=DU.hist;H.push([now,e.clientX,e.clientY]);while(H.length>2&&now-H[0][0]>FLICK_MS)H.shift();
   let dx=e.clientX-DU.sx,dy=e.clientY-DU.sy;const l=Math.hypot(dx,dy);if(l>STICK_R){DU.sx+=dx/l*(l-STICK_R);DU.sy+=dy/l*(l-STICK_R);dx=e.clientX-DU.sx;dy=e.clientY-DU.sy;setStick(true,DU.sx,DU.sy)}
   const dz=.14;DU.mx=Math.abs(dx)<STICK_R*dz?0:dx/STICK_R;DU.mz=Math.abs(dy)<STICK_R*dz?0:-dy/STICK_R;knob(dx,dy);
   // a flick: far, fast, in a short moment
   const f=H[0],fx=e.clientX-f[1],fy=e.clientY-f[2],fl=Math.hypot(fx,fy);if(H.length>=2&&fl>FLICK_PX&&now-f[0]<=FLICK_MS&&now-(DU.dashAt||0)>350){DU.dashAt=now;DU.dash=1;DU.dmx=fx/fl;DU.dmz=-fy/fl;DU.hist=[[now,e.clientX,e.clientY]]}}
  else if(e.pointerId===DU.aid){let dx=e.clientX-DU.ax,dy=e.clientY-DU.ay;const l=Math.hypot(dx,dy);if(l>AIM_PX*4){DU.ax+=dx/l*(l-AIM_PX*4);DU.ay+=dy/l*(l-AIM_PX*4);dx=e.clientX-DU.ax;dy=e.clientY-DU.ay}
   DU.aim=l<AIM_PX?0:Math.abs(dy)>Math.abs(dx)?(dy<0?1:4):(dx<0?2:3)}};
 const up=e=>{if(e.pointerId===DU.sid){DU.sid=-1;DU.mx=DU.mz=0;setStick(false)}if(e.pointerId===DU.aid){DU.aid=-1;DU.aim=0}};
 el.addEventListener('pointerdown',down);el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)}
function localInput(){const u={mx:DU.mx,mz:DU.mz,aim:DU.aim,dash:DU.dash,dmx:DU.dmx,dmz:DU.dmz,use:DU.use&&performance.now()-DU.useT<350?1:0};DU.dash=0;return u}
/* ---------- the 3D bits on the floor ---------- */
const dFloor=(r,x,z)=>{const g=new T.Group(),fm=new T.MeshBasicMaterial({color:0xFF1030,toneMapped:false,transparent:true,opacity:.25,depthWrite:false,map:TGT.disc}),rm=new T.MeshBasicMaterial({color:0xFF1030,toneMapped:false,transparent:true,opacity:.9,depthWrite:false,map:TGT.ring}),d=new T.Mesh(rCircle,fm),o=new T.Mesh(rRing,rm),inn=new T.Mesh(inG,rm);
 d.rotation.x=o.rotation.x=inn.rotation.x=-PI2;inn.position.y=.03;g.add(d,o,inn);g.scale.setScalar(r/RING_R);g.position.set(x,.1,z);S.add(g);return{g,fm,rm,inn,r}};
/* a slice of floor in front of a point, for the laser's warning */
function dWedge(ox,oz,ang,half,len){const n=14,p=[ox,.09,oz];for(let i=0;i<=n;i++){const a=ang-half+2*half*i/n;p.push(ox+Math.sin(a)*len,.09,oz+Math.cos(a)*len)}const I=[];for(let i=1;i<=n;i++)I.push(0,i+1,i);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(p),3));g.setIndex(I);const m=new T.Mesh(g,stripM.clone());S.add(m);return m}
const dGone=v=>{if(v.g)S.remove(v.g);if(v.strip){S.remove(v.strip);v.strip.geometry.dispose()}if(v.beam)S.remove(v.beam);if(v.orbs)v.orbs.forEach(o=>S.remove(o));if(v.zs)v.zs.forEach(z=>{S.remove(z.g)})};
const GUN=i=>i===DM.my?guns:DM.guns[i];
const gunMuz=(i,k,out)=>{const L=GUN(i)||[],g=L[k%Math.max(1,L.length)];return g&&g.mz[0]?DM.rigs[i].world(g.mz[0],out):DM.rigs[i].world(DM.rigs[i].n.torso,out)};
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a));
const DNAME={combo:'PUNCH COMBO',laser:'LASER SWEEP',rocket:'ROCKET BARRAGE'};
function visAttack(a){const v={a};
 if(a.k==='combo'){v.zs=[dFloor(a.g[2],a.g[0],a.g[1])]}
 else if(a.k==='laser'){const L=DUEL.LASER,F=DM.S.frame(a.from);v.len=clamp(F.d+8,18,L.len);v.strip=dWedge(a.g[0],a.g[1],a.g[2],L.half,v.len);v.beam=new T.Mesh(BEAMG,BM.red);v.beam.visible=false;v.beam.frustumCulled=false;S.add(v.beam)}
 else{v.zs=[0,1,2].map(n=>{const f=dFloor(DUEL.ROCKET.r,a.g[n*2],a.g[n*2+1]);f.o=new T.Mesh(WPN.n.p_rocket.geometry,WPN.mat);f.o.visible=false;f.o.scale.setScalar(1.25);S.add(f.o);f.n=n;return f});v.orbs=v.zs.map(z=>z.o)}
 return v}
function visStep(dt){const Sm=DM.S;
 for(const a of Sm.atk)if(!a.vis){a.vis=visAttack(a);DM.vis.push(a.vis)}
 for(let k=DM.vis.length-1;k>=0;k--){const v=DM.vis[k],a=v.a;if(!Sm.atk.includes(a)){dGone(v);DM.vis.splice(k,1);continue}
  if(a.k==='combo'){const q=v.zs[0],u=clamp(a.t/a.warn,0,1),me_=Sm.P[a.from];q.g.visible=!a.done;q.g.position.set(me_.x,.1,me_.z);q.rm.opacity=.3+(.5+.5*Math.sin(a.t*26))*.5;q.fm.opacity=.08+(a.t<a.warn?u*.2:.1);q.inn.scale.setScalar(RING_R*1.2);q.g.rotation.y=a.t*2}
  else if(a.k==='rocket'){v.zs.forEach(q=>{const n=q.n,at=DUEL.ROCKET.at[n],u=clamp((a.t-(at-1))/1,0,1);q.g.visible=!a.dd[n];q.o.visible=!a.dd[n]&&u>0&&u<1;
    const pu=.5+.5*Math.sin(a.t*(10+a.t*14));q.rm.opacity=.35+pu*.65;q.fm.opacity=.2+a.t/at*.4;q.inn.scale.setScalar(RING_R*(1.75-.75*clamp(a.t/at,0,1)));q.g.rotation.y=a.t*1.1;
    if(q.o.visible){if(!q.m0){q.m0=gunMuz(a.from,n,new T.Vector3())}const m=q.m0,x=a.g[n*2],z=a.g[n*2+1],p=q.o.position,pp=_pv.copy(p);p.set(m.x+(x-m.x)*u,m.y+Math.sin(Math.PI*u)*18*(1-u*.2)-u*m.y,m.z+(z-m.z)*u);pp.copy(p).sub(pp);q.o.lookAt(_v1.copy(p).add(pp.lengthSq()>1e-6?pp:_v2.set(0,-1,0)));FX.now(FX.GL,p.x,p.y,p.z,2.4,1,.5,.2,.55);if(Math.random()<dt*50)FX.smoke(p.x,p.y,p.z,.5,.3,.3,.45);FX.now(FX.FE,p.x,p.y,p.z,3+Math.random(),1,.75,.4,1)}})}
  else{const L=DUEL.LASER;if(a.t<L.warn){const gg=v.strip.geometry.attributes.position;v.strip.geometry.dispose();S.remove(v.strip);v.strip=dWedge(a.g[0],a.g[1],a.g[2],L.half,v.len);v.strip.material.opacity=a.t<L.warn-L.lock?.14+.1*Math.sin(a.t*12):.18+.2*(.5+.5*Math.sin(a.t*40))}
   else{v.strip.material.opacity=Math.max(0,.3-(a.t-L.warn)*.4);const ang=a.bang;v.beam.visible=ang!==undefined;
    if(v.beam.visible){const mp=gunMuz(a.from,0,_v3),ex=a.g[0]+Math.sin(ang)*v.len,ez=a.g[1]+Math.cos(ang)*v.len,ey=.4,len=Math.hypot(ex-mp.x,ey-mp.y,ez-mp.z);v.beam.position.set((ex+mp.x)/2,(ey+mp.y)/2,(ez+mp.z)/2);v.beam.scale.set(1,1,len);v.beam.lookAt(ex,ey,ez);v.beam.updateMatrixWorld();
     for(let s=.15;s<1;s+=.28){_v1.set(mp.x+(ex-mp.x)*s,ey+.4,mp.z+(ez-mp.z)*s);FX.now(FX.GL,_v1.x,_v1.y,_v1.z,5+Math.random()*2,1,.2,.2,.8);FX.now(FX.FE,_v1.x,_v1.y+.1,_v1.z,3+Math.random()*2,1,.8,.7,.9)}
     _v1.set(ex,.4,ez);FX.lit(_v1.x,1.5,_v1.z,0xFF3040,9);if(Math.random()<dt*50){FX.sparks(_v1.x,.4,_v1.z,2,8);FX.smoke(_v1.x,.3,_v1.z,.5,.25,2,.35)}if(Math.random()<dt*14)BURN.at(_v1.x,_v1.z,1.8)}}}}}
/* ---------- bolts ---------- */
function boltStep(dt){const Sm=DM.S;
 for(const b of Sm.bolts){const i=b.from,rig=DM.rigs[i];
  if(!b.o){const k=DM.gi[i]++,g=GUN(i)[k%Math.max(1,GUN(i).length)];b.o=gunMuz(i,k,new T.Vector3());b.k=k;if(g){const mine=i===DM.my;g.sp.hit(k%2?-26:-9);const K=KICK[g.slot];if(K)rig.sp['kick'+K].hit(k%2?24:5);rig.sp.pitch.hit(k%2?-.5:-.12);
    const dz=Sm.frame(i);FX.muzzle(b.o.x+dz.fx*.3,b.o.y,b.o.z+dz.fz*.3,k%2?1.7:1,i===DM.my?(k%2?0xFFB347:0x9ff8ff):0xFF7A50,1);
     if(mine||k%2===0)sfx(k%2?'slug':'blaster',clamp(duelPan(b.o),-.6,.6),k%2?1:2)}}
  const u=Math.min(1,b.t/b.at),p=_pv.set(b.o.x+(b.ex-b.o.x)*u,b.o.y+(b.ey-b.o.y)*u,b.o.z+(b.ez-b.o.z)*u),d=_v1.set(b.ex-b.o.x,b.ey-b.o.y,b.ez-b.o.z).normalize(),heavy=b.k%2,c=i===DM.my?[.25,.8,1]:[1,.5,.25];
  FX.now(FX.ST,p.x,p.y,p.z,heavy?1.5:.95,heavy?1:c[0],heavy?.55:c[1],heavy?.2:c[2],1,d.x*90,d.y*90,d.z*90,heavy?.1:.055);FX.now(FX.ST,p.x,p.y,p.z,.34,1,1,1,1,d.x*90,d.y*90,d.z*90,.042);FX.now(FX.GL,p.x,p.y,p.z,heavy?2.6:2,c[0],c[1]*.9,c[2],.6)}}
/* left and right in the speakers: which side of the screen a point is on, from my camera */
function duelPan(p){const F=DM.S.frame(DM.my);return ((p.x-DM.S.P[DM.my].x)*F.rx+(p.z-DM.S.P[DM.my].z)*F.rz)/30}
/* ---------- events from the rules -> sounds, sparks, shakes ---------- */
function duelEvents(){const Sm=DM.S,I=DM.my;
 for(const e of Sm.ev){
  if(e.k==='hit'){const j=e.j,rig=DM.rigs[j],crit=e.z==='head',mine=e.i===I,pan=clamp(duelPan(_v1.set(e.x,0,e.pz)),-.6,.6);
   FX.sparks(e.x,e.y,e.pz,crit?9:5,crit?11:7,0);if(crit)FX.zap(e.x,e.y,e.pz,3,0xFFE070,8);
   rig.hit(crit?.5:.18);rig.mat.userData.u.uFlash.value.setRGB(.05,.05,.04);
   if(performance.now()-DM.tHit[j]>260){DM.tHit[j]=performance.now();const F=Sm.frame(e.i);_v2.set(F.fx,0,F.fz);_v1.set(e.x,e.y,e.pz).addScaledVector(_v2,-3);MARKS.mark(rig,_v1,_v2,crit?1:0,1.4+Math.random()*.9)}
   if(mine){sfx(crit?'crit':'hit',pan);if(crit&&performance.now()-(DM.tPop||0)>900){DM.tPop=performance.now();popup('COCKPIT HIT!','sm')}}else{shake=Math.max(shake,.08);if(Math.random()<.5)sfx('hit',pan)}}
  else if(e.k==='atk'){const who=e.i,rig=DM.rigs[who];DM.seen[who]=1;rig.sp.pitch.hit(-1.8);rig.sp.drop.hit(-3);
   if(who===I){popup(DNAME[e.a],'sm');sfx(e.a==='laser'?'laser':'click')}else{popup('INCOMING: '+DNAME[e.a],'sm');sfx('warn');stad.excite(.5)}
   if(e.a==='rocket'){gunMuz(who,0,_v1);FX.muzzle(_v1.x,_v1.y,_v1.z,2.4,0xFFB347,1);rig.sp.kickL.hit(16);rig.sp.kickR.hit(16);sfx('rockethit',0,1)}
   if(e.a==='combo')sfx('laser')}
  else if(e.k==='boom'){V.set(e.x,.4,e.z);burst(V,18,e.big?2:1.6);if(e.big){FX.dust(e.x,.3,e.z,10,3);shake=Math.max(shake,e.hit&&e.j===I?1.6:.8)}sfx(e.big?'boom':'rockethit',clamp(duelPan(V),-.6,.6))}
  else if(e.k==='ahit'){const j=e.j,rig=DM.rigs[j];rig.hit(1.5);if(j===I){shake=Math.max(shake,1.4);sfx('ouch');$('fr').style.opacity=1;setTimeout(()=>$('fr').style.opacity=0,160);stad.excite(.9)}else{shake=Math.max(shake,.6);sfx('crit');popup('DIRECT HIT!','sm')}}
  else if(e.k==='amiss'){if(e.i!==I&&performance.now()-(DM.tDodge||0)>700){DM.tDodge=performance.now();popup('DODGED!','sm');sfx('perfect')}}
  else if(e.k==='dash'){const rig=DM.rigs[e.i],p=Sm.P[e.i];rig.sp.drop.hit(-6);rig.sp.pitch.hit(-1);FX.dust(p.x,.3,p.z,8,2.2);FX.sparks(p.x,.4,p.z,6,7,0);if(e.i===I||Math.random()<.6)sfx('step',clamp(duelPan(_v1.set(p.x,0,p.z)),-.6,.6))}
  else if(e.k==='shrink'){popup('THE FLOOR IS SHRINKING!','sm');sfx('warn');shake=Math.max(shake,.5)}
  else if(e.k==='start'){DM.pw=[{},{}]}
  else if(e.k==='end')duelRoundEnd(e)}}
/* parts that are wrecked show it: arms drop off, legs smoke */
function partWatch(dt){const Sm=DM.S,cap=Sm.D.PART_CAP;
 for(const i of[0,1]){const p=Sm.P[i],w=DM.pw[i],rig=DM.rigs[i],near=i===DM.my;
  for(const k of['armL','armR','legs','head']){const f=Math.min(1,p.part[k]/cap),st=f>=1?2:f>=.5?1:0;if(st<=(w[k]||0))continue;w[k]=st;
   // armL/armR are as the attacker sees them, so on the victim they are the other way round
   const nm=k==='legs'||k==='head'?null:'armU'+(k==='armL'?'R':'L');
   if(nm&&st===2&&rig.n[nm]){rig.world(rig.n[nm],V);const x=V.x,y=V.y,z=V.z;if(rig.breakPart(nm,1.1)){FX.boom(x,y,z,1.1);rig.hit(1.8);shake=Math.max(shake,.5);sfx('brk')}}
   else if(nm){rig.world(rig.n[nm],V);FX.sparks(V.x,V.y,V.z,10,7);FX.zap(V.x,V.y,V.z,3,0x9FD8FF,6)}
   else if(k==='legs'){rig.world(rig.n.hips,V);FX.sparks(V.x,V.y-3,V.z,12,8);FX.smoke(V.x,V.y-2,V.z,1,.3,2,.6);rig.hit(.8)}
   else{rig.world(rig.n.head||rig.n.torso,V);FX.zap(V.x,V.y,V.z,5,0xFFE070,9)}
   const who=near?'YOUR':'THEIR',msg={armL:'ARM',armR:'ARM',legs:'LEGS',head:'COCKPIT'}[k];
   if(st===2&&k!=='head')popup(who+' '+msg+(k==='legs'?' SLOWED!':' WRECKED!'),'sm')}
  const u=rig.mat.userData.u,hp=clamp(p.hp/Sm.D.HP,0,1);u.uSoot.value+=((1-hp)*.9-u.uSoot.value)*Math.min(1,dt*2);
  if(!rig.dead)for(const nm in rig.broken){if(Math.random()<dt*4){rig.stump(nm,V);FX.sparks(V.x,V.y,V.z,4,5)}if(Math.random()<dt*3){rig.stump(nm,V);FX.smoke(V.x,V.y,V.z,.6,.15,3,.55)}}
  if(w.legs>=1&&!rig.dead&&Math.random()<dt*6){rig.world(rig.n.hips,V);FX.smoke(V.x+(Math.random()-.5)*3,.8,V.z,.7,.18,2,.5)}}}
/* ---------- the match: rounds, banners, winner's pose ---------- */
function resetRound(){sweep();for(const r of[NM,NR]){r.reset();r.dead=0;MARKS.clear(r)}DM.vis.forEach(dGone);DM.vis.length=0;slow=0;DM.gi=[0,0];DM.pw=[{},{}];DM.endT=0;DM.won=null;DM.acc=0;DM.camYaw=null}
function duelRoundEnd(e){DM.won=e.winner;DM.endT=0;DM.kind=e.kind;const I=DM.my,loser=e.winner<0?-1:1-e.winner;
 if(e.kind==='ko'&&loser>=0){DM.rigs[loser].dead=.001}
 popup(e.winner<0?'DRAW':(e.kind==='ko'?'K.O.!':'TIME!'),'');sfx(e.kind==='ko'?'boom':'lose');
 if(e.winner===I)sfx('win')}
function duelUpdate(dt){const Sm=DM.S,I=DM.my,J=1-I;F.t=Sm.t;F.hp=Sm.P[I].hp;F.rHP=Sm.P[J].hp;F.mhp=F.rMax=Sm.D.HP;
 const NT=DM.net,GU=NT&&NET.role==='guest',frozen=NT&&netFrozen(dt);
 if(frozen){DM.acc=0}
 else if(Sm.phase==='ready'){DM.acc=0;const was=DM.rdyShown;if(Sm.rdy>.55&&!was){DM.rdyShown=1;popup('ROUND '+(Sm.round+1),'')}if(Sm.rdy<=.55&&DM.rdyShown!==2){DM.rdyShown=2;popup('FIGHT!','');sfx('go')}if(GU)netGuestAdvance(dt);else Sm.step(dt,[{},{}]);if(Sm.phase==='go')DM.rdyShown=0}
 else if(Sm.phase==='go'){if(GU)netGuestAdvance(dt);else{DM.acc+=dt;let n=0;while(DM.acc>=1/60&&n++<6){DM.acc-=1/60;const inp=[];inp[I]=localInput();inp[J]=NT?netRemote():DM.bot.step(1/60,Sm);if(inp[I].use&&Sm.ready(I))DU.use=0;Sm.step(1/60,inp);if(NT)netOut(Sm.ev);duelEvents()}}}
 else{DM.endT+=dt;
  if(!GU&&DM.endT>(Sm.over()?4.2:2.8)){if(Sm.over()){duelMatchEnd();if(NT)netSend({k:'end',w:Sm.wins,sd:DM.seed})}else if(!DM.fin){resetRound();Sm.next();DM.rdyShown=0;if(NT)netSend({k:'rnd',sd:DM.seed})}}}
 if(NT)netTick(dt);
 const p=Sm.P[I],z=duelZone(p.aim);xhM.color.setHex(z==='head'?0xFFE040:z==='body'?0x7FF5FF:0x8DFF9E);
 updDuelHud()}
/* where the camera should sit: behind my mech on the line to the other one, always inside the arena's walls */
function duelCam(dt){const Sm=DM.S,I=DM.my,p=Sm.P[I],o=Sm.P[1-I],F_=Sm.frame(I),want=Math.atan2(F_.fx,F_.fz);
 if(DM.camYaw==null)DM.camYaw=want;DM.camYaw+=wrapA(want-DM.camYaw)*Math.min(1,dt*7);const y=DM.camYaw,dx=Math.sin(y),dz=Math.cos(y),back=clamp(36-(F_.d<16?(16-F_.d)*.6:0),24,36);
 let cx=p.x-dx*back,cz=p.z-dz*back;const rr=Math.hypot(cx,cz),lim=55;if(rr>lim){cx*=lim/rr;cz*=lim/rr}
 const lat=(p.vx*F_.rx+p.vz*F_.rz);DM.camVx+=(lat-DM.camVx)*Math.min(1,dt*6);
 cam.clearViewOffset();const tall=cam.aspect<.8,sh=shake;cam.position.set(cx+(Math.random()-.5)*sh,22+(Math.random()-.5)*sh,cz+(Math.random()-.5)*sh);cam.up.set(0,1,0);
 const k=.42;cam.lookAt(o.x+(p.x-o.x)*k,tall?4:4.6,o.z+(p.z-o.z)*k);cam.rotateZ(clamp(-DM.camVx*.0035,-.09,.09));cam.fov=tall?60:48;cam.updateProjectionMatrix()}
function inDanger(Sm,j){const q=Sm.P[j];for(const a of Sm.threats(j)){if(a.done&&a.k==='combo')continue;
  if(a.k==='combo'&&!a.done&&Sm.frame(a.from).d<a.g[2])return 1;
  if(a.k==='rocket')for(let n=0;n<3;n++)if(!a.dd[n]&&Math.hypot(q.x-a.g[n*2],q.z-a.g[n*2+1])<Sm.D.ROCKET.r+Sm.D.HALF*.4)return 1;
  if(a.k==='laser'&&!a.hit){const L=Sm.D.LASER,qx=q.x-a.g[0],qz=q.z-a.g[1],ql=Math.hypot(qx,qz);if(ql<L.len&&Math.abs(wrapA(Math.atan2(qx,qz)-a.g[2]))<L.half+.05)return 1}}return 0}
let _dbg=0;
function duelDrive(dt,t){const Sm=DM.S,I=DM.my,J=1-I,rg=DM.rigs;fightClock+=dt;
 // ease my own mech to where the rules put it, then draw everything from the camera I am about to use
 boltStep(dt);partWatch(dt);visStep(dt);
 for(const i of[I,J]){const rig=rg[i],p=Sm.P[i],o=Sm.P[1-i],dead=rig.dead>0;
  rig.live=true;rig.y=0;const ang=Math.atan2(o.x-p.x,o.z-p.z);
  const a={pitch:.05,armL:.95,armR:.95,foreXL:1,foreXR:1,look:0};
  for(const k of Sm.atk)if(k.from===i){const t_=k.t;
   if(k.k==='rocket'){const u=Math.min(1,t_/.5);a.armL=a.armR=.95+.9*Math.sin(Math.PI*clamp(t_/.9,0,1));a.pitch=-.14*Math.sin(Math.PI*clamp(t_/.9,0,1));a.drop=.2*u}
   else if(k.k==='laser'){a.armL=a.armR=1.35;const L=Sm.D.LASER;a.yaw=clamp(wrapA((k.bang!==undefined?k.bang:k.g[2]-k.dir*L.half)-ang)*-.8,-.35,.35);a.look=a.yaw*2}
   else{const w=Sm.D.COMBO.at[0];if(t_<w){const q=ease(t_/w);a.drop=.5*q;a.pitch=.1*q;a.armL=a.armR=.95-.8*q}else{const sw=Math.sin(t_*16);a.pitch=.25;a.drop=.2;a.armL=1.35+.8*sw;a.armR=1.35-.8*sw}}}
  const lg=rig.dead?0:Sm.legMul(i);if(lg<.85)a.drop=(a.drop||0)+(1-lg)*.35;
  if(dead)dying(rig,dt,a);
  else if(Sm.phase==='end'&&DM.won===i){const w=DM.endT;a.armL=a.armR=1.9+Math.sin(w*9)*.25;a.drop=-.1-.18*Math.abs(Math.sin(w*5));a.look=Math.sin(w*2.6)*.7;a.pitch=-.12;a.yaw=Math.sin(w*3)*.3;a.foreXL=a.foreXR=.2;
   if(Math.random()<dt*7){rig.world(rig.n.head||rig.n.torso,V);FX.zap(V.x+(Math.random()-.5)*8,V.y+3+Math.random()*5,V.z+(Math.random()-.5)*8,12,[0xFFE070,0x7FF5FF,0xFF7AD0,0x8DFF9E][Math.random()*4|0],12)}if(Math.random()<dt*10)FX.sparks(V.x+(Math.random()-.5)*6,V.y+6,V.z,3,6)}
  else if(Sm.phase==='end'&&DM.won!==null&&DM.won>=0&&DM.won!==i){a.drop=.55;a.pitch=.32;a.armL=a.armR=-.15;a.look=.4*Math.sin(DM.endT)}
  rig.pose(dt,t,p.x,p.z,ang,a);
  if(rig.legs.length&&!dead&&Math.hypot(rig.vx,rig.vz)>15){for(const l of rig.legs)if(l.skid&&Math.random()<dt*40){FX.sparks(l.w.x,.2,l.w.z,2,6);FX.dust(l.w.x,.2,l.w.z,1,.9)}}
  if(!rig.blown&&Math.random()<dt*3){rig.world(rig.n['exh'+(Math.random()<.5?'L':'R')],V);FX.smoke(V.x,V.y,V.z,.4,.22,3.2,.28)}
  for(const g of GUN(i)){g.sp.to(0,dt);if(g.b)g.b.position.z=clamp(g.sp.x,-1.1,.2)}
  rig.mat.userData.u.uPulse.value=.8+Math.sin(t*4)*.15;
  rig.mat.userData.u.uFlash.value.multiplyScalar(Math.max(0,1-dt*8))}
 duelCam(dt);
 // the floor edge closes in near the end of the round
 const R_=Sm.radius(),hot=Sm.phase==='go'?clamp((Sm.t-Sm.D.SHRINK_AT+2)/6,0,1)*(.6+.4*Math.sin(t*8)):0;DA.edge(R_+1.3,hot);
 // crosshair: on the part of the other mech I am aiming at; small, and it always faces the camera
 const q=Sm.P[I],o=Sm.P[J],F_=Sm.frame(I),zn=duelZone(q.aim),side=q.aim===2?-1:q.aim===3?1:0;xh.visible=Sm.phase!=='end';
 _v1.set(o.x-F_.fx*3.6+F_.rx*side*4.2,PARTY[zn],o.z-F_.fz*3.6+F_.rz*side*4.2);if(!DM.xhOn){DM.xhP=_v1.clone();DM.xhOn=1}else DM.xhP.lerp(_v1,1-Math.exp(-dt*22));xh.position.copy(DM.xhP);
 xh.quaternion.copy(cam.quaternion);xh.scale.setScalar(clamp(cam.position.distanceTo(xh.position)*.026,.8,1.8));
 playerMark.visible=false;
 const df=inDanger(Sm,I)?.35+.15*Math.sin(Sm.t*30):0;me.mats.hull.emissiveIntensity=df;NM.mat.userData.u.uFlash.value.setRGB(df*.13,df*.004,df*.008)}
/* ---------- what the duel shares with solo (same site, same storage) ----------
 Sound switch (sc_snd), and your mech and paint from the run saved in solo (sc_save, read only: a duel never writes a run and never touches its money). */
sndOn=store.get('sc_snd')!=='0';
{const s0=A.snd;A.snd=el=>{s0(el);store.set('sc_snd',sndOn?'1':'0')}}
{let sv=null;try{sv=JSON.parse(store.get('sc_save')||'null')}catch(e){}
 if(sv&&sv.v===2&&!(LK&&LK.state)){if(CHK.includes(sv.chassis))G.chassis=sv.chassis;if(sv.paint>=0&&sv.paint<PAINTS.length)G.paint=sv.paint|0;applyMyLoadout()}}
/* ---------- duel: menu, HUD, result, start ---------- */
{const st=document.createElement('style');st.textContent=`
#s-dhud .dtop{position:absolute;left:0;right:0;top:max(6px,env(safe-area-inset-top));display:grid;grid-template-columns:1fr 54px 1fr;gap:6px;padding:0 8px;font:700 10px/1.3 var(--head);pointer-events:none}
#s-dhud .bar{height:14px;background:rgba(0,0,0,.55);border:2px solid #000;position:relative;overflow:hidden}#s-dhud .bar u{position:absolute;inset:0;width:100%;background:var(--green);transition:width .12s;text-decoration:none}
#s-dhud .r .bar u{background:var(--red);left:auto;right:0}#s-dhud .nm{display:flex;justify-content:space-between;margin-bottom:3px;text-shadow:1px 1px 0 #000}
#s-dhud .tm{font:700 20px/1 var(--head);text-align:center;text-shadow:2px 2px 0 #000;padding-top:10px}#s-dhud .pips{letter-spacing:3px;font-size:9px;margin-top:3px;text-shadow:1px 1px 0 #000}
#dAtk{position:absolute;right:14px;bottom:max(18px,env(safe-area-inset-bottom));width:104px;height:104px;border-radius:50%;border:3px solid #000;background:#2a2118;color:#fff;font:700 10px/1.25 var(--head);touch-action:none;user-select:none;-webkit-user-select:none;pointer-events:auto;overflow:hidden;padding:0}
#dAtk b{position:relative;z-index:2;display:block;text-shadow:1px 1px 0 #000}#dAtk small{position:relative;z-index:2;display:block;font:400 11px/1.1 var(--body,inherit);opacity:.85;margin-top:3px}
#dAtk u{position:absolute;left:0;right:0;bottom:0;height:0;background:var(--cyan);opacity:.55;text-decoration:none;z-index:1}
#dAtk.rdy{background:var(--accent);color:#1A0E06;animation:dpl .5s infinite alternate}#dAtk.rdy u{background:#fff;height:100%!important;opacity:.0}@keyframes dpl{to{filter:brightness(1.3)}}
#dStick{position:fixed;display:none;width:0;height:0;pointer-events:none;z-index:5}#dStick i{position:absolute;left:-54px;top:-54px;width:108px;height:108px;border-radius:50%;border:3px solid rgba(255,255,255,.35);background:rgba(255,255,255,.06)}#dKnob{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;background:rgba(127,245,255,.55);border:2px solid #fff}
#dAimTxt{position:absolute;right:14px;bottom:calc(max(18px,env(safe-area-inset-bottom)) + 112px);width:104px;text-align:center;font:700 10px/1.2 var(--head);text-shadow:2px 2px 0 #000;pointer-events:none;color:#7FF5FF}
#dDash{position:absolute;left:14px;bottom:max(14px,env(safe-area-inset-bottom));width:84px;height:8px;background:rgba(0,0,0,.55);border:2px solid #000;pointer-events:none}#dDash u{display:block;height:100%;width:100%;background:var(--green);text-decoration:none}
#dHint{position:absolute;left:0;right:0;top:34%;text-align:center;font:700 12px/1.8 var(--head);text-shadow:2px 2px 0 #000;pointer-events:none;color:#fff}
#s-dmenu .sheet .pick{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;margin-top:6px;align-items:stretch}#s-dmenu .pick div{display:grid;align-content:center;text-align:center;background:rgba(255,255,255,.05);border-radius:6px;font:600 12px/1.25 var(--head);padding:4px}#s-dmenu .pick small{font:400 11px/1.2 var(--body,inherit);opacity:.65}
@media (min-aspect-ratio:11/10){#s-dmenu .sheet{margin:0!important;left:auto!important;right:10px;bottom:8px!important;top:auto;width:min(46vw,380px)!important;max-height:calc(100vh - 16px)!important;overflow-y:auto}#s-dmenu .top{right:auto;left:0;width:50%}}
#s-dmenu .row{margin-top:6px}#s-dmenu button{font-size:9px;min-height:42px;padding:6px 4px}#s-dmenu .pri{font-size:13px;min-height:50px}`;document.head.append(st);
 const m=document.createElement('div');m.className='scr';m.id='s-dmenu';m.style.inset='0';m.innerHTML='<div class="top" style="text-align:center;pointer-events:none"><h1 style="font-size:15px;line-height:1.3">SCRAP DUEL</h1><div class="muted" style="font-size:13px" id="dTag"></div></div><div class="sheet" id="dSheet" style="max-height:56vh"></div>';document.body.append(m);
 const h=document.createElement('div');h.className='scr';h.id='s-dhud';h.style.inset='0';h.style.pointerEvents='none';
 h.innerHTML='<div class="dtop"><div><div class="nm"><span>YOU</span><span id="dH0"></span></div><div class="bar"><u id="dB0"></u></div><div class="pips" id="dP0"></div></div><div class="tm" id="dTm">60</div><div class="r"><div class="nm"><span id="dN1">CPU</span><span id="dH1"></span></div><div class="bar"><u id="dB1"></u></div><div class="pips" id="dP1" style="text-align:right"></div></div></div><div id="dHint"></div><div id="dAimTxt"></div><div id="dDash"><u></u></div><button id="dAtk"><b>ATTACK</b><small></small><u></u></button>';document.body.append(h);
 {const st=document.createElement('div');st.id='dStick';st.innerHTML='<i></i><div id="dKnob"></div>';document.body.append(st)}
 const bt=$('dAtk');bt.addEventListener('pointerdown',e=>{e.preventDefault();DU.use=1;DU.useT=performance.now()});
 scrs.push('dmenu','dhud')}
const DLVL=[['EASY',.3],['MEDIUM',.55],['HARD',.8]],DFOE=['bruiser','strider','juggernaut','random'];
const ATK={combo:['COMBO','3 punches','#FF7A3D'],laser:['LASER','sweeping beam','#FF3D6E'],rocket:['ROCKETS','3 landing rings','#FFD23D']},AIMN=['','COCKPIT','LEFT ARM','RIGHT ARM','LEGS'];
function updDuelHud(){const Sm=DM.S,I=DM.my,J=1-I,P0=Sm.P[I],P1=Sm.P[J];
 $('dB0').style.width=Math.max(0,P0.hp)+'%';$('dB1').style.width=Math.max(0,P1.hp)+'%';$('dH0').textContent=Math.max(0,Math.ceil(P0.hp));$('dH1').textContent=Math.max(0,Math.ceil(P1.hp));
 $('dTm').textContent=Math.max(0,Math.ceil(Sm.D.ROUND-Sm.t));
 const pips=n=>'●'.repeat(n)+'○'.repeat(Math.max(0,Sm.D.WIN_ROUNDS-n));$('dP0').textContent=pips(Sm.wins[I]);$('dP1').textContent=pips(Sm.wins[J]);
 const b=$('dAtk'),k=Sm.kindFor(),c=P0.ch/Sm.D.COST,r=c>=1&&P0.lock<=0&&Sm.phase==='go',n=ATK[k];
 if(b.dataset.k!==k){b.dataset.k=k;b.querySelector('b').textContent=n[0];b.querySelector('small').textContent=n[1];b.style.borderColor=n[2]}
 b.querySelector('u').style.height=Math.min(100,c*100)+'%';b.classList.toggle('rdy',r);
 $('dAimTxt').textContent=AIMN[P0.aim];$('dDash').firstElementChild.style.width=Math.round(100*clamp(1-P0.dashCd/Sm.D.DASH_CD,0,1))+'%'}
/* the picks that travel with the page when the graphics setting changes (the first five are the ones trialBoot reads) */
const duelState=()=>[G.chassis||'bruiser',foe,arenaD,kit,G.paint||0,DM.foe,DM.lvl,DM.arena].join('.');
A.tGfx=el=>{const k=el.dataset.i;if(LK&&k!==LK.cur&&NET.stage==='off')LK.set(k,duelState())};
if(LK&&LK.state){const q=LK.state.split('.');if(DFOE.includes(q[5]))DM.foe=q[5];DM.lvl=clamp(q[6]|0,0,2);if(ROUNDS.includes(+q[7]))DM.arena=+q[7]}
function duelMenu(){if(LK&&tooSlow&&NET.stage==='off'&&LK.slower(duelState()))return;sweep();DA.show(false);DM.on=false;DM.fin=false;for(const r of[NM,NR])if(r)r.reset();if(NM)NM.dead=0;mode='garage';xh.visible=false;playerMark.visible=false;me.mats.hull.emissiveIntensity=0;
 document.body.classList.add('garage');viewR=false;const pick=(a,big,small)=>`<div class="pick"><button data-act="${a}" data-i="-1" aria-label="Previous">◀</button><div>${big}<small>${small}</small></div><button data-act="${a}" data-i="1" aria-label="Next">▶</button></div>`;
 if(NET.stage!=='off'){netSheet(pick);show('dmenu');return}
 $('dTag').textContent='you '+DM.tally.you+' : '+DM.tally.cpu+' computer';
 $('dSheet').innerHTML=`<button class="pri" data-act="dGo" style="width:100%">FIGHT</button><button data-act="nStart" style="width:100%;margin-top:6px">PLAY A FRIEND ON THE SAME WI-FI</button>${pick('dMe',CHA().n,'your mech')}${pick('dFoe',DM.foe==='random'?'RANDOM':CHS[DM.foe].n,'their mech')}${ROUNDS.length>1?pick('dArena',ARN[DM.arena-1],'arena'):`<div class="muted" style="font-size:13px;margin-top:6px">Arena: ${ARN[DM.arena-1]}</div>`}
 <div class="row"><button data-act="dLvl">LEVEL: ${DLVL[DM.lvl][0]}</button><button data-act="dPaint">PAINT: ${PAINTS[G.paint||0][0]}</button></div>
 <div class="row"><button data-act="snd">${sndTxt()}</button></div>
 ${LK?`<h2 style="margin-top:8px">GRAPHICS</h2>${lookRow()}<div class="muted" style="font-size:12px;margin-top:4px">${LK.note?'<b>Graphics were turned down because this phone was struggling. You can change it back.</b> ':''}Pick this before you link with a friend. You can each use a different one.</div>`:''}
 <div class="muted" style="font-size:12px;margin-top:6px">Left thumb moves: up and down close in or back off, left and right circle round them, a quick flick dashes. Right thumb: slide up for the cockpit, sideways for an arm, down for the legs. Big button: attack (it changes with how far away they are). Hits fill it. Best of 3 rounds. Both mechs have equal stats.</div>`;
 show('dmenu')}
Object.assign(A,{
 dMe(el){G.chassis=CHK[(CHK.indexOf(G.chassis||'bruiser')+ +el.dataset.i+3)%3];applyMyLoadout();duelMenu()},
 dFoe(el){const i=(DFOE.indexOf(DM.foe)+ +el.dataset.i+DFOE.length)%DFOE.length;DM.foe=DFOE[i];duelMenu()},
 dArena(el){DM.arena=ROUNDS[(ROUNDS.indexOf(DM.arena)+ +el.dataset.i+ROUNDS.length)%ROUNDS.length];duelMenu()},
 dLvl(){DM.lvl=(DM.lvl+1)%3;duelMenu()},dPaint(){G.paint=((G.paint||0)+1)%PAINTS.length;applyMyLoadout();duelMenu()},
 dGo(){DM.net?netRematch():duelGo()},dMenu(){DM.net?netToLobby(true):duelMenu()}});
/* load both mechs and the arena, then play */
async function duelGo(){
 const mine=G.chassis||'bruiser',key=DM.foe==='random'?CHK[Math.random()*3|0]:DM.foe;
 loadUI(true);PLACE.hold=true;
 try{setKit(1);G.day=DM.arena;await setPlayer();await need(key);await DA.load(arenaFor(G.day));
  if(DM.foeRig){S.remove(DM.foeRig.root);DM.foeRig.dispose();DM.foeRig=null}
  const r=makeDuelRig(key);DM.foeRig=NR=r;DM.guns=[[],[]];
  r.onReset=()=>{DM.guns[1-(DM.my|0)]=dressRig(r,DKIT)};r.reset();
  // the player's own mech wears the same two guns as the computer's
  PLACE.hold=false;loadUI(false);duelBegin()}
 catch(e){PLACE.hold=false;loadUI(false);console.error(e);alertBar('Could not load the duel. Check your connection and try again.')}}
function duelBegin(){
 if(DM.net&&NET.role==='host'&&!NET.gLd){NET.waitBegin=true;netBanner('WAITING FOR YOUR FRIEND\'S PHONE TO LOAD…');return}
 NET.waitBegin=false;netBanner('');
 const Sm=DM.S=DuelSim({seed:DM.net?DM.seed:Date.now()&0xffffff});DM.my=DM.net?(NET.role==='host'?0:1):DM.seat|0;DM.bot=DM.net?null:DuelBot(1-DM.my,DLVL[DM.lvl][1]);DM.rigs=[];DM.rigs[DM.my]=NM;DM.rigs[1-DM.my]=NR;NM.reset();NR.reset();DM.on=true;DM.fin=false;DM.rdyShown=0;
 sweep();MARKS.clear(NM);MARKS.clear(NR);for(const r of[NM,NR]){r.dead=0}DM.gi=[0,0];DM.pw=[{},{}];DM.won=null;DM.endT=0;slow=0;
 F={duel:true,phase:'duel',opp:{spd:1,boss:false,type:'std',dmg:1,tier:1},tier:1,lunge:null,rings:[],lasers:[],W:[],boss:false,t:0,lim:60,hp:100,mhp:100,rHP:100,rMax:100,it:0,bp:0,rs:0,ps:0,perf:0,shots:0,hits:0,taken:0,gid:0,gp:{},endT:0,kind:''};
 DU.mx=DU.mz=0;DU.aim=0;DU.dash=0;DU.use=0;DU.sid=DU.aid=-1;DM.camYaw=null;DM.xhOn=0;DA.show(true,arenaFor(G.day));$('dStick').style.display='none';
 setArena(arenaFor(G.day));document.body.classList.remove('garage');show('dhud');mode='fight';bnd.visible=false;rival.g.visible=false;me.g.rotation.set(0,0,0);xh.visible=true;
 mStep=0;if(AC)nextT=AC.currentTime+.1;
 $('dN1').textContent=NR.name.toUpperCase();$('dH0').textContent='';$('pop').className='cen';$('pop').textContent='';
 const h=$('dHint');h.style.display='block';h.innerHTML='LEFT THUMB: MOVE (FLICK = DASH)<br>RIGHT THUMB: SLIDE TO AIM<br><span style="color:var(--cyan)">HITS CHARGE THE BIG BUTTON</span>';setTimeout(()=>{h.style.display='none'},5500);
 FPS.begin();Sm.rdy=1.8;if(DM.net)netBegun()}
function duelMatchEnd(){if(DM.fin)return;DM.fin=true;FPS.end();const Sm=DM.S,I=DM.my,J=1-I,w=Sm.wins[I],l=Sm.wins[J],won=w>l;DM.endLog={w:Sm.wins.slice(),my:I,seed:DM.seed,mn:DM.net?NET.mn:0,rd:Sm.round,net:!!DM.net};
 const T_=DM.net?NET.tally:DM.tally;if(won)T_.you++;else if(l>w)T_[DM.net?'them':'cpu']++;if(!DM.net)store.set('sc_duel_tally',JSON.stringify(DM.tally));
 $('resSheet').innerHTML=`<h1 style="color:${won?'var(--green)':'var(--red)'}">${won?'YOU WIN!':l>w?'YOU LOSE':'DRAW'}</h1><div class="hr"></div><table class="big"><tr><td class="muted">ROUNDS</td><td>${w} : ${l}</td></tr><tr><td class="muted">SERIES VS ${DM.net?'FRIEND':'COMPUTER'}</td><td>${T_.you} : ${DM.net?T_.them:T_.cpu}</td></tr><tr><td class="muted">YOUR HIT RATE</td><td>${Math.round(Sm.P[I].hits/Math.max(1,Sm.P[I].shots)*100)}%</td></tr></table><div class="hr"></div><div class="row"><button data-act="dMenu">MENU</button><button class="pri" data-act="dGo" style="flex:2" id="dRm">${DM.net&&NET.rm.me?'WAITING FOR FRIEND…':'REMATCH'}</button></div>`;
 show('res');mode='fight';bnd.visible=true;xh.visible=false}
/* ---------- plug into the trial ---------- */
{const oA=arenaStep;arenaStep=(dt,t)=>{oA(dt,t);if(mode==='fight'&&F&&F.duel)plate.visible=wide.visible=false;DA.step(dt)};
 const oU=updateFight,oD=driveFight;updateFight=dt=>F&&F.duel?duelUpdate(dt):oU(dt);driveFight=(dt,t)=>F&&F.duel?duelDrive(dt,t):oD(dt,t);
 Object.defineProperties(window.__sc,Object.getOwnPropertyDescriptors({DM,DU,DA,DUEL,DuelSim,DuelBot,duelGo,duelMenu,xh,cam,get S_(){return DM.S},duelZone,duelCam}))}
if(NM&&NM.n)duelMenu();else{const t=setInterval(()=>{if(NM&&NM.n){clearInterval(t);duelMenu()}},100)}
/* ---------- duel: buttons for the two-phone lobby ---------- */
{const wrap=(n,f)=>{const o=A[n];A[n]=function(el){const r=o.call(this,el);return f(r)}};
 Object.assign(A,{
  nStart(){if(!window.ML){alertBar('Still loading the link. Try again in a moment.');return}NET.stage='choose';duelMenu()},
  nHost(){netPair('host')},nJoin(){netPair('join')},nQuit(){NET.stage==='choose'&&!NET.linked?(NET.stage='off',duelMenu()):netQuit(true)},
  nReady(){NET.my.ready=!NET.my.ready;netPick();duelMenu();netCheckStart()}});
 // changing a pick in the lobby un-readies you and tells your friend
 for(const n of['dMe','dArena','dPaint']){const o=A[n];A[n]=function(el){if(NET.stage==='lobby'){NET.my.ready=false}const r=o.call(this,el);if(NET.stage==='lobby')netPick();return r}}}
Object.assign(window.__sc,{NET,netMsg,netApply,netSnap,netGo})
/* ---------- joined app: back to the front screen, and the front screen's two duel buttons ----------
 duel/#friend goes straight to PLAY A FRIEND; duel/#practise goes to the practise screen with the computer (the Fight night screens' uFriend and uPrac when they exist). */
A.home=()=>{if(NET.stage==='off'||confirm('Leave this duel?'))location.href='../'};
{const want=/(^|[#&])friend(&|=|$)/.test(location.hash)?'friend':/(^|[#&])practise(&|=|$)/.test(location.hash)?'practise':'';
 if(want){let n=0;const t=setInterval(()=>{if(NM&&NM.n&&(window.ML||++n>40)&&(want==='practise'||A.nStart)){clearInterval(t);setTimeout(()=>{if(want==='friend')(A.uFriend||A.nStart)();else if(A.uPrac)A.uPrac()},250)}},150)}}

/* ---------- the game's name: the one place the screens read it from ---------- */
const GAME_NAME='SCRAP CAPITAL';
/* ---------- style C, "Fight night": how every screen looks ----------
 Joined last, over the solo game or the duel (tools/build.mjs --ui). It only redraws screens: the rules, money, saves and the data-act names are the game's own.
 Panels sit at the bottom of an upright phone and on the right of one on its side; frameMech() then moves the camera so the mech fills the space that is left. */
const uClamp=(v,a,b)=>Math.max(a,Math.min(b,v)),UI=window.SCUI||'ui/',uImg=n=>`${UI}${n}.webp`,hasDuel=typeof duelMenu==='function';
document.body.classList.add('fn');
const low=s=>{s=String(s).toLowerCase();return(s.charAt(0).toUpperCase()+s.slice(1)).replace(/\bhp\b/g,'HP').replace(/\bcr\b/g,'CR')};
const uCards=(list,cls='')=>`<div class="cards ${cls}">${list.join('')}</div>`;
const uCard=(o)=>`<button class="pcard ${o.on?'sel':''} ${o.cls||''}" ${o.act} ${o.off?'disabled':''} ${o.on!==undefined?`aria-pressed="${!!o.on}"`:''}>${o.img?`<img src="${uImg(o.img)}" alt="">`:'<span class="plus" aria-hidden="true">+</span>'}${o.tag?`<em>${o.tag}</em>`:''}<span class="tx"><b>${o.name}</b>${o.sub?`<small>${o.sub}</small>`:''}</span></button>`;
const uBtn=(act,big,small='',cls='')=>`<button ${act} class="${cls}"><span>${big}</span>${small?`<small>${small}</small>`:''}</button>`;
const uHp=()=>{const h=Math.round(startHP()),m=maxHP();return`<div class="hpl"><span>Health ${h}/${m}</span><u><i style="width:${Math.round(h/m*100)}%"></i></u><span>Ejects ${G.ejects}</span></div>`};
const uBoard=()=>`<div class="led board"><div>Day<b>${G.day>DAYS?'Boss':G.day+'/'+DAYS}</b></div><div>Cash<b>${fmt(G.cash)}</b></div><div>Vault<b>${fmt(G.vault)}</b></div><div>Mech<b>${fmt(mechVal())}</b></div></div>`;
const uPaints=()=>`<div class="paints" role="group" aria-label="Paint">${PAINTS.map((p,i)=>`<button data-act="${hasDuel?'uPaint':'pickP'}" data-p="${i}" class="${(G.paint||0)===i?'sel':''}" aria-pressed="${(G.paint||0)===i}" style="background:linear-gradient(115deg,#${p[1].toString(16).padStart(6,'0')} 62%,#${p[2].toString(16).padStart(6,'0')} 63%)" aria-label="${low(p[0])}"></button>`).join('')}</div>`;
const uBars=b=>`<div class="stats">${['Armour','Speed','Dodge'].map((n,i)=>`<div><span>${n}</span><u role="img" aria-label="${b[i]} out of 5">${[1,2,3,4,5].map(k=>`<i class="${k<=b[i]?'on':''}"></i>`).join('')}</u></div>`).join('')}</div>`;

/* ---------- which screens hide the 3D view, and the camera that keeps the mech in the clear ---------- */
let uScr='';const uCover=()=>uScr==='menu'||uScr==='pre';
{const s0=show;show=id=>{s0(id);uScr=id;document.body.dataset.scr=id;if(id==='res')uDress($('resSheet'));if(id==='hud')uRival();frameMech.dirty=true}
 const r0=R.render;R.render=function(...a){if(uCover())return;return r0.apply(R,a)}}
/* Finds the space no panel covers, measures the mech on screen, and slides and zooms the picture so the whole mech fits there. */
function frameMech(){const f=frameMech,w=host.clientWidth,h=host.clientHeight,on=mode==='garage'&&['base','pick','res','end','dmenu'].includes(uScr)&&w&&h;
 if(!on){if(f.on){cam.clearViewOffset();cam.aspect=w/h;cam.updateProjectionMatrix();f.on=false;f.v=null}return}
 if(f.dirty||--f.n<0||f.w!==w||f.h!==h){f.n=20;f.dirty=false;f.w=w;f.h=h;
  const sc=$('s-'+uScr),sh=sc.querySelector('.sheet'),tp=sc.querySelector('.top .board')||sc.querySelector('.top'),s=sh&&sh.getBoundingClientRect(),t=tp&&tp.offsetHeight?tp.getBoundingClientRect():null;
  const side=s&&s.left>w*.3;f.r={l:0,r:side?s.left:w,t:t?t.bottom:0,b:side?h:s&&s.height?s.top:h};
  const nm=typeof NM!=='undefined'&&NM,nr=typeof NR!=='undefined'&&NR,o=nm?(typeof viewR!=='undefined'&&viewR&&nr?nr.root:nm.root):me.g;f.o=o;o.updateMatrixWorld(true);
  const b=f.box||(f.box=new T.Box3());b.makeEmpty();o.traverse(m=>{if(m.isMesh&&m.visible&&m.geometry&&m.geometry.attributes.position&&!m.isInstancedMesh){if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();const q=m.geometry.boundingBox;if(!q||q.isEmpty())return;const k=f.tmp||(f.tmp=new T.Box3());k.copy(q).applyMatrix4(m.matrixWorld);if(k.max.y-k.min.y<40&&k.max.x-k.min.x<40&&isFinite(k.max.y))b.union(k)}});
  f.H=b.isEmpty()?13:uClamp(b.max.y,8,20);f.X=o.position.x;f.Z=o.position.z;f.W=b.isEmpty()?8:uClamp(Math.max(b.max.x-b.min.x,b.max.z-b.min.z)/2,4,11)}
 cam.clearViewOffset();cam.aspect=w/h;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
 const P=(x,y,z)=>{const v=(f.p||(f.p=new T.Vector3())).set(x,y,z).project(cam);return[(v.x+1)/2*w,(1-v.y)/2*h]},e=cam.matrixWorld.elements;
 const top=P(f.X,f.H,f.Z)[1],bot=P(f.X,0,f.Z)[1]+h*.012,c=P(f.X,f.H/2,f.Z)[0],wd=Math.abs(P(f.X+e[0]*f.W,f.H/2,f.Z+e[2]*f.W)[0]-c)*2,r=f.r,fw=r.r-r.l,fh=r.b-r.t;
 const z=uClamp(Math.min(fh*.94/Math.max(1,bot-top),fw*.96/Math.max(1,wd)),.42,1.5),want=[c-(r.l+fw/2)/z,(top+bot)/2-(r.t+fh/2)/z,z],k=f.v?.18:1;
 f.v=f.v?f.v.map((q,i)=>q+(want[i]-q)*k):want;f.on=true;cam.setViewOffset(w,h,f.v[0],f.v[1],w/f.v[2],h/f.v[2]);cam.updateProjectionMatrix()}
frameMech.n=0;{const s0=step;step=(dt,t)=>{s0(dt,t);if(!uCover())frameMech()}}

/* ---------- first screen of this game ---------- */
const uStrip=(h,sub,act)=>`<${act?'button '+act:'div'} class="strip"><span class="h">${h}</span><span>${sub}</span></${act?'button':'div'}>`;
menu=()=>{const sv=hasDuel?null:load();
 $('s-menu').innerHTML=`<div class="po"><img src="${uImg(hasDuel?'versus':'solo')}" alt=""></div><div class="led logo">${GAME_NAME}</div><div class="sheet" id="menuSheet">${uStrip(hasDuel?'DUEL':'SOLO',hasDuel?'One against one<br>Best of 3':'10 fights, then the boss<br>Highest score wins')}<div class="act two">${hasDuel?uBtn('data-act="uFriend"','PLAY A FRIEND','Same Wi-Fi','go')+uBtn('data-act="uPrac"','PRACTISE','Against the computer','lt'):sv?uBtn('data-act="cont"','CARRY ON',sv.day>DAYS?'The boss is waiting':'Day '+sv.day+' of '+DAYS,'go')+uBtn('data-act="new"','NEW RUN','Replaces your saved run','lt'):uBtn('data-act="new"','NEW RUN','Pick your mech','go')}</div>
 <div class="bar2">${A.home?'<button data-act="home">Home</button>':''}<button data-act="uSet">Settings</button><button data-act="${hasDuel?'uHowDuel':'how'}">How to play</button><button data-act="uCred">Credits</button></div></div>`;
 show('menu');applyMyLoadout()};
/* settings, credits and other panels share one sheet over the screen */
const uSheet=(t,html)=>{$('modalSheet').innerHTML=`<h1>${t}</h1>${html}<button class="wide" data-act="close">Close</button>`;$('modal').classList.add('on')};
Object.assign(A,{
 uPrac(){uIn=true;duelMenu()},uFriend(){uIn=true;A.nStart()},uFront(){uIn=false;menu()},
 uSet(){const K=window.SCLOOK;uSheet('SETTINGS',`${K?`<h2>Graphics</h2><p>${K.note?'These were turned down because this phone was struggling. You can change them back.':'Ultra looks best. Pick Low or Mid if fights are jerky.'}</p><div class="seg" role="group" aria-label="Graphics">${K.NAMES.map(n=>`<button data-act="${A.sGfx?'sGfx':'tGfx'}" data-i="${n}" class="${K.cur===n?'sel':''}" aria-pressed="${K.cur===n}">${low(n)}</button>`).join('')}</div>`:''}<h2>Sound and picture</h2><div class="seg"><button data-act="uSnd">Sound: ${sndOn?'on':'off'}</button><button data-act="uPix">Pixels: ${low(pixTxt())}</button></div>${A.moveRun||A.haveCode?`<h2>Your run</h2><div class="seg">${A.moveRun?'<button data-act="moveRun">Move my run</button>':''}${A.haveCode?'<button data-act="haveCode">I have a code</button>':''}</div>`:''}`)},
 uSnd(){A.snd();A.uSet()},uPix(){A.pix();A.uSet()},
 uCred(){uSheet('CREDITS',uCredits())},
 uHowDuel(){uSheet('HOW TO DUEL',uHowDuel())}});
const uCredits=()=>`<img class="team" src="${uImg('team')}" alt="Strider, Bruiser and Juggernaut in the Junkyard"><p class="cr">A game by <b>noxidgames</b></p><p class="cr"><b>Louis</b> and <b>Oscar</b><span>Gameplay, usability, testing and ideas throughout</span></p>`;
const uHowDuel=()=>`<ul class="how"><li><b>Left thumb</b>Push up to close in, down to back off, sideways to circle. A quick flick dashes.</li><li><b>Right thumb</b>Slide up for the cockpit, sideways for an arm, down for the legs.</li><li><b>Big button</b>Your attack. It changes with how far away they are, and your hits charge it up.</li><li><b>To win</b>Take two rounds out of three. Both mechs have equal stats.</li></ul>`;
let uIn=false;

/* ---------- mech picker ---------- */
renderPick=()=>{const c=G.chassis,d=CHS[c];
 $('pickSheet').innerHTML=`<div class="hd"><h1>${d.n}</h1><b>${low(d.tag)}</b></div><p>${d.d}</p>${uBars(d.bar)}${uCards(CHK.map(k=>uCard({act:`data-act="pickC" data-c="${k}"`,img:'mech_'+k,name:low(CHS[k].n),on:c===k})),'three')}${uPaints()}<div class="act">${uBtn('data-act="menu"','Back')}${uBtn('data-act="begin"','START RUN','','go x2')}</div>`;
 applyMyLoadout();show('pick')};

/* ---------- garage: parts, shop, bank and repair ---------- */
let uSlot=null;const uStat=(t,l)=>sstat(t,l).replace('/s','/sec');
const uShop=()=>{const i=uSlot,s=G.slots[i];
 if(!s)return`<div class="hd"><h1>ADD A PART</h1><b>Slot ${i+1}</b></div>${uCards(Object.keys(COST).map(t=>uCard({act:`data-act="buy" data-i="${i}" data-t="${t}"`,img:'part_'+t,tag:fmt(COST[t][0]),name:low(NAME[t]),sub:`${DESC[t]}<br><i>${uStat(t,1)}</i>`,off:funds()<COST[t][0]})),'shop')}<div class="act">${uBtn('data-act="close"','Back')}<div class="note">You can spend ${fmt(funds())}. Cash goes first, then the vault.</div></div>`;
 const nx=s.lvl<3,c=nx?COST[s.type][s.lvl]:0,a=statRows(s.type,s.lvl),b=nx?statRows(s.type,s.lvl+1):null;
 return`<div class="upg"><img src="${uImg('part_'+s.type)}" alt=""><div><h1>${NAME[s.type]}</h1><p>${DESC[s.type]}</p></div></div><table><tr><td>Level</td><td>${s.lvl}</td><td>${nx?s.lvl+1:'Max'}</td></tr>${a.map((r,k)=>`<tr><td>${low(r[0])}</td><td>${low(r[1])}</td><td>${b?low(b[k][1]):''}</td></tr>`).join('')}</table><div class="act">${uBtn('data-act="close"','Back')}${uBtn(`data-act="sell" data-i="${i}"`,'Sell','+'+fmt(s.val*SELL)+' cash')}${nx?uBtn(`data-act="up" data-i="${i}" ${funds()<c?'disabled':''}`,'UPGRADE',fmt(c)+(funds()<c?`, you have ${fmt(funds())}`:''),'go x2'):'<div class="note">This part is as good as it gets.</div>'}</div>`};
const uBank=()=>{const seg=(act,main)=>`<div class="seg">${[[.25,'25%'],[.5,'Half'],[1,'All']].map(p=>`<button data-act="${act}" data-p="${p[0]}"${p[0]===1&&main?' class="go"':''}>${p[1]}<small>${fmt((act==='deposit'?G.cash:G.vault)*p[0])}</small></button>`).join('')}</div>`;
 return`<div class="duo"><div><span>Cash</span><b>${fmt(G.cash)}</b><small>Lost if you are destroyed</small></div><div class="safe"><span>Vault</span><b>${fmt(G.vault)}</b><small>Safe, +${fmt(G.vault*INTEREST)} next fight</small></div></div>${G.cash>=1?'<h2>Bank your cash</h2>'+seg('deposit',1):'<p>No cash to bank. Win a fight to earn some.</p>'}${G.vault>=1?'<h2>Take out, free</h2>'+seg('withdraw'):''}`};
const uRepair=()=>G.bill>0?`<p>Repair bill <b>${fmt(G.bill)}</b>. You can skip it, but the damage follows you into the next fight and lowers your mech's value.</p><div class="act one">${uBtn(`data-act="repair" ${funds()<1?'disabled':''}`,funds()>=G.bill?'REPAIR IT ALL':'REPAIR SOME','Costs '+fmt(Math.min(G.bill,funds())),'go')}</div>`:'<p>Nothing to repair. Damage you take in a fight adds to the bill.</p>';
renderBase=()=>{applyMyLoadout();const boss=G.day>DAYS,t=(k,n,s)=>uBtn(`data-act="tab" data-t="${tab===k?'m':k}" aria-pressed="${tab===k}"`,tab===k?'Parts':n,tab===k?'Go back':s,tab===k?'lt':''),tries=G.bossTries===undefined?3:G.bossTries;
 $('baseTop').innerHTML=uBoard()+'<button class="mn" data-act="menu">Menu</button>';
 $('baseSheet').innerHTML=uSlot!==null?uShop():`${uHp()}${tab==='b'?uBank():tab==='r'?uRepair():uCards(G.slots.map((s,i)=>s?uCard({act:`data-act="slot" data-i="${i}"`,img:'part_'+s.type,tag:'LEVEL '+s.lvl,name:low(NAME[s.type]),sub:uStat(s.type,s.lvl)}):uCard({act:`data-act="slot" data-i="${i}"`,name:'Add a part',sub:'Slot '+(i+1)+' is empty',cls:'none'})),'four')}
 <div class="act">${t('b','Bank',fmt(G.cash)+' at risk')}${t('r','Repair',G.bill>0?'Costs '+fmt(G.bill):'All good')}${boss?uBtn('data-act="boss"','THE BOSS',tries+(tries===1?' try left':' tries left'),'go x2'):uBtn('data-act="pre"','FIGHT','','go x2')}</div>${boss?'<button class="wide" data-act="skipBoss">Skip the boss and see your score</button>':''}`;
 show('base')};
slotModal=i=>{uSlot=i;renderBase()};
{const back=(n,after)=>{const f=A[n];A[n]=el=>{uSlot=null;f(el);if(after)after()}};for(const n of['buy','sell','menu','pre','cont','begin','boss'])if(A[n])back(n);
 for(const n of['pre','boss']){const f=A[n];A[n]=el=>{tab='m';f(el)}}
 A.close=()=>{closeModal();if(uSlot!==null&&uScr==='base'){uSlot=null;renderBase()}};
 const tb=A.tab;A.tab=el=>{uSlot=null;tb(el)}}

/* ---------- pick a rival ---------- */
const uKey=o=>'rival_'+(typeof RKEY!=='undefined'?RKEY[o.tier*3+o.variant]:['pompom','beetle','duck','rustbucket','sentry','patchwork','crab','hound','warden','needle','mantis','viper'][o.tier*3+o.variant]);
renderPre=()=>{const opps=['easy','std','hard','deadly'].map(t=>opponent(t,G.day)),o=opps.find(q=>q.type===sel)||opps[1];pre.o=opps;
 $('s-pre').querySelector('.po')||$('s-pre').insertAdjacentHTML('afterbegin','<div class="po"><img alt=""></div>');$('s-pre').querySelector('.po img').src=uImg(uKey(o));
 $('preTop').innerHTML=`<div class="led board"><div>Day<b>${G.day}/${DAYS}</b></div><div>Arena<b>${low(ARN[arenaFor(G.day)])}</b></div><div>Your health<b>${Math.round(startHP())}/${maxHP()}</b></div></div>`;
 $('preSheet').innerHTML=`<div class="strip th${o.tl}"><span class="h">${o.name}</span><span>${low(o.threat)} threat<br>Prize ${fmt(o.prize)}</span></div>${uCards(opps.map(q=>uCard({act:`data-act="opp" data-t="${q.type}"`,img:uKey(q),tag:low(q.threat),name:low(q.name),sub:`Prize ${fmt(q.prize)}<br>${Math.round(q.hp)} health`,on:q===o,cls:'th'+q.tl})),'rivals')}<p>Perfect dodges add up to half the prize again.</p><div class="act">${uBtn('data-act="base"','Back')}${uBtn('data-act="fight"','FIGHT','','go x2')}</div>`;
 show('pre')};

/* ---------- fight display, solo ---------- */
$('s-hud').querySelector('.top').innerHTML='<div class="vs"><div class="me"><div class="nm"><span>You</span><b id="hpT"></b></div><div class="bar hp"><i id="hpB"></i></div></div><div class="led tm"><b id="tm">45</b></div><div class="ri"><div class="nm"><b id="rhT"></b><span id="rhN">Rival</span></div><div class="bar rh"><i id="rhB"></i></div></div></div><div class="sub"><span>Repairs <b id="bill">0</b></span><span>Accuracy <b id="acc">0%</b></span></div>';
const uRival=()=>{$('rhN').textContent=F&&F.opp?(F.boss?'The boss':low(F.opp.name||'Rival')):'Rival'};

/* ---------- results: the game writes its own rows and buttons; this lays them out ---------- */
function uDress(sh){if(!sh||sh.querySelector('.rs'))return;const h=sh.querySelector('h1'),rows=[...sh.querySelectorAll('tr')].map(r=>[...r.cells].map(c=>c.textContent)),btn=[...sh.querySelectorAll('button')],st=sh.querySelector('.stat');if(!h)return;
 const t=h.textContent,good=/VICTORY|WIN!|DEFEATED/.test(t),tot=st?[...st.querySelectorAll('b')].map(b=>b.textContent):null,d=document.createElement('div');d.className='rs '+(good?'good':'bad');
 d.innerHTML=`<div class="strip"><h1 class="h">${t}</h1></div><table>${rows.map(r=>r[0]?`<tr><td>${low(r[0]).replace(' x ',' × ')}</td><td>${low(r[1])}</td></tr>`:`<tr><td colspan="2">${r[1]}</td></tr>`).join('')}</table>${tot?`<div class="led board inl"><div>Cash<b>${tot[0]}</b></div><div>Vault<b>${tot[1]}</b></div><div>Mech<b>${tot[2]}</b></div></div>`:''}<div class="act ${btn.length<2?'one':''}"></div>`;
 btn.forEach(b=>{b.removeAttribute('style');b.className=b.classList.contains('pri')?'go x2':'';d.querySelector('.act').append(b)});sh.replaceChildren(d)}

/* ---------- score card ---------- */
endCard=()=>{const mv=mechVal(),score=G.vault+G.cash+mv,acc=G.shots?Math.round(G.hits/G.shots*100):0,w=weapons().reduce((a,s)=>a+s.lvl,0),a=lv('armour'),share=score?G.vault/score:1;
 const badge=G.destroyed?'The high roller':share>=.7?'The banker':a>w+1?'The tank':w>a+3?'Glass cannon':'The all-rounder';
 const L=[['Vault',fmt(G.vault)],['Cash',fmt(G.cash)],['Mech value',fmt(mv)],['Winnings',fmt(G.winnings)],G.champ&&['Boss bonus',fmt(G.bossBonus)],['Style bonus',fmt(G.bonus)],['Interest',fmt(G.interest)],['Earners',fmt(G.earned)],['Wins',G.wins+'/'+G.fights],['Perfect dodges',G.perf],['Accuracy',acc+'%'],['Destroyed',G.destroyed],['Ejects used',3-G.ejects]].filter(Boolean);
 $('endSheet').innerHTML=`<div class="hd"><h1>SCORE CARD</h1><b>${G.code}</b></div><div class="led score"><b>${fmt(score)}</b><span>${G.champ?'Champion, ':''}${G.champ?low(badge).toLowerCase():badge}, ${low(CHA().n)}</span></div><dl>${L.map(r=>`<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('')}</dl><p>Take a screenshot and compare in the group chat.</p><div class="act">${uBtn('data-act="menu"','Menu')}${uBtn('data-act="again"','Same rivals','Try to beat it')}${uBtn('data-act="new"','NEW RUN','','go x2')}</div>`;
 show('end');sfx('win')};

/* ---------- duel: mech picker, lobby and fight display ---------- */
if(hasDuel){
 $('s-dmenu').querySelector('.top').innerHTML='<div id="dTag" hidden></div>';
 const steps=(list,cur,to)=>(list.indexOf(to)-list.indexOf(cur)+list.length)%list.length,mechs=()=>uCards(CHK.map(k=>uCard({act:`data-act="dMe" data-i="${steps(CHK,G.chassis||'bruiser',k)}"`,img:'mech_'+k,name:low(CHS[k].n),on:(G.chassis||'bruiser')===k})),'three');
 const seg=(act,list,on)=>`<div class="seg">${list.map(([v,n])=>`<button data-act="${act}" data-i="${v}" class="${on===n?'sel':''}" aria-pressed="${on===n}">${low(n)}</button>`).join('')}</div>`;
 const arena=()=>ROUNDS.length>1?`<div class="pick"><button data-act="dArena" data-i="-1" aria-label="Previous arena">◀</button><div>${low(ARN[DM.arena-1])}<small>Arena</small></div><button data-act="dArena" data-i="1" aria-label="Next arena">▶</button></div>`:'';
 const o0=duelMenu;netSheet=()=>{const host=NET.role==='host';
  if(NET.stage==='choose'){$('dSheet').innerHTML=`<div class="hd"><h1>PLAY A FRIEND</h1></div><p>Put both phones on the same Wi-Fi. One of you hosts and the other joins. You scan each other's code once each, then pick mechs and fight.</p><div class="act two">${uBtn('data-act="nHost"','HOST','Show your code first','go')}${uBtn('data-act="nJoin"','JOIN','Scan their code first','lt')}</div><button class="wide" data-act="uQuit">Back</button>`;return}
  const here=netFriendHere(),fr=NET.fr;
  $('dSheet').innerHTML=`<div class="led friend"><span>${here&&fr.has?'Friend: '+low(CHS[fr.ch].n):'Waiting for your friend'}</span><b>${here&&fr.has?(fr.r?'Ready':'Picking'):''}</b><span>${NET.tally.you} : ${NET.tally.them}</span></div>${mechs()}${uPaints()}${host?arena():`<p>Arena: ${low(ARN[DM.arena-1])}. The host picks it.</p>`}<div class="act">${uBtn('data-act="nQuit"','Leave')}${uBtn(`data-act="nReady" ${here?'':'disabled'}`,NET.my.ready?'WAITING':'READY',NET.my.ready?'Tap to cancel':'',(NET.my.ready?'lt':'go')+' x2')}</div>`};
 duelMenu=()=>{if(!uIn&&NET.stage==='off')return menu();o0();if(NET.stage!=='off'||uScr!=='dmenu')return;
  $('dSheet').innerHTML=`<div class="hd"><h1>${CHA().n}</h1><b>You ${DM.tally.you} : ${DM.tally.cpu} computer</b></div>${mechs()}${uPaints()}<h2>Fight against</h2>${seg('dFoe',DFOE.map(k=>[steps(DFOE,DM.foe,k),k]),DM.foe)}<h2>How good are they?</h2>${seg('uLvl',DLVL.map((l,i)=>[i,l[0]]),DLVL[DM.lvl][0])}${arena()}<div class="act">${uBtn('data-act="uFront"','Back')}${uBtn('data-act="dGo"','FIGHT','','go x2')}</div>`;frameMech.dirty=true};
 Object.assign(A,{uLvl(el){DM.lvl=+el.dataset.i;duelMenu()},uPaint(el){G.paint=(+el.dataset.p+PAINTS.length-1)%PAINTS.length;A.dPaint(el)},uQuit(){uIn=false;A.nQuit()}});
 $('s-dhud').querySelector('.dtop').outerHTML='<div class="top"><div class="vs"><div class="me"><div class="nm"><span>You</span><b id="dH0"></b></div><div class="bar"><u id="dB0"></u></div><div class="pips" id="dP0"></div></div><div class="led tm"><b id="dTm">45</b></div><div class="ri"><div class="nm"><b id="dH1"></b><span id="dN1">Rival</span></div><div class="bar"><u id="dB1"></u></div><div class="pips" id="dP1"></div></div></div></div>'}
/* draw the first screen again, now in this style */
menu();
Object.defineProperties(window.__sc,Object.getOwnPropertyDescriptors({get uScr(){return uScr},get step(){return step},frameMech,uRender:()=>({base:renderBase,pick:renderPick,pre:renderPre})[uScr]()}));

}
