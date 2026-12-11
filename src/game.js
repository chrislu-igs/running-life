// 跑跑人生：主程式（純 HTML5 Canvas）
import { Sound } from './sound.js';

// ================= 工具 =================
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb = (c) => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 忽略 */ } }
};
const $ = (id) => document.getElementById(id);

// ================= 設定 =================
const W = 420;           // 邏輯寬度，畫面依此等比縮放
let H = 760;             // 邏輯高度依手機比例調整
const SIDE = 58;         // 路邊寬度
const ROAD_L = SIDE;
const ROAD_R = W - SIDE;
const PX_PER_M = 40;     // 40 像素 = 1 公尺
const M_PER_YEAR = 25;   // 每跑 25 公尺長 1 歲
const START_AGE = 18;
const END_AGE = 70;        // 跑到 70 歲過關；最慢的關卡不加速約 2 分 54 秒，不超過 3 分鐘
const END_DIST = (END_AGE - START_AGE) * M_PER_YEAR * PX_PER_M; // 衝過終點線時的總里程（像素）
const FIN_BRAKE = 170;     // 世界捲動在終點前這段距離內柔和減速停下
const FIN_CLEAR = 1400;    // 終點前這段距離不再生成道具與障礙，留一條乾淨的終點大道
const FIN_SWEEP_CLEAR = 2800; // 橫向障礙需要較長的反應時間，更早停止生成
const FIN_CHEER_TIME = 2.6;   // 衝線後慶祝多久才顯示結算畫面

const METERS = {
  health: {
    name: '健康', color: '#38b873',
    items: [
      { type: 'apple', name: '蘋果' },
      { type: 'tea', name: '熱茶' },
      { type: 'onigiri', name: '飯糰' }
    ],
    obs: 'moon', obsName: '熬夜'
  },
  work: {
    name: '工作', color: '#4589f5',
    items: [
      { type: 'laptop', name: '筆電' },
      { type: 'coffee', name: '咖啡' },
      { type: 'book', name: '好書' }
    ],
    obs: 'snail', obsName: '拖延'
  },
  joy: {
    name: '快樂', color: '#f26ca7',
    items: [
      { type: 'heart', name: '愛心' },
      { type: 'cake', name: '蛋糕' },
      { type: 'sunflower', name: '向日葵' }
    ],
    obs: 'cloud', obsName: '壓力'
  }
};
const METER_KEYS = ['health', 'work', 'joy'];

// 預載療癒系插畫道具圖示（載入完成後自動取代向量備案）
const SPRITE_KEYS = ['apple', 'tea', 'onigiri', 'coffee', 'book', 'heart', 'cake', 'sunflower', 'cat'];
// 由 Vite 打包：圖片會被內嵌成 data URL，不需要另外載入檔案
const SPRITE_URLS = import.meta.glob('./assets/img/item_*.png', { eager: true, query: '?url', import: 'default' });
const SPRITES = {};
SPRITE_KEYS.forEach((k) => {
  const img = new Image();
  img.onload = () => { if (typeof drawIcons === 'function') drawIcons(); };
  img.src = SPRITE_URLS['./assets/img/item_' + k + '.png'];
  SPRITES[k] = img;
});

// 終點情境插畫（氣球拱門、家人、好朋友、狗狗、貓貓），由 agy 產生後去背
const FIN_URLS = import.meta.glob('./assets/img/fin_*.png', { eager: true, query: '?url', import: 'default' });
const FIN_SPRITES = {};
['arch', 'family', 'friends', 'dog', 'cat'].forEach((k) => {
  const url = FIN_URLS['./assets/img/fin_' + k + '.png'];
  if (!url) return;
  const img = new Image();
  img.src = url;
  FIN_SPRITES[k] = img;
});
const finReady = (k) => { const img = FIN_SPRITES[k]; return !!(img && img.complete && img.naturalWidth > 0); };

// 療癒暖色調四季場景
const STAGES = [
  { age: 18, name: '校園時光', side: '#9ae086', side2: '#8cd677', road: '#ee9f74', line: '#fff8ee', petal: '#ffb7d5', decor: ['tree', 'sakura', 'bush', 'bench', 'tree'] },
  { age: 23, name: '職場新鮮人', side: '#dcece2', side2: '#cfe3d7', road: '#bcc7d2', line: '#ffffff', petal: '#fff3b0', decor: ['plant', 'desk', 'cooler', 'plant'] },
  { age: 35, name: '城市打拚', side: '#e4d2bc', side2: '#d7c3ab', road: '#727c92', line: '#ffe07d', petal: '#ffe29a', decor: ['building', 'lamp', 'building', 'sakura'] },
  { age: 55, name: '樂活熟齡', side: '#a9e494', side2: '#99d984', road: '#ecd9ae', line: '#fffdf2', petal: '#ffffff', decor: ['flower', 'pond', 'bench', 'sakura', 'flower'] }
];

// 橫向障礙種類（情勒 / 臨時加班）
const SWEEP_TYPES = [
  { id: 'guilt', name: '情勒', hitText: '被情勒了 -健康 -快樂', dodgeText: '逃離情勒！財富 +' },
  { id: 'overtime', name: '臨時加班', hitText: '臨時加班 -健康 -快樂', dodgeText: '閃過臨時加班！財富 +' }
];

// 四個關卡：難度越高，速度、量表下降、障礙越多，財富計算倍率也越高
const LEVELS = [
  { id: 'breakfast', name: '街角早餐店', stars: 1, color: '#27ae60', speed: 0.85, decay: 0.8, density: 0.9, obs: 0.85,
    distMul: 1, itemVal: 10, balMul: 2, hitLoss: 0, startMeter: 85, sweepWarn: 2.8 },
  { id: 'startup', name: '新創小公司', stars: 2, color: '#3b82f6', speed: 1, decay: 1, density: 1, obs: 1,
    distMul: 1.5, itemVal: 15, balMul: 2, hitLoss: 0, startMeter: 80, sweepWarn: 2.6 },
  { id: 'tech', name: '上市科技公司', stars: 3, color: '#9b59b6', speed: 1.15, decay: 1.15, density: 1.1, obs: 1.15,
    distMul: 2, itemVal: 20, balMul: 3, hitLoss: 30, startMeter: 80, sweepWarn: 2.4 },
  { id: 'global', name: '跨國集團', stars: 4, color: '#e74c3c', speed: 1.3, decay: 1.3, density: 1.2, obs: 1.3,
    distMul: 3, itemVal: 30, balMul: 4, hitLoss: 80, startMeter: 75, sweepWarn: 2.2 }
];
let level = LEVELS[0];
const bestKey = (lv) => 'runlife_best_' + lv.id;
const getBest = (lv) => +store.get(bestKey(lv), 0) || 0;
function levelRule(lv) {
  return '財富：里程 ×' + lv.distMul + '・道具 +' + lv.itemVal + '・人生平衡 ×' + lv.balMul;
}

const END_TEXT = {
  health: '身體撐不住了……別忘了好好睡覺、吃得健康！',
  work: '工作停擺了……再加把勁，別讓拖延拖垮你！',
  joy: '快樂見底了……記得留點時間給生活的樂趣！'
};

// ================= 畫布與縮放 =================
const canvas = $('game');
const ctx = canvas.getContext('2d');
const wrap = $('wrap');
let scale = 1;
let dpr = 1;

function resize() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  H = Math.round(clamp(W * vh / vw, 640, 940));
  scale = Math.min(vw / W, vh / H);
  const cw = Math.floor(W * scale);
  const ch = Math.floor(H * scale);
  wrap.style.width = cw + 'px';
  wrap.style.height = ch + 'px';
  document.documentElement.style.fontSize = (16 * scale) + 'px';
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  if (!fin) {
    player.y = H - 140;
  } else if (fin.phase === 'brake') {
    // 還在減速：主角回到固定跑位，終點線依新高度重新計算
    player.y = H - 140;
    fin.stopDist = finDist();
    fin.lineY = finStopY() - Math.max(0, fin.stopDist - distPx);
  } else {
    // 主角已自己跑向終點：終點線與主角一起平移，讓終點線停在新畫面 60% 高
    const shift = finStopY() - fin.lineY;
    fin.lineY += shift;
    player.y += shift;
    for (const b of balloons) b.y += shift;
  }
  checkRotate();
}

// ================= 遊戲狀態 =================
let state = 'title'; // title | how | level | count | play | paused | finish | over
const player = { x: W / 2, y: 600, vx: 0, r: 16, phase: 0, invuln: 0 };
let meters, distPx, score, stageIdx, objects, particles, floaters, decor, ambients;
let nextSpawn, nextDecor, countdown, lastCount, boosting, wasBoosting, balanced;
let pickups, shake, banner, flash, curColors, playTime, scrollY;
let nextSweep, sweepIdx;
let pickCounts = {}; // 本局各種道具撿到幾個（結算畫面「人生事件」的好事）
let hitCounts = {};  // 本局撞到各種障礙幾次（結算畫面「人生事件」的壞事）
let fin = null;      // 終點演出狀態：{ phase: brake | run | cheer, t, lineY, crossed, ... }
let confetti = [];   // 終點彩帶紙花
let balloons = [];   // 終點放飛的小氣球

function colorsOf(st) {
  return { side: hexToRgb(st.side), side2: hexToRgb(st.side2), road: hexToRgb(st.road), line: hexToRgb(st.line) };
}

function makeAmbient(randomY) {
  return {
    x: rand(0, W),
    y: randomY ? rand(0, H) : rand(-40, -5),
    vx: rand(-14, 18),
    vy: rand(18, 42),
    size: rand(3.5, 6.5),
    ang: rand(0, Math.PI * 2),
    spin: rand(-1.8, 1.8),
    phase: rand(0, Math.PI * 2),
    alpha: rand(0.42, 0.72)
  };
}

function reset() {
  const m0 = level.startMeter;
  meters = { health: m0, work: m0, joy: m0 };
  distPx = 0;
  score = 0;
  stageIdx = 0;
  objects = [];
  particles = [];
  floaters = [];
  decor = [];
  ambients = [];
  for (let i = 0; i < 15; i++) ambients.push(makeAmbient(true));
  nextSpawn = 420;
  nextSweep = 8.5;
  sweepIdx = Math.random() < 0.65 ? 0 : 1; // 較高機率先遇到「情勒」，之後輪替
  nextDecor = 0;
  boosting = false;
  wasBoosting = false;
  balanced = false;
  pickups = 0;
  pickCounts = {};
  hitCounts = {};
  shake = 0;
  banner = null;
  flash = 0;
  playTime = 0;
  scrollY = 0;
  curColors = colorsOf(STAGES[0]);
  player.x = W / 2;
  player.y = H - 140;
  player.vx = 0;
  player.invuln = 0;
  fin = null;
  confetti = [];
  balloons = [];
  // 先鋪滿路邊裝飾
  for (let y = -40; y < H + 40; y += 70) spawnDecor(y);
  nextDecor = 70;
}

const age = () => START_AGE + distPx / PX_PER_M / M_PER_YEAR;
const baseSpeed = () => (280 + Math.min(age() - START_AGE, 82) * 3) * level.speed;

// ================= 操作：陀螺儀 =================
const gyro = { active: false, gamma: 0, beta: 0, baseBeta: null, last: 0, fwd: false };

function onOrientation(e) {
  if (e.gamma === null || e.beta === null) return;
  gyro.gamma = e.gamma;
  gyro.beta = e.beta;
  gyro.last = performance.now();
  gyro.active = true;
}
window.addEventListener('deviceorientation', onOrientation);

function requestGyro() {
  // iPhone 需要玩家授權（必須在點擊事件中呼叫）
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    DOE.requestPermission().then((res) => {
      if (res === 'granted') window.addEventListener('deviceorientation', onOrientation);
    }).catch(() => { /* 玩家拒絕或不支援，改用觸控 */ });
  }
}

function gyroLive() { return gyro.active && performance.now() - gyro.last < 1000; }

// ================= 操作：觸控／滑鼠拖曳 =================
const touch = { active: false, id: null, sx: 0, sy: 0, px: 0, tx: 0, boost: false };

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
}

canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'play' && state !== 'count') return;
  e.preventDefault();
  const p = toLogical(e);
  touch.active = true;
  touch.id = e.pointerId;
  touch.sx = p.x;
  touch.sy = p.y;
  touch.px = player.x;
  touch.tx = player.x;
  touch.boost = false;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (!touch.active || e.pointerId !== touch.id) return;
  e.preventDefault();
  const p = toLogical(e);
  touch.tx = clamp(touch.px + (p.x - touch.sx) * 1.25, ROAD_L + player.r, ROAD_R - player.r);
  const up = touch.sy - p.y;
  if (up > 45) touch.boost = true;
  else if (up < 25) touch.boost = false;
});
const endTouch = (e) => {
  if (e.pointerId !== touch.id) return;
  touch.active = false;
  touch.boost = false;
  touch.id = null;
};
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);

