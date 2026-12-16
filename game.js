// ========== ЭКРАНЫ ==========
const screens = ['splash','menu','settings','controls','loading'];
function showScreen(id) {
  screens.forEach(s => document.getElementById(s).classList.toggle('active', s === id));
  document.getElementById('gameContainer').classList.toggle('active', id === 'game');
}
document.getElementById('btnStart').addEventListener('click', () => showScreen('menu'));
document.getElementById('btnPlay').addEventListener('click', () => {
  showScreen('loading'); AudioEngine.init();
  setTimeout(() => { showScreen('game'); startGame(); }, 600);
});
document.getElementById('btnSettings').addEventListener('click', () => { loadSettingsUI(); showScreen('settings'); });
document.getElementById('btnControls').addEventListener('click', () => showScreen('controls'));
document.getElementById('btnSettingsBack').addEventListener('click', () => showScreen('menu'));
document.getElementById('btnControlsBack').addEventListener('click', () => showScreen('menu'));
document.getElementById('btnExit').addEventListener('click', () => { if (confirm('Выйти?')) window.close(); });

function loadSettingsUI() {
  const s = Settings.data;
  document.getElementById('setSens').value = s.sensitivity;
  document.getElementById('setSensVal').textContent = Number(s.sensitivity).toFixed(1);
  document.getElementById('setVol').value = s.volume;
  document.getElementById('setVolVal').textContent = Math.round(s.volume*100)+'%';
  document.getElementById('setQuality').value = s.quality;
  document.getElementById('setShadows').value = s.shadows;
  document.getElementById('setFps').value = s.fps;
}
document.getElementById('setSens').addEventListener('input', e => {
  Settings.set('sensitivity', parseFloat(e.target.value));
  document.getElementById('setSensVal').textContent = Number(e.target.value).toFixed(1);
});
document.getElementById('setVol').addEventListener('input', e => {
  Settings.set('volume', parseFloat(e.target.value));
  document.getElementById('setVolVal').textContent = Math.round(e.target.value*100)+'%';
  AudioEngine.setVolume(parseFloat(e.target.value));
});
document.getElementById('setQuality').addEventListener('change', e => Settings.set('quality', e.target.value));
document.getElementById('setShadows').addEventListener('change', e => Settings.set('shadows', e.target.value));
document.getElementById('setFps').addEventListener('change', e => Settings.set('fps', e.target.value));

// ========== ГЛОБАЛЬНЫЕ ==========
let scene, camera, renderer, clock, weapon, muzzleFlash;
let paused=false, dead=false, gameTime=0;
let kills=0, ammo=12, ammoMax=12, recoil=0, playerHp=100;
let yaw=0, pitch=0;
const move={x:0,y:0};
let velY=0, jumpY=1.7, onGround=true;
const blockSize=2;
const playerRadius=0.4, playerHeight=1.7;
const NPC_RADIUS=0.45, MAX_NPCS=24;
let blockData=[], falling=[], envBlockers=[], npcs=[], barrels=[], tracers=[];
let activeParticles=[], particlePool=[];
let instancedBlocks, blockGeo, blockMat, dummy;
let blockGrid=new Map(), cellSize=blockSize*2;
let flashLight, flashTimer=0;
let alertTimer=0, damageTimer=0, ammoRegenTimer=0;
let nextWaveTime=30, nextBuildingTime=45;
let bobTime=0, fpsCounter=0, fpsTimer=0;
let particleGeoGlobal, tracerGeoGlobal, tracerMatGlobal;
let barkTexGlobal, wallTexGlobal;

const killsEl=document.getElementById('killsEl');
const ammoEl=document.getElementById('ammoEl');
const hpEl=document.getElementById('hpEl');
const timeEl=document.getElementById('timeEl');
const alertEl=document.getElementById('alert');
const damageEl=document.getElementById('damage');
const deathEl=document.getElementById('death');
const fpsEl=document.getElementById('fpsEl');
const fpsVal=document.getElementById('fpsVal');

