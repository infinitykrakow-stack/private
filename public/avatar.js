// Postać: ładowanie modelu, mruganie, oddech, mimika i lip-sync.
// Przyjmuje dwa rodzaje plików:
//   .vrm  — z VRoid Studio i podobnych
//   .glb  — z Avaturn, MetaPerson i innych generatorów (rig ARKit albo wizemy Oculus)
// Nazwy kształtów twarzy różnią się między dostawcami, więc kod sam sprawdza, co model ma w środku.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

/* ---------- co ma być widać przy danej emocji ---------- */
// VRM ma własne, proste nazwy wyrazów twarzy.
const VRM_EMOCJE = {
  neutralna:  { neutral: 1 },
  uwazna:     { neutral: 0.6, surprised: 0.12 },
  ciepla:     { happy: 0.55, relaxed: 0.30 },
  zatroskana: { sad: 0.55, relaxed: 0.15 },
  rozbawiona: { happy: 0.95 }
};
const VRM_WYRAZY = ['neutral','happy','sad','angry','relaxed','surprised'];
const VRM_WIZEMY = ['aa','ih','ou','ee','oh'];

// GLB z rigiem ARKit: emocję składa się z kilku mięśni twarzy naraz.
const ARKIT_EMOCJE = {
  neutralna:  {},
  uwazna:     { browInnerUp:0.25, eyeWideLeft:0.12, eyeWideRight:0.12 },
  ciepla:     { mouthSmileLeft:0.45, mouthSmileRight:0.45, cheekSquintLeft:0.20, cheekSquintRight:0.20 },
  zatroskana: { browInnerUp:0.60, mouthFrownLeft:0.30, mouthFrownRight:0.30 },
  rozbawiona: { mouthSmileLeft:0.85, mouthSmileRight:0.85, cheekSquintLeft:0.40, cheekSquintRight:0.40,
                eyeSquintLeft:0.30, eyeSquintRight:0.30, jawOpen:0.14 }
};

// Kandydaci na nazwy kształtów ust. Kod bierze pierwszą, którą model faktycznie ma.
const KANDYDACI_WIZEM = {
  aa: ['viseme_aa','viseme_AA','viseme_A','aa','A','jawOpen','mouthOpen'],
  ih: ['viseme_I','viseme_ih','ih','I','mouthStretchLeft'],
  ou: ['viseme_U','viseme_ou','ou','U','mouthPucker'],
  ee: ['viseme_E','viseme_ee','ee','E','mouthSmileLeft'],
  oh: ['viseme_O','viseme_oh','oh','O','mouthFunnel']
};
const KANDYDACI_MRUGNIECIA = [['eyeBlinkLeft','eyeBlinkRight'],['blinkLeft','blinkRight'],['blink'],['eyesClosed']];

/* ---------- polskie litery na kształt ust ---------- */
function literaNaWizem(z){
  const c=(z||'').toLowerCase();
  if('aąà'.includes(c)) return 'aa';
  if('eę'.includes(c))  return 'ee';
  if('iyj'.includes(c)) return 'ih';
  if('oó'.includes(c))  return 'oh';
  if('uw'.includes(c))  return 'ou';
  if('mbp'.includes(c)) return null;
  if('fv'.includes(c))  return 'ih';
  if('szcżźćń'.includes(c)) return 'ih';
  if(/[a-ząćęłńóśźż]/.test(c)) return 'aa';
  return null;
}

export class Postac {
  constructor(canvas){
    this.canvas=canvas; this.vrm=null; this.glb=null; this.tryb=null;
    this.cel='neutralna'; this.teraz={};
    this.wizem=null; this.wizemSila=0;
    this.mowi=false; this.alignment=null; this.audio=null;
    this.zegar=new THREE.Clock();
    this.doMrugniecia=1+Math.random()*3;
    this.siatki=[];          // SkinnedMesh z morphTargetDictionary
    this.brakWizem=false;
    this.mapaWizem={};       // aa/ih/... -> nazwa w modelu
    this.mapaMrugniecia=[];
    this._init();
  }

