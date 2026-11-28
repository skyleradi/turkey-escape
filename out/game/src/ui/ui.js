// The interface, as DOM over the canvas. One stylesheet string, one element tree, and a small set
// of update functions the game calls. Keeping the UI in the DOM (not in the 3D scene) means crisp
// text at any resolution, real focus handling, and a menu that cannot be occluded by a tree.
import { ITEMS, RECIPES, USE, SCORE } from '../config.js';

const CSS = `
:root {
  --ink: #f4ece0;
  --ink-dim: #b9ab97;
  --gold: #e8b04b;
  --rust: #b4472c;
  --moss: #6f8f4a;
  --panel: rgba(18, 16, 14, 0.82);
  --panel-solid: #16130f;
  --line: rgba(232, 176, 75, 0.28);
  --shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
}
* { box-sizing: border-box; }
#ui {
  position: fixed; inset: 0; pointer-events: none;
  font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
#ui .mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.hidden { display: none !important; }

/* ---------- HUD ---------- */
#hud { position: absolute; inset: 0; opacity: 0; transition: opacity .4s ease; }
#hud.on { opacity: 1; }

#vitals { position: absolute; left: 26px; bottom: 26px; width: 232px; }
.bar { position: relative; height: 11px; border-radius: 6px; background: rgba(0,0,0,.52); overflow: hidden; margin-bottom: 7px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.bar > i { position: absolute; inset: 0; width: 50%; transform-origin: left center; transition: width .18s linear, background .3s; border-radius: 6px; }
.bar.health > i { background: linear-gradient(90deg, #8e2f1e, #d3563a); }
.bar.stamina > i { background: linear-gradient(90deg, #6a7f2e, #b9c95a); }
.bar.hunger > i { background: linear-gradient(90deg, #7a4a1e, #d99a3c); }
.bar > span { position: absolute; left: 8px; top: -1px; font-size: 8.5px; letter-spacing: .16em; text-transform: uppercase; color: rgba(255,255,255,.78); line-height: 13px; }
.bar.low > i { animation: pulse .9s infinite; }
@keyframes pulse { 0%,100% { filter: brightness(1); } 50% { filter: brightness(1.7); } }

#quest { position: absolute; right: 26px; top: 24px; width: 310px; text-align: right; }
#quest .qtitle { font-size: 15px; letter-spacing: .04em; color: var(--gold); text-shadow: 0 2px 12px rgba(0,0,0,.9); }
#quest .qhint { font-size: 12px; color: var(--ink-dim); margin-top: 3px; line-height: 1.45; text-shadow: 0 1px 8px rgba(0,0,0,.9); }
#quest .qobj { font-size: 11.5px; color: var(--ink-dim); margin-top: 6px; text-shadow: 0 1px 8px rgba(0,0,0,.9); }
#quest .qobj.done { color: var(--moss); text-decoration: line-through; opacity: .8; }

#zone { position: absolute; left: 50%; top: 26px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity .8s; }
#zone.on { opacity: 1; }
#zone .zname { font-size: 22px; letter-spacing: .22em; text-transform: uppercase; color: var(--ink); text-shadow: 0 2px 22px rgba(0,0,0,.95); }
#zone .zhint { font-size: 12px; color: var(--gold); margin-top: 5px; letter-spacing: .06em; text-shadow: 0 1px 10px rgba(0,0,0,.9); }

#detect { position: absolute; left: 50%; top: 92px; transform: translateX(-50%); width: 190px; text-align: center; opacity: 0; transition: opacity .25s; }
#detect.on { opacity: 1; }
#detect .eye { font-size: 13px; letter-spacing: .2em; text-transform: uppercase; color: var(--gold); margin-bottom: 5px; text-shadow: 0 1px 10px #000; }
#detect .track { height: 5px; border-radius: 3px; background: rgba(0,0,0,.6); overflow: hidden; }
#detect .track > i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, var(--gold), var(--rust)); transition: width .12s linear; }
#detect.chase .eye { color: #ff6a45; animation: pulse .55s infinite; }

#prompt { position: absolute; left: 50%; bottom: 118px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity .14s; }
#prompt.on { opacity: 1; }
#prompt .key { display: inline-block; min-width: 26px; padding: 3px 7px; border-radius: 5px; background: rgba(244,236,224,.92); color: #17130e; font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; vertical-align: middle; }
#prompt .what { margin-left: 9px; font-size: 14.5px; color: var(--ink); text-shadow: 0 2px 10px #000; vertical-align: middle; }

#toasts { position: absolute; left: 50%; bottom: 176px; transform: translateX(-50%); width: 420px; display: flex; flex-direction: column-reverse; align-items: center; gap: 6px; }
.toast { padding: 7px 15px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line); font-size: 12.5px; color: var(--ink); box-shadow: var(--shadow); animation: toastIn .3s ease both; backdrop-filter: blur(6px); }
.toast.fade { animation: toastOut .45s ease both; }
@keyframes toastIn { from { opacity: 0; transform: translateY(9px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes toastOut { to { opacity: 0; transform: translateY(-9px); } }

#minimap { position: absolute; right: 26px; bottom: 26px; width: 168px; height: 168px; border-radius: 50%; overflow: hidden; border: 1px solid var(--line); box-shadow: var(--shadow); background: rgba(10,9,7,.72); }
#minimap canvas { width: 100%; height: 100%; display: block; }
#minimap .ring { position: absolute; inset: 0; border-radius: 50%; box-shadow: inset 0 0 24px rgba(0,0,0,.8); pointer-events: none; }

#compass { position: absolute; left: 50%; top: 12px; transform: translateX(-50%); width: 300px; height: 20px; opacity: .82; }
#compass canvas { width: 100%; height: 100%; display: block; }

#score { position: absolute; left: 26px; top: 22px; font-size: 12px; letter-spacing: .18em; text-transform: uppercase; color: var(--ink-dim); text-shadow: 0 1px 8px #000; }
#score b { color: var(--gold); font-size: 19px; letter-spacing: .04em; display: block; margin-top: 2px; }

/* ---------- Panels ---------- */
.panel { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: auto; background: radial-gradient(ellipse at 50% 40%, rgba(10,9,7,.55), rgba(6,5,4,.9)); backdrop-filter: blur(3px); }
.card { width: min(880px, 92vw); max-height: 86vh; overflow: auto; background: var(--panel-solid); border: 1px solid var(--line); border-radius: 14px; box-shadow: var(--shadow); padding: 26px 30px; }
.card h2 { margin: 0 0 4px; font-size: 25px; letter-spacing: .06em; color: var(--gold); font-weight: 500; }
.card .sub { color: var(--ink-dim); font-size: 12.5px; margin-bottom: 18px; letter-spacing: .04em; }
.card .close { position: absolute; right: 24px; top: 20px; font-size: 12px; color: var(--ink-dim); }

.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; }
.slot { background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.075); border-radius: 9px; padding: 10px 11px; }
.slot .ic { font-size: 20px; }
.slot .nm { font-size: 12.5px; margin-top: 4px; color: var(--ink); }
.slot .ct { font-size: 11px; color: var(--gold); }
.slot .ds { font-size: 10.5px; color: var(--ink-dim); line-height: 1.4; margin-top: 4px; }
.slot.empty { opacity: .34; }

.recipe { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 9px; border: 1px solid rgba(255,255,255,.07); background: rgba(255,255,255,.03); margin-bottom: 8px; }
.recipe.can { border-color: rgba(232,176,75,.45); background: rgba(232,176,75,.07); }
.recipe .ic { font-size: 21px; width: 30px; text-align: center; }
.recipe .body { flex: 1; }
.recipe .nm { font-size: 13.5px; }
.recipe .cost { font-size: 11px; color: var(--ink-dim); margin-top: 2px; }
.recipe .cost b { color: var(--gold); font-weight: 600; }
.recipe .cost s { color: #8a5a4a; }
.recipe .hint { font-size: 10.5px; color: var(--ink-dim); margin-top: 3px; font-style: italic; }
.recipe button, .btn { pointer-events: auto; cursor: pointer; font-family: inherit; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; padding: 8px 15px; border-radius: 7px; border: 1px solid var(--line); background: rgba(232,176,75,.12); color: var(--gold); transition: background .16s, transform .1s; }
.recipe button:hover:not(:disabled), .btn:hover { background: rgba(232,176,75,.26); }
.recipe button:active, .btn:active { transform: translateY(1px); }
.recipe button:disabled { opacity: .34; cursor: not-allowed; }
.recipe button.primary, .btn.primary { background: var(--gold); color: #17130e; border-color: var(--gold); font-weight: 700; }
.recipe button.primary:hover, .btn.primary:hover { background: #f3c46a; }

/* ---------- Title / end ---------- */
#title, #ending { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: auto; text-align: center; }
#title { background: linear-gradient(180deg, rgba(8,7,6,.32) 0%, rgba(8,7,6,.72) 62%, rgba(8,7,6,.94) 100%); }
#title .kicker { font-size: 11px; letter-spacing: .5em; text-transform: uppercase; color: var(--gold); margin-bottom: 14px; opacity: .9; }
#title h1 { margin: 0; font-size: clamp(42px, 8.4vw, 96px); line-height: .92; letter-spacing: .02em; font-weight: 500; color: #fbf4e6; text-shadow: 0 6px 44px rgba(0,0,0,.9), 0 2px 0 rgba(0,0,0,.5); }
#title h1 em { display: block; font-style: normal; color: var(--gold); font-size: .52em; letter-spacing: .3em; margin-top: 10px; }
#title .tag { margin-top: 20px; font-size: 14px; color: var(--ink-dim); letter-spacing: .06em; max-width: 560px; line-height: 1.6; }
#title .menu { margin-top: 30px; display: flex; flex-direction: column; gap: 9px; align-items: center; }
#title .menu .btn { min-width: 210px; padding: 11px 20px; font-size: 12.5px; }
#title .keys { margin-top: 26px; font-size: 11px; color: var(--ink-dim); letter-spacing: .07em; line-height: 1.9; opacity: .82; }
#title .keys kbd { font-family: ui-monospace, monospace; background: rgba(255,255,255,.1); border-radius: 4px; padding: 1px 6px; margin: 0 2px; color: var(--ink); }
#title .best { margin-top: 16px; font-size: 11.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--gold); opacity: .85; }

#ending { background: radial-gradient(ellipse at 50% 45%, rgba(12,10,8,.72), rgba(5,4,3,.96)); }
#ending .verdict { font-size: 11px; letter-spacing: .46em; text-transform: uppercase; color: var(--gold); margin-bottom: 12px; }
#ending h2 { margin: 0; font-size: clamp(34px, 6vw, 66px); font-weight: 500; letter-spacing: .03em; color: #fbf4e6; text-shadow: 0 6px 40px rgba(0,0,0,.9); }
#ending h2.lost { color: #d3563a; }
#ending .line { margin-top: 16px; font-size: 13.5px; color: var(--ink-dim); max-width: 520px; line-height: 1.7; }
#ending .stats { margin-top: 26px; display: grid; grid-template-columns: repeat(4, minmax(84px, 1fr)); gap: 14px 26px; }
#ending .stat { text-align: center; }
#ending .stat .v { font-size: 22px; color: var(--gold); }
#ending .stat .k { font-size: 9.5px; letter-spacing: .18em; text-transform: uppercase; color: var(--ink-dim); margin-top: 3px; }
#ending .menu { margin-top: 30px; display: flex; gap: 10px; }

/* ---------- Settings ---------- */
.row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,.055); font-size: 13px; }
.row label { color: var(--ink); }
.row .val { color: var(--gold); font-size: 12px; min-width: 44px; text-align: right; font-family: ui-monospace, monospace; }
.row input[type=range] { width: 190px; accent-color: #e8b04b; pointer-events: auto; }
.row .seg { display: flex; gap: 4px; }
.row .seg button { pointer-events: auto; cursor: pointer; font-family: inherit; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; padding: 5px 10px; border-radius: 5px; border: 1px solid rgba(255,255,255,.12); background: transparent; color: var(--ink-dim); }
.row .seg button.on { background: rgba(232,176,75,.2); border-color: var(--line); color: var(--gold); }

/* ---------- Loading ---------- */
#loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #0b0a08; pointer-events: auto; transition: opacity .5s; }
#loading .lt { font-size: 11px; letter-spacing: .42em; text-transform: uppercase; color: var(--gold); }
#loading .lb { margin-top: 16px; width: 210px; height: 2px; background: rgba(255,255,255,.1); overflow: hidden; }
#loading .lb > i { display: block; height: 100%; width: 0%; background: var(--gold); transition: width .2s; }
#loading.gone { opacity: 0; pointer-events: none; }

/* ---------- Mobile ---------- */
#touch { position: absolute; inset: 0; pointer-events: none; }
#touch .stick { position: absolute; left: 22px; bottom: 22px; width: 118px; height: 118px; border-radius: 50%; border: 1px solid rgba(255,255,255,.16); background: rgba(0,0,0,.22); }
#touch .stick i { position: absolute; left: 50%; top: 50%; width: 42px; height: 42px; margin: -21px 0 0 -21px; border-radius: 50%; background: rgba(232,176,75,.34); }
#touch .btns { position: absolute; right: 22px; bottom: 22px; display: flex; flex-direction: column; gap: 9px; pointer-events: auto; }
#touch .btns button { width: 60px; height: 60px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(0,0,0,.36); color: var(--ink); font-size: 11px; letter-spacing: .06em; }
@media (max-width: 720px) {
  #vitals { width: 168px; left: 16px; bottom: 150px; }
  #quest { width: 200px; right: 14px; top: 14px; }
  #quest .qtitle { font-size: 12.5px; }
  #minimap { width: 104px; height: 104px; right: 14px; bottom: 150px; }
  #compass { width: 210px; }
  #toasts { width: 300px; }
}
`;