// ================= 操作：鍵盤（電腦加分項）=================
const keys = { left: false, right: false, up: false };
const keyMap = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up' };
window.addEventListener('keydown', (e) => {
  if (keyMap[e.code]) { keys[keyMap[e.code]] = true; e.preventDefault(); }
  if ((e.code === 'Escape' || e.code === 'KeyP') && state === 'play') pauseGame();
});
window.addEventListener('keyup', (e) => { if (keyMap[e.code]) keys[keyMap[e.code]] = false; });
function clearKeys() { keys.left = false; keys.right = false; keys.up = false; }
window.addEventListener('blur', clearKeys);

// ================= 生成物件 =================
function pickNeededMeter() {
  // 越低的量表，對應道具出現機率越高（讓玩家有機會靠技巧救回來）
  let total = 0;
  const w = METER_KEYS.map((k) => { const v = 1 + (100 - meters[k]) / 45; total += v; return v; });
  let r = Math.random() * total;
  for (let i = 0; i < 3; i++) { r -= w[i]; if (r <= 0) return METER_KEYS[i]; }
  return METER_KEYS[2];
}

function spawnRow() {
  const a = age();
  const count = Math.random() < 0.32 + Math.min(0.35, (a - START_AGE) * 0.005) ? 2 : 1;
  const xs = [];
  for (let i = 0; i < count; i++) {
    let x;
    let tries = 0;
    do { x = rand(ROAD_L + 26, ROAD_R - 26); tries++; } while (xs.some((o) => Math.abs(o - x) < 110) && tries < 20);
    xs.push(x);
  }
  const obsChance = Math.min(0.8, (0.4 + Math.min(0.2, (a - START_AGE) * 0.004)) * level.obs);
  let obsInRow = 0;
  let catInRow = false;
  xs.forEach((x) => {
    // 同一排最多一個障礙，保證一定有路可走
    const isObs = obsInRow === 0 && Math.random() < obsChance;
    if (isObs) {
      obsInRow++;
      const k = METER_KEYS[(Math.random() * 3) | 0];
      const drift = a >= 35 && Math.random() < 0.35 ? (Math.random() < 0.5 ? -1 : 1) * rand(40, 75 + (a - 35)) : 0;
      objects.push({ kind: 'obs', meter: k, type: METERS[k].obs, x, y: -40, r: 18, vx: drift, t: Math.random() * 6 });
    } else if (!catInRow && Math.random() < 0.16) {
      // 特別療癒道具：貓咪（一次補滿三條量表一部分＋雙倍道具財富）
      catInRow = true;
      objects.push({ kind: 'cat', meter: 'special', type: 'cat', name: '貓咪', x, y: -40, r: 20, vx: 0, t: Math.random() * 6 });
    } else {
      const k = pickNeededMeter();
      const pool = METERS[k].items;
      const it = pool[(Math.random() * pool.length) | 0];
      objects.push({ kind: 'item', meter: k, type: it.type, name: it.name, x, y: -40, r: 18, vx: 0, t: Math.random() * 6 });
    }
  });
}

// 橫向障礙（情勒 / 臨時加班）：直接從 HUD 正下方側邊滑入視野，無需提前文字提示，看到後再移往另一側並加速即可輕鬆通過
const SWEEP_W = ROAD_R - ROAD_L + 16;
const SWEEP_H = 30;
function spawnSweep() {
  const v = baseSpeed();
  const y0 = 96; // 直接出現在畫面頂部 HUD 正下方，玩家一眼就能看到
  const visibleDist = Math.max(260, (player.y - 4) - y0);
  const T = level.sweepWarn; // 從「進入視野」到「抵達主角」的充裕反應時間（2.2～2.8 秒）
  const targetRelVy = visibleDist / T;
  const vy = Math.max(0, v - targetRelVy); // 障礙本身也有微幅前進感，讓高速關卡仍留足看到再反應的時間
  const actualT = visibleDist / (v - vy);
  const dir = Math.random() < 0.5 ? 1 : -1; // 1 = 從左往右
  const x0 = dir > 0 ? -SWEEP_W / 2 + 40 : W + SWEEP_W / 2 - 40; // 生成當下前端就已探入畫面內
  const vx = (W / 2 - x0) / actualT;        // actualT 秒後剛好完整橫跨跑道中央
  const st = SWEEP_TYPES[sweepIdx % SWEEP_TYPES.length];
  sweepIdx++;
  objects.push({
    kind: 'sweep', sweepType: st, x: x0, y: y0,
    w: SWEEP_W, hh: SWEEP_H, vx, vy, dir, t: 0
  });
  Sound.warn();
}

function updateSweep(o, mult) {
  o.x += o.vx * o.dtLast;
  if (o.hit || o.passed) return;
  const px = player.x;
  const py = player.y - 4;
  const pr = player.r - 3;
  const nx = clamp(px, o.x - o.w / 2, o.x + o.w / 2);
  const ny = clamp(py, o.y - o.hh / 2, o.y + o.hh / 2);
  const overlap = (px - nx) * (px - nx) + (py - ny) * (py - ny) < pr * pr;
  const st = o.sweepType || SWEEP_TYPES[0];
  if (overlap && player.invuln > 0) {
    // 無敵時間內穿過：不扣分，也不算閃過
    o.hit = true;
  } else if (overlap) {
    o.hit = true;
    hitCounts[st.id] = (hitCounts[st.id] || 0) + 1;
    meters.health = Math.max(0, meters.health - 16);
    meters.joy = Math.max(0, meters.joy - 16);
    player.invuln = 1.0;
    shake = 0.35;
    flash = 0.28;
    Sound.hit();
    if (navigator.vibrate) { try { navigator.vibrate(120); } catch (e) { /* 忽略 */ } }
    burst(px, py, st.id === 'guilt' ? '#a855f7' : '#f5b800', 14);
    floaters.push({ text: st.hitText, x: clamp(px, 110, W - 110), y: py - 30, t: 0, color: '#e23d3d' });
    if (level.hitLoss > 0 && score > 0) {
      const loss = Math.min(score, level.hitLoss);
      score -= loss;
      floaters.push({ text: '財富 -' + Math.ceil(loss), x: clamp(px, 110, W - 110), y: py - 6, t: 0, color: '#e23d3d' });
    }
  } else if (o.y - o.hh / 2 > py + pr) {
    // 主角已經通過這一排，閃過成功
    o.passed = true;
    const bonus = level.itemVal * 2 * mult;
    score += bonus;
    Sound.dodge();
    burst(px, py - 10, '#ffd166', 10, 'star');
    floaters.push({ text: st.dodgeText + bonus, x: W / 2, y: py - 40, t: 0, color: '#e08a00', big: true });
  }
}

function spawnDecor(y) {
  const st = STAGES[stageIdx];
  const type = st.decor[(Math.random() * st.decor.length) | 0];
  const left = Math.random() < 0.5;
  const x = left ? rand(10, SIDE - 12) : rand(ROAD_R + 12, W - 10);
  decor.push({ type, x, y, s: rand(0.85, 1.15), seed: Math.random(), left });
}

// ================= 流程 =================
function show(id, on) { $(id).classList.toggle('hidden', !on); }

function toTitle() {
  state = 'title';
  reset();
  show('scrTitle', true);
  show('scrHow', false);
  show('scrLevel', false);
  show('scrOver', false);
  show('scrPause', false);
  show('hudBtns', false);
  Sound.stopMusic();
}

function buildLevelList() {
  const list = $('levelList');
  list.textContent = '';
  LEVELS.forEach((lv) => {
    const b = document.createElement('button');
    b.className = 'level-btn';
    b.style.setProperty('--lv', lv.color);
    const name = document.createElement('span');
    name.className = 'lv-name';
    name.textContent = lv.name;
    const stars = document.createElement('span');
    stars.className = 'lv-stars';
    stars.textContent = '★'.repeat(lv.stars) + '☆'.repeat(4 - lv.stars);
    const rule = document.createElement('span');
    rule.className = 'lv-rule';
    rule.textContent = levelRule(lv);
    b.append(name, stars, rule);
    if (lv.hitLoss) {
      const loss = document.createElement('span');
      loss.className = 'lv-rule lv-loss';
      loss.textContent = '撞到障礙：財富 -' + lv.hitLoss;
      b.append(loss);
    }
    const best = getBest(lv);
    if (best > 0) {
      const be = document.createElement('span');
      be.className = 'lv-best';
      be.textContent = '本關最高財富：' + best;
      b.append(be);
    }
    b.addEventListener('click', (e) => { e.preventDefault(); level = lv; requestGyro(); startGame(); });
    list.append(b);
  });
}

function toLevelSelect() {
  if (state === 'over') reset();
  state = 'level';
  buildLevelList();
  show('scrTitle', false);
  show('scrOver', false);
  show('scrPause', false);
  show('hudBtns', false);
  show('scrLevel', true);
  Sound.stopMusic();
}

function startGame() {
  Sound.init();
  Sound.click();
  reset();
  show('scrTitle', false);
  show('scrOver', false);
  show('scrPause', false);
  show('scrHow', false);
  show('scrLevel', false);
  show('hudBtns', true);
  touch.active = false;
  touch.boost = false;
  state = 'count';
  countdown = 3;
  lastCount = 4;
  Sound.startMusic();
}

function pauseGame() {
  if (state !== 'play' && state !== 'count') return;
  state = 'paused';
  shake = 0;
  flash = 0;
  clearKeys();
  show('scrPause', true);
  Sound.stopMusic();
}

function resumeGame() {
  Sound.init();
  Sound.click();
  show('scrPause', false);
  touch.active = false;
  touch.boost = false;
  // 重新倒數，順便重新校正陀螺儀
  state = 'count';
  countdown = 3;
  lastCount = 4;
  Sound.startMusic();
}

function endGame(reasonKey) {
  state = 'over';
  banner = null;
  shake = 0;
  flash = 0;
  Sound.stopMusic();
  show('hudBtns', false);
  const win = reasonKey === 'win';
  if (win) { if (!fin || !fin.crossed) Sound.win(); } else Sound.over(); // 衝線時已播過勝利旋律
  const final = Math.floor(score);
  const best = getBest(level);
  const isNew = final > best;
  if (isNew) store.set(bestKey(level), final);
  const tag = $('overLevel');
  tag.textContent = level.name;
  tag.style.setProperty('--lv', level.color);
  $('overTitle').textContent = win ? '人生圓滿！' : '人生跑完了';
  $('overReason').textContent = win
    ? '你一路跑到 70 歲，家人、好朋友和毛孩們都在終點為你歡呼！'
    : END_TEXT[reasonKey];
  $('overScore').textContent = final;
  $('overAge').textContent = Math.floor(Math.min(age(), END_AGE)) + ' 歲';
  $('overDist').textContent = Math.floor(distPx / PX_PER_M) + ' 公尺';
  buildEventList();
  $('overBest').textContent = Math.max(final, best);
  show('overNew', isNew && final > 0);
  setTimeout(() => { if (state === 'over') show('scrOver', true); }, 700);
}

// 結算畫面「人生事件」：好事（撿到的道具）與壞事（撞到的障礙）各列出圖示與次數，沒發生的不顯示
const GOOD_ORDER = METER_KEYS.flatMap((k) => METERS[k].items.map((it) => it.type)).concat('cat');
const BAD_ORDER = METER_KEYS.map((k) => METERS[k].obs).concat(SWEEP_TYPES.map((st) => st.id));
const EVENT_NAMES = { cat: '貓咪' };
METER_KEYS.forEach((k) => {
  METERS[k].items.forEach((it) => { EVENT_NAMES[it.type] = it.name; });
  EVENT_NAMES[METERS[k].obs] = METERS[k].obsName;
});
SWEEP_TYPES.forEach((st) => { EVENT_NAMES[st.id] = st.name; });

function eventChip(key, count, bad) {
  const it = document.createElement('div');
  const sweep = SWEEP_TYPES.find((st) => st.id === key);
  it.className = 'pick-item' + (bad ? ' bad' : '') + (sweep ? ' wide' : '');
  it.title = EVENT_NAMES[key];
  const cv = document.createElement('canvas');
  let label = null;
  if (sweep) {
    // 橫向障礙：和遊戲中同色的小條紋長條，旁邊寫上名稱，佔兩格
    cv.width = 64;
    cv.height = 40;
    const c = cv.getContext('2d');
    const guilt = sweep.id === 'guilt';
    c.save();
    roundRect(c, 3, 8, 58, 24, 8);
    c.fillStyle = guilt ? '#d8b4fe' : '#ffd152';
    c.fill();
    c.clip();
    c.fillStyle = guilt ? '#7e22ce' : '#3a3d56';
    for (let sx = -24; sx < 64; sx += 16) {
      c.beginPath(); c.moveTo(sx, 32); c.lineTo(sx + 8, 32); c.lineTo(sx + 32, 8); c.lineTo(sx + 24, 8); c.closePath(); c.fill();
    }
    c.restore();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.4;
    roundRect(c, 3, 8, 58, 24, 8);
    c.stroke();
    label = document.createElement('span');
    label.className = 'ev-name ' + (guilt ? 'ev-guilt' : 'ev-overtime');
    label.textContent = sweep.name;
  } else {
    cv.width = 56;
    cv.height = 56;
    Draw[key](cv.getContext('2d'), 28, 29, bad ? 19 : 21);
  }
  const n = document.createElement('b');
  n.textContent = '×' + count;
  if (label) it.append(cv, label, n); else it.append(cv, n);
  return it;
}

