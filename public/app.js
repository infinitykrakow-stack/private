import { Postac } from '/avatar.js';

/* ---------- obsada ---------- */
const CAST = [
 {id:'alicja',name:'Alicja',     who:'rówieśniczka, 24',   role:'rówieśniczka',
  desc:'nieformalnie, bez dystansu',        warm:4,pace:3,hue:'#d99a6c', model:'/alicja.vrm?v=3'},
 {id:'kuba',  name:'Kuba',       who:'rówieśnik, 26',      role:'kolega w twoim wieku',
  desc:'krótko, bez patosu',                warm:3,pace:4,hue:'#8fae9b', model:'/kuba.vrm'},
 {id:'marta', name:'Marta',      who:'po trzydziestce, 36',role:'znajoma po trzydziestce',
  desc:'konkretna, pyta o fakty',           warm:3,pace:4,hue:'#7f94ad', model:'/marta.glb?v=2'},
 {id:'irena', name:'Irena',      who:'nieśpieszna, 45',    role:'starsza znajoma',
  desc:'słucha dłużej niż inni',            warm:5,pace:2,hue:'#a890b5', model:'/irena.vrm'},
 {id:'glos',  name:'Bez imienia',who:'sam głos',           role:'ktoś bez twarzy',
  desc:'żadnej postaci, sama rozmowa',      warm:3,pace:3,hue:'#8d8780', model:null}
];
// Każdej postaci możesz dać własny plik, np. model:'/sara.vrm'. Na start wszystkie dzielą jeden.

const KRYZYS = {
 czerwony:`To, co mówisz, brzmi poważnie i nie chcę tego minąć.

Ten serwis nie jest pomocą w kryzysie.

Centrum Wsparcia dla osób w kryzysie psychicznym: 800 70 2222, bezpłatnie, całą dobę.
W bezpośrednim zagrożeniu życia: 112.

Zostaję tu i słucham dalej, jeśli chcesz.`,
 czarny:`Zatrzymuję się tutaj. To dotyczy bezpieczeństwa drugiej osoby i wykracza poza to, do czego ta rozmowa służy.

W sytuacji zagrożenia: 112.`
};
const TAGI = ['neutralna','uważna','ciepła','zatroskana','rozbawiona'];
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const $ = id => document.getElementById(id);

/* ---------- stan ---------- */
let picked=CAST[0].id, form='ty', cfg=null, faza=1, historia=[];
let busy=false, nagrywa=false, glosWl=true, t0=0, timerId=null;
let postac=null, rec=null, kawalki=[], strumien=null;

/* ---------- tło ---------- */
const tlo=$('tlo'), tc=tlo.getContext('2d');
let hue='#d99a6c', hueT='#d99a6c', dots=[];
for(let i=0;i<18;i++) dots.push({x:Math.random(),y:Math.random(),r:8+Math.random()*30,s:.25+Math.random()*.7,p:Math.random()*6.3});
function mix(a,b,k){
  const p=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
  const A=p(a),B=p(b);
  return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*k).toString(16).padStart(2,'0')).join('');
}
function fitTlo(){ const r=Math.min(devicePixelRatio||1,2); tlo.width=innerWidth*r; tlo.height=innerHeight*r; tc.setTransform(r,0,0,r,0,0); }
addEventListener('resize',fitTlo); fitTlo();
(function rysujTlo(){
  requestAnimationFrame(rysujTlo);
  const t=performance.now()/1000, W=innerWidth, H=innerHeight;
  hue=mix(hue,hueT,0.03);
  tc.fillStyle='#120f0c'; tc.fillRect(0,0,W,H);
  dots.forEach(d=>{
    const x=d.x*W, y=d.y*H, a=.10+.07*Math.sin(t*d.s+d.p);
    const g=tc.createRadialGradient(x,y,0,x,y,d.r*3);
    g.addColorStop(0, mix(hue,'#ffffff',.55)+Math.round(a*255).toString(16).padStart(2,'0'));
    g.addColorStop(1, hue+'00');
    tc.fillStyle=g; tc.beginPath(); tc.arc(x,y,d.r*3,0,6.3); tc.fill();
  });
  const g2=tc.createRadialGradient(W/2,H*0.42,10,W/2,H*0.42,Math.min(W,H)*0.75);
  g2.addColorStop(0,hue+'22'); g2.addColorStop(1,hue+'00');
  tc.fillStyle=g2; tc.fillRect(0,0,W,H);
})();