  _init(){
    this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,alpha:true,antialias:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(26,1,0.1,50);
    // Postacie rysowane w stylu umownym wypalają się przy mocnym świetle,
    // a wnętrze ust robi się białą plamą. Stąd łagodniejsze oświetlenie.
    const kluczowe=new THREE.DirectionalLight(0xfff3e4,1.45); kluczowe.position.set(1.2,1.8,1.6);
    const wypelniajace=new THREE.DirectionalLight(0x9fb8d8,0.55); wypelniajace.position.set(-1.5,0.6,-1.0);
    this.scene.add(kluczowe,wypelniajace,new THREE.AmbientLight(0xffffff,0.75));
    this.resize(); addEventListener('resize',()=>this.resize()); this._petla();
  }

  resize(){
    const w=this.canvas.clientWidth||innerWidth, h=this.canvas.clientHeight||innerHeight;
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
    this._ustawKamere();
  }

  // Kadr jak w rozmowie wideo: głowa i ramiona, głowa w górnej części obrazu.
  // Pionowy kąt widzenia nie zależy od proporcji ekranu, więc odległość jest stała.
  _ustawKamere(){
    if(this.kadrY===undefined) return;
    this.camera.position.set(0,this.kadrY+0.02,1.10);
    this.camera.lookAt(0,this.kadrY-0.04,0);
  }

  async zaladuj(url){
    const loader=new GLTFLoader();
    loader.register(p=>new VRMLoaderPlugin(p));
    const gltf=await loader.loadAsync(url);

    if(gltf.userData && gltf.userData.vrm) this._ustawVRM(gltf);
    else this._ustawGLB(gltf);

    this.ustawEmocje('neutralna');
    return this.tryb;
  }

  _ustawVRM(gltf){
    const vrm=gltf.userData.vrm;
    // Te pomocnicze funkcje różnią się między wersjami biblioteki,
    // więc wołamy tylko te, które w niej są.
    if(VRMUtils.removeUnnecessaryVertices) VRMUtils.removeUnnecessaryVertices(gltf.scene);
    if(VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene);
    if(VRMUtils.removeUnnecessaryJoints) VRMUtils.removeUnnecessaryJoints(gltf.scene);
    vrm.scene.traverse(o=>{o.frustumCulled=false;});
    this.scene.add(vrm.scene);
    this._bazaSzyi=null; this._bazaKlatki=null;
    this.vrm=vrm; this.tryb='vrm';
    this._pozaSpoczynkowa(vrm);
    const glowa=vrm.humanoid?.getNormalizedBoneNode('head');
    const y=glowa?glowa.getWorldPosition(new THREE.Vector3()).y:1.4;
    this.kadrY=y; this._ustawKamere();
    if(vrm.lookAt) vrm.lookAt.target=this.camera;
  }

  // VRM wychodzi z VRoida w T-pozie i nie ma własnej animacji.
  // Opuszczamy ręce i lekko zginamy łokcie, żeby postać stała naturalnie.
  _pozaSpoczynkowa(vrm){
    const k=n=>vrm.humanoid&&vrm.humanoid.getNormalizedBoneNode(n);
    const ust=(n,x,y,z)=>{ const b=k(n); if(b) b.rotation.set(x||0,y||0,z||0); };
    ust('leftUpperArm', 0, 0, -1.25);
    ust('rightUpperArm',0, 0,  1.25);
    ust('leftLowerArm', 0,-0.25,-0.12);
    ust('rightLowerArm',0, 0.25, 0.12);
    ust('leftHand',  0,0,-0.08);
    ust('rightHand', 0,0, 0.08);
    if(vrm.humanoid&&vrm.humanoid.update) vrm.humanoid.update();
  }