function buildEventList() {
  const list = $('pickList');
  list.textContent = '';
  const good = GOOD_ORDER.filter((k) => pickCounts[k] > 0);
  const bad = BAD_ORDER.filter((k) => hitCounts[k] > 0);
  const badTotal = bad.reduce((sum, k) => sum + hitCounts[k], 0);
  $('overGood').textContent = '好事 ' + pickups;
  $('overBad').textContent = '壞事 ' + badTotal;
  if (!good.length && !bad.length) {
    const p = document.createElement('div');
    p.className = 'pick-empty';
    p.textContent = '這次沒有遇到人生事件，下次試試看！';
    list.append(p);
    return;
  }
  good.forEach((k) => list.append(eventChip(k, pickCounts[k], false)));
  bad.forEach((k) => list.append(eventChip(k, hitCounts[k], true)));
}

let toastTimer = null;
function toast(msg, ms) {
  const el = $('toast');
  el.textContent = msg;
  show('toast', true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => show('toast', false), ms || 2600);
}

// ================= 更新 =================
function scrollWorld(dy) {
  scrollY += dy;
  for (const d of decor) d.y += dy;
  decor = decor.filter((d) => d.y < H + 80);
  nextDecor -= dy;
  while (nextDecor <= 0) { spawnDecor(-60 - nextDecor); nextDecor += rand(55, 90); }
}

function updateColors(dt) {
  const target = colorsOf(STAGES[stageIdx]);
  const t = Math.min(1, dt * 1.2);
  for (const k in curColors) for (let i = 0; i < 3; i++) curColors[k][i] = lerp(curColors[k][i], target[k][i], t);
}

function updatePlayerAnim(dt, speed) {
  player.phase += dt * speed * 0.035;
}

function updateAmbients(dt, speed) {
  const extraY = speed * 0.08;
  for (const a of ambients) {
    a.phase += dt * 1.8;
    a.x += (a.vx + Math.sin(a.phase) * 14) * dt;
    a.y += (a.vy + extraY) * dt;
    a.ang += a.spin * dt;
    if (a.y > H + 20 || a.x < -30 || a.x > W + 30) {
      Object.assign(a, makeAmbient(false));
    }
  }
}

function update(dt) {
  if (state === 'title' || state === 'how' || state === 'level') {
    scrollWorld(150 * dt);
    updatePlayerAnim(dt, 150);
    updateColors(dt);
    updateAmbients(dt, 150);
    return;
  }
  if (state === 'count') {
    countdown -= dt;
    const c = Math.ceil(countdown);
    if (c !== lastCount && c > 0) { lastCount = c; Sound.count(false); }
    // 倒數期間記錄玩家握手機的角度，當作「平放」基準
    if (gyroLive()) gyro.baseBeta = gyro.beta;
    updateControls(dt);
    updatePlayerAnim(dt, 60);
    updateAmbients(dt, 60);
    if (countdown <= 0) {
      Sound.count(true);
      state = 'play';
      if (playTime === 0) {
        toast(gyroLive() ? '陀螺儀已啟用：左右傾斜移動，往前傾加速' : '手指左右拖曳移動，按著往上滑加速', 3200);
      }
    }
    return;
  }
  if (state === 'finish') {
    // 終點演出無法用暫停選單中斷；手機轉成橫向時先停住，轉回直向再繼續
    if (!$('scrRotate').classList.contains('hidden')) return;
    updateFinish(dt);
    return;
  }
  if (state === 'over') { if (fin && fin.crossed) updateFinishFx(dt, 0); return; }
  if (state !== 'play') return;

  playTime += dt;
  updateControls(dt);

  const speed = baseSpeed() * (boosting ? 1.5 : 1);
  if (boosting && !wasBoosting) Sound.boost();
  wasBoosting = boosting;

  const dy = speed * dt;
  distPx += dy;
  scrollWorld(dy);
  updatePlayerAnim(dt, speed);
  updateColors(dt);
  updateAmbients(dt, speed);

  // 量表隨時間下降
  const a = age();
  const decay = (2.8 + (a - START_AGE) * 0.012) * level.decay * dt;
  for (const k of METER_KEYS) meters[k] = Math.max(0, meters[k] - decay);

  // 人生平衡判定
  const vals = METER_KEYS.map((k) => meters[k]);
  const mn = Math.min.apply(null, vals);
  const mx = Math.max.apply(null, vals);
  const nowBalanced = mn >= 35 && mx - mn <= 20;
  if (nowBalanced && !balanced) {
    Sound.balance();
    floaters.push({ text: '人生平衡 財富×' + level.balMul, x: W / 2, y: player.y - 70, t: 0, color: '#e08a00', big: true });
  }
  balanced = nowBalanced;
  const mult = balanced ? level.balMul : 1;
  score += (dy / PX_PER_M) * level.distMul * mult;

  // 階段切換
  if (stageIdx < STAGES.length - 1 && a >= STAGES[stageIdx + 1].age) {
    stageIdx++;
    banner = { text: STAGES[stageIdx].name, sub: STAGES[stageIdx].age + ' 歲', t: 0 };
    Sound.stage();
  }

  // 生成
  const finRem = finDist() - distPx;
  nextSpawn -= dy;
  if (nextSpawn <= 0) {
    if (finRem > FIN_CLEAR) spawnRow(); // 終點大道保持淨空

    nextSpawn += Math.max(150, 235 - (a - START_AGE) * 1.1) / level.density;
  }
  nextSweep -= dt;
  if (nextSweep <= 0) {
    if (finRem > FIN_SWEEP_CLEAR) spawnSweep();
    nextSweep = rand(9, 14) / level.density;
  }

  // 物件移動與碰撞
  if (player.invuln > 0) player.invuln -= dt;
  for (const o of objects) {
    o.t += dt;
    if (o.kind === 'sweep') {
      o.y += dy - (o.vy || 0) * dt;
      o.dtLast = dt;
      updateSweep(o, mult);
      continue;
    }
    o.y += dy;
    if (o.vx) {
      o.x += o.vx * dt;
      if (o.x < ROAD_L + o.r) { o.x = ROAD_L + o.r; o.vx = -o.vx; }
      if (o.x > ROAD_R - o.r) { o.x = ROAD_R - o.r; o.vx = -o.vx; }
    }
    if (o.dead) continue;
    const dx = o.x - player.x;
    const dyy = o.y - (player.y - 4);
    const d2 = dx * dx + dyy * dyy;
    if (o.kind === 'cat') {
      const rr = o.r + player.r + 8;
      if (d2 < rr * rr) {
        o.dead = true;
        for (const mk of METER_KEYS) meters[mk] = Math.min(100, meters[mk] + 14);
        score += level.itemVal * 2 * mult;
        pickups++;
        pickCounts.cat = (pickCounts.cat || 0) + 1;
        Sound.pick('cat');
        burst(o.x, o.y, '#ff85a2', 10, 'heart');
        burst(o.x, o.y, '#ffd166', 10, 'star');
        floaters.push({ text: '嚕到貓咪！全量表++', x: clamp(o.x, 108, W - 108), y: o.y - 12, t: 0, color: '#e67e22', big: true });
      }
    } else if (o.kind === 'item') {
      const rr = o.r + player.r + 6;
      if (d2 < rr * rr) {
        o.dead = true;
        meters[o.meter] = Math.min(100, meters[o.meter] + 22);
        score += level.itemVal * mult;
        pickups++;
        pickCounts[o.type] = (pickCounts[o.type] || 0) + 1;
        Sound.pick(o.type);
        burst(o.x, o.y, METERS[o.meter].color, 10, o.meter === 'joy' ? 'heart' : 'star');
        const label = (o.name ? o.name + ' ' : '') + '+' + METERS[o.meter].name;
        floaters.push({ text: label, x: clamp(o.x, 78, W - 78), y: o.y - 10, t: 0, color: METERS[o.meter].color });
      }
    } else if (player.invuln <= 0) {
      const rr = o.r + player.r - 6;
      if (d2 < rr * rr) {
        o.dead = true;
        hitCounts[o.type] = (hitCounts[o.type] || 0) + 1;
        meters[o.meter] = Math.max(0, meters[o.meter] - 26);
        player.invuln = 1.0;
        shake = 0.3;
        flash = 0.25;
        Sound.hit();
        if (navigator.vibrate) { try { navigator.vibrate(80); } catch (e) { /* 忽略 */ } }
        burst(o.x, o.y, '#6b7280', 12);
        floaters.push({ text: METERS[o.meter].obsName + ' -' + METERS[o.meter].name, x: clamp(o.x, 82, W - 82), y: o.y - 10, t: 0, color: '#e23d3d' });
        if (level.hitLoss > 0 && score > 0) {
          const loss = Math.min(score, level.hitLoss);
          score -= loss;
          floaters.push({ text: '財富 -' + Math.ceil(loss), x: clamp(o.x, 82, W - 82), y: o.y + 14, t: 0, color: '#e23d3d' });
        }
      }
    }
  }
  objects = objects.filter((o) => !o.dead && o.y < H + 60 &&
    !(o.kind === 'sweep' && (o.dir > 0 ? o.x - o.w / 2 > W + 20 : o.x + o.w / 2 < -20)));

  // 特效
  updateFx(dt, dy);

  // 加速時的煙塵
  if (boosting && Math.random() < 0.6) {
    particles.push({ x: player.x + rand(-10, 10), y: player.y + 18, vx: rand(-30, 30), vy: rand(20, 60), t: 0, life: 0.4, color: 'rgba(255,255,255,0.7)', r: rand(3, 6) });
  }

  // 結束判定：量表歸零就結束；看到終點線後柔和減速，進入終點演出
  for (const k of METER_KEYS) if (meters[k] <= 0) { endGame(k); return; }
  if (finDist() - distPx <= FIN_BRAKE) startFinish(speed);
}

function updateFx(dt, dy) {
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt + dy * 0.3; p.t += dt; }
  particles = particles.filter((p) => p.t < p.life);
  for (const f of floaters) { f.t += dt; f.y -= 50 * dt; }
  floaters = floaters.filter((f) => f.t < 1.1);
  if (banner) { banner.t += dt; if (banner.t > 2.2) banner = null; }
  if (shake > 0) shake -= dt;
  if (flash > 0) flash -= dt;
}

// ================= 終點演出 =================
// 終點線位置跟著里程走：世界停下時終點線停在畫面 60% 高，主角再往前跑到終點線時剛好滿 70 歲
const finStopY = () => Math.round(H * 0.6);
const finDist = () => END_DIST - (H - 140 - finStopY());
function finLineY() { return fin ? fin.lineY : finStopY() - (finDist() - distPx); }

const CONFETTI_COLS = ['#ff9eb8', '#ffd166', '#8fd6a8', '#8ec5ff', '#c9a7ff', '#ffb37a', '#fffaf0'];
const BALLOON_COLS = ['#ffa8b8', '#ffd98a', '#a6e3c0', '#a9d3ff', '#d8b8ff', '#ffbf94'];

function startFinish(speed) {
  const lineY = finLineY();
  state = 'finish';
  fin = {
    phase: 'brake', t: 0, total: 0, v0: Math.max(speed, 200),
    stopDist: finDist(), lineY, crossed: false, crossT: 0,
    mult: balanced ? level.balMul : 1 // 最後一段里程沿用進入終點前的財富倍率
  };
  Sound.stopMusic(); // 終點前安靜下來，迎接衝線的歡呼
  boosting = false;
  wasBoosting = false;
  balanced = false;
  player.invuln = 0;
  touch.active = false;
  touch.boost = false;
  clearKeys();
  show('hudBtns', false);
}

function updateFinish(dt) {
  fin.t += dt;
  fin.total += dt;
  let dy = 0;
  if (fin.phase === 'brake') {
    // 世界捲動柔和減速，終點拱門與等待的家人好友停在畫面中間
    const rem = Math.max(0, fin.stopDist - distPx);
    const v = Math.max(45, fin.v0 * Math.sqrt(rem / FIN_BRAKE));
    dy = Math.min(rem, v * dt);
    distPx += dy;
    score += (dy / PX_PER_M) * level.distMul * fin.mult;
    fin.lineY += dy;
    scrollWorld(dy);
    updatePlayerAnim(dt, v);
    if (rem - dy <= 0.5) { fin.phase = 'run'; fin.t = 0; }
  } else if (fin.phase === 'run') {
    // 主角自己往前跑過終點線，跑進家人好友的懷抱
    const target = fin.lineY - 16;
    const gap = Math.max(0, player.y - target);
    const vy = clamp(gap * 3, 70, 230);
    const step = Math.min(gap, vy * dt);
    player.y -= step;
    const run = Math.min(step, Math.max(0, END_DIST - distPx));
    distPx += run;
    score += (run / PX_PER_M) * level.distMul * fin.mult;
    updatePlayerAnim(dt, vy * 1.4);
    if (!fin.crossed && player.y <= fin.lineY) celebrate();
    if (gap - step <= 0.5) {
      player.y = target;
      if (!fin.crossed) celebrate();
      fin.phase = 'cheer';
      fin.t = 0;
    }
  } else if (fin.phase === 'cheer' && fin.t >= FIN_CHEER_TIME) {
    endGame('win');
    return;
  }
  // 慢慢回到跑道中央
  player.vx = (W / 2 - player.x) * 2.2;
  player.x = lerp(player.x, W / 2, Math.min(1, dt * 2.6));

  for (const o of objects) {
    o.t += dt;
    o.y += dy;
    if (o.kind === 'sweep') o.x += o.vx * dt;
  }
  objects = objects.filter((o) => !o.dead && o.y < H + 60 &&
    !(o.kind === 'sweep' && (o.dir > 0 ? o.x - o.w / 2 > W + 20 : o.x + o.w / 2 < -20)));
  updateColors(dt);
  updateAmbients(dt, Math.max(60, dy / Math.max(dt, 0.001)));
  updateFinishFx(dt, dy);
}