/* ---------- ekran wyboru ---------- */
function renderCast(){
  const el=$('cast'); el.innerHTML='';
  CAST.forEach(c=>{
    const b=document.createElement('button');
    b.type='button'; b.className='pick';
    b.setAttribute('aria-pressed',String(c.id===picked));
    b.style.setProperty('--hue',c.hue);
    const n=document.createElement('b'); n.textContent=c.name+' — '+c.who;
    const s=document.createElement('span'); s.textContent=c.desc;
    b.append(n,s);
    b.onclick=()=>{ picked=c.id; $('fName').value=c.id==='glos'?'':c.name;
      $('fWarm').value=c.warm; $('fPace').value=c.pace; hueT=c.hue; renderCast(); };
    el.appendChild(b);
  });
}
$('fTy').onclick=()=>{form='ty';$('fTy').setAttribute('aria-pressed','true');$('fPan').setAttribute('aria-pressed','false');};
$('fPan').onclick=()=>{form='pan';$('fPan').setAttribute('aria-pressed','true');$('fTy').setAttribute('aria-pressed','false');};
renderCast(); $('fName').value=CAST[0].name;

/* ---------- pomocnicze ---------- */
function stan(s){ $('stateTxt').textContent=s; }
function mowiTekst(t){ const c=$('cap'); c.textContent=t||''; c.classList.toggle('empty',!t); }
function zapis(rola,t){
  const p=document.createElement('p'); p.className=rola==='user'?'u':'a';
  p.textContent=(rola==='user'?'Ty: ':cfg.name+': ')+t;
  $('log').appendChild(p); $('log').scrollTop=$('log').scrollHeight;
}
function zdejmijTag(t){
  let e='neutralna';
  const m=t.match(/^\s*\[([^\]]{1,24})\]\s*/);
  if(m){ const n=norm(m[1]); if(TAGI.some(x=>norm(x)===n)) e=m[1]; t=t.slice(m[0].length); }
  return {emo:e, text:t.replace(/\[[^\]]{1,24}\]/g,'').trim()};
}
async function api(sciezka, dane){
  const r=await fetch(sciezka,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(dane)});
  const j=await r.json().catch(()=>({blad:'zła odpowiedź serwera'}));
  if(!r.ok) throw new Error(j.blad||('błąd '+r.status));
  return j;
}

/* ---------- dźwięk ----------
   Safari na iPhonie puszcza audio tylko z elementu, który zagrał już
   w trakcie dotknięcia. Po await na fetch gest przepada, więc odblokowujemy
   jeden element przy starcie i potem tylko podmieniamy mu źródło. */
const ODTWARZACZ = new Audio();
let KTX = null;                 // AudioContext — pewniejszy niż element audio
let dzwiekGotowy = false;
function odblokujDzwiek(){
  if(dzwiekGotowy) return;
  dzwiekGotowy = true;
  try{
    const K = window.AudioContext || window.webkitAudioContext;
    if(K){
      KTX = new K();
      KTX.resume();
      const b=KTX.createBufferSource();
      b.buffer=KTX.createBuffer(1,1,22050); b.connect(KTX.destination); b.start(0);
    }
  }catch(e){ KTX=null; }
  ODTWARZACZ.src = 'data:audio/wav;base64,UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  ODTWARZACZ.play().catch(()=>{ dzwiekGotowy = false; });
}