  _ustawGLB(gltf){
    const root=gltf.scene;
    root.traverse(o=>{
      o.frustumCulled=false;
      if(o.isMesh && o.morphTargetDictionary) this.siatki.push(o);
      if(o.isBone || o.isObject3D){
        const n=(o.name||'').toLowerCase();
        if(!this.kosciGlowy && (n==='head'||n.endsWith('head'))) this.kosciGlowy=o;
        if(!this.kosciSzyi && (n==='neck'||n.endsWith('neck'))) this.kosciSzyi=o;
        if(!this.kosciKlatki && (n==='spine2'||n==='chest'||n.endsWith('chest'))) this.kosciKlatki=o;
      }
    });
    this.scene.add(root);
    this._bazaSzyi=null; this._bazaKlatki=null;
    this.glb=root; this.tryb='glb';

    // Avaturn wkłada do pliku animację spoczynkową na całe ciało.
    // Bez niej postać stoi w T-pozie z rozłożonymi rękami.
    if(gltf.animations && gltf.animations.length){
      this.mixer=new THREE.AnimationMixer(root);
      this.mixer.clipAction(gltf.animations[0]).reset().setLoop(THREE.LoopRepeat,Infinity).play();
      this.mixer.update(0);
      // Ta animacja obraca biodra o jakieś trzydzieści stopni w bok.
      // Obracamy całą postać z powrotem, żeby patrzyła w kamerę.
      const biodra=root.getObjectByName('Hips');
      if(biodra){
        root.updateWorldMatrix(true,true);
        const e=new THREE.Euler().setFromQuaternion(biodra.getWorldQuaternion(new THREE.Quaternion()),'YXZ');
        root.rotation.y-=e.y;
        root.updateWorldMatrix(true,true);
      }
      // Po obróceniu postać stoi obok środka kadru, bo biodra nie leżą
      // w punkcie zero. Przesuwamy ją tak, żeby głowa była na osi kamery.
      const gl=root.getObjectByName('Head')||root.getObjectByName('head');
      if(gl){
        const p=gl.getWorldPosition(new THREE.Vector3());
        root.position.x-=p.x; root.position.z-=p.z;
        root.updateWorldMatrix(true,true);
      }
    }

    // jakie kształty twarzy model w ogóle ma
    const dostepne=new Set();
    this.siatki.forEach(m=>Object.keys(m.morphTargetDictionary).forEach(k=>dostepne.add(k)));
    for(const [klucz,lista] of Object.entries(KANDYDACI_WIZEM)){
      const trafiony=lista.find(n=>dostepne.has(n));
      if(trafiony) this.mapaWizem[klucz]=trafiony;
    }
    for(const zestaw of KANDYDACI_MRUGNIECIA){
      if(zestaw.every(n=>dostepne.has(n))){ this.mapaMrugniecia=zestaw; break; }
    }
    this.brakWizem = Object.keys(this.mapaWizem).length === 0;

    // kadr na głowę: po kości, a jak jej nie ma, po bryle modelu
    let y=1.5;
    if(this.kosciGlowy){ root.updateWorldMatrix(true,true); y=this.kosciGlowy.getWorldPosition(new THREE.Vector3()).y; }
    else { const box=new THREE.Box3().setFromObject(root); y=box.max.y-(box.max.y-box.min.y)*0.09; }
    this.kadrY=y; this._ustawKamere();
    // większość modeli GLB stoi twarzą do +Z, czyli do kamery; gdyby był tyłem, odkomentuj:
    // root.rotation.y = Math.PI;
  }

  _morf(nazwa,wartosc){
    this.siatki.forEach(m=>{
      const i=m.morphTargetDictionary[nazwa];
      if(i!==undefined) m.morphTargetInfluences[i]=wartosc;
    });
  }

  ustawEmocje(nazwa){
    this.cel=(nazwa||'neutralna').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  }