function makeConfetti(fromArch) {
  const col = CONFETTI_COLS[(Math.random() * CONFETTI_COLS.length) | 0];
  const top = fin ? fin.lineY - archHeight() * 0.85 : 0;
  return {
    x: fromArch ? rand(70, W - 70) : rand(-10, W + 10),
    y: fromArch ? top + rand(-20, 30) : rand(-40, -10),
    vx: fromArch ? rand(-150, 150) : rand(-20, 20),
    vy: fromArch ? rand(-330, -120) : rand(40, 90),
    rot: rand(0, Math.PI * 2), vr: rand(-7, 7), ph: rand(0, 6),
    w: rand(5, 8.5), h: rand(3, 5), color: col, heart: Math.random() < 0.18
  };
}

function celebrate() {
  fin.crossed = true;
  fin.crossT = 0;
  distPx = END_DIST;
  Sound.stopMusic();
  Sound.win();
  Sound.cheer();
  burst(player.x, fin.lineY - 10, '#ffd166', 16, 'star');
  burst(player.x, fin.lineY - 10, '#ff85a2', 14, 'heart');
  for (let i = 0; i < 110; i++) confetti.push(makeConfetti(true));
  const archTop = fin.lineY - archHeight();
  for (let i = 0; i < 10; i++) {
    balloons.push({
      x: rand(60, W - 60), y: archTop + rand(0, 70), vy: rand(-75, -42),
      r: rand(9, 13), color: BALLOON_COLS[i % BALLOON_COLS.length], ph: rand(0, 6)
    });
  }
  if (navigator.vibrate) { try { navigator.vibrate([60, 40, 90]); } catch (e) { /* 忽略 */ } }
}

function updateFinishFx(dt, dy) {
  updateFx(dt, dy);
  if (!fin || !fin.crossed) return;
  fin.crossT += dt;
  // 慶祝期間持續飄落少量紙花，家人好友頭上冒出小愛心
  if (confetti.length < 80 && Math.random() < 0.55) confetti.push(makeConfetti(false));
  if (Math.random() < dt * 5) {
    particles.push({ x: rand(80, W - 80), y: fin.lineY - rand(60, 130), vx: rand(-12, 12), vy: rand(-55, -30), t: 0, life: 1.3, color: '#ff8fab', r: rand(3.5, 5.5), shape: 'heart' });
  }
  for (const c of confetti) {
    c.ph += dt * 3;
    c.vy = Math.min(c.vy + 420 * dt, 95);
    c.vx *= 1 - Math.min(1, dt * 1.6);
    c.x += (c.vx + Math.sin(c.ph) * 26) * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
  }
  confetti = confetti.filter((c) => c.y < H + 20);
  for (const b of balloons) {
    b.ph += dt * 2;
    b.x += Math.sin(b.ph) * 18 * dt;
    b.y += b.vy * dt;
  }
  balloons = balloons.filter((b) => b.y > -80);
}


function updateControls(dt) {
  const maxV = 460;
  const minX = ROAD_L + player.r;
  const maxX = ROAD_R - player.r;
  let boost = false;

  if (touch.active) {
    player.vx = clamp((touch.tx - player.x) * 14, -900, 900);
    boost = touch.boost;
  } else if (keys.left || keys.right) {
    const target = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    player.vx = lerp(player.vx, target * maxV, Math.min(1, dt * 10));
  } else if (gyroLive()) {
    const g = gyro.gamma;
    const dead = 2.5;
    const t = Math.sign(g) * clamp((Math.abs(g) - dead) / 20, 0, 1);
    player.vx = lerp(player.vx, t * maxV, Math.min(1, dt * 10));
  } else {
    player.vx = lerp(player.vx, 0, Math.min(1, dt * 8));
  }
  if (keys.up) boost = true;

  // 往前傾：上緣遠離自己，beta 變小
  if (gyroLive() && gyro.baseBeta !== null) {
    const fwd = gyro.baseBeta - gyro.beta;
    if (fwd > 12) gyro.fwd = true;
    else if (fwd < 7) gyro.fwd = false;
    if (gyro.fwd) boost = true;
  }

  player.x = clamp(player.x + player.vx * dt, minX, maxX);
  boosting = state === 'play' && boost;
}

function burst(x, y, color, n, shape) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = rand(55, 175);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      t: 0, life: rand(0.38, 0.68), color, r: rand(2.4, 5.2), shape: shape || 'circle'
    });
  }
}

// ================= 繪圖：物件 =================
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawSprite(c, key, x, y, size) {
  const img = SPRITES[key];
  if (img && img.complete && img.naturalWidth > 0) {
    c.drawImage(img, x - size / 2, y - size / 2, size, size);
    return true;
  }
  return false;
}

function drawMiniHeart(c, x, y, r) {
  c.beginPath();
  c.moveTo(x, y + r * 0.75);
  c.bezierCurveTo(x - r * 1.2, y - r * 0.1, x - r * 0.55, y - r * 1.0, x, y - r * 0.35);
  c.bezierCurveTo(x + r * 0.55, y - r * 1.0, x + r * 1.2, y - r * 0.1, x, y + r * 0.75);
  c.fill();
}

function drawMiniStar(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.36;
    const a = i * Math.PI / 4;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
  c.fill();
}

