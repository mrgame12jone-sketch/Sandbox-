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
let kills=0, playerHp=100;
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
let alertTimer=0, damageTimer=0;
let nextWaveTime=30, nextBuildingTime=45;
let bobTime=0, fpsCounter=0, fpsTimer=0;
let particleGeoGlobal, tracerGeoGlobal, tracerMatGlobal;
let barkTexGlobal, wallTexGlobal;
let grassBlades=null;

// Оружие
const WEAPONS = {
  pistol: { name:'Пистолет', ammo:12, maxAmmo:12, damage:1, spread:0.005, pellets:1, fireRate:180, reloadTime:1.0, recoil:0.05, sound:'shot' },
  shotgun:{ name:'Дробовик', ammo:6, maxAmmo:6, damage:1, spread:0.04, pellets:7, fireRate:600, reloadTime:1.5, recoil:0.15, sound:'boom' },
  rifle:  { name:'Автомат', ammo:30, maxAmmo:30, damage:1, spread:0.015, pellets:1, fireRate:90, reloadTime:1.4, recoil:0.04, sound:'shot' }
};
let currentWeapon = 'pistol';
let ammo = WEAPONS.pistol.ammo;
let ammoMax = WEAPONS.pistol.maxAmmo;
let recoil = 0;
let reloading = false;

const killsEl=document.getElementById('killsEl');
const ammoEl=document.getElementById('ammoEl');
const hpEl=document.getElementById('hpEl');
const timeEl=document.getElementById('timeEl');
const alertEl=document.getElementById('alert');
const damageEl=document.getElementById('damage');
const deathEl=document.getElementById('death');
const fpsEl=document.getElementById('fpsEl');
const fpsVal=document.getElementById('fpsVal');

// ========== ВЫСОКОДЕТАЛЬНЫЕ ТЕКСТУРЫ ==========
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

function makeGrassTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#3a7538'); bg.addColorStop(0.5, '#4a8a45'); bg.addColorStop(1, '#356a33');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = Math.random()*w, y = Math.random()*h, r = 20+Math.random()*60;
      const g = ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0, `rgba(${30+Math.random()*30},${80+Math.random()*60},${30+Math.random()*30},0.25)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    for (let i = 0; i < 12000; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      const g = 70 + Math.random()*90;
      ctx.strokeStyle = `rgba(${20+Math.random()*40},${g},${20+Math.random()*30},${0.3+Math.random()*0.5})`;
      ctx.lineWidth = 1;
      const len = 2 + Math.random()*4;
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+(Math.random()-0.5)*2,y-len); ctx.stroke();
    }
    for (let i = 0; i < 8000; i++) {
      const v = 40+Math.random()*80;
      ctx.fillStyle = `rgba(${v*0.5},${v},${v*0.5},0.15)`;
      ctx.fillRect(Math.random()*w,Math.random()*h,1,1);
    }
  });
}

function makeBrickTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#8a7d6a'; ctx.fillRect(0, 0, w, h);
    const brickH = 32, brickW = 72, mortar = 4;
    for (let row = 0; row < h / brickH; row++) {
      const offset = (row % 2) * (brickW / 2);
      for (let col = -1; col < w / brickW + 1; col++) {
        const x = col * brickW + offset, y = row * brickH;
        const hue = 15 + Math.random()*10, sat = 15+Math.random()*15, light = 45+Math.random()*20;
        ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
        ctx.fillRect(x+mortar/2, y+mortar/2, brickW-mortar, brickH-mortar);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x+mortar/2, y+mortar/2, brickW-mortar, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.fillRect(x+mortar/2, y+brickH-mortar-3, brickW-mortar, 3);
        for (let k = 0; k < 8; k++) {
          const px = x+mortar/2+Math.random()*(brickW-mortar);
          const py = y+mortar/2+Math.random()*(brickH-mortar);
          ctx.fillStyle = `rgba(${Math.random()*60},${Math.random()*40},${Math.random()*30},0.2)`;
          ctx.fillRect(px, py, 2, 2);
        }
      }
    }
    ctx.strokeStyle = 'rgba(60,50,40,0.4)'; ctx.lineWidth = 1;
    for (let y = 0; y < h; y += brickH) {
      ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke();
    }
    for (let i = 0; i < 6000; i++) {
      const v = 100+Math.random()*60;
      ctx.fillStyle = `rgba(${v},${v-10},${v-20},0.1)`;
      ctx.fillRect(Math.random()*w,Math.random()*h,1,1);
    }
  });
}

function makeBarkTexture() {
  return makeHighResTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#5a3a1e'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) {
      const x = Math.random()*w;
      ctx.strokeStyle = `rgba(${30+Math.random()*30},${20+Math.random()*20},${10+Math.random()*10},0.4)`;
      ctx.lineWidth = 1 + Math.random()*2;
      ctx.beginPath(); ctx.moveTo(x,0);
      ctx.bezierCurveTo(x+(Math.random()-0.5)*10, h/3, x+(Math.random()-0.5)*10, 2*h/3, x, h);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      ctx.fillStyle = 'rgba(30,20,10,0.6)';
      ctx.beginPath(); ctx.ellipse(x,y,4+Math.random()*4,6+Math.random()*4,0,0,Math.PI*2); ctx.fill();
    }
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${Math.random()*80},${Math.random()*50},${Math.random()*30},0.15)`;
      ctx.fillRect(Math.random()*w,Math.random()*h,1,1);
    }
  });
}

