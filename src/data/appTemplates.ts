import { AppStudioProject } from '../types';

export const STARTER_APP_PROJECTS: AppStudioProject[] = [
  {
    id: 'app-neon-dodge',
    name: 'Orbit Dodge Arcade',
    description: 'Playable 60fps Canvas survival game with touch/mouse steering & WebAudio synth.',
    updatedAt: '2026-12-25T00:00:00.000Z',
    history: [
      {
        id: 'h-init-1',
        prompt: 'Starter arcade game template',
        summary: 'Initialized playable Orbit Dodge Canvas game.',
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Orbit Dodge Arcade</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="shell">
    <header class="hud">
      <div>
        <span class="label">SCORE</span>
        <strong id="score">0</strong>
      </div>
      <div>
        <span class="label">BEST</span>
        <strong id="best">0</strong>
      </div>
      <button id="pauseBtn" type="button">Pause</button>
    </header>
    <div class="stage-wrap">
      <canvas id="game"></canvas>
      <div id="overlay" class="overlay">
        <h1>Orbit Dodge</h1>
        <p>Drag, move mouse, or use arrow keys to dodge incoming meteors and collect cyan energy cores.</p>
        <button id="startBtn" type="button">Play Now</button>
      </div>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        language: 'css',
        content: `* { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
html, body { margin: 0; height: 100%; background: #090d16; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
.shell { display: flex; flex-direction: column; height: 100%; max-width: 720px; margin: 0 auto; padding: 12px; gap: 10px; }
.hud { display: flex; align-items: center; justify-content: space-between; background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 10px 14px; }
.hud > div { display: flex; flex-direction: column; }
.label { font-size: 10px; letter-spacing: 0.08em; color: #94a3b8; font-weight: 700; }
.hud strong { font-size: 20px; font-variant-numeric: tabular-nums; }
button { background: #2563eb; color: #fff; border: 0; border-radius: 10px; padding: 9px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
button:active { transform: scale(0.97); }
.stage-wrap { position: relative; flex: 1; border-radius: 16px; overflow: hidden; border: 1px solid #1f2937; background: radial-gradient(circle at 50% 25%, #162038, #070a12); }
canvas { width: 100%; height: 100%; display: block; touch-action: none; }
.overlay { position: absolute; inset: 0; background: rgba(7, 10, 18, 0.84); display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; gap: 12px; }
.overlay.hidden { display: none; }
.overlay h1 { margin: 0; font-size: 28px; }
.overlay p { margin: 0; font-size: 13px; color: #cbd5e1; max-width: 300px; line-height: 1.5; }`,
      },
      {
        path: 'app.js',
        language: 'javascript',
        content: `const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');

let w = 400, h = 500;
let running = false, paused = false;
let score = 0, best = 0, tick = 0;
const player = { x: 200, y: 400, r: 13, vx: 0, vy: 0 };
const keys = {};
let hazards = [], orbs = [], particles = [];

function beep(freq, dur) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain); gain.connect(ac.destination);
    osc.start(); osc.stop(ac.currentTime + dur);
  } catch {}
}

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  w = canvas.width = Math.max(260, rect.width);
  h = canvas.height = Math.max(300, rect.height);
  if (!running) { player.x = w / 2; player.y = h * 0.78; }
}
window.addEventListener('resize', resize);
resize();

function resetGame() {
  score = 0; tick = 0;
  hazards = []; orbs = []; particles = [];
  player.x = w / 2; player.y = h * 0.78;
  paused = false;
  running = true;
  overlay.classList.add('hidden');
  pauseBtn.textContent = 'Pause';
  scoreEl.textContent = '0';
  console.log('Game started');
}

function spawnBurst(x, y, color) {
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * 2 * i) / 10;
    particles.push({ x, y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, life: 22, color });
  }
}

function step() {
  requestAnimationFrame(step);
  if (!running || paused) return;
  tick++;
  const speedBoost = 1 + Math.min(2.2, score / 350);

  if (keys.ArrowLeft || keys.a) player.x -= 5.2;
  if (keys.ArrowRight || keys.d) player.x += 5.2;
  if (keys.ArrowUp || keys.w) player.y -= 5.2;
  if (keys.ArrowDown || keys.s) player.y += 5.2;
  player.x = Math.max(player.r, Math.min(w - player.r, player.x));
  player.y = Math.max(player.r, Math.min(h - player.r, player.y));

  if (tick % Math.max(14, Math.floor(28 / speedBoost)) === 0) {
    hazards.push({
      x: Math.random() * (w - 30) + 15,
      y: -20,
      r: 12 + Math.random() * 14,
      vy: (2.4 + Math.random() * 2.1) * speedBoost
    });
  }
  if (tick % 65 === 0) {
    orbs.push({ x: Math.random() * (w - 40) + 20, y: -15, r: 9, vy: 2.3 * speedBoost });
  }

  ctx.clearRect(0, 0, w, h);

  // Draw player
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2; ctx.stroke();

  // Orbs
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i]; o.y += o.vy;
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
    const d = Math.hypot(o.x - player.x, o.y - player.y);
    if (d < o.r + player.r) {
      score += 25;
      scoreEl.textContent = String(score);
      spawnBurst(o.x, o.y, '#22d3ee');
      beep(660, 0.08);
      orbs.splice(i, 1);
    } else if (o.y > h + 30) orbs.splice(i, 1);
  }

  // Hazards
  for (let i = hazards.length - 1; i >= 0; i--) {
    const hz = hazards[i]; hz.y += hz.vy;
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2); ctx.fill();
    const d = Math.hypot(hz.x - player.x, hz.y - player.y);
    if (d < hz.r + player.r - 2) {
      running = false;
      best = Math.max(best, score);
      bestEl.textContent = String(best);
      beep(150, 0.25);
      overlay.querySelector('h1').textContent = 'Game Over · ' + score;
      overlay.querySelector('p').textContent = 'Best score this session: ' + best;
      startBtn.textContent = 'Play Again';
      overlay.classList.remove('hidden');
      console.log('Game over! Score:', score);
      return;
    }
    if (hz.y > h + 40) {
      hazards.splice(i, 1);
      score += 2;
      scoreEl.textContent = String(score);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.x += p.vx; p.y += p.vy; p.life--;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 3, 3);
    if (p.life <= 0) particles.splice(i, 1);
  }
}
requestAnimationFrame(step);

function movePointer(e) {
  if (!running || paused) return;
  const rect = canvas.getBoundingClientRect();
  const pt = e.touches ? e.touches[0] : e;
  player.x = Math.max(player.r, Math.min(w - player.r, pt.clientX - rect.left));
  player.y = Math.max(player.r, Math.min(h - player.r, pt.clientY - rect.top));
}
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') movePointer(e); });
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); movePointer(e); }, { passive: false });
window.addEventListener('keydown', (e) => { keys[e.key] = true; });
window.addEventListener('keyup', (e) => { keys[e.key] = false; });
startBtn.addEventListener('click', resetGame);
pauseBtn.addEventListener('click', () => {
  if (!running) return;
  paused = !paused;
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';
});`,
      },
    ],
  },
  {
    id: 'app-focus-studio',
    name: 'Focus Timer & Tasks',
    description: 'Pomodoro focus timer with task checklist and live session progress.',
    updatedAt: '2026-12-25T00:00:00.000Z',
    history: [
      {
        id: 'h-init-2',
        prompt: 'Focus timer template',
        summary: 'Initialized interactive Pomodoro & task app.',
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Focus Timer</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <div class="modes">
      <button class="active" data-min="25">Focus 25m</button>
      <button data-min="5">Break 5m</button>
      <button data-min="15">Long 15m</button>
    </div>
    <div id="clock" class="clock">25:00</div>
    <div class="actions">
      <button id="toggleBtn" class="primary">Start</button>
      <button id="resetBtn">Reset</button>
    </div>
    <form id="taskForm" class="task-form">
      <input id="taskInput" placeholder="Add a focus task..." />
      <button type="submit">Add</button>
    </form>
    <ul id="taskList" class="tasks"></ul>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        language: 'css',
        content: `* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif; padding: 16px; }
.card { width: 100%; max-width: 420px; background: #111827; border: 1px solid #1f2937; border-radius: 18px; padding: 24px; display: flex; flex-direction: column; gap: 18px; }
.modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.modes button, .actions button, .task-form button { border: 1px solid #334155; background: #1e293b; color: #e2e8f0; border-radius: 10px; padding: 9px 12px; font-weight: 600; font-size: 13px; cursor: pointer; }
.modes button.active, .actions button.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.clock { font-size: 58px; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; letter-spacing: 0.03em; }
.actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.task-form { display: flex; gap: 8px; }
.task-form input { flex: 1; background: #0f172a; border: 1px solid #334155; color: #fff; border-radius: 10px; padding: 9px 12px; font-size: 13px; }
.tasks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto; }
.tasks li { display: flex; align-items: center; justify-content: space-between; padding: 9px 12px; border-radius: 10px; background: #0f172a; border: 1px solid #1e293b; font-size: 13px; cursor: pointer; }
.tasks li.done span { text-decoration: line-through; color: #64748b; }`,
      },
      {
        path: 'app.js',
        language: 'javascript',
        content: `let totalSeconds = 25 * 60;
let baseMinutes = 25;
let timer = null;
const clock = document.getElementById('clock');
const toggleBtn = document.getElementById('toggleBtn');
const resetBtn = document.getElementById('resetBtn');
const modeBtns = document.querySelectorAll('.modes button');
const taskForm = document.getElementById('taskForm');
const taskInput = document.getElementById('taskInput');
const taskList = document.getElementById('taskList');

function renderClock() {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const s = String(totalSeconds % 60).padStart(2, '0');
  clock.textContent = m + ':' + s;
}

modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    modeBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    clearInterval(timer); timer = null;
    toggleBtn.textContent = 'Start';
    baseMinutes = Number(btn.dataset.min);
    totalSeconds = baseMinutes * 60;
    renderClock();
  });
});

toggleBtn.addEventListener('click', () => {
  if (timer) {
    clearInterval(timer); timer = null;
    toggleBtn.textContent = 'Start';
  } else {
    toggleBtn.textContent = 'Pause';
    timer = setInterval(() => {
      if (totalSeconds > 0) {
        totalSeconds--;
        renderClock();
      } else {
        clearInterval(timer); timer = null;
        toggleBtn.textContent = 'Start';
        console.log('Focus session finished!');
      }
    }, 1000);
  }
});

resetBtn.addEventListener('click', () => {
  clearInterval(timer); timer = null;
  toggleBtn.textContent = 'Start';
  totalSeconds = baseMinutes * 60;
  renderClock();
});

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const txt = taskInput.value.trim();
  if (!txt) return;
  const li = document.createElement('li');
  li.innerHTML = '<span></span><small>Tap to toggle</small>';
  li.querySelector('span').textContent = txt;
  li.addEventListener('click', () => li.classList.toggle('done'));
  taskList.prepend(li);
  taskInput.value = '';
});
renderClock();`,
      },
    ],
  },
  {
    id: 'app-expense-chart',
    name: 'Expense & Chart Tracker',
    description: 'Interactive personal ledger with live category summary & SVG breakdown.',
    updatedAt: '2026-12-25T00:00:00.000Z',
    history: [
      {
        id: 'h-init-3',
        prompt: 'Expense tracker starter',
        summary: 'Initialized interactive expense ledger and chart.',
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Expense Tracker</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="wrap">
    <header class="top">
      <div>
        <div class="kicker">TOTAL SPEND</div>
        <div id="total" class="big">฿0</div>
      </div>
      <div id="bars" class="bars"></div>
    </header>
    <form id="addForm" class="form">
      <input id="title" placeholder="Item (e.g. Coffee)" required />
      <input id="amount" type="number" min="1" placeholder="Amount" required />
      <select id="cat">
        <option value="Food">Food</option>
        <option value="Transport">Transport</option>
        <option value="Tools">Tools</option>
        <option value="Other">Other</option>
      </select>
      <button type="submit">Add</button>
    </form>
    <ul id="items" class="list"></ul>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
      },
      {
        path: 'styles.css',
        language: 'css',
        content: `* { box-sizing: border-box; }
body { margin: 0; background: #0b0f17; color: #f8fafc; font-family: system-ui, sans-serif; padding: 16px; }
.wrap { max-width: 640px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.top { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.kicker { font-size: 11px; color: #94a3b8; font-weight: 700; letter-spacing: 0.06em; }
.big { font-size: 32px; font-weight: 700; font-variant-numeric: tabular-nums; }
.bars { display: flex; flex-direction: column; gap: 6px; }
.bar-row { display: grid; grid-template-columns: 80px 1fr 64px; align-items: center; gap: 8px; font-size: 12px; }
.track { height: 8px; background: #1f2937; border-radius: 999px; overflow: hidden; }
.fill { height: 100%; background: #3b82f6; border-radius: 999px; }
.form { display: grid; grid-template-columns: 1.5fr 1fr 1fr auto; gap: 8px; }
@media (max-width: 520px) { .form { grid-template-columns: 1fr 1fr; } }
input, select { background: #111827; border: 1px solid #334155; color: #fff; border-radius: 10px; padding: 9px 10px; font-size: 13px; }
button { background: #2563eb; border: 0; color: #fff; border-radius: 10px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.list li { display: flex; justify-content: space-between; align-items: center; background: #111827; border: 1px solid #1f2937; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
.amt { font-variant-numeric: tabular-nums; font-weight: 600; }`,
      },
      {
        path: 'app.js',
        language: 'javascript',
        content: `const items = [
  { title: 'Cloud Hosting', amount: 350, cat: 'Tools' },
  { title: 'Iced Latte', amount: 85, cat: 'Food' },
  { title: 'Metro Pass', amount: 140, cat: 'Transport' }
];
const totalEl = document.getElementById('total');
const barsEl = document.getElementById('bars');
const listEl = document.getElementById('items');
const form = document.getElementById('addForm');

function render() {
  const sum = items.reduce((a, b) => a + b.amount, 0);
  totalEl.textContent = '฿' + sum.toLocaleString();
  const byCat = {};
  for (const it of items) byCat[it.cat] = (byCat[it.cat] || 0) + it.amount;
  barsEl.innerHTML = Object.entries(byCat).map(([cat, val]) => {
    const pct = sum ? Math.round((val / sum) * 100) : 0;
    return '<div class="bar-row"><span>' + cat + '</span><div class="track"><div class="fill" style="width:' + pct + '%"></div></div><span class="amt">฿' + val + '</span></div>';
  }).join('');
  listEl.innerHTML = items.map((it) => '<li><span>' + it.title + ' · ' + it.cat + '</span><span class="amt">฿' + it.amount.toLocaleString() + '</span></li>').join('');
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = document.getElementById('title').value.trim();
  const amount = Number(document.getElementById('amount').value);
  const cat = document.getElementById('cat').value;
  if (!title || amount <= 0) return;
  items.unshift({ title, amount, cat });
  form.reset();
  render();
});
render();`,
      },
    ],
  },
];