const Draw = {
  sweep(c, x, y, r) {
    drawSweepBody(c, x, y, r * 2.8, r * 0.95, 0, SWEEP_TYPES[0], x, 1);
  },
  cat(c, x, y, r) {
    if (drawSprite(c, 'cat', x, y, r * 2.45)) return;
    // 向量備案：微笑橘白貓
    c.fillStyle = '#ffaa55';
    c.beginPath(); c.moveTo(x - r * 0.75, y - r * 0.2); c.lineTo(x - r * 0.65, y - r * 0.95); c.lineTo(x - r * 0.15, y - r * 0.58); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(x + r * 0.75, y - r * 0.2); c.lineTo(x + r * 0.65, y - r * 0.95); c.lineTo(x + r * 0.15, y - r * 0.58); c.closePath(); c.fill();
    c.beginPath(); c.arc(x, y + r * 0.05, r * 0.8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff5e6';
    c.beginPath(); c.ellipse(x, y + r * 0.28, r * 0.52, r * 0.4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#5c4033';
    c.beginPath(); c.arc(x - r * 0.28, y - r * 0.02, r * 0.1, 0, Math.PI * 2); c.arc(x + r * 0.28, y - r * 0.02, r * 0.1, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff8fa3';
    c.beginPath(); c.arc(x, y + r * 0.15, r * 0.1, 0, Math.PI * 2); c.fill();
  },
  apple(c, x, y, r) {
    if (drawSprite(c, 'apple', x, y, r * 2.25)) return;
    c.fillStyle = '#e8453c';
    c.beginPath();
    c.arc(x - r * 0.32, y + r * 0.08, r * 0.62, 0, Math.PI * 2);
    c.arc(x + r * 0.32, y + r * 0.08, r * 0.62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.ellipse(x - r * 0.4, y - r * 0.15, r * 0.15, r * 0.25, -0.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#6b4226'; c.lineWidth = r * 0.13; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y - r * 0.4); c.lineTo(x + r * 0.08, y - r * 0.82); c.stroke();
    c.fillStyle = '#4caf50';
    c.beginPath(); c.ellipse(x + r * 0.32, y - r * 0.72, r * 0.3, r * 0.14, -0.5, 0, Math.PI * 2); c.fill();
  },
  tea(c, x, y, r) {
    if (drawSprite(c, 'tea', x, y, r * 2.25)) return;
    c.fillStyle = '#d7ead0';
    roundRect(c, x - r * 0.65, y - r * 0.3, r * 1.15, r * 0.95, r * 0.32); c.fill();
    c.strokeStyle = '#8b6f5c'; c.lineWidth = r * 0.12;
    c.beginPath(); c.arc(x + r * 0.52, y + r * 0.15, r * 0.28, -Math.PI * 0.5, Math.PI * 0.5); c.stroke();
    c.fillStyle = '#74b85e';
    c.beginPath(); c.ellipse(x - r * 0.08, y - r * 0.22, r * 0.46, r * 0.16, 0, 0, Math.PI * 2); c.fill();
  },
  onigiri(c, x, y, r) {
    if (drawSprite(c, 'onigiri', x, y, r * 2.25)) return;
    c.fillStyle = '#fffcf5';
    c.strokeStyle = '#8b6f5c'; c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(x, y - r * 0.82);
    c.quadraticCurveTo(x + r * 0.95, y + r * 0.45, x + r * 0.65, y + r * 0.72);
    c.lineTo(x - r * 0.65, y + r * 0.72);
    c.quadraticCurveTo(x - r * 0.95, y + r * 0.45, x, y - r * 0.82);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#2d4739';
    roundRect(c, x - r * 0.34, y + r * 0.25, r * 0.68, r * 0.48, r * 0.08); c.fill();
  },
  laptop(c, x, y, r) {
    // 柔和療癒配色的微笑筆電，與插畫風格一致
    c.fillStyle = '#8aa8d6';
    c.strokeStyle = '#6c584c';
    c.lineWidth = Math.max(1.5, r * 0.09);
    roundRect(c, x - r * 0.82, y - r * 0.74, r * 1.64, r * 1.08, r * 0.16);
    c.fill(); c.stroke();
    c.fillStyle = '#d9f0ff';
    roundRect(c, x - r * 0.66, y - r * 0.6, r * 1.32, r * 0.8, r * 0.1);
    c.fill();
    // 可愛小笑臉
    c.fillStyle = '#5c4033';
    c.beginPath(); c.arc(x - r * 0.22, y - r * 0.24, r * 0.08, 0, Math.PI * 2); c.arc(x + r * 0.22, y - r * 0.24, r * 0.08, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,143,163,0.65)';
    c.beginPath(); c.arc(x - r * 0.36, y - r * 0.12, r * 0.09, 0, Math.PI * 2); c.arc(x + r * 0.36, y - r * 0.12, r * 0.09, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#5c4033'; c.lineWidth = Math.max(1.2, r * 0.08); c.lineCap = 'round';
    c.beginPath(); c.arc(x, y - r * 0.18, r * 0.13, 0.2, Math.PI - 0.2); c.stroke();
    // 鍵盤底座
    c.fillStyle = '#b9cce8';
    c.strokeStyle = '#6c584c'; c.lineWidth = Math.max(1.4, r * 0.08);
    roundRect(c, x - r * 0.98, y + r * 0.32, r * 1.96, r * 0.32, r * 0.14);
    c.fill(); c.stroke();
  },
  coffee(c, x, y, r) {
    if (drawSprite(c, 'coffee', x, y, r * 2.25)) return;
    c.fillStyle = '#f6eadb';
    roundRect(c, x - r * 0.5, y - r * 0.4, r * 1.0, r * 1.15, r * 0.18); c.fill();
    c.fillStyle = '#c89b6e';
    c.fillRect(x - r * 0.5, y - r * 0.05, r * 1.0, r * 0.45);
    c.fillStyle = '#fff';
    roundRect(c, x - r * 0.6, y - r * 0.65, r * 1.2, r * 0.28, r * 0.12); c.fill();
  },
  book(c, x, y, r) {
    if (drawSprite(c, 'book', x, y, r * 2.25)) return;
    c.fillStyle = '#7db5e8';
    roundRect(c, x - r * 0.62, y - r * 0.72, r * 1.24, r * 1.42, r * 0.16); c.fill();
    c.fillStyle = '#fff5d6';
    c.fillRect(x - r * 0.48, y + r * 0.42, r * 0.96, r * 0.18);
    c.fillStyle = '#f6b93b';
    c.fillRect(x - r * 0.35, y + r * 0.48, r * 0.16, r * 0.35);
  },
  heart(c, x, y, r) {
    if (drawSprite(c, 'heart', x, y, r * 2.2)) return;
    c.fillStyle = '#ff6fa8';
    drawMiniHeart(c, x, y, r);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.beginPath(); c.ellipse(x - r * 0.42, y - r * 0.35, r * 0.14, r * 0.22, -0.6, 0, Math.PI * 2); c.fill();
  },
  cake(c, x, y, r) {
    if (drawSprite(c, 'cake', x, y, r * 2.25)) return;
    c.fillStyle = '#fff3d6';
    roundRect(c, x - r * 0.7, y - r * 0.2, r * 1.4, r * 0.9, r * 0.14); c.fill();
    c.fillStyle = '#ff7aa2';
    c.fillRect(x - r * 0.7, y + r * 0.16, r * 1.4, r * 0.16);
    c.fillStyle = '#e8453c';
    c.beginPath(); c.arc(x, y - r * 0.4, r * 0.3, 0, Math.PI * 2); c.fill();
  },
  sunflower(c, x, y, r) {
    if (drawSprite(c, 'sunflower', x, y, r * 2.28)) return;
    c.fillStyle = '#ffd147';
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 2 / 10;
      c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, r * 0.28, r * 0.15, a, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = '#9c6644';
    c.beginPath(); c.arc(x, y, r * 0.42, 0, Math.PI * 2); c.fill();
  },
  moon(c, x, y, r) {
    // 柔和繪本水彩風「熬夜」：靛紫夜空圓章 + 睡眼惺忪的奶油彎月
    const bg = c.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
    bg.addColorStop(0, '#5a5f99');
    bg.addColorStop(1, '#363a6b');
    c.fillStyle = bg;
    c.strokeStyle = '#6b4836';
    c.lineWidth = Math.max(1.8, r * 0.1);
    c.beginPath(); c.arc(x, y, r * 0.96, 0, Math.PI * 2); c.fill(); c.stroke();
    // 奶油彎月
    c.save();
    c.beginPath(); c.arc(x, y, r * 0.92, 0, Math.PI * 2); c.clip();
    const mg = c.createRadialGradient(x - r * 0.25, y - r * 0.1, r * 0.08, x - r * 0.1, y + r * 0.05, r * 0.65);
    mg.addColorStop(0, '#fff4a8');
    mg.addColorStop(1, '#f7c948');
    c.fillStyle = mg;
    c.beginPath(); c.arc(x - r * 0.12, y + r * 0.04, r * 0.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = bg;
    c.beginPath(); c.arc(x + r * 0.18, y - r * 0.12, r * 0.48, 0, Math.PI * 2); c.fill();
    c.restore();
    // 可愛想睡小臉（彎月左下角）
    c.strokeStyle = '#6b4836'; c.lineWidth = Math.max(1.2, r * 0.07); c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - r * 0.45, y + r * 0.14); c.lineTo(x - r * 0.28, y + r * 0.16); c.stroke();
    c.fillStyle = 'rgba(255, 145, 164, 0.65)';
    c.beginPath(); c.arc(x - r * 0.36, y + r * 0.28, r * 0.1, 0, Math.PI * 2); c.fill();
    // Z z
    c.fillStyle = '#fff9d6';
    c.font = 'bold ' + (r * 0.52) + 'px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('z', x + r * 0.38, y + r * 0.36);
    c.font = 'bold ' + (r * 0.38) + 'px sans-serif';
    c.fillText('z', x + r * 0.58, y + r * 0.06);
  },
  snail(c, x, y, r) {
    // 柔和繪本水彩風「拖延」：粉綠胖蝸牛 + 焦糖螺紋殼 + 軟萌呆臉
    const ink = '#6b4836';
    const lw = Math.max(1.6, r * 0.09);
    c.strokeStyle = ink; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
    // 觸角
    c.beginPath(); c.moveTo(x + r * 0.58, y + r * 0.22); c.lineTo(x + r * 0.52, y - r * 0.24); c.stroke();
    c.beginPath(); c.moveTo(x + r * 0.76, y + r * 0.24); c.lineTo(x + r * 0.88, y - r * 0.18); c.stroke();
    c.fillStyle = '#cde8a2';
    c.beginPath(); c.arc(x + r * 0.52, y - r * 0.26, r * 0.12, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(x + r * 0.88, y - r * 0.2, r * 0.12, 0, Math.PI * 2); c.fill(); c.stroke();
    // 胖軟身體
    const bodyG = c.createLinearGradient(x, y + r * 0.1, x, y + r * 0.72);
    bodyG.addColorStop(0, '#dcf0b8');
    bodyG.addColorStop(1, '#a8cf76');
    c.fillStyle = bodyG;
    roundRect(c, x - r * 0.92, y + r * 0.16, r * 1.88, r * 0.54, r * 0.27); c.fill(); c.stroke();
    // 焦糖水彩外殼
    const shG = c.createRadialGradient(x - r * 0.35, y - r * 0.28, r * 0.1, x - r * 0.15, y - r * 0.06, r * 0.72);
    shG.addColorStop(0, '#e3a872');
    shG.addColorStop(1, '#9c6238');
    c.fillStyle = shG;
    c.beginPath(); c.arc(x - r * 0.16, y - r * 0.06, r * 0.66, 0, Math.PI * 2); c.fill(); c.stroke();
    c.strokeStyle = '#f5d2a4'; c.lineWidth = Math.max(1.4, r * 0.1);
    c.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = i * 0.44;
      const rr = r * 0.48 * (1 - i / 26);
      const px = x - r * 0.16 + Math.cos(a) * rr;
      const py = y - r * 0.06 + Math.sin(a) * rr;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.stroke();
    // 小臉與腮紅
    c.fillStyle = ink;
    c.beginPath(); c.arc(x + r * 0.68, y + r * 0.38, r * 0.075, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255, 145, 164, 0.68)';
    c.beginPath(); c.arc(x + r * 0.58, y + r * 0.5, r * 0.1, 0, Math.PI * 2); c.fill();
  },
  cloud(c, x, y, r) {
    // 柔和繪本水彩風「壓力」：薰衣草灰蓬鬆氣嘟嘟烏雲 + 暖黃閃電
    const ink = '#6b4836';
    const lw = Math.max(1.7, r * 0.09);
    const cg = c.createLinearGradient(x, y - r * 0.9, x, y + r * 0.6);
    cg.addColorStop(0, '#b3b9cc');
    cg.addColorStop(1, '#798199');
    // 蓬鬆雲朵外框（先畫稍大暖棕底再蓋上雲體，避免內部線條重疊）
    const drawPuffs = (pad) => {
      c.beginPath();
      c.arc(x - r * 0.48, y + r * 0.02, r * 0.48 + pad, 0, Math.PI * 2);
      c.arc(x + r * 0.48, y + r * 0.02, r * 0.48 + pad, 0, Math.PI * 2);
      c.arc(x, y - r * 0.28, r * 0.58 + pad, 0, Math.PI * 2);
      c.arc(x, y + r * 0.14, r * 0.48 + pad, 0, Math.PI * 2);
      c.fill();
    };
    c.fillStyle = ink; drawPuffs(lw * 0.95);
    c.fillStyle = cg; drawPuffs(0);
    // 柔和頂部高光
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.beginPath(); c.ellipse(x - r * 0.18, y - r * 0.48, r * 0.24, r * 0.14, -0.3, 0, Math.PI * 2); c.fill();
    // 氣嘟嘟小臉
    c.fillStyle = '#4a3830';
    c.beginPath(); c.arc(x - r * 0.25, y - r * 0.05, r * 0.08, 0, Math.PI * 2); c.arc(x + r * 0.25, y - r * 0.05, r * 0.08, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#4a3830'; c.lineWidth = Math.max(1.2, r * 0.075); c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - r * 0.36, y - r * 0.2); c.lineTo(x - r * 0.16, y - r * 0.14); c.stroke();
    c.beginPath(); c.moveTo(x + r * 0.36, y - r * 0.2); c.lineTo(x + r * 0.16, y - r * 0.14); c.stroke();
    c.fillStyle = 'rgba(255, 145, 164, 0.55)';
    c.beginPath(); c.arc(x - r * 0.4, y + r * 0.08, r * 0.09, 0, Math.PI * 2); c.arc(x + r * 0.4, y + r * 0.08, r * 0.09, 0, Math.PI * 2); c.fill();
    // 閃電
    c.fillStyle = '#ffe052';
    c.strokeStyle = ink; c.lineWidth = Math.max(1.4, r * 0.075); c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(x + r * 0.06, y + r * 0.12);
    c.lineTo(x - r * 0.26, y + r * 0.58);
    c.lineTo(x - r * 0.02, y + r * 0.54);
    c.lineTo(x - r * 0.14, y + r * 0.98);
    c.lineTo(x + r * 0.28, y + r * 0.4);
    c.lineTo(x + r * 0.04, y + r * 0.44);
    c.closePath();
    c.fill(); c.stroke();
  }
};

function drawSweepBody(c, cx, cy, w, h, t, sweepType, labelX, dir) {
  const st = sweepType || SWEEP_TYPES[0];
  const isGuilt = st.id === 'guilt';
  const r = Math.min(11, h * 0.4);
  c.save();
  // 柔和陰影
  c.fillStyle = 'rgba(60, 38, 66, 0.2)';
  roundRect(c, cx - w / 2 + 3, cy - h / 2 + 5, w, h, r); c.fill();

  // 主體與斜條紋
  roundRect(c, cx - w / 2, cy - h / 2, w, h, r);
  c.fillStyle = isGuilt ? '#d8b4fe' : '#ffd152';
  c.fill();
  c.clip();
  c.fillStyle = isGuilt ? '#7e22ce' : '#3a3d56';
  for (let sx = -w; sx < w; sx += 24) {
    c.beginPath();
    c.moveTo(cx + sx, cy + h / 2);
    c.lineTo(cx + sx + 11, cy + h / 2);
    c.lineTo(cx + sx + 11 + h, cy - h / 2);
    c.lineTo(cx + sx + h, cy - h / 2);
    c.closePath();
    c.fill();
  }
  // 頂部柔和反光
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.fillRect(cx - w / 2, cy - h / 2, w, h * 0.34);
  c.restore();

  // 外框
  c.strokeStyle = '#ffffff';
  c.lineWidth = 2.2;
  roundRect(c, cx - w / 2, cy - h / 2, w, h, r);
  c.stroke();

  // 前端方向箭頭（進入畫面第一瞬間就能一眼看出前進方向）
  if (dir) {
    const noseX = dir > 0 ? cx + w / 2 - 14 : cx - w / 2 + 14;
    c.fillStyle = '#ffffff';
    c.font = '900 ' + Math.round(h * 0.58) + 'px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(dir > 0 ? '»' : '«', noseX, cy);
  }

  // 情勒加上可愛又欠揍的小淚珠／氣泡點綴，加班則是小輪子
  if (isGuilt) {
    const bob = Math.sin(t * 7) * 1.5;
    c.fillStyle = '#a855f7';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.5;
    const step = w / 4;
    for (let i = 0; i < 4; i++) {
      const wx = cx - w / 2 + step * (i + 0.5);
      c.beginPath(); c.arc(wx, cy - h / 2 - 2 + (i % 2 ? bob : -bob), 4, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  } else {
    c.fillStyle = '#3a3d56';
    const step = w / 4;
    for (let i = 0; i < 4; i++) {
      const wx = cx - w / 2 + step * (i + 0.5);
      c.beginPath(); c.arc(wx, cy - h / 2 - 1, 3.5, 0, Math.PI * 2); c.arc(wx, cy + h / 2 + 1, 3.5, 0, Math.PI * 2); c.fill();
    }
  }

  // 名稱牌子（自動停留在可見區段，剛進畫面就看得清楚是「情勒」或「臨時加班」）
  const lw = isGuilt ? Math.min(w * 0.55, 76) : Math.min(w * 0.62, 92);
  const lx = typeof labelX === 'number' ? labelX : cx;
  c.fillStyle = isGuilt ? '#9333ea' : '#e24444';
  roundRect(c, lx - lw / 2, cy - h * 0.4, lw, h * 0.8, 7); c.fill();
  c.strokeStyle = '#ffffff';
  c.lineWidth = 1.6;
  c.stroke();
  c.fillStyle = '#ffffff';
  c.font = '900 ' + Math.round(h * 0.48) + 'px sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(st.name, lx, cy + 1);
}

function drawSweep(o) {
  const left = o.x - o.w / 2;
  const right = o.x + o.w / 2;
  if (right < -10 || left > W + 10) return;
  const st = o.sweepType || SWEEP_TYPES[0];
  const isGuilt = st.id === 'guilt';

  // 障礙正前方畫一條柔和的虛線軌跡（純視覺提示，無提前文字）
  if (state !== 'over' && !o.passed && !o.hit) {
    const nose = o.dir > 0 ? right : left;
    const targetX = o.dir > 0 ? ROAD_R : ROAD_L;
    if ((o.dir > 0 && nose < ROAD_R) || (o.dir < 0 && nose > ROAD_L)) {
      ctx.save();
      ctx.globalAlpha = 0.45 + Math.sin(o.t * 10) * 0.15;
      ctx.strokeStyle = isGuilt ? '#a855f7' : '#f59e0b';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.moveTo(clamp(nose, ROAD_L, ROAD_R), o.y);
      ctx.lineTo(targetX, o.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 尾端速度線
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const tail = o.dir > 0 ? left : right;
  for (let i = -1; i <= 1; i++) {
    const len = 14 + (Math.floor(o.t * 18 + i) % 3) * 5;
    ctx.beginPath();
    ctx.moveTo(tail - o.dir * 5, o.y + i * 8);
    ctx.lineTo(tail - o.dir * (5 + len), o.y + i * 8);
    ctx.stroke();
  }

  // 讓牌子優先停留在畫面內可見的那一段，剛探頭就看得到「情勒」或「臨時加班」
  const lw = isGuilt ? 76 : 92;
  const pad = lw / 2 + 22;
  const barMin = left + pad;
  const barMax = right - pad;
  const visMin = Math.max(barMin, 16 + lw / 2);
  const visMax = Math.min(barMax, W - 16 - lw / 2);
  const labelX = visMin <= visMax ? clamp(o.x, visMin, visMax) : clamp(o.x, barMin, barMax);
  drawSweepBody(ctx, o.x, o.y, o.w, o.hh, o.t, st, labelX, o.dir);
}

function drawObject(o) {
  if (o.kind === 'sweep') { drawSweep(o); return; }
  const bob = Math.sin(o.t * 4) * 2.8;
  // 柔和影子
  ctx.fillStyle = 'rgba(85, 58, 42, 0.14)';
  ctx.beginPath(); ctx.ellipse(o.x, o.y + o.r + 5, o.r * 0.82, 5, 0, 0, Math.PI * 2); ctx.fill();

  if (o.kind === 'cat') {
    // 療癒貓咪專屬暖金粉光環 + 漂浮小愛心
    const pulse = Math.sin(o.t * 5.5) * 2.5;
    ctx.save();
    const grad = ctx.createRadialGradient(o.x, o.y + bob, 4, o.x, o.y + bob, o.r + 12 + pulse);
    grad.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
    grad.addColorStop(0.65, 'rgba(255, 198, 128, 0.58)');
    grad.addColorStop(1, 'rgba(255, 175, 204, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 12 + pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 252, 242, 0.88)';
    ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffae42';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
    Draw.cat(ctx, o.x, o.y + bob, o.r * 0.92);
    // 圍繞的小愛心閃爍
    ctx.fillStyle = '#ff7aa2';
    drawMiniHeart(ctx, o.x + o.r * 0.95, o.y + bob - o.r * 0.72 + Math.sin(o.t * 7) * 2, 4.2);
    return;
  }

  const color = METERS[o.meter].color;
  if (o.kind === 'item') {
    // 柔和粉彩光暈圓底（讓玩家一眼就對應顏色與量表）
    const pulse = Math.sin(o.t * 5) * 1.8;
    ctx.fillStyle = color + '30';
    ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 7 + pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 253, 249, 0.84)';
    ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    Draw[o.type](ctx, o.x, o.y + bob, o.r * 0.86);
  } else {
    Draw[o.type](ctx, o.x, o.y + bob, o.r * 1.05);
    // 名稱標籤
    const label = METERS[o.meter].obsName;
    ctx.font = 'bold 12px sans-serif';
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(226, 68, 68, 0.92)';
    roundRect(ctx, o.x - tw / 2, o.y + o.r + 6, tw, 17, 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, o.x, o.y + o.r + 15);
  }
}

// ================= 繪圖：路邊裝飾 =================
function drawDecor(d) {
  const x = d.x;
  const y = d.y;
  const s = d.s;
  const c = ctx;
  switch (d.type) {
    case 'tree':
      c.fillStyle = 'rgba(70, 95, 55, 0.14)';
      c.beginPath(); c.ellipse(x + 4, y + 6, 18 * s, 14 * s, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#4eb05b';
      c.beginPath(); c.arc(x, y, 17 * s, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#6ec979';
      c.beginPath(); c.arc(x - 4 * s, y - 4 * s, 11 * s, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#a2e3a8';
      c.beginPath(); c.arc(x - 6 * s, y - 7 * s, 4.5 * s, 0, Math.PI * 2); c.fill();
      break;
    case 'sakura':
      // 粉嫩療癒櫻花樹
      c.fillStyle = 'rgba(120, 70, 85, 0.14)';
      c.beginPath(); c.ellipse(x + 4, y + 6, 19 * s, 15 * s, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f9a8c9';
      c.beginPath();
      c.arc(x - 6 * s, y + 2 * s, 12 * s, 0, Math.PI * 2);
      c.arc(x + 6 * s, y + 2 * s, 12 * s, 0, Math.PI * 2);
      c.arc(x, y - 5 * s, 14 * s, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffc7de';
      c.beginPath(); c.arc(x - 4 * s, y - 5 * s, 9 * s, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff0f6';
      c.beginPath(); c.arc(x - 6 * s, y - 8 * s, 4 * s, 0, Math.PI * 2); c.arc(x + 5 * s, y - 2 * s, 2.5 * s, 0, Math.PI * 2); c.fill();
      break;
    case 'bush':
      c.fillStyle = '#5bb866';
      c.beginPath();
      c.arc(x - 7 * s, y, 8 * s, 0, Math.PI * 2);
      c.arc(x + 7 * s, y, 8 * s, 0, Math.PI * 2);
      c.arc(x, y - 5 * s, 9 * s, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffe066';
      c.beginPath(); c.arc(x - 4, y - 4, 2.4, 0, Math.PI * 2); c.arc(x + 6, y + 1, 2.2, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffb3d1';
      c.beginPath(); c.arc(x + 2, y - 6, 2.2, 0, Math.PI * 2); c.fill();
      break;
    case 'bench':
      c.fillStyle = 'rgba(80, 55, 35, 0.14)';
      roundRect(c, x - 4 * s, y - 16 * s, 12 * s, 36 * s, 3); c.fill();
      c.fillStyle = '#b47c4c';
      roundRect(c, x - 6 * s, y - 18 * s, 12 * s, 36 * s, 3); c.fill();
      c.fillStyle = '#d9a46f';
      for (let i = -2; i <= 2; i++) c.fillRect(x - 6 * s, y + i * 7 * s - 1, 12 * s, 2.5);
      break;
    case 'plant':
      c.fillStyle = '#d98452';
      c.beginPath(); c.arc(x, y, 10 * s, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#4eb05b';
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + d.seed * 3;
        c.beginPath(); c.ellipse(x + Math.cos(a) * 8 * s, y + Math.sin(a) * 8 * s, 7 * s, 3.5 * s, a, 0, Math.PI * 2); c.fill();
      }
      break;
    case 'desk':
      c.fillStyle = '#e5c89f';
      roundRect(c, x - 16 * s, y - 22 * s, 32 * s, 44 * s, 5); c.fill();
      c.fillStyle = '#5c6b7a';
      roundRect(c, x - 4 * s, y - 12 * s, 7 * s, 20 * s, 2); c.fill();
      c.fillStyle = '#ffffff';
      roundRect(c, x + 5 * s, y + 6 * s, 8 * s, 10 * s, 2); c.fill();
      c.fillStyle = '#f28482';
      c.beginPath(); c.arc(x + 8 * s, y - 10 * s, 3.2 * s, 0, Math.PI * 2); c.fill();
      break;
    case 'cooler':
      c.fillStyle = '#f4f7fa';
      roundRect(c, x - 10 * s, y - 10 * s, 20 * s, 20 * s, 5); c.fill();
      c.fillStyle = '#7ec8ff';
      c.beginPath(); c.arc(x, y, 7 * s, 0, Math.PI * 2); c.fill();
      break;
    case 'building': {
      const w = 40;
      const h = 60 * s;
      const bx = d.left ? 4 : W - 4 - w;
      c.fillStyle = 'rgba(65, 50, 45, 0.16)';
      roundRect(c, bx + 4, y - h / 2 + 5, w, h, 4); c.fill();
      c.fillStyle = d.seed < 0.5 ? '#a4adc2' : '#c9b7a5';
      roundRect(c, bx, y - h / 2, w, h, 4); c.fill();
      c.fillStyle = 'rgba(255,250,242,0.3)';
      roundRect(c, bx + 4, y - h / 2 + 4, w - 8, h - 8, 3); c.fill();
      // 暖色系窗戶燈光
      c.fillStyle = '#ffe9a8';
      roundRect(c, bx + 8, y - 10, 10, 8, 2); c.fill();
      roundRect(c, bx + 22, y + 6, 10, 8, 2); c.fill();
      break;
    }
    case 'lamp':
      c.fillStyle = 'rgba(255, 224, 130, 0.42)';
      c.beginPath(); c.arc(x, y, 18 * s, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5c4b44';
      c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff0a6';
      c.beginPath(); c.arc(x, y, 3.2, 0, Math.PI * 2); c.fill();
      break;
    case 'flower': {
      const cols = ['#ff8fc1', '#ffe066', '#ffffff', '#c7a4ff'];
      for (let i = 0; i < 4; i++) {
        const fx = x + Math.cos(i * 1.7 + d.seed * 6) * 10;
        const fy = y + Math.sin(i * 2.3 + d.seed * 6) * 10;
        c.fillStyle = cols[(i + ((d.seed * 4) | 0)) % 4];
        for (let p = 0; p < 5; p++) {
          const a = p * Math.PI * 2 / 5;
          c.beginPath(); c.arc(fx + Math.cos(a) * 3.2, fy + Math.sin(a) * 3.2, 2.5, 0, Math.PI * 2); c.fill();
        }
        c.fillStyle = '#f6ad3c';
        c.beginPath(); c.arc(fx, fy, 1.9, 0, Math.PI * 2); c.fill();
      }
      break;
    }
    case 'pond':
      c.fillStyle = '#82d4f5';
      c.beginPath(); c.ellipse(x, y, 20 * s, 26 * s, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 1.6;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath(); c.ellipse(x - 5, y - 8, 6.5, 3, 0.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#6cc47a';
      c.beginPath(); c.arc(x + 6, y + 8, 4.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffa6c9';
      c.beginPath(); c.arc(x + 6, y + 8, 2.1, 0, Math.PI * 2); c.fill();
      break;
    default:
      break;
  }
}

// ================= 繪圖：終點情境 =================
const ARCH_W = 420;
function archHeight() {
  const img = FIN_SPRITES.arch;
  return finReady('arch') ? ARCH_W * img.naturalHeight / img.naturalWidth : 248;
}
const TAPE_L = 84;      // 終點彩帶綁在左右拱門柱的內側
const TAPE_R = W - 84;

// 以腳底為基準畫終點插畫（可上下彈跳與左右搖擺）
function drawFinSprite(key, cx, footY, w, bob, rot) {
  if (!finReady(key)) return;
  const img = FIN_SPRITES[key];
  const h = w * img.naturalHeight / img.naturalWidth;
  ctx.save();
  ctx.translate(cx, footY + (bob || 0));
  if (rot) ctx.rotate(rot);
  // 柔和腳底影子
  ctx.fillStyle = 'rgba(85, 58, 42, 0.16)';
  ctx.beginPath(); ctx.ellipse(0, -2, w * 0.42, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
}

function finVisible(lineY) {
  return state !== 'title' && state !== 'how' && state !== 'level' &&
    lineY > -30 && lineY - archHeight() < H + 30;
}

// 跑道上的終點線：奶油 × 可可色棋盤格，線前方漆上「人生終點」
function drawFinishGround(lineY) {
  const sq = 8;
  for (let row = 0; row < 2; row++) {
    for (let i = 0, x = ROAD_L; x < ROAD_R; i++, x += sq) {
      ctx.fillStyle = (i + row) % 2 === 0 ? '#fffaf0' : '#8a6552';
      ctx.fillRect(x, lineY - sq + row * sq, Math.min(sq, ROAD_R - x), sq);
    }
  }
  ctx.fillStyle = 'rgba(255, 250, 240, 0.85)';
  ctx.font = '900 30px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('人生終點', W / 2, lineY + 46);
}

// 在終點後方等待的家人、好朋友、狗狗與貓貓
function drawFinishCrowd(lineY) {
  const t = performance.now() / 1000;
  const party = !!(fin && fin.crossed);
  const hop = (sp, ph, amp) => -Math.abs(Math.sin(t * sp + ph)) * amp;
  const footY = lineY - 30;
  drawFinSprite('family', 140, footY, 150, party ? hop(6, 0, 6) : hop(2.2, 0, 2));
  drawFinSprite('friends', 292, footY - 2, 138, party ? hop(6, 1.1, 6) : hop(2.2, 1.3, 2));
  drawFinSprite('dog', 112, lineY - 8, 50, party ? hop(9, 0.4, 10) : hop(3, 0.4, 2));
  drawFinSprite('cat', 318, lineY - 8, 46, party ? hop(5, 2, 3) : 0, Math.sin(t * (party ? 6 : 2)) * (party ? 0.12 : 0.05));
}

function drawFinishArch(lineY) {
  const ah = archHeight();
  if (finReady('arch')) ctx.drawImage(FIN_SPRITES.arch, W / 2 - ARCH_W / 2, lineY - ah + 6, ARCH_W, ah);
  // 拱門頂端的奶油色緞帶招牌
  const by = lineY - ah + 34;
  ctx.fillStyle = 'rgba(95, 65, 48, 0.18)';
  roundRect(ctx, W / 2 - 74, by - 14, 148, 32, 14); ctx.fill();
  ctx.fillStyle = '#fffaf0';
  roundRect(ctx, W / 2 - 76, by - 17, 152, 32, 14); ctx.fill();
  ctx.strokeStyle = '#6b4836';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#e0703a';
  ctx.font = '900 16px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('人生圓滿 GOAL', W / 2, by);
}

// 終點彩帶：衝線前橫跨跑道，衝線後斷成兩半往兩側柱子垂下擺動
function drawFinishTape(lineY) {
  const y = lineY - 10;
  ctx.save();
  ctx.lineCap = 'round';
  const stroke = (pts) => {
    ctx.strokeStyle = '#6b4836';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); ctx.stroke();
    ctx.strokeStyle = '#ff8fab';
    ctx.lineWidth = 4.4;
    ctx.stroke();
  };
  if (!fin || !fin.crossed) {
    stroke([TAPE_L, y, W / 2, y + 12, TAPE_R, y]);
  } else {
    const k = fin.crossT;
    // 斷開的彩帶往下飄落、微微捲起，停在柱子旁
    const settle = 1 - Math.exp(-k * 4);
    const len = (TAPE_R - TAPE_L) / 2 * (1 - 0.45 * settle);
    const a = 0.75 * settle + Math.sin(k * 9) * 0.3 * Math.exp(-k * 2);
    const dx = Math.cos(a) * len;
    const dy = Math.sin(a) * len;
    stroke([TAPE_L, y, TAPE_L + dx * 0.55, y + dy * 0.35 + 6, TAPE_L + dx, y + dy]);
    stroke([TAPE_R, y, TAPE_R - dx * 0.55, y + dy * 0.35 + 6, TAPE_R - dx, y + dy]);
  }
  ctx.restore();
}

function drawFinishFx() {
  for (const b of balloons) {
    ctx.strokeStyle = 'rgba(107, 72, 54, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.r * 1.15);
    ctx.quadraticCurveTo(b.x + Math.sin(b.ph) * 5, b.y + b.r * 1.9, b.x, b.y + b.r * 2.8);
    ctx.stroke();
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r * 0.86, b.r * 1.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b4836';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.3, b.y - b.r * 0.4, b.r * 0.2, b.r * 0.32, -0.4, 0, Math.PI * 2); ctx.fill();
  }
  for (const c of confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    if (c.heart) {
      drawMiniHeart(ctx, 0, 0, c.w * 0.6);
    } else {
      ctx.scale(1, Math.cos(c.ph * 2));
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    }
    ctx.restore();
  }
}

// 衝線後的大標題
function drawFinishTitle() {
  const k = fin.crossT;
  // 拱門上方空間不夠（矮螢幕）時，改把標題放在終點線下方
  const above = fin.lineY - archHeight() - 48;
  const y = above >= 110 ? above : fin.lineY + 120;
  const sc = 1 + 0.28 * Math.exp(-k * 5) * Math.cos(k * 16);
  ctx.save();
  ctx.globalAlpha = clamp(k * 5, 0, 1);
  ctx.translate(W / 2, y);
  ctx.scale(sc, sc);
  ctx.font = '900 40px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('人生圓滿！', 0, 0);
  const g = ctx.createLinearGradient(-100, 0, 100, 0);
  g.addColorStop(0, '#ffa23f');
  g.addColorStop(1, '#ff6f91');
  ctx.fillStyle = g;
  ctx.fillText('人生圓滿！', 0, 0);
  ctx.font = 'bold 16px sans-serif';
  ctx.lineWidth = 5;
  ctx.strokeText('70 歲・大家都在終點等你', 0, 34);
  ctx.fillStyle = '#6b4836';
  ctx.fillText('70 歲・大家都在終點等你', 0, 34);
  ctx.restore();
}

// ================= 繪圖：玩家 =================
function drawPlayer() {
  const x = player.x;
  const y = player.y;
  if (player.invuln > 0 && Math.floor(player.invuln * 12) % 2 === 0 && state === 'play') return;
  const a = (state === 'title' || state === 'how' || state === 'level') ? 30 : age();

  // 繪本水彩風配色（暖棕描邊 #6b4836，與所有療癒道具風格完全一致）
  const ink = '#6b4836';
  const hairTop = a < 40 ? '#c48046' : a < 55 ? '#b3a192' : '#f7f4ef';
  const hairBot = a < 40 ? '#7f471e' : a < 55 ? '#7c6b5d' : '#cbc5be';
  const hairHi = a < 40 ? '#f0ba7d' : a < 55 ? '#ded3c8' : '#ffffff';
  const blue = '#4589f5';
  const orange = '#ff9636';
  const cheer = !!(fin && fin.crossed && (fin.phase === 'cheer' || state === 'over'));
  const sw = cheer ? 0 : Math.sin(player.phase);
  const bounce = cheer ? -Math.abs(Math.sin(performance.now() / 160)) * 9 : -Math.abs(sw) * 3.6;
  const sq = Math.cos(player.phase * 2) * 0.04;
  const lean = clamp(player.vx / 1150, -0.32, 0.32);

  ctx.save();
  ctx.translate(x, y);

  // 柔和奶油貼紙光暈（讓主角像療癒繪本貼紙般立體柔和）
  const aura = ctx.createRadialGradient(0, -4, 6, 0, -4, 34);
  aura.addColorStop(0, 'rgba(255, 252, 240, 0.42)');
  aura.addColorStop(1, 'rgba(255, 252, 240, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(0, -4, 34, 0, Math.PI * 2); ctx.fill();

  // 人生平衡時的暖金療癒光環與微光星點
  if (balanced && state === 'play') {
    const now = performance.now();
    const p = 1 + Math.sin(now / 160) * 0.08;
    const halo = ctx.createRadialGradient(0, -2, 10, 0, -2, 44 * p);
    halo.addColorStop(0, 'rgba(255, 244, 168, 0.5)');
    halo.addColorStop(0.65, 'rgba(255, 200, 110, 0.24)');
    halo.addColorStop(1, 'rgba(255, 200, 110, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, -2, 44 * p, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3a6';
    for (let i = 0; i < 3; i++) {
      const ang = now / 700 + i * (Math.PI * 2 / 3);
      drawMiniStar(ctx, Math.cos(ang) * 30, -4 + Math.sin(ang) * 20, 3.6);
    }
  }

  // 柔和落地影子（隨跳動縮放）
  const shScale = 1 - Math.abs(sw) * 0.14;
  ctx.fillStyle = 'rgba(85, 55, 40, 0.18)';
  ctx.beginPath(); ctx.ellipse(0, 26, 20 * shScale, 7 * shScale, 0, 0, Math.PI * 2); ctx.fill();

  // Q 版療癒比例 + 活潑彈跳與擠壓伸展
  ctx.translate(0, bounce);
  ctx.rotate(lean);
  ctx.scale((1 + sq) * 1.12, (1 - sq) * 1.12);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const skinG = ctx.createLinearGradient(0, -32, 0, 22);
  skinG.addColorStop(0, '#ffe3c4');
  skinG.addColorStop(1, '#f3bf90');

  // 1. 圓潤雙腿與暖紅慢跑鞋（含暖棕描邊與奶油鞋底）
  const legs = [[-10, sw], [2.5, -sw]];
  for (const [lx, k] of legs) {
    const ly = k * 5.8;
    // 小腿
    ctx.fillStyle = skinG;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    roundRect(ctx, lx, 6 + ly, 7.5, 13, 3.6); ctx.fill(); ctx.stroke();
    // 胖胖紅跑鞋
    const shoeG = ctx.createLinearGradient(lx, 15 + ly, lx, 25 + ly);
    shoeG.addColorStop(0, '#ff7866');
    shoeG.addColorStop(1, '#de4b3e');
    ctx.fillStyle = shoeG;
    roundRect(ctx, lx - 1.5, 15.5 + ly, 10.5, 8.8, 4.2); ctx.fill(); ctx.stroke();
    // 奶油鞋底亮條
    ctx.fillStyle = '#fff9f0';
    roundRect(ctx, lx - 0.5, 21.3 + ly, 8.5, 2.3, 1.1); ctx.fill();
  }

  // 2. 圓潤深藍運動短褲（側邊暖橘條紋）
  const shortG = ctx.createLinearGradient(0, -1, 0, 13);
  shortG.addColorStop(0, '#4e597a');
  shortG.addColorStop(1, '#343c54');
  ctx.fillStyle = shortG;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  roundRect(ctx, -13.5, 0, 27, 12.5, 5.5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = orange;
  roundRect(ctx, -12.3, 2.5, 2.4, 7.5, 1.2); ctx.fill();
  roundRect(ctx, 9.9, 2.5, 2.4, 7.5, 1.2); ctx.fill();

  // 3. 擺動小手與奶油白短袖
  const arms = [[-20.5, -sw, -1], [13.5, sw, 1]];
  for (const [ax, k, side] of arms) {
    ctx.fillStyle = skinG;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    if (cheer) {
      // 雙手往斜上方高舉揮動
      const wave = Math.sin(performance.now() / 150 + side) * 0.18;
      ctx.save();
      ctx.translate(side * 15, -10);
      ctx.rotate(-side * 2.55 + wave);
      roundRect(ctx, -3.25, 0, 6.5, 14, 3.2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 15, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      continue;
    }
    const ay = k * 5.2;
    roundRect(ctx, ax + (side < 0 ? 0.5 : 0), -7 + ay, 6.5, 13, 3.2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(ax + (side < 0 ? 3.8 : 3.2), 5.5 + ay, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // 4. 奶油水彩白 T 恤（藍邊橘條、背面可愛圓形年齡徽章）
  const teeG = ctx.createLinearGradient(0, -16, 0, 5);
  teeG.addColorStop(0, '#fffefb');
  teeG.addColorStop(1, '#eee7dd');
  // 左右蓬蓬短袖
  ctx.fillStyle = teeG;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  roundRect(ctx, -21.5, -14.5, 10, 9.5, 4.2); ctx.fill(); ctx.stroke();
  roundRect(ctx, 11.5, -14.5, 10, 9.5, 4.2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = blue;
  ctx.fillRect(-20.2, -7.8, 7.6, 2.2);
  ctx.fillRect(12.6, -7.8, 7.6, 2.2);
  ctx.fillStyle = orange;
  ctx.fillRect(-20.2, -9.6, 7.6, 1.4);
  ctx.fillRect(12.6, -9.6, 7.6, 1.4);

  // T 恤衣身
  ctx.fillStyle = teeG;
  roundRect(ctx, -15, -15.5, 30, 19.5, 8.5); ctx.fill();
  ctx.save();
  roundRect(ctx, -15, -15.5, 30, 19.5, 8.5); ctx.clip();
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.moveTo(-16, 0.5); ctx.lineTo(16, -9.5); ctx.lineTo(16, -5.5); ctx.lineTo(-16, 4.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  roundRect(ctx, -15, -15.5, 30, 19.5, 8.5); ctx.stroke();

  // 背面圓形小年齡章
  ctx.fillStyle = 'rgba(255, 253, 248, 0.92)';
  ctx.strokeStyle = blue;
  ctx.lineWidth = 1.4;
  roundRect(ctx, -8.5, -10.2, 17, 11, 5.5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = blue;
  ctx.font = '900 9.5px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.floor(a)), 0, -4.4);

  // 5. 飄逸暖陽小領巾（朝右肩微風飄動，不遮住背面年齡徽章）
  const flap = Math.sin(player.phase * 1.15) * 3.8 - lean * 14;
  const scarfG = ctx.createLinearGradient(2, -16, 15 + flap, 1);
  scarfG.addColorStop(0, '#ffe07d');
  scarfG.addColorStop(1, '#ffaa5a');
  ctx.fillStyle = scarfG;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(3, -15.5);
  ctx.quadraticCurveTo(11 + flap * 0.45, -13, 14 + flap, -4.5);
  ctx.quadraticCurveTo(15.5 + flap, -1.2, 11.2 + flap * 0.85, -1.8);
  ctx.quadraticCurveTo(7.5 + flap * 0.35, -8, 1.5, -13.2);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 領口圍巾圈
  ctx.fillStyle = '#ffbe55';
  roundRect(ctx, -7.5, -17.2, 15, 4.8, 2.4); ctx.fill(); ctx.stroke();

  // 6. 圓潤 Q 版頭部、小耳朵與轉向時露出的微笑腮紅
  const headShift = lean * 4.5;
  ctx.save();
  ctx.translate(headShift, 0);

  // 小耳朵（內耳淡淡粉紅）
  ctx.fillStyle = skinG;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.9;
  ctx.beginPath(); ctx.arc(-12.5, -26.5, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(12.5, -26.5, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 150, 165, 0.55)';
  ctx.beginPath(); ctx.arc(-12.5, -26.5, 1.8, 0, Math.PI * 2); ctx.arc(12.5, -26.5, 1.8, 0, Math.PI * 2); ctx.fill();

  // 頭部底圓
  ctx.fillStyle = skinG;
  ctx.beginPath(); ctx.arc(0, -27.5, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // 轉彎時臉頰微微露出淡淡腮紅，增添親切感
  if (Math.abs(lean) > 0.04) {
    const side = Math.sign(lean);
    ctx.fillStyle = 'rgba(255, 138, 158, 0.55)';
    ctx.beginPath(); ctx.ellipse(side * 9.5, -23.5, 3.2, 2.1, 0, 0, Math.PI * 2); ctx.fill();
  }

  // 7. 繪本水彩蓬鬆栗棕髮（流暢曲線髮束＋暖棕描邊＋陽光天使光環）
  const hairG = ctx.createRadialGradient(-4, -36, 3, 0, -28, 19);
  hairG.addColorStop(0, hairTop);
  hairG.addColorStop(1, hairBot);
  const tuftSway = sw * 0.9;
  ctx.fillStyle = hairG;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-12.5, -23.5);
  ctx.quadraticCurveTo(-17.5, -27, -14.2, -31.8);
  ctx.quadraticCurveTo(-16.2, -37.2, -9.8, -38.2);
  ctx.quadraticCurveTo(-8.5, -44.2, -2.2, -41.5 + tuftSway * 0.4);
  ctx.quadraticCurveTo(2.5, -45.8 + tuftSway * 0.6, 6.2, -40.2);
  ctx.quadraticCurveTo(13.5, -41.5, 13.8, -34.2);
  ctx.quadraticCurveTo(17.8, -30.5, 13.5, -25.2);
  ctx.quadraticCurveTo(12.2, -19.5, 8.2, -20.8);
  ctx.quadraticCurveTo(5.8, -17.2, 2.8, -20.2);
  ctx.quadraticCurveTo(0, -16.2, -3.2, -20.2);
  ctx.quadraticCurveTo(-6.5, -17.4, -9.2, -21);
  ctx.quadraticCurveTo(-12.6, -20.5, -12.5, -23.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 頂部水彩暖陽高光弧
  ctx.strokeStyle = hairHi;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(-1, -30.5, 8.5, Math.PI * 1.15, Math.PI * 1.52);
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(1, -30.5, 8.5, Math.PI * 1.62, Math.PI * 1.82);
  ctx.stroke();

  ctx.restore();
  ctx.restore();

  // 加速時的暖白微風線
  if (boosting) {
    ctx.strokeStyle = 'rgba(255, 252, 240, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const lx = x - 18 + i * 12;
      const off = (scrollY * 0.8 + i * 23) % 30;
      ctx.beginPath(); ctx.moveTo(lx, y + 28 + off); ctx.lineTo(lx, y + 46 + off); ctx.stroke();
    }
  }
}

// ================= 繪圖：場景 =================
function drawScene() {
  const cc = curColors;
  // 路邊條紋（產生前進感）
  const band = 80;
  const off = scrollY % (band * 2);
  for (let y = -band * 2 + off; y < H; y += band) {
    const even = Math.round((y - off) / band) % 2 === 0;
    ctx.fillStyle = rgb(even ? cc.side : cc.side2);
    ctx.fillRect(0, y, SIDE, band + 1);
    ctx.fillRect(ROAD_R, y, SIDE, band + 1);
  }
  // 道路
  ctx.fillStyle = rgb(cc.road);
  ctx.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, H);
  // 柔和晨光漸層灑落跑道，提升療癒氛圍
  const sunGrad = ctx.createLinearGradient(0, 0, 0, H * 0.65);
  sunGrad.addColorStop(0, 'rgba(255, 250, 232, 0.22)');
  sunGrad.addColorStop(1, 'rgba(255, 250, 232, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, H * 0.65);

  // 路緣柔和陰影與奶油白邊線
  ctx.fillStyle = 'rgba(70, 50, 40, 0.08)';
  ctx.fillRect(ROAD_L - 3, 0, 3, H);
  ctx.fillRect(ROAD_R, 0, 3, H);
  ctx.fillStyle = 'rgba(255, 252, 245, 0.85)';
  ctx.fillRect(ROAD_L, 0, 4.5, H);
  ctx.fillRect(ROAD_R - 4.5, 0, 4.5, H);

  // 圓角車道虛線
  ctx.fillStyle = rgb(cc.line);
  const dash = 62;
  const doff = scrollY % dash;
  const laneW = (ROAD_R - ROAD_L) / 3;
  for (let l = 1; l < 3; l++) {
    const lx = ROAD_L + laneW * l - 2.2;
    for (let y = -dash + doff; y < H; y += dash) {
      roundRect(ctx, lx, y, 4.4, dash * 0.48, 2.2);
      ctx.fill();
    }
  }
  for (const d of decor) drawDecor(d);
}

function drawAmbients() {
  const col = STAGES[stageIdx].petal || '#ffb7d5';
  ctx.save();
  for (const a of ambients) {
    ctx.save();
    ctx.globalAlpha = a.alpha;
    ctx.translate(a.x, a.y);
    ctx.rotate(a.ang);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, a.size, a.size * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(-a.size * 0.25, -a.size * 0.1, a.size * 0.35, a.size * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBar(x, y, w, key) {
  const m = METERS[key];
  const v = meters[key];
  const low = v < 25;
  ctx.fillStyle = '#4f4039';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(m.name, x, y + 7);
  const bx = x + 34;
  const bw = w - 34;
  ctx.fillStyle = '#efe9e1';
  roundRect(ctx, bx, y, bw, 14, 7); ctx.fill();
  if (v > 0) {
    const blink = low && Math.floor(performance.now() / 180) % 2 === 0;
    const fw = Math.max(14, bw * v / 100);
    ctx.fillStyle = blink ? '#e24444' : m.color;
    roundRect(ctx, bx, y, fw, 14, 7); ctx.fill();
    // 柔和果凍光澤
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    roundRect(ctx, bx + 2, y + 2, Math.max(8, fw - 4), 5, 2.5); ctx.fill();
  }
}

function drawHUD() {
  // 奶油毛玻璃面板
  ctx.save();
  ctx.fillStyle = 'rgba(95, 65, 48, 0.14)';
  roundRect(ctx, 8, 11, W - 16, 78, 16); ctx.fill();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
  roundRect(ctx, 8, 8, W - 16, 78, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const bw = 200;
  drawBar(18, 16, bw, 'health');
  drawBar(18, 38, bw, 'work');
  drawBar(18, 60, bw, 'joy');

  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = level.color;
  ctx.fillText(level.name + '｜財富', W - 22, 26);
  ctx.fillStyle = '#42342f';
  ctx.font = '900 24px sans-serif';
  ctx.fillText(String(Math.floor(score)), W - 22, 50);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = '#f06d38';
  ctx.fillText(Math.floor(age()) + ' 歲・' + STAGES[stageIdx].name, W - 22, 74);

  // 人生平衡徽章
  if (balanced) {
    const pulse = 1 + Math.sin(performance.now() / 150) * 0.05;
    ctx.save();
    ctx.translate(W / 2, 106);
    ctx.scale(pulse, pulse);
    const grad = ctx.createLinearGradient(-74, -13, 74, 13);
    grad.addColorStop(0, '#ffbe3b');
    grad.addColorStop(1, '#ff8e42');
    ctx.fillStyle = grad;
    roundRect(ctx, -74, -13, 148, 26, 13); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★ 人生平衡 財富×' + level.balMul, 0, 1);
    ctx.restore();
  }

  // 年齡進度條（底部暖金漸層）
  const p = clamp((age() - START_AGE) / (END_AGE - START_AGE), 0, 1);
  const barW = W - 40;
  ctx.fillStyle = 'rgba(72, 52, 44, 0.24)';
  roundRect(ctx, 20, H - 17, barW, 7, 3.5); ctx.fill();
  const pg = ctx.createLinearGradient(20, 0, 20 + barW, 0);
  pg.addColorStop(0, '#ffcf5c');
  pg.addColorStop(1, '#ff7a59');
  ctx.fillStyle = pg;
  const pw = Math.max(7, barW * p);
  roundRect(ctx, 20, H - 17, pw, 7, 3.5); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(20 + pw, H - 13.5, 4.5, 0, Math.PI * 2); ctx.fill();
}

function render() {
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-5, 5) * shake * 3, rand(-5, 5) * shake * 3);
  drawScene();

  const lineY = finLineY();
  const showFin = finVisible(lineY);
  if (showFin) drawFinishGround(lineY);
  if (state !== 'title' && state !== 'how' && state !== 'level') {
    for (const o of objects) drawObject(o);
  }
  if (showFin) {
    drawFinishCrowd(lineY);
    drawFinishArch(lineY);
    drawFinishTape(lineY);
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    if (p.shape === 'heart') drawMiniHeart(ctx, p.x, p.y, p.r * 1.15);
    else if (p.shape === 'star') drawMiniStar(ctx, p.x, p.y, p.r * 1.35);
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  if (state !== 'title' && state !== 'how' && state !== 'level') drawPlayer();
  if (fin && fin.crossed) drawFinishFx();

  // 輕柔飄落的花瓣／光點
  drawAmbients();

  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.1 - f.t, 0, 1);
    ctx.font = (f.big ? '900 21px' : 'bold 15px') + ' sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (flash > 0) {
    ctx.fillStyle = 'rgba(226, 68, 68, ' + (flash * 1.1) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  if (state === 'play' || state === 'count' || state === 'paused' || (state === 'over' && !fin)) {
    drawHUD();
  } else if (state === 'finish') {
    // 進入終點演出後 HUD 淡出，讓畫面留給終點拱門與家人好友
    const ha = clamp(1 - fin.total * 2.2, 0, 1);
    if (ha > 0) { ctx.globalAlpha = ha; drawHUD(); ctx.globalAlpha = 1; }
  }
  if (fin && fin.crossed) drawFinishTitle();

  if (banner) {
    const t = banner.t;
    const alpha = t < 0.3 ? t / 0.3 : t > 1.8 ? (2.2 - t) / 0.4 : 1;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = 'rgba(84, 62, 54, 0.86)';
    roundRect(ctx, W / 2 - 120, H * 0.32 - 36, 240, 72, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('人生新階段・' + banner.sub, W / 2, H * 0.32 - 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px sans-serif';
    ctx.fillText(banner.text, W / 2, H * 0.32 + 14);
    ctx.globalAlpha = 1;
  }

  if (state === 'count') {
    const c = Math.ceil(countdown);
    const fr = countdown - Math.floor(countdown);
    ctx.save();
    ctx.translate(W / 2, H * 0.42);
    const sc = 1 + fr * 0.4;
    ctx.scale(sc, sc);
    ctx.font = '900 80px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(String(c), 0, 0);
    ctx.fillStyle = '#ff7a3d';
    ctx.fillText(String(c), 0, 0);
    ctx.restore();
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(84, 62, 54, 0.82)';
    const tip = '用平常握手機的角度拿好，準備出發！';
    ctx.strokeText(tip, W / 2, H * 0.42 + 70);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(tip, W / 2, H * 0.42 + 70);
  }
}

// ================= 主迴圈 =================
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// ================= 介面按鈕 =================
function bindTap(id, fn) { $(id).addEventListener('click', (e) => { e.preventDefault(); fn(); }); }

bindTap('btnStart', () => { Sound.init(); Sound.click(); toLevelSelect(); });
bindTap('btnLevelBack', () => { Sound.click(); toTitle(); });
bindTap('btnLevels', () => { Sound.click(); toLevelSelect(); });
bindTap('btnRetry', () => { requestGyro(); startGame(); });
bindTap('btnHow', () => { Sound.init(); Sound.click(); state = 'how'; show('scrTitle', false); show('scrHow', true); });
bindTap('btnHowBack', () => { Sound.click(); state = 'title'; show('scrHow', false); show('scrTitle', true); });
bindTap('btnQuit', () => { Sound.click(); toTitle(); });
bindTap('btnPause', () => { Sound.click(); pauseGame(); });
bindTap('btnResume', () => { resumeGame(); });

const muteBtn = $('btnMute');
function syncMute() { muteBtn.classList.toggle('muted', Sound.muted); }
bindTap('btnMute', () => { Sound.init(); Sound.setMuted(!Sound.muted); syncMute(); });
syncMute();

// 切到背景自動暫停
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

// 防止 iOS 雙指縮放
document.addEventListener('gesturestart', (e) => e.preventDefault());

// 橫式提醒
function checkRotate() {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const landscape = window.innerWidth > window.innerHeight;
  const need = coarse && landscape;
  show('scrRotate', need);
  if (need) pauseGame();
}

// 玩法說明的小圖示
function drawIcons() {
  document.querySelectorAll('canvas.ico').forEach((cv) => {
    const k = cv.dataset.k;
    if (k === 'sweep') {
      cv.width = 160;
      cv.height = 64;
      drawSweepBody(cv.getContext('2d'), 80, 32, 146, 38, 0, SWEEP_TYPES[0], 80, 1);
      return;
    }
    const size = 64;
    cv.width = size;
    cv.height = size;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, size, size);
    Draw[k](c, size / 2, size / 2 + 1, 23);
  });
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

resize();
drawIcons();
toTitle();
requestAnimationFrame(frame);
