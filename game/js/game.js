// 跑跑人生：主程式（純 HTML5 Canvas）
(function () {
  'use strict';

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
  const Sound = window.Sound;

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

  const METERS = {
    health: { name: '健康', color: '#3cb371', item: 'apple', obs: 'moon', obsName: '熬夜' },
    work: { name: '工作', color: '#3b82f6', item: 'laptop', obs: 'snail', obsName: '拖延' },
    joy: { name: '快樂', color: '#f06aa8', item: 'heart', obs: 'cloud', obsName: '壓力' }
  };
  const METER_KEYS = ['health', 'work', 'joy'];

  const STAGES = [
    { age: 18, name: '校園時光', side: '#8fd16a', side2: '#80c45c', road: '#e2825a', line: '#fff3e6', decor: ['tree', 'bush', 'bench', 'tree'] },
    { age: 23, name: '職場新鮮人', side: '#dfe3e8', side2: '#d0d5dc', road: '#a3aebb', line: '#f3f6f9', decor: ['plant', 'desk', 'cooler', 'plant'] },
    { age: 35, name: '城市打拚', side: '#bdb6aa', side2: '#afa79a', road: '#5e6773', line: '#f5d76e', decor: ['building', 'lamp', 'building', 'tree'] },
    { age: 55, name: '樂活熟齡', side: '#a8de8c', side2: '#98d27c', road: '#dcc99e', line: '#fffbe8', decor: ['flower', 'pond', 'bench', 'tree', 'flower'] }
  ];

  // 四個關卡：難度越高，速度、量表下降、障礙越多，財富計算倍率也越高
  const LEVELS = [
    { id: 'breakfast', name: '街角早餐店', stars: 1, color: '#27ae60', speed: 0.85, decay: 0.8, density: 0.9, obs: 0.85,
      distMul: 1, itemVal: 10, balMul: 2, hitLoss: 0, startMeter: 85, sweepWarn: 3.0 },
    { id: 'startup', name: '新創小公司', stars: 2, color: '#3b82f6', speed: 1, decay: 1, density: 1, obs: 1,
      distMul: 1.5, itemVal: 15, balMul: 2, hitLoss: 0, startMeter: 80, sweepWarn: 2.8 },
    { id: 'tech', name: '上市科技公司', stars: 3, color: '#9b59b6', speed: 1.15, decay: 1.15, density: 1.1, obs: 1.15,
      distMul: 2, itemVal: 20, balMul: 3, hitLoss: 30, startMeter: 80, sweepWarn: 2.6 },
    { id: 'global', name: '跨國集團', stars: 4, color: '#e74c3c', speed: 1.3, decay: 1.3, density: 1.2, obs: 1.3,
      distMul: 3, itemVal: 30, balMul: 4, hitLoss: 80, startMeter: 75, sweepWarn: 2.4 }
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
    player.y = H - 140;
    checkRotate();
  }

  // ================= 遊戲狀態 =================
  let state = 'title'; // title | how | level | count | play | paused | over
  const player = { x: W / 2, y: 600, vx: 0, r: 16, phase: 0, invuln: 0 };
  let meters, distPx, score, stageIdx, objects, particles, floaters, decor;
  let nextSpawn, nextDecor, countdown, lastCount, boosting, wasBoosting, balanced;
  let pickups, shake, banner, flash, curColors, playTime, scrollY;
  let nextSweep, sweepTipShown;

  function colorsOf(st) {
    return { side: hexToRgb(st.side), side2: hexToRgb(st.side2), road: hexToRgb(st.road), line: hexToRgb(st.line) };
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
    nextSpawn = 420;
    nextSweep = 9;
    sweepTipShown = false;
    nextDecor = 0;
    boosting = false;
    wasBoosting = false;
    balanced = false;
    pickups = 0;
    shake = 0;
    banner = null;
    flash = 0;
    playTime = 0;
    scrollY = 0;
    curColors = colorsOf(STAGES[0]);
    player.x = W / 2;
    player.vx = 0;
    player.invuln = 0;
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
    const count = Math.random() < 0.3 + Math.min(0.35, (a - START_AGE) * 0.005) ? 2 : 1;
    const xs = [];
    for (let i = 0; i < count; i++) {
      let x;
      let tries = 0;
      do { x = rand(ROAD_L + 26, ROAD_R - 26); tries++; } while (xs.some((o) => Math.abs(o - x) < 110) && tries < 20);
      xs.push(x);
    }
    const obsChance = Math.min(0.8, (0.4 + Math.min(0.2, (a - START_AGE) * 0.004)) * level.obs);
    let obsInRow = 0;
    xs.forEach((x) => {
      // 同一排最多一個障礙，保證一定有路可走
      const isObs = obsInRow === 0 && Math.random() < obsChance;
      if (isObs) {
        obsInRow++;
        const k = METER_KEYS[(Math.random() * 3) | 0];
        const drift = a >= 35 && Math.random() < 0.35 ? (Math.random() < 0.5 ? -1 : 1) * rand(40, 75 + (a - 35)) : 0;
        objects.push({ kind: 'obs', meter: k, type: METERS[k].obs, x, y: -40, r: 18, vx: drift, t: Math.random() * 6 });
      } else {
        const k = pickNeededMeter();
        objects.push({ kind: 'item', meter: k, type: METERS[k].item, x, y: -40, r: 17, vx: 0, t: Math.random() * 6 });
      }
    });
  }

  // 長度橫跨整條跑道：左右閃躲不掉，只能加速搶先通過；站在遠離來向的一側可以多爭取一點時間
  const SWEEP_W = ROAD_R - ROAD_L + 20;
  const SWEEP_H = 26;
  const SWEEP_VX = 500;
  function spawnSweep() {
    // 不論跑多快，都固定在「不加速就會撞上」的前 sweepWarn 秒出現警告，
    // 站在跑道中間時，警告後約 1.2～1.8 秒內開始加速就能搶先通過
    const v = baseSpeed();
    const T = level.sweepWarn;
    const y0 = player.y - 4 - v * T;
    const dir = Math.random() < 0.5 ? 1 : -1;      // 1 = 從左往右
    const h = SWEEP_VX;
    const x0 = W / 2 - dir * h * T;                // T 秒後正好蓋滿整條跑道
    objects.push({ kind: 'sweep', meter: 'health', x: x0, y: y0, w: SWEEP_W, hh: SWEEP_H, vx: dir * h, dir, t: 0 });
    Sound.warn();
    if (!sweepTipShown) {
      sweepTipShown = true;
      toast('臨時加班橫衝過整條跑道！往遠離它的一側移動，再加速衝過去！', 3600);
    }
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
    if (overlap && player.invuln > 0) {
      // 無敵時間內穿過：不扣分，也不算閃過
      o.hit = true;
    } else if (overlap) {
      o.hit = true;
      meters.health = Math.max(0, meters.health - 16);
      meters.joy = Math.max(0, meters.joy - 16);
      player.invuln = 1.0;
      shake = 0.35;
      flash = 0.3;
      Sound.hit();
      if (navigator.vibrate) { try { navigator.vibrate(120); } catch (e) { /* 忽略 */ } }
      burst(px, py, '#f5b800', 14);
      floaters.push({ text: '臨時加班 -健康 -快樂', x: clamp(px, 110, W - 110), y: py - 30, t: 0, color: '#e23d3d' });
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
      floaters.push({ text: '閃過臨時加班！財富 +' + bonus, x: W / 2, y: py - 40, t: 0, color: '#e08a00', big: true });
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
    if (win) Sound.win(); else Sound.over();
    const final = Math.floor(score);
    const best = getBest(level);
    const isNew = final > best;
    if (isNew) store.set(bestKey(level), final);
    const tag = $('overLevel');
    tag.textContent = level.name;
    tag.style.setProperty('--lv', level.color);
    $('overTitle').textContent = win ? '人生圓滿！' : '人生跑完了';
    $('overReason').textContent = win
      ? '你一路跑到 70 歲，把健康、工作、快樂都顧好了！'
      : END_TEXT[reasonKey];
    $('overScore').textContent = final;
    $('overAge').textContent = Math.floor(Math.min(age(), END_AGE)) + ' 歲';
    $('overDist').textContent = Math.floor(distPx / PX_PER_M) + ' 公尺';
    $('overPick').textContent = pickups + ' 個';
    $('overBest').textContent = Math.max(final, best);
    show('overNew', isNew && final > 0);
    setTimeout(() => { if (state === 'over') show('scrOver', true); }, 700);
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

  function update(dt) {
    if (state === 'title' || state === 'how' || state === 'level') {
      scrollWorld(150 * dt);
      updatePlayerAnim(dt, 150);
      updateColors(dt);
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
      if (countdown <= 0) {
        Sound.count(true);
        state = 'play';
        if (playTime === 0) {
          toast(gyroLive() ? '陀螺儀已啟用：左右傾斜移動，往前傾加速' : '手指左右拖曳移動，按著往上滑加速', 3200);
        }
      }
      return;
    }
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
    nextSpawn -= dy;
    if (nextSpawn <= 0) {
      spawnRow();
      nextSpawn += Math.max(150, 235 - (a - START_AGE) * 1.1) / level.density;
    }
    nextSweep -= dt;
    if (nextSweep <= 0) {
      spawnSweep();
      nextSweep = rand(8, 13) / level.density;
    }

    // 物件移動與碰撞
    if (player.invuln > 0) player.invuln -= dt;
    for (const o of objects) {
      o.y += dy;
      o.t += dt;
      if (o.kind === 'sweep') { o.dtLast = dt; updateSweep(o, mult); continue; }
      if (o.vx) {
        o.x += o.vx * dt;
        if (o.x < ROAD_L + o.r) { o.x = ROAD_L + o.r; o.vx = -o.vx; }
        if (o.x > ROAD_R - o.r) { o.x = ROAD_R - o.r; o.vx = -o.vx; }
      }
      if (o.dead) continue;
      const dx = o.x - player.x;
      const dyy = o.y - (player.y - 4);
      const d2 = dx * dx + dyy * dyy;
      if (o.kind === 'item') {
        const rr = o.r + player.r + 6;
        if (d2 < rr * rr) {
          o.dead = true;
          meters[o.meter] = Math.min(100, meters[o.meter] + 22);
          score += level.itemVal * mult;
          pickups++;
          Sound.pick(o.type);
          burst(o.x, o.y, METERS[o.meter].color, 10);
          floaters.push({ text: '+' + METERS[o.meter].name, x: o.x, y: o.y - 10, t: 0, color: METERS[o.meter].color });
        }
      } else if (player.invuln <= 0) {
        const rr = o.r + player.r - 6;
        if (d2 < rr * rr) {
          o.dead = true;
          meters[o.meter] = Math.max(0, meters[o.meter] - 26);
          player.invuln = 1.0;
          shake = 0.3;
          flash = 0.25;
          Sound.hit();
          if (navigator.vibrate) { try { navigator.vibrate(80); } catch (e) { /* 忽略 */ } }
          burst(o.x, o.y, '#555', 12);
          floaters.push({ text: METERS[o.meter].obsName + ' -' + METERS[o.meter].name, x: o.x, y: o.y - 10, t: 0, color: '#e23d3d' });
          if (level.hitLoss > 0 && score > 0) {
            const loss = Math.min(score, level.hitLoss);
            score -= loss;
            floaters.push({ text: '財富 -' + Math.ceil(loss), x: o.x, y: o.y + 14, t: 0, color: '#e23d3d' });
          }
        }
      }
    }
    objects = objects.filter((o) => !o.dead && o.y < H + 60 &&
      !(o.kind === 'sweep' && (o.dir > 0 ? o.x - o.w / 2 > W + 20 : o.x + o.w / 2 < -20)));

    // 特效
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt + dy * 0.3; p.t += dt; }
    particles = particles.filter((p) => p.t < p.life);
    for (const f of floaters) { f.t += dt; f.y -= 50 * dt; }
    floaters = floaters.filter((f) => f.t < 1.1);
    if (banner) { banner.t += dt; if (banner.t > 2.2) banner = null; }
    if (shake > 0) shake -= dt;
    if (flash > 0) flash -= dt;

    // 加速時的煙塵
    if (boosting && Math.random() < 0.6) {
      particles.push({ x: player.x + rand(-10, 10), y: player.y + 18, vx: rand(-30, 30), vy: rand(20, 60), t: 0, life: 0.4, color: 'rgba(255,255,255,0.7)', r: rand(3, 6) });
    }

    // 結束判定
    for (const k of METER_KEYS) if (meters[k] <= 0) { endGame(k); return; }
    if (a >= END_AGE) endGame('win');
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

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(60, 180);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: rand(0.35, 0.6), color, r: rand(2, 4.5) });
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

  const Draw = {
    sweep(c, x, y, r) {
      drawSweepBody(c, x, y, r * 2.8, r * 0.95, 0);
    },
    apple(c, x, y, r) {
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
    laptop(c, x, y, r) {
      c.fillStyle = '#3d4451';
      roundRect(c, x - r * 0.85, y - r * 0.75, r * 1.7, r * 1.1, r * 0.12); c.fill();
      c.fillStyle = '#7cc4ff';
      roundRect(c, x - r * 0.7, y - r * 0.62, r * 1.4, r * 0.84, r * 0.06); c.fill();
      c.fillStyle = '#ffffff';
      c.fillRect(x - r * 0.55, y - r * 0.48, r * 0.7, r * 0.1);
      c.fillRect(x - r * 0.55, y - r * 0.3, r * 1.0, r * 0.1);
      c.fillRect(x - r * 0.55, y - r * 0.12, r * 0.5, r * 0.1);
      c.fillStyle = '#8a93a3';
      roundRect(c, x - r * 1.0, y + r * 0.35, r * 2.0, r * 0.32, r * 0.12); c.fill();
    },
    heart(c, x, y, r) {
      c.fillStyle = '#ff5fa2';
      c.beginPath();
      c.moveTo(x, y + r * 0.8);
      c.bezierCurveTo(x - r * 1.3, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.4);
      c.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.3, y - r * 0.1, x, y + r * 0.8);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath(); c.ellipse(x - r * 0.42, y - r * 0.35, r * 0.14, r * 0.22, -0.6, 0, Math.PI * 2); c.fill();
    },
    moon(c, x, y, r) {
      c.fillStyle = '#2b2f5a';
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffd95a';
      c.beginPath(); c.arc(x - r * 0.1, y + r * 0.05, r * 0.62, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#2b2f5a';
      c.beginPath(); c.arc(x + r * 0.18, y - r * 0.12, r * 0.52, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffffff';
      c.font = 'bold ' + (r * 0.55) + 'px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('z', x + r * 0.42, y + r * 0.35);
      c.font = 'bold ' + (r * 0.4) + 'px sans-serif';
      c.fillText('z', x + r * 0.62, y + r * 0.05);
    },
    snail(c, x, y, r) {
      c.fillStyle = '#b5d98a';
      roundRect(c, x - r * 0.95, y + r * 0.2, r * 1.9, r * 0.5, r * 0.25); c.fill();
      c.strokeStyle = '#b5d98a'; c.lineWidth = r * 0.12; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + r * 0.7, y + r * 0.3); c.lineTo(x + r * 0.85, y - r * 0.2); c.stroke();
      c.beginPath(); c.moveTo(x + r * 0.55, y + r * 0.3); c.lineTo(x + r * 0.55, y - r * 0.25); c.stroke();
      c.fillStyle = '#8d5a34';
      c.beginPath(); c.arc(x - r * 0.15, y - r * 0.05, r * 0.68, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#d9a066'; c.lineWidth = r * 0.12;
      c.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = i * 0.42;
        const rr = r * 0.52 * (1 - i / 30);
        const px = x - r * 0.15 + Math.cos(a) * rr;
        const py = y - r * 0.05 + Math.sin(a) * rr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke();
    },
    cloud(c, x, y, r) {
      c.fillStyle = '#6b7280';
      c.beginPath();
      c.arc(x - r * 0.5, y, r * 0.5, 0, Math.PI * 2);
      c.arc(x + r * 0.5, y, r * 0.5, 0, Math.PI * 2);
      c.arc(x, y - r * 0.3, r * 0.6, 0, Math.PI * 2);
      c.arc(x, y + r * 0.15, r * 0.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.moveTo(x + r * 0.05, y + r * 0.05);
      c.lineTo(x - r * 0.3, y + r * 0.6);
      c.lineTo(x - r * 0.02, y + r * 0.55);
      c.lineTo(x - r * 0.15, y + r * 1.0);
      c.lineTo(x + r * 0.3, y + r * 0.35);
      c.lineTo(x + r * 0.02, y + r * 0.4);
      c.closePath();
      c.fill();
    }
  };

  function drawSweepBody(c, cx, cy, w, h, t) {
    // 黃黑相間的推車隊伍，中間掛著「臨時加班」牌子
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.18)';
    roundRect(c, cx - w / 2 + 4, cy - h / 2 + 6, w, h, 8); c.fill();
    roundRect(c, cx - w / 2, cy - h / 2, w, h, 8);
    c.fillStyle = '#ffcc2e';
    c.fill();
    c.clip();
    c.fillStyle = '#2b2d42';
    for (let sx = -w; sx < w; sx += 22) {
      c.beginPath();
      c.moveTo(cx + sx, cy + h / 2);
      c.lineTo(cx + sx + 11, cy + h / 2);
      c.lineTo(cx + sx + 11 + h, cy - h / 2);
      c.lineTo(cx + sx + h, cy - h / 2);
      c.closePath();
      c.fill();
    }
    c.restore();
    // 輪子
    c.fillStyle = '#2b2d42';
    const step = w / 4;
    for (let i = 0; i < 4; i++) {
      const wx = cx - w / 2 + step * (i + 0.5);
      c.beginPath(); c.arc(wx, cy - h / 2 - 1, 3.5, 0, Math.PI * 2); c.arc(wx, cy + h / 2 + 1, 3.5, 0, Math.PI * 2); c.fill();
    }
    // 牌子
    const lw = Math.min(w * 0.6, 86);
    c.fillStyle = '#e23d3d';
    roundRect(c, cx - lw / 2, cy - h * 0.36, lw, h * 0.72, 6); c.fill();
    c.fillStyle = '#ffffff';
    c.font = '900 ' + Math.round(h * 0.45) + 'px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('臨時加班', cx, cy + 1);
  }

  function drawSweep(o) {
    const left = o.x - o.w / 2;
    const right = o.x + o.w / 2;
    const offscreen = right < 0 || left > W;
    const blink = Math.floor(o.t * 8) % 2 === 0;
    if (state !== 'over' && !o.passed && !o.hit && (right < ROAD_L || left > ROAD_R)) {
      // 還沒衝進跑道：整排畫紅色虛線警告
      ctx.save();
      ctx.globalAlpha = blink ? 0.75 : 0.35;
      ctx.strokeStyle = '#e23d3d';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.moveTo(ROAD_L, o.y); ctx.lineTo(ROAD_R, o.y); ctx.stroke();
      ctx.restore();
    }
    if (offscreen) return;
    // 速度線
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const tail = o.dir > 0 ? left : right;
    for (let i = -1; i <= 1; i++) {
      const len = 18 + (Math.floor(o.t * 20 + i) % 3) * 6;
      ctx.beginPath();
      ctx.moveTo(tail - o.dir * 6, o.y + i * 9);
      ctx.lineTo(tail - o.dir * (6 + len), o.y + i * 9);
      ctx.stroke();
    }
    drawSweepBody(ctx, o.x, o.y, o.w, o.hh, o.t);
  }

  // 臨時加班還在畫面外時的「!」警告，畫在 HUD 之上、跑道內側，避開分數面板與右上角按鈕
  function drawSweepWarnings() {
    for (const o of objects) {
      if (o.kind !== 'sweep' || o.passed || o.hit) continue;
      if (!(o.x + o.w / 2 < 0 || o.x - o.w / 2 > W)) continue;
      const blink = Math.floor(o.t * 8) % 2 === 0;
      const ey = Math.max(o.y, 150);
      const ex = o.dir > 0 ? ROAD_L + 24 : ROAD_R - 24;
      ctx.fillStyle = blink ? '#e23d3d' : '#ff7a3d';
      ctx.beginPath(); ctx.arc(ex, ey, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 24px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', ex, ey + 1);
      const lx = o.dir > 0 ? ex + 26 : ex - 26;
      ctx.textAlign = o.dir > 0 ? 'left' : 'right';
      ctx.font = '900 15px sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText('臨時加班衝過來！', lx, ey);
      ctx.fillStyle = '#e23d3d';
      ctx.fillText('臨時加班衝過來！', lx, ey);
    }
  }

  function drawObject(o) {
    if (o.kind === 'sweep') { drawSweep(o); return; }
    const bob = Math.sin(o.t * 4) * 2.5;
    const color = METERS[o.meter].color;
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(o.x, o.y + o.r + 4, o.r * 0.8, 5, 0, 0, Math.PI * 2); ctx.fill();
    if (o.kind === 'item') {
      ctx.fillStyle = color + '40';
      ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 6 + Math.sin(o.t * 6) * 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      Draw[o.type](ctx, o.x, o.y + bob, o.r * 0.85);
    } else {
      Draw[o.type](ctx, o.x, o.y + bob, o.r * 1.05);
      // 名稱標籤
      const label = METERS[o.meter].obsName;
      ctx.font = 'bold 12px sans-serif';
      const tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = 'rgba(226,61,61,0.9)';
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
        c.fillStyle = 'rgba(0,0,0,0.15)';
        c.beginPath(); c.ellipse(x + 4, y + 6, 18 * s, 14 * s, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#3f9a4a';
        c.beginPath(); c.arc(x, y, 17 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#56b862';
        c.beginPath(); c.arc(x - 4 * s, y - 4 * s, 11 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#7fd38a';
        c.beginPath(); c.arc(x - 6 * s, y - 7 * s, 4 * s, 0, Math.PI * 2); c.fill();
        break;
      case 'bush':
        c.fillStyle = '#4aa956';
        c.beginPath();
        c.arc(x - 7 * s, y, 8 * s, 0, Math.PI * 2);
        c.arc(x + 7 * s, y, 8 * s, 0, Math.PI * 2);
        c.arc(x, y - 5 * s, 9 * s, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#f7d046';
        c.beginPath(); c.arc(x - 3, y - 4, 2, 0, Math.PI * 2); c.arc(x + 6, y + 1, 2, 0, Math.PI * 2); c.fill();
        break;
      case 'bench':
        c.fillStyle = '#9b6a3e';
        roundRect(c, x - 6 * s, y - 18 * s, 12 * s, 36 * s, 3); c.fill();
        c.fillStyle = '#c38b55';
        for (let i = -2; i <= 2; i++) c.fillRect(x - 6 * s, y + i * 7 * s - 1, 12 * s, 2.5);
        break;
      case 'plant':
        c.fillStyle = '#c96f3b';
        c.beginPath(); c.arc(x, y, 10 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#3f9a4a';
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3 + d.seed * 3;
          c.beginPath(); c.ellipse(x + Math.cos(a) * 8 * s, y + Math.sin(a) * 8 * s, 7 * s, 3.5 * s, a, 0, Math.PI * 2); c.fill();
        }
        break;
      case 'desk':
        c.fillStyle = '#d8b98c';
        roundRect(c, x - 16 * s, y - 22 * s, 32 * s, 44 * s, 4); c.fill();
        c.fillStyle = '#2f3542';
        c.fillRect(x - 3 * s, y - 12 * s, 6 * s, 20 * s);
        c.fillStyle = '#ffffff';
        c.fillRect(x + 5 * s, y + 8 * s, 8 * s, 10 * s);
        break;
      case 'cooler':
        c.fillStyle = '#e9edf2';
        roundRect(c, x - 10 * s, y - 10 * s, 20 * s, 20 * s, 4); c.fill();
        c.fillStyle = '#6ec1ff';
        c.beginPath(); c.arc(x, y, 7 * s, 0, Math.PI * 2); c.fill();
        break;
      case 'building': {
        const w = 40;
        const h = 60 * s;
        const bx = d.left ? 4 : W - 4 - w;
        c.fillStyle = 'rgba(0,0,0,0.2)';
        c.fillRect(bx + 4, y - h / 2 + 6, w, h);
        c.fillStyle = d.seed < 0.5 ? '#8f9bb0' : '#a99c8c';
        c.fillRect(bx, y - h / 2, w, h);
        c.fillStyle = 'rgba(255,255,255,0.25)';
        c.fillRect(bx + 4, y - h / 2 + 4, w - 8, h - 8);
        c.fillStyle = '#6b7385';
        c.fillRect(bx + 8, y - 8, 10, 8);
        c.fillRect(bx + 22, y + 6, 10, 8);
        break;
      }
      case 'lamp':
        c.fillStyle = 'rgba(255,230,140,0.35)';
        c.beginPath(); c.arc(x, y, 16 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#3d4451';
        c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ffe58a';
        c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
        break;
      case 'flower': {
        const cols = ['#ff7eb6', '#ffd23f', '#ffffff', '#b28dff'];
        for (let i = 0; i < 4; i++) {
          const fx = x + Math.cos(i * 1.7 + d.seed * 6) * 10;
          const fy = y + Math.sin(i * 2.3 + d.seed * 6) * 10;
          c.fillStyle = cols[(i + ((d.seed * 4) | 0)) % 4];
          for (let p = 0; p < 5; p++) {
            const a = p * Math.PI * 2 / 5;
            c.beginPath(); c.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.4, 0, Math.PI * 2); c.fill();
          }
          c.fillStyle = '#f59e0b';
          c.beginPath(); c.arc(fx, fy, 1.8, 0, Math.PI * 2); c.fill();
        }
        break;
      }
      case 'pond':
        c.fillStyle = '#6cc4e8';
        c.beginPath(); c.ellipse(x, y, 20 * s, 26 * s, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.4)';
        c.beginPath(); c.ellipse(x - 5, y - 8, 6, 3, 0.3, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#5bb36a';
        c.beginPath(); c.arc(x + 6, y + 8, 4, 0, Math.PI * 2); c.fill();
        break;
      default:
        break;
    }
  }

  // ================= 繪圖：玩家 =================
  function drawPlayer() {
    const x = player.x;
    const y = player.y;
    if (player.invuln > 0 && Math.floor(player.invuln * 12) % 2 === 0 && state === 'play') return;
    const a = (state === 'title' || state === 'how' || state === 'level') ? 30 : age();
    // 主角造型參考插畫：棕色刺蝟頭、白 T（藍色領口與袖口、橘色斜線）、深色短褲橘色側線、紅色跑鞋
    const hair = a < 40 ? '#865227' : a < 55 ? '#8c7b6b' : '#e4e4e4';
    const hairHi = a < 40 ? '#b47a45' : a < 55 ? '#b2a393' : '#ffffff';
    const blue = '#2f6fd6';
    const orange = '#f39c34';
    const skin = '#f5c9a0';
    const sw = Math.sin(player.phase);
    const lean = clamp(player.vx / 1200, -0.35, 0.35);

    ctx.save();
    ctx.translate(x, y);

    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(0, 24, 17, 6, 0, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(lean);
    ctx.lineJoin = 'round';

    // 腿與紅色跑鞋（從背後看，左右腳交替）
    const legs = [[-9, sw], [2, -sw]];
    for (const [lx, k] of legs) {
      ctx.fillStyle = skin;
      roundRect(ctx, lx, 8 + k * 6, 7, 14, 3); ctx.fill();
      ctx.fillStyle = '#e0483e';
      roundRect(ctx, lx - 1, 18 + k * 6, 9, 8, 3); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx - 1, 23 + k * 6, 9, 2);
    }

    // 深色短褲（側邊橘線）
    ctx.fillStyle = '#2d3140';
    roundRect(ctx, -13, 1, 26, 12, 4); ctx.fill();
    ctx.fillStyle = orange;
    ctx.fillRect(-13, 3, 2, 9);
    ctx.fillRect(11, 3, 2, 9);

    // 手臂（握拳擺動）
    const arms = [[-20, -sw], [14, sw]];
    for (const [ax, k] of arms) {
      ctx.fillStyle = skin;
      roundRect(ctx, ax, -8 + k * 6, 6, 14, 3); ctx.fill();
      ctx.beginPath(); ctx.arc(ax + 3, 6 + k * 6, 3.6, 0, Math.PI * 2); ctx.fill();
    }

    // 白色 T 恤：袖口藍邊加橘線、衣身一道橘色斜線
    ctx.fillStyle = '#fbfbfb';
    roundRect(ctx, -15, -15, 30, 19, 8); ctx.fill();
    roundRect(ctx, -21, -14, 9, 9, 3); ctx.fill();
    roundRect(ctx, 12, -14, 9, 9, 3); ctx.fill();
    ctx.save();
    roundRect(ctx, -15, -15, 30, 19, 8); ctx.clip();
    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.moveTo(-15, 1); ctx.lineTo(15, -9); ctx.lineTo(15, -5.5); ctx.lineTo(-15, 4.5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#d5d8de';
    ctx.lineWidth = 1;
    roundRect(ctx, -15, -15, 30, 19, 8); ctx.stroke();
    ctx.fillStyle = blue;
    ctx.fillRect(-21, -7.5, 9, 2.6);
    ctx.fillRect(12, -7.5, 9, 2.6);
    ctx.fillStyle = orange;
    ctx.fillRect(-21, -9.3, 9, 1.4);
    ctx.fillRect(12, -9.3, 9, 1.4);
    ctx.fillStyle = blue;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.floor(a)), 0, -5);

    // 脖子、耳朵、頭
    ctx.fillStyle = skin;
    ctx.fillRect(-3.5, -19, 7, 5);
    ctx.beginPath(); ctx.arc(-10.5, -24, 3, 0, Math.PI * 2); ctx.arc(10.5, -24, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -25, 10.5, 0, Math.PI * 2); ctx.fill();
    // 藍色領口
    ctx.strokeStyle = blue;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -16, 5.5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();

    // 棕色刺蝟頭（四周翹起的髮尖）
    ctx.fillStyle = hair;
    ctx.beginPath();
    const spikes = 7;
    for (let i = 0; i <= spikes * 2; i++) {
      const t = i / (spikes * 2);
      const ang = Math.PI * (0.9 + t * 1.2);
      const rr = i % 2 === 0 ? 10.5 : 13.5 + ((i * 5) % 3) * 0.7;
      const px = Math.cos(ang) * rr;
      const py = -26 + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.beginPath(); ctx.arc(0, -26, 11, 0, Math.PI * 2); ctx.fill();
    // 後腦勺的髮尾
    ctx.beginPath();
    ctx.moveTo(-9, -21); ctx.lineTo(-6, -14); ctx.lineTo(-3, -19);
    ctx.lineTo(0, -13.5); ctx.lineTo(3, -19); ctx.lineTo(6, -14); ctx.lineTo(9, -21);
    ctx.closePath();
    ctx.fill();
    // 頭髮亮部
    ctx.strokeStyle = hairHi;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, -31); ctx.quadraticCurveTo(-1, -27, -4, -22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, -32); ctx.quadraticCurveTo(7, -28, 5, -23); ctx.stroke();

    ctx.restore();

    // 加速時的速度線
    if (boosting) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const lx = x - 18 + i * 12;
        const off = (scrollY * 0.8 + i * 23) % 30;
        ctx.beginPath(); ctx.moveTo(lx, y + 26 + off); ctx.lineTo(lx, y + 44 + off); ctx.stroke();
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
    // 路緣
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(ROAD_L, 0, 4, H);
    ctx.fillRect(ROAD_R - 4, 0, 4, H);
    // 車道虛線
    ctx.fillStyle = rgb(cc.line);
    const dash = 60;
    const doff = scrollY % dash;
    const laneW = (ROAD_R - ROAD_L) / 3;
    for (let l = 1; l < 3; l++) {
      const lx = ROAD_L + laneW * l - 2;
      for (let y = -dash + doff; y < H; y += dash) ctx.fillRect(lx, y, 4, dash * 0.5);
    }
    for (const d of decor) drawDecor(d);
  }

  function drawBar(x, y, w, key) {
    const m = METERS[key];
    const v = meters[key];
    const low = v < 25;
    ctx.fillStyle = '#2b2d42';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(m.name, x, y + 7);
    const bx = x + 34;
    const bw = w - 34;
    ctx.fillStyle = '#e4e6ee';
    roundRect(ctx, bx, y, bw, 14, 7); ctx.fill();
    if (v > 0) {
      const blink = low && Math.floor(performance.now() / 180) % 2 === 0;
      ctx.fillStyle = blink ? '#e23d3d' : m.color;
      roundRect(ctx, bx, y, Math.max(14, bw * v / 100), 14, 7); ctx.fill();
    }
  }

  function drawHUD() {
    // 面板
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundRect(ctx, 8, 8, W - 16, 78, 14); ctx.fill();
    const bw = 200;
    drawBar(18, 16, bw, 'health');
    drawBar(18, 38, bw, 'work');
    drawBar(18, 60, bw, 'joy');

    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#2b2d42';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = level.color;
    ctx.fillText(level.name + '｜財富', W - 22, 26);
    ctx.fillStyle = '#2b2d42';
    ctx.font = '900 24px sans-serif';
    ctx.fillText(String(Math.floor(score)), W - 22, 50);
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#ff7a3d';
    ctx.fillText(Math.floor(age()) + ' 歲・' + STAGES[stageIdx].name, W - 22, 74);

    // 人生平衡
    if (balanced) {
      const pulse = 1 + Math.sin(performance.now() / 150) * 0.05;
      ctx.save();
      ctx.translate(W / 2, 104);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#ffb020';
      roundRect(ctx, -70, -13, 140, 26, 13); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 14px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('人生平衡 財富×' + level.balMul, 0, 1);
      ctx.restore();
    }

    // 年齡進度條（底部）
    const p = clamp((age() - START_AGE) / (END_AGE - START_AGE), 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, 20, H - 16, W - 40, 6, 3); ctx.fill();
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 20, H - 16, Math.max(6, (W - 40) * p), 6, 3); ctx.fill();
  }

  function render() {
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.save();
    if (shake > 0) ctx.translate(rand(-5, 5) * shake * 3, rand(-5, 5) * shake * 3);
    drawScene();

    if (state !== 'title' && state !== 'how' && state !== 'level') {
      for (const o of objects) drawObject(o);
    }
    for (const p of particles) {
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (state !== 'title' && state !== 'how' && state !== 'level') drawPlayer();

    for (const f of floaters) {
      ctx.globalAlpha = clamp(1.1 - f.t, 0, 1);
      ctx.font = (f.big ? '900 22px' : 'bold 15px') + ' sans-serif';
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
      ctx.fillStyle = 'rgba(226,61,61,' + (flash * 1.2) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    if (state === 'play' || state === 'count' || state === 'paused' || state === 'over') {
      drawHUD();
      if (state !== 'over') drawSweepWarnings();
    }

    if (banner) {
      const t = banner.t;
      const alpha = t < 0.3 ? t / 0.3 : t > 1.8 ? (2.2 - t) / 0.4 : 1;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = 'rgba(43,45,66,0.8)';
      roundRect(ctx, W / 2 - 120, H * 0.32 - 36, 240, 72, 16); ctx.fill();
      ctx.fillStyle = '#ffd23f';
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
      ctx.strokeStyle = 'rgba(43,45,66,0.8)';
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
        drawSweepBody(cv.getContext('2d'), 78, 30, 148, 40, 0);
        return;
      }
      const size = 64;
      cv.width = size;
      cv.height = size;
      const c = cv.getContext('2d');
      Draw[k](c, size / 2, size / 2 + 2, 22);
    });
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  resize();
  drawIcons();
  toTitle();
  requestAnimationFrame(frame);
})();