// ========== ТЕКСТУРЫ ВЫСОКОГО КАЧЕСТВА ==========
function makeHighResTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Трава (512)
function makeGrassTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    // базовый градиент
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#3a7538');
    bg.addColorStop(0.5, '#4a8a45');
    bg.addColorStop(1, '#356a33');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // пятна
    for (let i = 0; i < 60; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      const r = 20 + Math.random()*60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${30+Math.random()*30},${80+Math.random()*60},${30+Math.random()*30},0.25)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x-r, y-r, r*2, r*2);
    }
    // травинки
    for (let i = 0; i < 12000; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      const g = 70 + Math.random()*90;
      ctx.strokeStyle = `rgba(${20+Math.random()*40},${g},${20+Math.random()*30},${0.3+Math.random()*0.5})`;
      ctx.lineWidth = 1;
      const len = 2 + Math.random()*4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random()-0.5)*2, y - len);
      ctx.stroke();
    }
    // мелкий шум
    for (let i = 0; i < 8000; i++) {
      const v = 40 + Math.random()*80;
      ctx.fillStyle = `rgba(${v*0.5},${v},${v*0.5},0.15)`;
      ctx.fillRect(Math.random()*w, Math.random()*h, 1, 1);
    }
  });
}

// Кирпич (512) — кладка со сдвигом, швы, потёртости
function makeBrickTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#8a7d6a';
    ctx.fillRect(0, 0, w, h);
    const brickH = 32, brickW = 72, mortar = 4;
    for (let row = 0; row < h / brickH; row++) {
      const offset = (row % 2) * (brickW / 2);
      for (let col = -1; col < w / brickW + 1; col++) {
        const x = col * brickW + offset;
        const y = row * brickH;
        // цвет кирпича с вариацией
        const hue = 15 + Math.random()*10;
        const sat = 15 + Math.random()*15;
        const light = 45 + Math.random()*20;
        ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
        ctx.fillRect(x + mortar/2, y + mortar/2, brickW - mortar, brickH - mortar);
        // блик сверху
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x + mortar/2, y + mortar/2, brickW - mortar, 3);
        // тень снизу
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.fillRect(x + mortar/2, y + brickH - mortar - 3, brickW - mortar, 3);
        // потёртости
        for (let k = 0; k < 8; k++) {
          const px = x + mortar/2 + Math.random()*(brickW - mortar);
          const py = y + mortar/2 + Math.random()*(brickH - mortar);
          ctx.fillStyle = `rgba(${Math.random()*60},${Math.random()*40},${Math.random()*30},0.2)`;
          ctx.fillRect(px, py, 2, 2);
        }
      }
    }
    // швы (раствор)
    ctx.strokeStyle = 'rgba(60,50,40,0.4)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += brickH) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // общий шум
    for (let i = 0; i < 6000; i++) {
      const v = 100 + Math.random()*60;
      ctx.fillStyle = `rgba(${v},${v-10},${v-20},0.1)`;
      ctx.fillRect(Math.random()*w, Math.random()*h, 1, 1);
    }
  });
}

// Дерево (256)
function makeBarkTexture() {
  return makeHighResTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#5a3a1e';
    ctx.fillRect(0, 0, w, h);
    // волокна
    for (let i = 0; i < 200; i++) {
      const x = Math.random()*w;
      ctx.strokeStyle = `rgba(${30+Math.random()*30},${20+Math.random()*20},${10+Math.random()*10},0.4)`;
      ctx.lineWidth = 1 + Math.random()*2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (Math.random()-0.5)*10, h/3, x + (Math.random()-0.5)*10, 2*h/3, x, h);
      ctx.stroke();
    }
    // сучки
    for (let i = 0; i < 8; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      ctx.fillStyle = 'rgba(30,20,10,0.6)';
      ctx.beginPath(); ctx.ellipse(x, y, 4+Math.random()*4, 6+Math.random()*4, 0, 0, Math.PI*2); ctx.fill();
    }
    // шум
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${Math.random()*80},${Math.random()*50},${Math.random()*30},0.15)`;
      ctx.fillRect(Math.random()*w, Math.random()*h, 1, 1);
    }
  });
}

// Асфальт (512)
function makeAsphaltTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#333333';
    ctx.fillRect(0, 0, w, h);
    // крошка
    for (let i = 0; i < 20000; i++) {
      const v = 30 + Math.random()*70;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.4+Math.random()*0.4})`;
      ctx.fillRect(Math.random()*w, Math.random()*h, 1+Math.random()*2, 1+Math.random()*2);
    }
    // пятна
    for (let i = 0; i < 15; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 40+Math.random()*50);
      g.addColorStop(0, 'rgba(20,20,20,0.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x-60, y-60, 120, 120);
    }
    // трещины
    ctx.strokeStyle = 'rgba(15,15,15,0.6)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      let x = Math.random()*w, y = Math.random()*h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += (Math.random()-0.5)*30; y += (Math.random()-0.5)*30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