function makeAsphaltTexture() {
  return makeHighResTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#333333'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 20000; i++) {
      const v = 30+Math.random()*70;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.4+Math.random()*0.4})`;
      ctx.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*2,1+Math.random()*2);
    }
    for (let i = 0; i < 15; i++) {
      const x = Math.random()*w, y = Math.random()*h;
      const g = ctx.createRadialGradient(x,y,0,x,y,40+Math.random()*50);
      g.addColorStop(0,'rgba(20,20,20,0.3)'); g.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x-60,y-60,120,120);
    }
    ctx.strokeStyle = 'rgba(15,15,15,0.6)'; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      let x = Math.random()*w, y = Math.random()*h;
      ctx.beginPath(); ctx.moveTo(x,y);
      for (let k = 0; k < 8; k++) {
        x += (Math.random()-0.5)*30; y += (Math.random()-0.5)*30;
        ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
  });
}

// ========== ОБЛАКА ==========
function addClouds() {
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 256; cloudCanvas.height = 128;
  const cctx = cloudCanvas.getContext('2d');
  for (let i = 0; i < 12; i++) {
    const x = 40 + Math.random()*176;
    const y = 40 + Math.random()*48;
    const r = 20 + Math.random()*30;
    const g = cctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(255,255,255,0.9)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    cctx.fillStyle = g; cctx.fillRect(0,0,256,128);
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.8, depthWrite: false });
  const clouds = [];
  for (let i = 0; i < 15; i++) {
    const s = new THREE.Sprite(cloudMat);
    s.position.set((Math.random()-0.5)*400, 60+Math.random()*40, (Math.random()-0.5)*400);
    s.scale.set(80+Math.random()*60, 40+Math.random()*20, 1);
    scene.add(s);
    clouds.push(s);
  }
  return clouds;
}

// ========== ТРАВА-КОЛОСЬЯ ==========
function addGrassBlades(shadows) {
  const count = 800;
  const geo = new THREE.PlaneGeometry(0.15, 0.6);
  const mat = new THREE.MeshBasicMaterial({ color: 0x3a8a3a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.castShadow = false;
  for (let i = 0; i < count; i++) {
    const x = (Math.random()-0.5)*120, z = (Math.random()-0.5)*120;
    dummy.position.set(x, 0.3, z);
    dummy.rotation.set(0, Math.random()*Math.PI, (Math.random()-0.5)*0.3);
    dummy.scale.set(1, 0.8+Math.random()*0.5, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);
  grassBlades = inst;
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

    // Облака
    addClouds();

    // Текстуры
    const grassTex = makeGrassTexture();
    grassTex.repeat.set(90, 90);
    const wallTex = makeBrickTexture();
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

    // Оружие (модель)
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
    addGrassBlades(s.shadows === 'on');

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
    kills=0; playerHp=100;
    yaw=0; pitch=0; move.x=0; move.y=0;
    velY=0; jumpY=1.7; onGround=true;
    nextWaveTime=30; nextBuildingTime=45;
    setWeapon('pistol');
    killsEl.textContent=0;
    hpEl.textContent=100; timeEl.textContent='0:00';

    animate();
  } catch(err) {
    alert('Ошибка запуска: ' + err.message);
    console.error(err);
  }
}

// ========== ОРУЖИЕ ==========
function setWeapon(type) {
  currentWeapon = type;
  const w = WEAPONS[type];
  ammo = w.ammo;
  ammoMax = w.maxAmmo;
  updateAmmoUI();
}

function updateAmmoUI() {
  ammoEl.textContent = ammo + ' / ' + ammoMax;
}

// ========== ЗДАНИЯ ==========
function addBuilding(def) {
  const [x,z,w,d,h] = def;
  for (let i=0;i<w;i++) for (let j=0;j<h;j++) for (let k=0;k<d;k++) {
    const isTop = j === h - 1;
    const isBottom = j === 0;
    const isEdge = i === 0 || i === w-1 || k === 0 || k === d-1;
    let type = 'wall';
    if (isTop) type = 'roof';
    else if (isBottom && isEdge && Math.random() < 0.3) type = 'door';
    else if (isEdge && !isBottom && Math.random() < 0.35) type = 'window';
    blockData.push({
      pos: new THREE.Vector3(
        x + i*blockSize - (w*blockSize)/2 + blockSize/2,
        j*blockSize + blockSize/2,
        z + k*blockSize - (d*blockSize)/2 + blockSize/2
      ),
      hp: 4, maxHp: 4, alive: true, type
    });
  }
}

// ========== NPC ==========
function createLimb(radius, length, mat) {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), mat);
  g.add(cyl);
  const top = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
  top.position.y = length / 2; g.add(top);
  const bot = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
  bot.position.y = -length / 2; g.add(bot);
  return g;
}

function createNPC(x,z,shadows) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL(Math.random(),0.55,0.45), roughness: 0.85 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.9 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const hairColor = new THREE.Color().setHSL(Math.random()*0.1+0.05, 0.6, 0.2);

  const torso = createLimb(0.26, 0.55, shirt);
  torso.position.y = 1.15; torso.traverse(o => { if(o.isMesh) o.castShadow = shadows; });
  g.add(torso);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.09,0.1,8), skin);
  neck.position.y = 1.62; g.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skin);
  head.position.y = 1.78; head.castShadow = shadows; g.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 8, 0, Math.PI*2, 0, Math.PI/2.2),
    new THREE.MeshStandardMaterial({ color: hairColor, roughness: 1 })
  );
  hair.position.y = 1.82; g.add(hair);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
  eyeL.position.set(-0.08, 1.82, 0.21); g.add(eyeL);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.08; g.add(eyeR);

  function makeShoulder(side) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), shirt);
    sh.position.set(side * 0.32, 1.45, 0); sh.castShadow = shadows; return sh;
  }
  g.add(makeShoulder(-1), makeShoulder(1));

  function makeArm(side) {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.36, 1.42, 0);
    const upper = createLimb(0.09, 0.28, shirt);
    upper.position.y = -0.18; upper.traverse(o => { if(o.isMesh) o.castShadow = shadows; });
    armGroup.add(upper);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), shirt);
    elbow.position.y = -0.34; armGroup.add(elbow);
    const fore = createLimb(0.08, 0.28, skin);
    fore.position.y = -0.5; fore.traverse(o => { if(o.isMesh) o.castShadow = shadows; });
    armGroup.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skin);
    hand.position.y = -0.66; armGroup.add(hand);
    return armGroup;
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);
  g.add(armL, armR);

  function makeLeg(side) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.16, 0.75, 0);
    const upper = createLimb(0.1, 0.32, pants);
    upper.position.y = -0.18; upper.traverse(o => { if(o.isMesh) o.castShadow = shadows; });
    legGroup.add(upper);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), pants);
    knee.position.y = -0.38; legGroup.add(knee);
    const lower = createLimb(0.09, 0.3, pants);
    lower.position.y = -0.54; lower.traverse(o => { if(o.isMesh) o.castShadow = shadows; });
    legGroup.add(lower);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), shoes);
    shoe.position.set(0, -0.74, 0.06); shoe.scale.set(1, 0.7, 1.5); legGroup.add(shoe);
    return legGroup;
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  g.add(legL, legR);

  const alertMark = new THREE.Mesh(new THREE.BoxGeometry(0.25,0.25,0.25),
    new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  alertMark.position.y = 2.35; alertMark.visible = false; g.add(alertMark);

  g.position.set(x, 0, z); scene.add(g);
  npcs.push({
    mesh: g, hp: 5, dir: Math.random()*Math.PI*2,
    speed: 1.6 + Math.random()*0.8, timer: 0, alive: true,
    walkPhase: 0, armL, armR, legL, legR, alertMark,
    fallTimer: 0, vy: 0, state: 'idle', stateTimer: 0, attackCooldown: 0,
    stuckTimer: 0, lastPos: new THREE.Vector3(x, 0, z), shootTimer: 0,
    isRunning: false
  });
}

// ========== ОКРУЖЕНИЕ ==========
function addTrees(shadows) {
  const count=35;
  const trunkGeo = new THREE.CylinderGeometry(0.25,0.35,3,6);
  const crownGeo = new THREE.ConeGeometry(1.4,3.2,7);
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTexGlobal, roughness: 1 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2d6a2d, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
  trunks.castShadow=shadows; crowns.castShadow=shadows;
  let i=0;
  while (i<count) {
    const x=(Math.random()-0.5)*160, z=(Math.random()-0.5)*160;
    let ok=true;
    for (const b of blockData) {
      if (Math.abs(b.pos.x-x)<4 && Math.abs(b.pos.z-z)<4) { ok=false; break; }
    }
    if (!ok) continue;
    dummy.position.set(x,1.5,z); dummy.rotation.set(0,Math.random()*Math.PI,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); trunks.setMatrixAt(i,dummy.matrix);
    dummy.position.set(x,4.2,z); dummy.updateMatrix(); crowns.setMatrixAt(i,dummy.matrix);
    envBlockers.push({ x, z, r:0.6 }); i++;
  }
  trunks.instanceMatrix.needsUpdate=true; crowns.instanceMatrix.needsUpdate=true;
  scene.add(trunks, crowns);
}

function addRocks(shadows) {
  const count=40;
  const geo=new THREE.DodecahedronGeometry(0.8,0);
  const mat=new THREE.MeshStandardMaterial({ color:0x7a7a7a, roughness:0.95 });
  const rocks=new THREE.InstancedMesh(geo,mat,count);
  rocks.castShadow=shadows; rocks.receiveShadow=shadows;
  for (let i=0;i<count;i++) {
    const x=(Math.random()-0.5)*160, z=(Math.random()-0.5)*160;
    const sc=0.5+Math.random()*1.2;
    dummy.position.set(x,sc*0.4,z);
    dummy.rotation.set(Math.random()*3,Math.random()*3,Math.random()*3);
    dummy.scale.set(sc,sc*0.7,sc);
    dummy.updateMatrix(); rocks.setMatrixAt(i,dummy.matrix);
    envBlockers.push({ x, z, r:0.8*sc });
  }
  rocks.instanceMatrix.needsUpdate=true;
  scene.add(rocks);
}

function addBushes(shadows) {
  const count=60;
  const geo=new THREE.SphereGeometry(0.7,6,5);
  const mat=new THREE.MeshStandardMaterial({ color:0x3e8a3e, roughness:0.95 });
  const bushes=new THREE.InstancedMesh(geo,mat,count);
  bushes.castShadow=shadows;
  for (let i=0;i<count;i++) {
    const x=(Math.random()-0.5)*180, z=(Math.random()-0.5)*180;
    const sc=0.6+Math.random()*0.9;
    dummy.position.set(x,sc*0.5,z);
    dummy.rotation.set(0,Math.random()*Math.PI,0);
    dummy.scale.set(sc,sc*0.7,sc);
    dummy.updateMatrix(); bushes.setMatrixAt(i,dummy.matrix);
  }
  bushes.instanceMatrix.needsUpdate=true;
  scene.add(bushes);
}

function addFence(shadows) {
  const count=40;
  const geo=new THREE.BoxGeometry(0.2,1.2,0.2);
  const mat=new THREE.MeshStandardMaterial({ color:0x6b4f2a, roughness:0.9 });
  const fence=new THREE.InstancedMesh(geo,mat,count);
  fence.castShadow=shadows;
  let idx=0;
  const sx=-22, sz=-6, len=20;
  for (let i=0;i<10;i++) {
    dummy.position.set(sx+i*2,0.6,sz); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); fence.setMatrixAt(idx++,dummy.matrix);
    dummy.position.set(sx+i*2,0.6,sz+len);
    dummy.updateMatrix(); fence.setMatrixAt(idx++,dummy.matrix);
  }
  for (let i=1;i<10;i++) {
    dummy.position.set(sx,0.6,sz+i*2);
    dummy.updateMatrix(); fence.setMatrixAt(idx++,dummy.matrix);
    dummy.position.set(sx+len,0.6,sz+i*2);
    dummy.updateMatrix(); fence.setMatrixAt(idx++,dummy.matrix);
  }
  fence.count=idx; fence.instanceMatrix.needsUpdate=true;
  scene.add(fence);
}

function addLamps() {
  const count=8;
  const poleGeo=new THREE.CylinderGeometry(0.08,0.1,3.5,6);
  const poleMat=new THREE.MeshStandardMaterial({ color:0x333333, metalness:0.6, roughness:0.5 });
  const headGeo=new THREE.SphereGeometry(0.25,8,8);
  const headMat=new THREE.MeshStandardMaterial({ color:0xfff2b0, emissive:0xffe066, emissiveIntensity:1.5 });
  const poles=new THREE.InstancedMesh(poleGeo,poleMat,count);
  const heads=new THREE.InstancedMesh(headGeo,headMat,count);
  [[-10,0],[10,0],[-25,-10],[25,-10],[0,-20],[-30,15],[30,15],[0,25]].forEach(([x,z],i) => {
    dummy.position.set(x,1.75,z); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
    dummy.updateMatrix(); poles.setMatrixAt(i,dummy.matrix);
    dummy.position.set(x,3.7,z);
    dummy.updateMatrix(); heads.setMatrixAt(i,dummy.matrix);
    envBlockers.push({ x, z, r:0.3 });
  });
  poles.instanceMatrix.needsUpdate=true; heads.instanceMatrix.needsUpdate=true;
  scene.add(poles, heads);
}

function addCars(shadows) {
  const colors=[0xcc2222,0x2244cc,0xeeeeee,0x222222,0xddaa00];
  [[-8,-5,0],[8,-5,0],[-20,-3,Math.PI/2],[20,-3,Math.PI/2]].forEach(([x,z,ry],i) => {
    const car=new THREE.Group();
    const body=new THREE.Mesh(new THREE.BoxGeometry(4,1.2,2),
      new THREE.MeshStandardMaterial({ color:colors[i%colors.length], metalness:0.4, roughness:0.5 }));
    body.position.y=0.9; body.castShadow=shadows; car.add(body);
    const cabin=new THREE.Mesh(new THREE.BoxGeometry(2,0.9,1.8),
      new THREE.MeshStandardMaterial({ color:0x222222, metalness:0.6, roughness:0.3 }));
    cabin.position.set(-0.2,1.8,0); cabin.castShadow=shadows; car.add(cabin);
    const wheelMat=new THREE.MeshStandardMaterial({ color:0x111111, roughness:0.9 });
    const wheelGeo=new THREE.CylinderGeometry(0.4,0.4,0.3,12);
    [[-1.3,0.4,1.05],[-1.3,0.4,-1.05],[1.3,0.4,1.05],[1.3,0.4,-1.05]].forEach(([wx,wy,wz]) => {
      const w=new THREE.Mesh(wheelGeo,wheelMat);
      w.position.set(wx,wy,wz); w.rotation.x=Math.PI/2; w.castShadow=shadows; car.add(w);
    });
    car.position.set(x,0,z); car.rotation.y=ry;
    scene.add(car);
    envBlockers.push({ x, z, r:2 });
  });
}

function addBarrels(shadows) {
  [[-6,4],[7,5],[-12,-8],[14,-8]].forEach(([x,z]) => {
    const m=new THREE.Mesh(
      new THREE.CylinderGeometry(0.5,0.5,1.2,12),
      new THREE.MeshStandardMaterial({ color:0xcc2222, metalness:0.3, roughness:0.7 })
    );
    m.position.set(x,0.6,z); m.castShadow=shadows;
    scene.add(m);
    barrels.push({ mesh:m, pos:new THREE.Vector3(x,0.6,z), alive:true });
    envBlockers.push({ x, z, r:0.5 });
  });
}

// ========== INSTANCED / GRID ==========
function updateInstanceMatrix() {
  let idx=0;
  blockData.forEach(b => {
    if (b.alive && idx<5000) {
      dummy.position.copy(b.pos); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
      dummy.updateMatrix(); instancedBlocks.setMatrixAt(idx,dummy.matrix);
      const ratio=b.hp/b.maxHp;
      let hue=0.08, sat=0.1, light=0.3+0.3*ratio;
      if (b.type==='roof') { hue=0.05; sat=0.3; light=0.2+0.2*ratio; }
      if (b.type==='door') { hue=0.07; sat=0.5; light=0.25+0.2*ratio; }
      if (b.type==='window') { hue=0.6; sat=0.4; light=0.5+0.3*ratio; }
      const c=new THREE.Color().setHSL(hue,sat,light);
      instancedBlocks.setColorAt(idx,c);
      idx++;
    }
  });
  instancedBlocks.count=idx;
  instancedBlocks.instanceMatrix.needsUpdate=true;
  if (instancedBlocks.instanceColor) instancedBlocks.instanceColor.needsUpdate=true;
}
function key(x,z){ return Math.floor(x/cellSize)+','+Math.floor(z/cellSize); }
function rebuildGrid() {
  blockGrid.clear();
  blockData.forEach(b => {
    if (!b.alive) return;
    const k=key(b.pos.x,b.pos.z);
    if (!blockGrid.has(k)) blockGrid.set(k,[]);
    blockGrid.get(k).push(b);
  });
}
function getNearbyBlocks(x,z) {
  const cx=Math.floor(x/cellSize), cz=Math.floor(z/cellSize);
  const r=[];
  for (let dx=-1;dx<=1;dx++) for (let dz=-1;dz<=1;dz++) {
    const arr=blockGrid.get((cx+dx)+','+(cz+dz));
    if (arr) r.push(...arr);
  }
  return r;
}

// ========== УПРАВЛЕНИЕ ==========
function setupControls() {
  const joyZone=document.getElementById('joyZone');
  const joyBase=document.getElementById('joyBase');
  const joyKnob=document.getElementById('joyKnob');
  let joyTouchId=null, joyStart={x:0,y:0};
  const JOY_RADIUS=55;

  joyZone.addEventListener('touchstart', e => {
    e.preventDefault(); AudioEngine.init();
    if (joyTouchId!==null) return;
    const t=e.changedTouches[0];
    joyTouchId=t.identifier;
    joyStart.x=t.clientX; joyStart.y=t.clientY;
    joyBase.style.display='block'; joyKnob.style.display='block';
    joyBase.style.left=t.clientX+'px'; joyBase.style.top=t.clientY+'px';
    joyKnob.style.left=t.clientX+'px'; joyKnob.style.top=t.clientY+'px';
  }, { passive:false });
  joyZone.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier===joyTouchId) {
        let dx=t.clientX-joyStart.x, dy=t.clientY-joyStart.y;
        const dist=Math.hypot(dx,dy);
        if (dist>JOY_RADIUS) { dx=dx/dist*JOY_RADIUS; dy=dy/dist*JOY_RADIUS; }
        joyKnob.style.left=(joyStart.x+dx)+'px';
        joyKnob.style.top=(joyStart.y+dy)+'px';
        move.x=dx/JOY_RADIUS; move.y=-dy/JOY_RADIUS;
      }
    }
  }, { passive:false });
  function endJoy(e) {
    for (const t of e.changedTouches) {
      if (t.identifier===joyTouchId) {
        joyTouchId=null; joyBase.style.display='none'; joyKnob.style.display='none';
        move.x=0; move.y=0;
      }
    }
  }
  joyZone.addEventListener('touchend', endJoy);
  joyZone.addEventListener('touchcancel', endJoy);

  let lookTouchId=null, lookLast={x:0,y:0};
  document.body.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX>innerWidth*0.45 && lookTouchId===null && t.identifier!==joyTouchId) {
        const el=document.elementFromPoint(t.clientX,t.clientY);
        if (el && el.classList && el.classList.contains('btn')) continue;
        lookTouchId=t.identifier; lookLast.x=t.clientX; lookLast.y=t.clientY;
      }
    }
  }, { passive:false });
  document.body.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier===lookTouchId) {
        e.preventDefault();
        const dx=t.clientX-lookLast.x, dy=t.clientY-lookLast.y;
        lookLast.x=t.clientX; lookLast.y=t.clientY;
        const sens=0.004*(Settings.get('sensitivity')||1);
        yaw-=dx*sens; pitch-=dy*sens;
        pitch=Math.max(-Math.PI/2+0.05, Math.min(Math.PI/2-0.05, pitch));
      }
    }
  }, { passive:false });
  function endLook(e) {
    for (const t of e.changedTouches) { if (t.identifier===lookTouchId) lookTouchId=null; }
  }
  document.body.addEventListener('touchend', endLook);
  document.body.addEventListener('touchcancel', endLook);

  document.getElementById('jumpBtn').addEventListener('touchstart', e => {
    e.preventDefault(); AudioEngine.init();
    if (onGround) { velY=6.2; onGround=false; }
  }, { passive:false });

  const fireBtn=document.getElementById('fireBtn');
  let fireInterval=null;
  fireBtn.addEventListener('touchstart', e => {
    e.preventDefault(); AudioEngine.init();
    shoot();
    const rate = WEAPONS[currentWeapon].fireRate;
    fireInterval=setInterval(shoot, rate);
  }, { passive:false });
  function stopFire(e){ if(e) e.preventDefault(); clearInterval(fireInterval); fireInterval=null; }
  fireBtn.addEventListener('touchend', stopFire);
  fireBtn.addEventListener('touchcancel', stopFire);

  document.getElementById('reloadBtn').addEventListener('touchstart', e => {
    e.preventDefault();
    if (!reloading) { reloading=true; setTimeout(()=>{ammo=ammoMax; updateAmmoUI(); reloading=false;}, WEAPONS[currentWeapon].reloadTime*1000); }
  }, { passive:false });

  document.getElementById('weaponBtn').addEventListener('touchstart', e => {
    e.preventDefault();
    const order = ['pistol','shotgun','rifle'];
    const idx = order.indexOf(currentWeapon);
    setWeapon(order[(idx+1)%order.length]);
    AudioEngine.playShot();
  }, { passive:false });

  document.getElementById('pauseBtn').addEventListener('touchstart', e => {
    e.preventDefault(); togglePause();
  }, { passive:false });

  document.getElementById('btnResume').addEventListener('click', () => togglePause());
  document.getElementById('btnToMenu').addEventListener('click', () => {
    document.getElementById('pauseMenu').classList.remove('active');
    paused=false;
    while (scene.children.length>0) scene.remove(scene.children[0]);
    renderer.dispose();
    blockData=[]; falling=[]; envBlockers=[]; npcs=[];
    barrels=[]; tracers=[]; activeParticles=[]; particlePool=[];
    blockGrid=new Map();
    showScreen('menu');
  });

  deathEl.addEventListener('touchstart', e => { e.preventDefault(); location.reload(); });
  deathEl.addEventListener('click', () => location.reload());

  window.addEventListener('resize', () => {
    if (!camera) return;
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
  });
}
function togglePause() {
  paused=!paused;
  document.getElementById('pauseMenu').classList.toggle('active', paused);
}
function showAlert(){ alertEl.style.opacity=1; alertTimer=0.6; }
function showDamage(){ damageEl.style.opacity=1; damageTimer=0.4; }

// ========== КОЛЛИЗИЯ ==========
function collides(pos) {
  const half=blockSize/2;
  const pMinX=pos.x-playerRadius, pMaxX=pos.x+playerRadius;
  const pMinZ=pos.z-playerRadius, pMaxZ=pos.z+playerRadius;
  const pMinY=pos.y-playerHeight+0.15, pMaxY=pos.y+0.1;
  for (const b of getNearbyBlocks(pos.x,pos.z)) {
    if (!b.alive) continue;
    if (pMaxX>b.pos.x-half && pMinX<b.pos.x+half &&
        pMaxY>b.pos.y-half && pMinY<b.pos.y+half &&
        pMaxZ>b.pos.z-half && pMinZ<b.pos.z+half) return true;
  }
  for (const e of envBlockers) {
    const dx=pos.x-e.x, dz=pos.z-e.z;
    if (dx*dx+dz*dz < (e.r+playerRadius)*(e.r+playerRadius)) return true;
  }
  return false;
}
function getGroundHeight(x,z) {
  let maxY=0;
  const half=blockSize/2;
  for (const b of getNearbyBlocks(x,z)) {
    if (!b.alive) continue;
    if (x+playerRadius>b.pos.x-half && x-playerRadius<b.pos.x+half &&
        z+playerRadius>b.pos.z-half && z-playerRadius<b.pos.z+half) {
      const top=b.pos.y+half;
      if (top<=1.7 && top>maxY) maxY=top;
    }
  }
  return maxY;
}

// ========== РАЗРУШЕНИЕ ==========
function hasSupport(b) {
  if (b.pos.y<=blockSize/2+0.1) return true;
  for (const nb of getNearbyBlocks(b.pos.x,b.pos.z)) {
    if (!nb.alive || nb===b) continue;
    if (Math.abs(nb.pos.x-b.pos.x)<0.5 &&
        Math.abs(nb.pos.z-b.pos.z)<0.5 &&
        Math.abs(nb.pos.y-(b.pos.y-blockSize))<0.5) return true;
  }
  return false;
}
function checkCollapse() {
  const collapsed=[];
  for (const b of blockData) {
    if (!b.alive) continue;
    if (!hasSupport(b)) collapsed.push(b);
  }
  for (const b of collapsed) {
    b.alive=false;
    const m=new THREE.Mesh(blockGeo,blockMat);
    m.position.copy(b.pos); m.castShadow=renderer.shadowMap.enabled; scene.add(m);
    falling.push({ mesh:m, vy:0, vx:(Math.random()-0.5)*2, vz:(Math.random()-0.5)*2,
      rot:(Math.random()-0.5)*0.1, life:6 });
    spawnParticles(b.pos,0xcfc7b8,4,2);
  }
  if (collapsed.length>0) { rebuildGrid(); updateInstanceMatrix(); }
}

function hasLineOfSight(from,to) {
  const dir=to.clone().sub(from);
  const dist=dir.length(); dir.normalize();
  const ray=new THREE.Ray(from,dir);
  const half=blockSize/2;
  for (const b of blockData) {
    if (!b.alive) continue;
    const box=new THREE.Box3(
      new THREE.Vector3(b.pos.x-half,b.pos.y-half,b.pos.z-half),
      new THREE.Vector3(b.pos.x+half,b.pos.y+half,b.pos.z+half)
    );
    const pt=new THREE.Vector3();
    if (ray.intersectBox(box,pt)) {
      const d=from.distanceTo(pt);
      if (d<dist-0.5) return false;
    }
  }
  return true;
}

// ========== ЧАСТИЦЫ / ТРАССЕРЫ ==========
function getParticle(color) {
  let p=particlePool.pop();
  if (!p) p={ mesh:new THREE.Mesh(particleGeoGlobal,new THREE.MeshBasicMaterial()), v:new THREE.Vector3(), life:0 };
  p.mesh.material.color.set(color); p.mesh.visible=true;
  p.life=0.6+Math.random()*0.6; return p;
}
function spawnParticles(pos,color,count,speed) {
  for (let i=0;i<count;i++) {
    const p=getParticle(color);
    p.mesh.position.copy(pos);
    p.v.set((Math.random()-0.5)*speed,Math.random()*speed+1,(Math.random()-0.5)*speed);
    scene.add(p.mesh); activeParticles.push(p);
  }
}
function spawnTracer(from,to) {
  const m=new THREE.Mesh(tracerGeoGlobal,tracerMatGlobal);
  m.position.copy(from);
  const dir=to.clone().sub(from);
  const dist=dir.length(); dir.normalize();
  m.lookAt(to); scene.add(m);
  tracers.push({ mesh:m, dir, dist, traveled:0, speed:60 });
}

// ========== ВЗРЫВ ==========
function explode(pos) {
  spawnParticles(pos,0xff8800,30,6);
  spawnParticles(pos,0xffff00,15,8);
  spawnParticles(pos,0xff4400,20,5);
  AudioEngine.playBoom();
  const flash=new THREE.PointLight(0xffaa00,15,30);
  flash.position.copy(pos); scene.add(flash);
  setTimeout(() => scene.remove(flash),250);
  for (const b of blockData) {
    if (!b.alive) continue;
    if (b.pos.distanceTo(pos)<6) {
      b.alive=false;
      const m=new THREE.Mesh(blockGeo,blockMat);
      m.position.copy(b.pos); m.castShadow=renderer.shadowMap.enabled; scene.add(m);
      falling.push({ mesh:m, vy:2,
        vx:(b.pos.x-pos.x)*1.5, vz:(b.pos.z-pos.z)*1.5,
        rot:(Math.random()-0.5)*0.2, life:6 });
    }
  }
  rebuildGrid(); updateInstanceMatrix();
  for (const n of npcs) {
    if (!n.alive) continue;
    if (n.mesh.position.distanceTo(pos)<7) {
      n.hp=0; n.alive=false; n.fallTimer=4; n.alertMark.visible=false;
      kills++; killsEl.textContent=kills;
    }
  }
  const d=camera.position.distanceTo(pos);
  if (d<8) {
    playerHp=Math.max(0, playerHp-Math.floor((8-d)*6));
    hpEl.textContent=Math.floor(playerHp);
    showDamage();
  }
}

// ========== СТРЕЛЬБА ==========
function shoot() {
  if (ammo<=0 || dead || paused || reloading) return;
  ammo--; updateAmmoUI();
  const w = WEAPONS[currentWeapon];
  const dir=new THREE.Vector3(); camera.getWorldDirection(dir);

  for (let p = 0; p < w.pellets; p++) {
    const spreadDir = dir.clone();
    spreadDir.x += (Math.random()-0.5) * w.spread;
    spreadDir.y += (Math.random()-0.5) * w.spread;
    spreadDir.z += (Math.random()-0.5) * w.spread;
    spreadDir.normalize();

    const ray=new THREE.Ray(camera.position,spreadDir);
    let closestDist=Infinity;
    let hitNpc=null, hitNpcPoint=null, hitBlock=null, hitBlockPoint=null, hitBarrel=null;

    for (const n of npcs) {
      if (!n.alive) continue;
      const pos=n.mesh.position;
      const box=new THREE.Box3(new THREE.Vector3(pos.x-0.4,0,pos.z-0.4), new THREE.Vector3(pos.x+0.4,2.0,pos.z+0.4));
      const pt=new THREE.Vector3();
      if (ray.intersectBox(box,pt)) {
        const d=camera.position.distanceTo(pt);
        if (d<closestDist) { closestDist=d; hitNpc=n; hitNpcPoint=pt; hitBlock=null; hitBarrel=null; }
      }
    }
    const half=blockSize/2;
    for (const b of blockData) {
      if (!b.alive) continue;
      const box=new THREE.Box3(new THREE.Vector3(b.pos.x-half,b.pos.y-half,b.pos.z-half),
        new THREE.Vector3(b.pos.x+half,b.pos.y+half,b.pos.z+half));
      const pt=new THREE.Vector3();
      if (ray.intersectBox(box,pt)) {
        const d=camera.position.distanceTo(pt);
        if (d<closestDist) { closestDist=d; hitBlock=b; hitBlockPoint=pt; hitNpc=null; hitBarrel=null; }
      }
    }
    for (const bar of barrels) {
      if (!bar.alive) continue;
      const box=new THREE.Box3(new THREE.Vector3(bar.pos.x-0.6,0,bar.pos.z-0.6),
        new THREE.Vector3(bar.pos.x+0.6,1.4,bar.pos.z+0.6));
      const pt=new THREE.Vector3();
      if (ray.intersectBox(box,pt)) {
        const d=camera.position.distanceTo(pt);
        if (d<closestDist) { closestDist=d; hitBarrel=bar; hitBlock=null; hitNpc=null; }
      }
    }

    if (hitNpc) {
      hitNpc.hp -= w.damage;
      spawnParticles(hitNpcPoint,0xaa0000,10,3);
      hitNpc.state='attack'; hitNpc.stateTimer=15;
      hitNpc.alertMark.visible=true; showAlert();
      if (hitNpc.hp<=0) {
        hitNpc.alive=false; hitNpc.fallTimer=4;
        hitNpc.alertMark.visible=false;
        kills++; killsEl.textContent=kills;
      } else {
        hitNpc.mesh.position.x+=spreadDir.x*0.25;
        hitNpc.mesh.position.z+=spreadDir.z*0.25;
      }
    } else if (hitBarrel) {
      hitBarrel.alive=false; scene.remove(hitBarrel.mesh);
      const idx=envBlockers.findIndex(e => Math.abs(e.x-hitBarrel.pos.x)<0.1 && Math.abs(e.z-hitBarrel.pos.z)<0.1);
      if (idx!==-1) envBlockers.splice(idx,1);
      explode(hitBarrel.pos);
    } else if (hitBlock) {
      hitBlock.hp -= w.damage;
      spawnParticles(hitBlockPoint,0xcfc7b8,8,2.5);
      if (hitBlock.hp<=0) {
        hitBlock.alive=false;
        const m=new THREE.Mesh(blockGeo,blockMat);
        m.position.copy(hitBlock.pos); m.castShadow=renderer.shadowMap.enabled; scene.add(m);
        falling.push({ mesh:m, vy:0,
          vx:spreadDir.x*3+(Math.random()-0.5)*4, vz:spreadDir.z*3+(Math.random()-0.5)*4,
          rot:(Math.random()-0.5)*0.15, life:6 });
        rebuildGrid(); updateInstanceMatrix(); checkCollapse();
      } else updateInstanceMatrix();
    }
  }

  flashLight.position.copy(camera.position).add(dir.clone().multiplyScalar(1.5));
  flashLight.intensity=8; flashTimer=0.08;
  if (muzzleFlash) { muzzleFlash.visible=true; setTimeout(()=>muzzleFlash.visible=false, 50); }
  if (w.sound === 'boom') AudioEngine.playBoom(); else AudioEngine.playShot();
  recoil = w.recoil;

  for (const n of npcs) {
    if (!n.alive) continue;
    const d=n.mesh.position.distanceTo(camera.position);
    if (d<30 && n.state!=='attack') {
      const dx=camera.position.x-n.mesh.position.x;
      const dz=camera.position.z-n.mesh.position.z;
      n.dir=Math.atan2(dx,dz);
      if (d<15) { n.state='flee'; n.stateTimer=3+Math.random()*2; }
    }
  }
}

function spawnWave() {
  const aliveCount=npcs.filter(n => n.alive).length;
  const toAdd=Math.min(3, MAX_NPCS-aliveCount);
  for (let i=0;i<toAdd;i++) {
    const x=(Math.random()-0.5)*100, z=(Math.random()-0.5)*100;
    createNPC(x,z,renderer.shadowMap.enabled);
  }
}
function spawnRandomBuilding() {
  const x=(Math.random()-0.5)*120, z=(Math.random()-0.5)*120;
  if (Math.abs(x)<10 && Math.abs(z)<10) return;
  const w=3+Math.floor(Math.random()*3), d=3+Math.floor(Math.random()*3), h=4+Math.floor(Math.random()*4);
  addBuilding([x,z,w,d,h]);
  rebuildGrid(); updateInstanceMatrix();
}
function npcBlocked(x,z) {
  const half=blockSize/2+NPC_RADIUS;
  for (const b of getNearbyBlocks(x,z)) {
    if (!b.alive) continue;
    if (x>b.pos.x-half && x<b.pos.x+half &&
        z>b.pos.z-half && z<b.pos.z+half &&
        b.pos.y-blockSize/2<1.7) return true;
  }
  for (const e of envBlockers) {
    const dx=x-e.x, dz=z-e.z;
    if (dx*dx+dz*dz<(e.r+NPC_RADIUS)*(e.r+NPC_RADIUS)) return true;
  }
  return false;
}

// ========== АНИМАЦИЯ ==========
function animate() {
  requestAnimationFrame(animate);
  if (paused) return;
  if (!clock) return;
  const dt=Math.min(clock.getDelta(),0.05);

  if (Settings.get('fps')==='on') {
    fpsCounter++; fpsTimer+=dt;
    if (fpsTimer>=0.5) {
      fpsVal.textContent=Math.round(fpsCounter/fpsTimer);
      fpsCounter=0; fpsTimer=0;
    }
  }

  if (dead) { renderer.render(scene,camera); return; }

  gameTime+=dt;
  const mins=Math.floor(gameTime/60), secs=Math.floor(gameTime%60);
  timeEl.textContent=mins+':'+(secs<10?'0':'')+secs;

  if (gameTime>nextWaveTime) { nextWaveTime+=30; spawnWave(); showAlert(); }
  if (gameTime>nextBuildingTime) { nextBuildingTime+=45; spawnRandomBuilding(); }

  if (playerHp<100) { playerHp=Math.min(100, playerHp+dt*1); hpEl.textContent=Math.floor(playerHp); }
  if (ammo<ammoMax && !reloading) {
    // авто-регенерация патронов медленная (можно отключить, если не нравится)
  }
  if (playerHp<=0 && !dead) { dead=true; deathEl.style.display='flex'; }

  const speed=7;
  const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
  const moveVec=new THREE.Vector3();
  moveVec.addScaledVector(forward,move.y*speed*dt);
  moveVec.addScaledVector(right,move.x*speed*dt);
  if (moveVec.lengthSq()>0.0001) {
    const tx=camera.position.clone(); tx.x+=moveVec.x;
    if (!collides(tx)) camera.position.x=tx.x;
    const tz=camera.position.clone(); tz.z+=moveVec.z;
    if (!collides(tz)) camera.position.z=tz.z;
    bobTime+=dt*9;
  }
  const gY=getGroundHeight(camera.position.x,camera.position.z)+1.7;
  if (!onGround) {
    jumpY+=velY*dt; velY-=16*dt;
    if (jumpY<=gY) { jumpY=gY; velY=0; onGround=true; }
  } else jumpY=gY;
  camera.position.y=jumpY;
  camera.rotation.y=yaw; camera.rotation.x=pitch;

  const bobX=Math.sin(bobTime)*0.012, bobY=Math.abs(Math.cos(bobTime))*0.012;
  const swayX=Math.sin(bobTime*0.5)*0.005;
  weapon.position.x=0.34+bobX+swayX;
  weapon.position.y=-0.3-bobY-recoil*0.05;
  weapon.rotation.x=recoil*0.15;
  weapon.rotation.z=swayX*0.5;
  recoil*=Math.pow(0.0005,dt);

  if (flashTimer>0) { flashTimer-=dt; if (flashTimer<=0) flashLight.intensity=0; }
  if (alertTimer>0) { alertTimer-=dt; if (alertTimer<=0) alertEl.style.opacity=0; }
  if (damageTimer>0) { damageTimer-=dt; if (damageTimer<=0) damageEl.style.opacity=0; }

  for (let i=tracers.length-1;i>=0;i--) {
    const t=tracers[i];
    t.mesh.position.addScaledVector(t.dir,t.speed*dt);
    t.traveled+=t.speed*dt;
    if (t.traveled>=t.dist) { scene.remove(t.mesh); tracers.splice(i,1); }
  }

  for (let i=falling.length-1;i>=0;i--) {
    const f=falling[i];
    f.vy-=22*dt;
    f.mesh.position.y+=f.vy*dt;
    f.mesh.position.x+=f.vx*dt;
    f.mesh.position.z+=f.vz*dt;
    f.mesh.rotation.x+=f.rot; f.mesh.rotation.z+=f.rot;
    f.life-=dt;
    const half=blockSize/2;
    if (f.mesh.position.y<=half) {
      f.mesh.position.y=half; f.vy=0; f.vx*=0.4; f.vz*=0.4; f.rot*=0.4;
    }
    for (let j=i-1;j>=0;j--) {
      const o=falling[j];
      const dx=f.mesh.position.x-o.mesh.position.x;
      const dy=f.mesh.position.y-o.mesh.position.y;
      const dz=f.mesh.position.z-o.mesh.position.z;
      const d2=dx*dx+dy*dy+dz*dz;
      if (d2<blockSize*blockSize*1.1 && d2>0.01) {
        const d=Math.sqrt(d2), overlap=blockSize-d;
        f.mesh.position.x+=dx/d*overlap*0.5;
        f.mesh.position.y+=dy/d*overlap*0.5;
        f.mesh.position.z+=dz/d*overlap*0.5;
        f.vx*=-0.3; f.vy*=-0.3; f.vz*=-0.3;
      }
    }
    if (f.life<=0) { scene.remove(f.mesh); falling.splice(i,1); }
  }

  for (let i=activeParticles.length-1;i>=0;i--) {
    const p=activeParticles[i];
    p.v.y-=12*dt;
    p.mesh.position.addScaledVector(p.v,dt);
    p.life-=dt;
    if (p.life<=0 || p.mesh.position.y<0) {
      scene.remove(p.mesh); activeParticles.splice(i,1); particlePool.push(p);
    }
  }

  for (const n of npcs) {
    if (!n.alive) {
      if (n.fallTimer>0) {
        n.fallTimer-=dt;
        n.mesh.rotation.z=Math.min(Math.PI/2,n.mesh.rotation.z+dt*5);
        n.mesh.position.y=Math.max(-0.5,n.mesh.position.y-dt*0.9);
        if (n.fallTimer<=0) scene.remove(n.mesh);
      }
      continue;
    }
    const ng=getGroundHeight(n.mesh.position.x,n.mesh.position.z);
    if (n.mesh.position.y>ng) {
      n.vy-=20*dt; n.mesh.position.y+=n.vy*dt;
      if (n.mesh.position.y<=ng) { n.mesh.position.y=ng; n.vy=0; }
    } else { n.mesh.position.y=ng; n.vy=0; }

    const dToPlayer=n.mesh.position.distanceTo(camera.position);
    n.attackCooldown-=dt;

    n.stuckTimer-=dt;
    if (n.stuckTimer<=0) {
      n.stuckTimer=1;
      if (n.mesh.position.distanceTo(n.lastPos)<0.2 && n.state!=='attack') {
        n.dir+=Math.PI*0.8; n.timer=1;
      }
      n.lastPos.copy(n.mesh.position);
    }

    n.isRunning = false;

    if (n.state==='attack') {
      n.stateTimer-=dt; n.alertMark.visible=true;
      if (dToPlayer<1.7 && n.attackCooldown<=0) {
        playerHp=Math.max(0,playerHp-8); hpEl.textContent=Math.floor(playerHp);
        n.attackCooldown=1.0; showAlert(); showDamage();
      }
      n.shootTimer-=dt;
      if (dToPlayer>4 && dToPlayer<25 && n.shootTimer<=0) {
        n.shootTimer=2+Math.random()*1.5;
        const from=n.mesh.position.clone(); from.y=1.5;
        const to=camera.position.clone();
        if (hasLineOfSight(from,to)) {
          spawnTracer(from,to);
          setTimeout(() => {
            if (!dead && !paused) {
              playerHp=Math.max(0,playerHp-5); hpEl.textContent=Math.floor(playerHp);
              showDamage();
            }
          },300);
        }
      }
      if (dToPlayer>1.6) {
        const dx=camera.position.x-n.mesh.position.x;
        const dz=camera.position.z-n.mesh.position.z;
        n.dir=Math.atan2(dx,dz);
        const nx=n.mesh.position.x+Math.sin(n.dir)*n.speed*1.6*dt;
        const nz=n.mesh.position.z+Math.cos(n.dir)*n.speed*1.6*dt;
        if (!npcBlocked(nx,nz)) { n.mesh.position.x=nx; n.mesh.position.z=nz; n.walkPhase+=dt*10; n.isRunning=true; }
        else {
          const side=n.dir+Math.PI/2;
          const sx=n.mesh.position.x+Math.sin(side)*n.speed*dt;
          const sz=n.mesh.position.z+Math.cos(side)*n.speed*dt;
          if (!npcBlocked(sx,sz)) { n.mesh.position.x=sx; n.mesh.position.z=sz; }
          else n.dir+=0.5;
        }
      }
      if (n.stateTimer<=0) { n.state='idle'; n.alertMark.visible=false; }
    } else if (n.state==='flee') {
      n.stateTimer-=dt;
      const dx=n.mesh.position.x-camera.position.x;
      const dz=n.mesh.position.z-camera.position.z;
      n.dir=Math.atan2(dx,dz);
      const nx=n.mesh.position.x+Math.sin(n.dir)*n.speed*1.8*dt;
      const nz=n.mesh.position.z+Math.cos(n.dir)*n.speed*1.8*dt;
      if (!npcBlocked(nx,nz)) { n.mesh.position.x=nx; n.mesh.position.z=nz; n.walkPhase+=dt*12; n.isRunning=true; }
      else n.dir+=0.8;
      if (n.stateTimer<=0) n.state='idle';
    } else {
      n.timer-=dt;
      if (n.timer<=0) { n.dir=Math.random()*Math.PI*2; n.timer=2+Math.random()*3; }
      if (dToPlayer<12) {
        const dx=camera.position.x-n.mesh.position.x;
        const dz=camera.position.z-n.mesh.position.z;
        n.dir=Math.atan2(dx,dz);
        if (dToPlayer<4) { n.state='attack'; n.stateTimer=10; n.alertMark.visible=true; }
      } else {
        const nx=n.mesh.position.x+Math.sin(n.dir)*n.speed*dt;
        const nz=n.mesh.position.z+Math.cos(n.dir)*n.speed*dt;
        if (!npcBlocked(nx,nz)) { n.mesh.position.x=nx; n.mesh.position.z=nz; n.walkPhase+=dt*7; }
        else n.dir+=Math.PI*0.7;
      }
    }
    n.mesh.rotation.y=n.dir;

    const phase = n.walkPhase;
    const intensity = n.isRunning ? 1.2 : 0.7;
    const swing = Math.sin(phase) * 0.55 * intensity;
    n.legL.rotation.x = swing;
    n.legR.rotation.x = -swing;
    n.armL.rotation.x = -swing * 0.85;
    n.armR.rotation.x = swing * 0.85;
    n.mesh.rotation.z = Math.sin(phase*2) * 0.03 * intensity;
    n.mesh.position.y = ng + Math.abs(Math.sin(phase*2)) * 0.04 * intensity;
    if (n.state === 'attack') {
      n.armR.rotation.x = -1.4;
      n.armL.rotation.x = -1.3;
    }
    if (n.alertMark.visible) n.alertMark.rotation.y+=dt*4;
  }

  renderer.render(scene,camera);
}

showScreen('splash');