  async mow(audioBase64,znaki,start,koniec){
    if(this.ctx){
      try{ return await this._mowWebAudio(audioBase64,znaki,start,koniec); }
      catch(e){ if(this.onBlad) this.onBlad('webaudio '+(e.name||e)); }
    }
    return new Promise(resolve=>{
      const a=this.odtwarzacz||new Audio();
      let zamkniete=false;
      const koniecMowy=()=>{ if(zamkniete) return; zamkniete=true;
        a.onended=null; a.onerror=null;
        this.mowi=false; this.alignment=null; this.audio=null;
        this.wizem=null; this.wizemSila=0; resolve(); };
      try{ a.pause(); }catch(e){}
      a.onended=koniecMowy; a.onerror=koniecMowy;
      a.src='data:audio/mpeg;base64,'+audioBase64;
      this.audio=a;
      this.alignment=(znaki&&start)?{znaki,start,koniec}:null;
      this.mowi=true;
      a.play().catch(e=>{ if(this.onBlad) this.onBlad(e.name||String(e)); koniecMowy(); });
    });
  }

  // Safari gubi się przy wielokrotnym podmienianiu src w jednym elemencie.
  // WebAudio za każdym razem dostaje świeże źródło i gra bez takich kaprysów.
  async _mowWebAudio(audioBase64,znaki,start,koniec){
    const ctx=this.ctx;
    if(ctx.state==='suspended') await ctx.resume();
    const sur=Uint8Array.from(atob(audioBase64),c=>c.charCodeAt(0));
    const buf=await new Promise((ok,zle)=>{
      const r=ctx.decodeAudioData(sur.buffer,ok,zle);
      if(r&&r.then) r.then(ok,zle);
    });
    return new Promise(resolve=>{
      const zr=ctx.createBufferSource();
      zr.buffer=buf; zr.connect(ctx.destination);
      const t0=ctx.currentTime;
      this.zrodlo=zr;
      // lip-sync pyta o currentTime, więc udajemy element audio
      this.audio={ get currentTime(){ return ctx.currentTime-t0; } };
      this.alignment=(znaki&&start)?{znaki,start,koniec}:null;
      this.mowi=true;
      zr.onended=()=>{ this.mowi=false; this.alignment=null; this.audio=null;
        this.zrodlo=null; this.wizem=null; this.wizemSila=0; resolve(); };
      zr.start();
    });
  }

  przerwij(){
    if(this.zrodlo){ try{this.zrodlo.stop();}catch(e){} this.zrodlo=null; }
    if(this.audio&&this.audio.pause){ try{this.audio.pause();}catch(e){} }
    this.mowi=false; this.alignment=null; this.audio=null; this.wizem=null; this.wizemSila=0;
  }

  _usta(dt){
    if(!this.mowi||!this.audio){ this.wizemSila+=(0-this.wizemSila)*Math.min(1,dt*14); return; }
    let docelowy=null;
    if(this.alignment){
      const t=this.audio.currentTime, {znaki,start,koniec}=this.alignment;
      for(let i=0;i<znaki.length;i++){
        if(t>=start[i] && t<=(koniec?koniec[i]:start[i]+0.08)){ docelowy=literaNaWizem(znaki[i]); break; }
      }
    }else{
      docelowy=(Math.sin(performance.now()/90)>0)?'aa':'ih';
    }
    this.wizem=docelowy;
    // Pełne otwarcie odsłania białe zęby i podniebienie; przy połowie
    // usta wyglądają jak usta, a ruch nadal widać.
    this.wizemSila+=((docelowy?0.45:0)-this.wizemSila)*Math.min(1,dt*18);
  }