// ========== СТАРТ ==========
function startGame() {
  try {
    const s = Settings.data;
    AudioEngine.setVolume(s.volume);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8fc7e8);
    scene.fog = new THREE.FogExp2(0x9fc7e8, 0.006);

    camera = new THREE.PerspectiveCamera(72, innerWidth/innerHeight, 0.05, 500);
    camera.position.set(0, 1.7, 14);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    const isMobile = /Mobi|Android|iPad|iPhone/i.test(navigator.userAgent);
    let pr = isMobile ? 1.2 : 1.8;
    if (s.quality === 'low') pr = 1.0;
    if (s.quality === 'high') pr = Math.min(devicePixelRatio, 2);

    renderer = new THREE.WebGLRenderer({ antialias: s.quality !== 'low' && !isMobile, powerPreference: 'high-performance' });
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = s.shadows === 'on';
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const gc = document.getElementById('gameContainer');
    gc.insertBefore(renderer.domElement, gc.firstChild);

    scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x4a6b3a, 0.9));
    const sun = new THREE.DirectionalLight(0xfff2d0, 1.4);
    sun.position.set(60, 90, 40);
    sun.castShadow = s.shadows === 'on';
    sun.shadow.mapSize.set(1024,1024);
    sun.shadow.camera.left=-80; sun.shadow.camera.right=80;
    sun.shadow.camera.top=80; sun.shadow.camera.bottom=-80;
    sun.shadow.camera.near=1; sun.shadow.camera.far=250;
    sun.shadow.bias=-0.0008;
    scene.add(sun);

    // Небо
    const skyGeo = new THREE.SphereGeometry(400, 16, 12);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { topColor:{value:new THREE.Color(0x3a7edb)}, bottomColor:{value:new THREE.Color(0xe0f0ff)} },
      vertexShader: `varying vec3 vWorldPosition;
        void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vWorldPosition=wp.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor;
        varying vec3 vWorldPosition;
        void main(){ float h=normalize(vWorldPosition).y; float t=max(0.0,min(1.0,h*2.0));
        gl_FragColor=vec4(mix(bottomColor,topColor,t),1.0); }`
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Солнце
    const sunCanvas = document.createElement('canvas');
    sunCanvas.width = sunCanvas.height = 128;
    const sctx = sunCanvas.getContext('2d');
    const grad = sctx.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0, 'rgba(255,255,220,1)');
    grad.addColorStop(0.3, 'rgba(255,240,180,0.7)');
    grad.addColorStop(1, 'rgba(255,220,150,0)');
    sctx.fillStyle = grad; sctx.fillRect(0,0,128,128);
    const sunTex = new THREE.CanvasTexture(sunCanvas);
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true }));
    sunSprite.position.set(200, 250, -300);
    sunSprite.scale.set(80, 80, 1);
    scene.add(sunSprite);

    // ===== ТЕКСТУРЫ =====
    const grassTex = makeGrassTexture();
    grassTex.repeat.set(90, 90);
    const wallTex = makeBrickTexture();
    wallTex.repeat.set(1, 1);
    const barkTex = makeBarkTexture();
    const asphaltTex = makeAsphaltTexture();
    asphaltTex.repeat.set(20, 20);

    wallTexGlobal = wallTex;
    barkTexGlobal = barkTex;

    // Земля
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800,800),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
    ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);

    const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(60,60),
      new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.9 }));
    asphalt.rotation.x = -Math.PI/2; asphalt.position.set(0,0.01,-15);
    asphalt.receiveShadow = true; scene.add(asphalt);

    // ===== ОРУЖИЕ =====
    weapon = new THREE.Group();
    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.9, roughness: 0.3 });
    const gunDark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.7, roughness: 0.5 });
    const gunGrip = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.2, roughness: 0.85 });
    const gunAccent = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: 0.8, roughness: 0.4 });

    function addPart(geo,mat,x,y,z,rx,ry,rz){
      const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z);
      if(rx) m.rotation.x=rx; if(ry) m.rotation.y=ry; if(rz) m.rotation.z=rz;
      weapon.add(m); return m;
    }
    addPart(new THREE.BoxGeometry(0.12,0.14,0.55), gunMetal, 0,0.03,-0.25);
    addPart(new THREE.BoxGeometry(0.08,0.03,0.45), gunDark, 0,0.115,-0.25);
    addPart(new THREE.CylinderGeometry(0.035,0.035,0.5,12), gunMetal, 0,0.03,-0.65, Math.PI/2);
    addPart(new THREE.CylinderGeometry(0.06,0.06,0.1,12), gunDark, 0,0.03,-0.92, Math.PI/2);
    addPart(new THREE.CylinderGeometry(0.045,0.045,0.04,12), gunAccent, 0,0.03,-0.97, Math.PI/2);
    addPart(new THREE.BoxGeometry(0.09,0.3,0.14), gunDark, 0,-0.17,-0.1, 0.15);
    addPart(new THREE.BoxGeometry(0.1,0.26,0.13), gunGrip, 0,-0.2,0.05, 0.25);
    addPart(new THREE.BoxGeometry(0.06,0.02,0.15), gunDark, 0,-0.12,-0.13);
    addPart(new THREE.BoxGeometry(0.08,0.04,0.03), gunMetal, 0,0.14,-0.05);
    addPart(new THREE.BoxGeometry(0.02,0.05,0.03), gunMetal, 0,0.14,-0.65);

    weapon.position.set(0.34,-0.3,-0.6); weapon.rotation.y = 0.04;
    camera.add(weapon);

    const flashGeo = new THREE.ConeGeometry(0.08, 0.25, 8);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffcc44, transparent: true, opacity: 0.9 });
    muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlash.rotation.x = Math.PI/2;
    muzzleFlash.position.set(0, 0.03, -1.05);
    muzzleFlash.visible = false;
    weapon.add(muzzleFlash);

    // Блоки
    blockGeo = new THREE.BoxGeometry(blockSize, blockSize, blockSize);
    blockMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, metalness: 0.05 });
    blockData = [];
    [[-16,-14,4,4,6],[16,-14,5,3,8],[0,-32,6,6,4],[-34,10,3,3,5],[34,15,4,4,7]].forEach(addBuilding);

    instancedBlocks = new THREE.InstancedMesh(blockGeo, blockMat, 5000);
    instancedBlocks.castShadow = s.shadows === 'on';
    instancedBlocks.receiveShadow = s.shadows === 'on';
    scene.add(instancedBlocks);

    dummy = new THREE.Object3D();
    updateInstanceMatrix();
    rebuildGrid();

    addTrees(s.shadows === 'on');
    addRocks(s.shadows === 'on');
    addBushes(s.shadows === 'on');
    addFence(s.shadows === 'on');
    addLamps();
    addCars(s.shadows === 'on');
    addBarrels(s.shadows === 'on');

    [[5,2],[-6,5],[11,-5],[-13,-6],[2,9],[19,9],[-20,20],[-8,15],[12,20],[0,-10]]
      .forEach(([x,z]) => createNPC(x,z,s.shadows === 'on'));

    flashLight = new THREE.PointLight(0xffcc66, 0, 14);
    scene.add(flashLight);

    particleGeoGlobal = new THREE.BoxGeometry(0.08,0.08,0.08);
    tracerGeoGlobal = new THREE.BoxGeometry(0.06,0.06,0.6);
    tracerMatGlobal = new THREE.MeshBasicMaterial({ color: 0xffcc44 });

    setupControls();
    if (s.fps === 'on') fpsEl.style.display = 'block';

    clock = new THREE.Clock();
    paused=false; dead=false; gameTime=0;
    kills=0; ammo=12; playerHp=100;
    yaw=0; pitch=0; move.x=0; move.y=0;
    velY=0; jumpY=1.7; onGround=true;
    nextWaveTime=30; nextBuildingTime=45;
    killsEl.textContent=0; ammoEl.textContent='12 / 12';
    hpEl.textContent=100; timeEl.textContent='0:00';

    animate();
  } catch(err) {
    alert('Ошибка запуска: ' + err.message);
    console.error(err);
  }
}

// ========== ОСТАЛЬНЫЕ ФУНКЦИИ ==========
// (addBuilding, createLimb, createNPC, addTrees, addRocks, addBushes, addFence,
//  addLamps, addCars, addBarrels, updateInstanceMatrix, rebuildGrid, getNearbyBlocks,
//  setupControls, togglePause, updateAmmoUI, showAlert, showDamage, collides,
//  getGroundHeight, hasSupport, checkCollapse, hasLineOfSight, getParticle,
//  spawnParticles, spawnTracer, explode, shoot, spawnWave, spawnRandomBuilding,
//  npcBlocked, animate — оставить из предыдущей версии БЕЗ ИЗМЕНЕНИЙ)

// ... (вставь сюда блок функций из прошлого game.js, начиная с "function addBuilding(def)")

showScreen('splash');