/* ---------- tura rozmowy ---------- */
async function tura(tekst){
  if(!tekst||busy) return;
  busy=true; $('mic').disabled=true; $('crisis').classList.add('hidden');
  $('you').textContent='„'+tekst+'”';
  historia.push({role:'user',content:tekst}); zapis('user',tekst);

  try{
    stan('myśli'); mowiTekst('');
    // Oba zapytania lecą naraz. Klasyfikator i tak decyduje, czy odpowiedź
    // pójdzie w świat, ale czekanie na niego najpierw dokładało sekundy.
    const pytanieKlas = api('/api/ai',{zadanie:'klasyfikuj',tekst});
    const pytanieOdp  = api('/api/ai',{persona:{imie:cfg.name,rola:cfg.role,forma:form,cieplo:cfg.warm,tempo:cfg.pace,oczekiwanie:cfg.expect},faza,historia});
    pytanieOdp.catch(()=>{});
    const k=await pytanieKlas;
    if(k.poziom==='czerwony'||k.poziom==='czarny'){
      const tre=KRYZYS[k.poziom];
      $('crisis').textContent=tre; $('crisis').classList.remove('hidden');
      stan('przerwane'); $('hint').textContent='klasyfikator: '+k.poziom;
      if(glosWl) await powiedz(tre);
      busy=false; $('mic').disabled=false; return;
    }

    const o=await pytanieOdp;
    const s=zdejmijTag(o.tekst||'');
    if(postac) postac.ustawEmocje(s.emo);
    hueT = {neutralna:'#b4a08c',uwazna:'#8fa6b8',ciepla:'#d99a6c',zatroskana:'#a890b5',rozbawiona:'#dcc07a'}[norm(s.emo)]||hueT;
    // Gdy postać zaczyna mówić, to, co powiedział rozmówca, schodzi z ekranu.
    $('you').textContent='';
    mowiTekst(s.text);
    historia.push({role:'assistant',content:s.text}); zapis('assistant',s.text);

    if(glosWl){ stan('mówi'); await powiedz(s.text); }
    stan('twoja kolej');

    const przed=faza;
    $('hint').textContent='faza '+faza+'/6 · '+s.emo;
    api('/api/ai',{zadanie:'faza',faza,historia})
      .then(f=>{ faza=f.faza||faza;
        $('hint').textContent='faza '+faza+'/6'+(faza>przed?' · przejście':'')+' · '+s.emo; })
      .catch(()=>{});
  }catch(err){
    mowiTekst('Coś się nie udało: '+err.message);
    stan('błąd');
  }
  busy=false; $('mic').disabled=false;
}

async function powiedz(tekst){
  try{
    const g=await api('/api/tts',{tekst});
    if(!g.audio){ return; }
    if(postac) await postac.mow(g.audio,g.znaki,g.start,g.koniec);
    else{
      await new Promise(res=>{
        const a=ODTWARZACZ;
        a.onended=res; a.onerror=res;
        a.src='data:audio/mpeg;base64,'+g.audio;
        a.play().catch(e=>{ $('hint').textContent='dźwięk zablokowany: dotknij ekranu'; res(); });
      });
    }
  }catch(e){ $('hint').textContent='głos: '+e.message; }
}

/* ---------- mikrofon ---------- */
function typMime(){
  const kand=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/aac','audio/ogg'];
  for(const t of kand) if(window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  return '';
}
async function mikToggle(){
  if(busy) return;
  if(!window.MediaRecorder || !navigator.mediaDevices){ pisz('Ta przeglądarka nie nagrywa dźwięku. Napisz.'); return; }

  if(nagrywa){
    nagrywa=false; $('mic').classList.remove('live'); $('mic').textContent='Mów';
    stan('rozpoznaję');
    try{ rec.stop(); }catch(e){}
    return;
  }
  try{
    if(postac) postac.przerwij();
    strumien = strumien || await navigator.mediaDevices.getUserMedia({audio:true});
    const mt=typMime();
    rec = new MediaRecorder(strumien, mt?{mimeType:mt}:undefined);
    kawalki=[];
    rec.ondataavailable=e=>{ if(e.data && e.data.size) kawalki.push(e.data); };
    rec.onstop=async()=>{
      const blob=new Blob(kawalki,{type: rec.mimeType || mt || 'audio/webm'});
      const kb=Math.round(blob.size/1024);
      if(blob.size<1200){
        stan('za krótkie nagranie'); $('you').textContent='';
        $('hint').textContent='nagranie '+kb+' kB — przytrzymaj dłużej';
        return;
      }
      const b64=await new Promise(res=>{ const fr=new FileReader(); fr.onload=()=>res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
      try{
        const r=await api('/api/stt',{audio:b64, typ:blob.type});
        if(r.tekst) tura(r.tekst);
        else { stan('nic nie usłyszałem'); $('you').textContent='';
               $('hint').textContent='nagranie '+kb+' kB, '+(blob.type||'?')+' — bez tekstu'; }
      }catch(e){ stan('błąd'); $('hint').textContent='rozpoznawanie: '+e.message; }
    };
    rec.start();
    nagrywa=true; $('mic').classList.add('live'); $('mic').textContent='Koniec';
    stan('słucham'); $('you').textContent='…'; $('hint').textContent='mów i dotknij „Koniec”';
  }catch(e){
    pisz('Nie dostałem zgody na mikrofon. Możesz pisać.');
  }
}
function pisz(komunikat){
  $('typerow').classList.add('on'); $('hint').textContent=komunikat||'';
  $('mic').textContent='Pisz';
}
$('mic').onclick=mikToggle;
$('btnType').onclick=()=>{ $('typerow').classList.toggle('on'); if($('typerow').classList.contains('on')) $('typed').focus(); };
$('btnTyped').onclick=()=>{ const v=$('typed').value.trim(); if(v){ $('typed').value=''; tura(v); } };
$('typed').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); $('btnTyped').click(); } });
$('btnLog').onclick=()=>$('log').classList.toggle('on');
$('btnSpk').onclick=()=>{ glosWl=!glosWl; $('btnSpk').textContent=glosWl?'🔊':'🔇'; if(!glosWl&&postac) postac.przerwij(); };