  _petla(){
    const krok=()=>{
      requestAnimationFrame(krok);
      const dt=Math.min(this.zegar.getDelta(),0.05);
      const t=performance.now()/1000;

      if(this.tryb==='vrm' && this.vrm){
        const em=this.vrm.expressionManager;
        if(em){
          const cel=VRM_EMOCJE[this.cel]||VRM_EMOCJE.neutralna;
          VRM_WYRAZY.forEach(w=>{
            const chce=cel[w]||0;
            this.teraz[w]=(this.teraz[w]||0)+(chce-(this.teraz[w]||0))*Math.min(1,dt*4);
            em.setValue(w,this.teraz[w]);
          });
          this._usta(dt);
          VRM_WIZEMY.forEach(v=>em.setValue(v, v===this.wizem?this.wizemSila:0));
          this._mruganie(dt,v=>em.setValue('blink',v));
        }
        this._ruchGlowy(t,
          this.vrm.humanoid?.getNormalizedBoneNode('neck'),
          this.vrm.humanoid?.getNormalizedBoneNode('chest')||this.vrm.humanoid?.getNormalizedBoneNode('spine'));
        this.vrm.update(dt);

      }else if(this.tryb==='glb'){
        if(this.mixer) this.mixer.update(dt);
        const cel=ARKIT_EMOCJE[this.cel]||ARKIT_EMOCJE.neutralna;
        const wszystkie=new Set([...Object.keys(this.teraz),...Object.keys(cel)]);
        wszystkie.forEach(w=>{
          const chce=cel[w]||0;
          this.teraz[w]=(this.teraz[w]||0)+(chce-(this.teraz[w]||0))*Math.min(1,dt*4);
          if(Math.abs(this.teraz[w])<0.002) this.teraz[w]=0;
          this._morf(w,this.teraz[w]);
        });
        this._usta(dt);
        Object.entries(this.mapaWizem).forEach(([k,nazwa])=>{
          this._morf(nazwa, k===this.wizem?this.wizemSila:0);
        });
        // gdy model nie ma wizemów, otwieramy szczękę, żeby cokolwiek się ruszało
        if(this.brakWizem) this._morf('jawOpen', this.wizemSila*0.5);
        this._mruganie(dt,v=>this.mapaMrugniecia.forEach(n=>this._morf(n,v)));
        this._ruchGlowy(t,this.kosciSzyi||this.kosciGlowy,this.kosciKlatki);
      }

      this.renderer.render(this.scene,this.camera);
    };
    krok();
  }

  _mruganie(dt,ustaw){
    this.doMrugniecia-=dt;
    if(this.doMrugniecia<=0){ this._faza=0.001; this.doMrugniecia=2+Math.random()*4; }
    if(this._faza!==undefined){
      this._faza+=dt;
      const f=this._faza/0.16;
      ustaw(f<1?Math.sin(f*Math.PI):0);
      if(f>=1) delete this._faza;
    }
  }

  _ruchGlowy(t,szyja,klatka){
    // Model bez kształtów twarzy nie ruszy ustami, więc przy mówieniu dokładamy
    // wyraźniejszy ruch głowy — inaczej postać wygląda na zamrożoną.
    const bezTwarzy = this.brakWizem && this.mapaMrugniecia.length===0;
    const sila = bezTwarzy ? 0.075 : 0.012;
    const x=Math.sin(t*0.7)*0.030+(this.mowi?Math.sin(t*3.1)*sila:0);
    const y=Math.sin(t*0.43)*0.075;
    const z=Math.sin(t*0.31)*0.015+(this.mowi&&bezTwarzy?Math.sin(t*2.3)*0.02:0);
    // Ruch dokładamy do pozy wyjściowej, zapamiętanej raz przy wczytaniu.
    // Dodawanie obrotu co klatkę kumulowało się i postać powoli się okręcała,
    // bo animacja z jedną klatką nie zeruje kości przy każdym przebiegu.
    if(szyja){
      if(!this._bazaSzyi) this._bazaSzyi=szyja.rotation.clone();
      szyja.rotation.set(this._bazaSzyi.x+x, this._bazaSzyi.y+y, this._bazaSzyi.z+z);
    }
    if(klatka){
      if(!this._bazaKlatki) this._bazaKlatki=klatka.rotation.clone();
      const kx=Math.sin(t*0.75)*0.012;
      klatka.rotation.set(this._bazaKlatki.x+kx, this._bazaKlatki.y, this._bazaKlatki.z);
    }
  }
}