/** Build the whole UI tree once, and hand back the handles the game updates. */
export function createUI(root, options = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const el = document.createElement('div');
  el.id = 'ui';
  el.innerHTML = `
    <div id="hud">
      <div id="score">Score<b>0</b></div>
      <div id="compass"><canvas width="600" height="40"></canvas></div>
      <div id="zone"><div class="zname"></div><div class="zhint"></div></div>
      <div id="detect"><div class="eye">Unseen</div><div class="track"><i></i></div></div>
      <div id="quest"><div class="qtitle"></div><div class="qhint"></div><div class="qobjwrap"></div></div>
      <div id="vitals">
        <div class="bar health"><i></i><span>Health</span></div>
        <div class="bar stamina"><i></i><span>Stamina</span></div>
        <div class="bar hunger"><i></i><span>Hunger</span></div>
      </div>
      <div id="prompt"><span class="key">E</span><span class="what"></span></div>
      <div id="toasts"></div>
      <div id="minimap"><canvas width="336" height="336"></canvas><div class="ring"></div></div>
    </div>
    <div id="title">
      <div class="kicker">A Thanksgiving Escape</div>
      <h1>TURKEY ESCAPE<em>Hollow Creek</em></h1>
      <div class="tag">You are the bird. The pen latch is wired shut, the yard gate is chained, and past the wood there is a hunter who has already hung his tag on the barn door.</div>
      <div class="menu">
        <button class="btn primary" data-act="play">Begin the escape</button>
        <button class="btn" data-act="continue">Continue</button>
        <button class="btn" data-act="settings">Settings</button>
        <button class="btn" data-act="credits">Credits</button>
      </div>
      <div class="keys">
        <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp;·&nbsp; <kbd>Shift</kbd> run &nbsp;·&nbsp; <kbd>X</kbd> sneak &nbsp;·&nbsp; <kbd>Space</kbd> jump / glide<br>
        <kbd>E</kbd> interact &nbsp;·&nbsp; <kbd>I</kbd> inventory &nbsp;·&nbsp; <kbd>C</kbd> craft &nbsp;·&nbsp; <kbd>Q</kbd> throw &nbsp;·&nbsp; <kbd>M</kbd> map &nbsp;·&nbsp; <kbd>Esc</kbd> pause
      </div>
      <div class="best"></div>
    </div>
    <div id="ending" class="hidden"></div>
    <div id="panel" class="hidden"></div>
    <div id="loading"><div class="lt">Building the valley</div><div class="lb"><i></i></div></div>
  `;
  root.appendChild(el);

  const $ = (sel) => el.querySelector(sel);
  const hud = $('#hud');
  const scoreEl = $('#score b');
  const zoneEl = $('#zone');
  const zoneName = $('#zone .zname');
  const zoneHint = $('#zone .zhint');
  const detectEl = $('#detect');
  const detectEye = $('#detect .eye');
  const detectFill = $('#detect .track > i');
  const questTitle = $('#quest .qtitle');
  const questHint = $('#quest .qhint');
  const questObjs = $('#quest .qobjwrap');
  const promptEl = $('#prompt');
  const promptWhat = $('#prompt .what');
  const toastsEl = $('#toasts');
  const bars = {
    health: $('#vitals .bar.health'),
    stamina: $('#vitals .bar.stamina'),
    hunger: $('#vitals .bar.hunger'),
  };
  const titleEl = $('#title');
  const endingEl = $('#ending');
  const panelEl = $('#panel');
  const loadingEl = $('#loading');
  const loadingBar = $('#loading .lb > i');
  const bestEl = $('#title .best');
  const minimapCanvas = $('#minimap canvas');
  const compassCanvas = $('#compass canvas');

  let zoneTimer = 0;
  let toastId = 0;

  function showHud(on) {
    hud.classList.toggle('on', on);
  }

  function showTitle(on) {
    titleEl.classList.toggle('hidden', !on);
  }

  function setBest(score) {
    bestEl.textContent = score > 0 ? `Best escape · ${score.toLocaleString()}` : '';
  }

  function setScore(score) {
    scoreEl.textContent = Math.round(score).toLocaleString();
  }

  function setVitals(v) {
    const set = (key, value, max) => {
      const bar = bars[key];
      const fill = bar.querySelector('i');
      const pct = Math.max(0, Math.min(100, (value / max) * 100));
      fill.style.width = `${pct}%`;
      bar.classList.toggle('low', pct < 26);
    };
    set('health', v.health, v.maxHealth);
    set('stamina', v.stamina, v.maxStamina);
    set('hunger', v.hunger, v.maxHunger);
  }

  function setQuest(snapshot) {
    const q = snapshot.quests.find((item) => !item.complete) ?? null;
    if (!q) {
      questTitle.textContent = 'The road is yours';
      questHint.textContent = 'You are out. Nothing left to prove.';
      questObjs.innerHTML = '';
      return;
    }
    questTitle.textContent = q.title;
    questHint.textContent = q.hint;
    questObjs.innerHTML = q.objectives
      .map((o) => `<div class="qobj ${o.done ? 'done' : ''}">${o.done ? '✓' : '·'} ${o.text}</div>`)
      .join('');
  }

  function setZone(zone) {
    zoneName.textContent = zone.name;
    zoneHint.textContent = zone.hint;
    zoneEl.classList.add('on');
    zoneTimer = 4.2;
  }

  function setDetection(level, chasing) {
    if (level <= 0.02) {
      detectEl.classList.remove('on', 'chase');
      return;
    }
    detectEl.classList.add('on');
    detectEl.classList.toggle('chase', chasing);
    detectFill.style.width = `${Math.min(100, level * 100)}%`;
    detectEye.textContent = chasing ? 'Spotted — run' : (level > 0.55 ? 'Watched' : 'Suspicious');
  }

  function setPrompt(text) {
    if (!text) {
      promptEl.classList.remove('on');
      return;
    }
    promptWhat.textContent = text;
    promptEl.classList.add('on');
  }

  function toast(text, kind = '') {
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    node.textContent = text;
    node.dataset.id = String(toastId += 1);
    toastsEl.appendChild(node);
    while (toastsEl.children.length > 4) toastsEl.removeChild(toastsEl.firstChild);
    setTimeout(() => {
      node.classList.add('fade');
      setTimeout(() => node.remove(), 460);
    }, 2600);
  }

  function setLoading(progress) {
    loadingBar.style.width = `${Math.round(progress * 100)}%`;
    if (progress >= 1) {
      setTimeout(() => loadingEl.classList.add('gone'), 240);
    }
  }

  function drawMinimap(state) {
    const ctx = minimapCanvas.getContext('2d');
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = w / 190; // 190 m across the dial
    ctx.clearRect(0, 0, w, h);

    // Ground tint by zone band.
    ctx.fillStyle = 'rgba(30,34,22,.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, w / 2, 0, Math.PI * 2);
    ctx.fill();

    const px = state.playerX;
    const pz = state.playerZ;
    const toDial = (x, z) => ({ x: cx + (x - px) * scale, y: cy + (z - pz) * scale });

    // The valley's spine as a path.
    ctx.strokeStyle = 'rgba(232,176,75,.16)';
    ctx.lineWidth = 26 * scale;
    ctx.beginPath();
    const top = toDial(0, 74);
    const bottom = toDial(0, -166);
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.stroke();

    // Landmarks the player has discovered.
    for (const mark of state.marks) {
      if (!mark.discovered) continue;
      const p = toDial(mark.x, mark.z);
      if (Math.hypot(p.x - cx, p.y - cy) > w / 2 - 6) continue;
      ctx.fillStyle = mark.color ?? 'rgba(232,176,75,.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, mark.radius ?? 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemies: only the ones close enough to matter, and only when alert.
    for (const e of state.enemies) {
      const p = toDial(e.x, e.z);
      if (Math.hypot(p.x - cx, p.y - cy) > w / 2 - 6) continue;
      ctx.fillStyle = e.alert ? 'rgba(211,86,58,.95)' : 'rgba(211,86,58,.4)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, e.alert ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // The player: a wedge pointing where the bird looks.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.playerYaw + Math.PI);
    ctx.fillStyle = '#f4ece0';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // North marker.
    ctx.fillStyle = 'rgba(232,176,75,.9)';
    ctx.font = 'bold 20px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 26);
  }

  function drawCompass(yaw, marks) {
    const ctx = compassCanvas.getContext('2d');
    const w = compassCanvas.width;
    const h = compassCanvas.height;
    ctx.clearRect(0, 0, w, h);
    // A strip of headings centred on where the camera looks.
    const span = Math.PI * 1.15;
    const heading = -yaw;
    const names = [[0, 'N'], [Math.PI / 2, 'E'], [Math.PI, 'S'], [-Math.PI / 2, 'W']];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [angle, label] of names) {
      let delta = angle - heading;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > span / 2) continue;
      const x = w / 2 + (delta / (span / 2)) * (w / 2 - 20);
      const alpha = 1 - Math.abs(delta) / (span / 2);
      ctx.fillStyle = `rgba(244,236,224,${0.35 + alpha * 0.6})`;
      ctx.font = `${Math.round(15 + alpha * 7)}px ui-monospace, monospace`;
      ctx.fillText(label, x, h / 2);
    }
    // Quest marker: a small gold diamond pointing to the active objective.
    for (const mark of marks) {
      let delta = Math.atan2(mark.dx, -mark.dz) - heading;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > span / 2) continue;
      const x = w / 2 + (delta / (span / 2)) * (w / 2 - 20);
      ctx.fillStyle = 'rgba(232,176,75,.95)';
      ctx.beginPath();
      ctx.moveTo(x, h / 2 - 9);
      ctx.lineTo(x + 5, h / 2);
      ctx.lineTo(x, h / 2 + 9);
      ctx.lineTo(x - 5, h / 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  function tick(dt) {
    if (zoneTimer > 0) {
      zoneTimer -= dt;
      if (zoneTimer <= 0) zoneEl.classList.remove('on');
    }
  }

  // ---- Panels
  function openPanel(html) {
    panelEl.innerHTML = `<div class="panel"><div class="card">${html}</div></div>`;
    panelEl.classList.remove('hidden');
    panelEl.querySelector('.panel').addEventListener('click', (event) => {
      if (event.target.classList.contains('panel')) closePanel();
    });
  }

  function closePanel() {
    panelEl.classList.add('hidden');
    panelEl.innerHTML = '';
  }

  function panelOpen() {
    return !panelEl.classList.contains('hidden');
  }

  function inventoryPanel(inventory, onUse) {
    const items = inventory.list();
    const cells = [];
    for (const item of items) {
      const usable = USE[item.id] ? `<button class="btn" data-use="${item.id}" style="margin-top:7px;padding:4px 10px;font-size:10px">Use</button>` : '';
      cells.push(`<div class="slot"><div class="ic">${item.icon}</div><div class="nm">${item.name}</div><div class="ct">×${item.count}</div><div class="ds">${item.desc}</div>${usable}</div>`);
    }
    const empty = 8 - cells.length;
    for (let i = 0; i < Math.max(0, empty); i += 1) cells.push('<div class="slot empty"><div class="ic">·</div><div class="nm">empty</div></div>');
    openPanel(`
      <h2>Satchel</h2>
      <div class="sub">${inventory.totalItems()} items carried · press <b>I</b> to close</div>
      <div class="grid">${cells.join('')}</div>
    `);
    panelEl.querySelectorAll('[data-use]').forEach((button) => {
      button.addEventListener('click', () => {
        onUse(button.dataset.use);
        inventoryPanel(inventory, onUse);
      });
    });
  }

  function craftingPanel(inventory, onCraft) {
    const rows = RECIPES.map((recipe) => {
      const can = inventory.canCraft(recipe.id);
      const cost = Object.entries(recipe.cost)
        .map(([id, n]) => {
          const have = inventory.count(id);
          return `<b class="${have >= n ? '' : 'miss'}">${ITEMS[id].icon} ${ITEMS[id].name} ${have}/${n}</b>`;
        })
        .join(' &nbsp;+&nbsp; ');
      return `<div class="recipe ${can ? 'can' : ''}">
        <div class="ic">${ITEMS[recipe.out].icon}</div>
        <div class="body">
          <div class="nm">${recipe.label}</div>
          <div class="cost">${cost}</div>
          <div class="hint">${recipe.hint}</div>
        </div>
        <button data-craft="${recipe.id}" ${can ? '' : 'disabled'}>Craft</button>
      </div>`;
    }).join('');
    openPanel(`
      <h2>Workbench</h2>
      <div class="sub">What the valley gives, and what it buys · press <b>C</b> to close</div>
      ${rows}
    `);
    panelEl.querySelectorAll('[data-craft]').forEach((button) => {
      button.addEventListener('click', () => {
        if (onCraft(button.dataset.craft)) craftingPanel(inventory, onCraft);
      });
    });
  }

  function mapPanel(state) {
    const rows = state.zones.map((zone) => {
      const here = zone.current ? ' ← you are here' : '';
      const seen = zone.discovered ? '' : ' (unvisited)';
      return `<div class="row"><label>${zone.name}${seen}</label><span class="val">${zone.current ? '●' : (zone.discovered ? '✓' : '·')}${here}</span></div>`;
    }).join('');
    openPanel(`
      <h2>The Valley</h2>
      <div class="sub">Hollow Creek Farm to Route 9 · press <b>M</b> to close</div>
      ${rows}
      <div class="row" style="margin-top:16px;border:0"><label>Distance walked</label><span class="val">${Math.round(state.distance)} m</span></div>
      <div class="row" style="border:0"><label>Quests complete</label><span class="val">${state.questsDone}/${state.questsTotal}</span></div>
      <div class="row" style="border:0"><label>Items collected</label><span class="val">${state.items}</span></div>
    `);
  }

  function settingsPanel(settings, onChange) {
    const quality = ['low', 'medium', 'high'];
    openPanel(`
      <h2>Settings</h2>
      <div class="sub">press <b>Esc</b> to close</div>
      <div class="row"><label>Graphics quality</label><div class="seg" data-seg="quality">
        ${quality.map((q) => `<button data-v="${q}" class="${settings.quality === q ? 'on' : ''}">${q}</button>`).join('')}
      </div></div>
      <div class="row"><label>Mouse sensitivity</label><input type="range" min="0.3" max="2.4" step="0.05" value="${settings.sensitivity}" data-range="sensitivity"><span class="val">${settings.sensitivity.toFixed(2)}</span></div>
      <div class="row"><label>Volume</label><input type="range" min="0" max="1" step="0.02" value="${settings.volume}" data-range="volume"><span class="val">${Math.round(settings.volume * 100)}%</span></div>
      <div class="row"><label>Music</label><input type="range" min="0" max="1" step="0.02" value="${settings.music}" data-range="music"><span class="val">${Math.round(settings.music * 100)}%</span></div>
      <div class="row"><label>Invert look</label><div class="seg" data-seg="invert">
        <button data-v="no" class="${settings.invert ? '' : 'on'}">no</button>
        <button data-v="yes" class="${settings.invert ? 'on' : ''}">yes</button>
      </div></div>
      <div class="row" style="border:0"><label>Show hints</label><div class="seg" data-seg="hints">
        <button data-v="yes" class="${settings.hints ? 'on' : ''}">yes</button>
        <button data-v="no" class="${settings.hints ? '' : 'on'}">no</button>
      </div></div>
    `);
    panelEl.querySelectorAll('[data-seg]').forEach((seg) => {
      seg.querySelectorAll('button').forEach((button) => {
        button.addEventListener('click', () => {
          const key = seg.dataset.seg;
          const value = button.dataset.v;
          settings[key] = key === 'quality' ? value : (value === 'yes');
          onChange(settings);
          settingsPanel(settings, onChange);
        });
      });
    });
    panelEl.querySelectorAll('[data-range]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.range;
        settings[key] = Number(input.value);
        input.parentElement.querySelector('.val').textContent = key === 'sensitivity' ? settings[key].toFixed(2) : `${Math.round(settings[key] * 100)}%`;
        onChange(settings);
      });
    });
  }

  function creditsPanel() {
    openPanel(`
      <h2>Credits</h2>
      <div class="sub">press <b>Esc</b> to close</div>
      <div class="row"><label>Design, code and art</label><span class="val">built for make.fun</span></div>
      <div class="row"><label>Engine</label><span class="val">three.js (vendored)</span></div>
      <div class="row"><label>Sound</label><span class="val">synthesised at run time</span></div>
      <div class="row" style="border:0"><label>Bounty</label><span class="val">turkey-run-game-01</span></div>
      <div class="line" style="margin-top:18px;font-size:12px;color:var(--ink-dim);line-height:1.7">
        Every tree, board and feather in the valley is generated from one seed, so the same seed
        always builds the same farm. No textures, no models, no audio files: the whole game is code.
      </div>
    `);
  }

  function pausePanel() {
    openPanel(`
      <h2>Paused</h2>
      <div class="sub">the valley waits</div>
      <div class="menu" style="display:flex;flex-direction:column;gap:9px;align-items:flex-start">
        <button class="btn primary" data-pause="resume">Resume</button>
        <button class="btn" data-pause="settings">Settings</button>
        <button class="btn" data-pause="restart">Restart the escape</button>
        <button class="btn" data-pause="menu">Back to title</button>
      </div>
    `);
  }

  function showEnding(result) {
    const won = result.escaped;
    const stats = [
      ['Score', Math.round(result.score).toLocaleString()],
      ['Time', `${Math.floor(result.time / 60)}:${String(Math.floor(result.time % 60)).padStart(2, '0')}`],
      ['Quests', `${result.questsDone}/${result.questsTotal}`],
      ['Items', String(result.items)],
    ];
    endingEl.innerHTML = `
      <div class="verdict">${won ? 'You are out' : 'Caught'}</div>
      <h2 class="${won ? '' : 'lost'}">${won ? 'FREEDOM' : 'THANKSGIVING'}</h2>
      <div class="line">${won
        ? `You went ${result.routeLabel}. The road was cold and empty and nobody was following.`
        : `${result.caughtBy} got a hand on you. The pen door was open the whole time.`}</div>
      <div class="stats">${stats.map(([k, v]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('')}</div>
      <div class="menu">
        <button class="btn primary" data-end="retry">Try again</button>
        <button class="btn" data-end="menu">Title screen</button>
      </div>
    `;
    endingEl.classList.remove('hidden');
    showHud(false);
  }

  function hideEnding() {
    endingEl.classList.add('hidden');
    endingEl.innerHTML = '';
  }

  return {
    el, hud, titleEl, endingEl, panelEl, loadingEl,
    showHud, showTitle, setBest, setScore, setVitals, setQuest, setZone, setDetection,
    setPrompt, toast, setLoading, drawMinimap, drawCompass, tick,
    openPanel, closePanel, panelOpen, inventoryPanel, craftingPanel, mapPanel,
    settingsPanel, creditsPanel, pausePanel, showEnding, hideEnding,
    get minimapCanvas() { return minimapCanvas; },
  };
}