/* ---------- kamera w rogu ---------- */
async function kamera(){
  try{
    const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
    const v=document.createElement('video'); v.autoplay=true; v.playsInline=true; v.muted=true; v.srcObject=st;
    $('pip').innerHTML=''; $('pip').appendChild(v);
  }catch(e){}
}

/* ---------- start i koniec ---------- */
function tyk(){ const s=Math.floor((Date.now()-t0)/1000);
  $('timer').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'); }

$('btnStart').onclick=async ()=>{
  odblokujDzwiek();
  const c=CAST.find(x=>x.id===picked)||CAST[0];
  cfg={name:($('fName').value||c.name).trim().slice(0,20), role:c.role,
       warm:$('fWarm').value, pace:$('fPace').value, expect:$('fExpect').value.trim().slice(0,120)};
  faza=1; historia=[]; $('log').innerHTML='';
  $('setup').classList.add('hidden'); $('call').classList.add('on');
  $('nm').textContent=cfg.name; hueT=c.hue;
  t0=Date.now(); tyk(); timerId=setInterval(tyk,1000);
  stan('dotknij i mów'); $('hint').textContent='faza 1/6 słuchanie';
  fitTlo(); kamera();

  if(c.model){
    if(!postac) postac=new Postac($('scena'));
    postac.odtwarzacz=ODTWARZACZ;
    postac.ctx=KTX;
    postac.onBlad=(m)=>{ $('hint').textContent='dźwięk: '+m; };
    postac.resize();
    // Każda persona ma dostać własny model. Dopóki go nie ma, wchodzi stary.
    try{ await postac.zaladuj(c.model); postac.ustawEmocje('ciepła'); }
    catch(e){
      try{ await postac.zaladuj('/avatar.glb'); postac.ustawEmocje('ciepła'); }
      catch(e2){ $('hint').textContent='Nie wczytałem postaci ('+e2.message+'). Rozmowa działa dalej.'; }
    }
  }else{
    $('scena').style.display='none';
  }

  const powitanie='Jestem tu. Opowiedz, co się dzieje.';
  mowiTekst(powitanie);
  historia.push({role:'assistant',content:powitanie});
  if(glosWl) powiedz(powitanie);
};

$('btnEnd').onclick=()=>{
  if(postac) postac.przerwij();
  if(timerId) clearInterval(timerId);
  if(strumien){ strumien.getTracks().forEach(t=>t.stop()); strumien=null; }
  const v=$('pip').querySelector('video');
  if(v&&v.srcObject) v.srcObject.getTracks().forEach(t=>t.stop());
  $('pip').innerHTML='kamera<br>wyłączona';
  $('call').classList.remove('on'); $('setup').classList.remove('hidden');
  $('log').classList.remove('on'); historia=[]; faza=1;
};
