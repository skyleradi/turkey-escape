// The interface: DOM laid over the canvas, not geometry inside the scene.
//
// Text stays crisp at any resolution, focus and hit-testing come free, and no tree can ever occlude
// a menu. This module owns one stylesheet and one element tree, and exposes a flat set of update
// calls for the game loop plus the panel builders the menus use.
import { ITEMS, RECIPES, USE } from '../config.js';

const STYLE = `
:root {
  --ink: #f4ece0;
  --dim: #b9ab97;
  --gold: #e8b04b;
  --rust: #b4472c;
  --panel: rgba(18, 16, 14, .82);
  --solid: #16130f;
  --line: rgba(232, 176, 75, .28);
}
* { box-sizing: border-box; }
.hidden { display: none !important; }

#ui {
  position: fixed; inset: 0; pointer-events: none; color: var(--ink);
  font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  -webkit-font-smoothing: antialiased; user-select: none;
}
#ui .mono, #ui kbd { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }

/* ---- HUD ---- */
#hud { position: absolute; inset: 0; opacity: 0; transition: opacity .4s ease; }
#hud.on { opacity: 1; }

#score { position: absolute; left: 26px; top: 22px; font-size: 10px; letter-spacing: .3em; text-transform: uppercase; color: var(--dim); }
#score b { display: block; margin-top: 4px; font-size: 26px; letter-spacing: .02em; color: var(--gold); font-weight: 500; }

#compass { position: absolute; left: 50%; top: 18px; transform: translateX(-50%); width: 340px; height: 40px; }
#compass canvas { width: 100%; height: 100%; }

#zone { position: absolute; left: 50%; top: 78px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity .6s; }
#zone.on { opacity: 1; }
#zone .zname { font-size: 17px; letter-spacing: .26em; text-transform: uppercase; color: var(--ink); text-shadow: 0 3px 18px rgba(0,0,0,.9); }
#zone .zhint { margin-top: 5px; font-size: 11px; letter-spacing: .1em; color: var(--dim); }

#detect { position: absolute; left: 50%; top: 44px; transform: translateX(-50%); width: 190px; opacity: 0; transition: opacity .3s; }
#detect.on { opacity: 1; }
#detect .eye { text-align: center; font-size: 9.5px; letter-spacing: .22em; text-transform: uppercase; color: var(--dim); }
#detect.chase .eye { color: #e8785a; }
#detect .track { margin-top: 5px; height: 3px; border-radius: 2px; background: rgba(0,0,0,.5); overflow: hidden; }
#detect .track > i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, #d9a833, #d3563a); transition: width .12s linear; }

#quest { position: absolute; right: 26px; top: 22px; width: 236px; text-align: right; }
#quest .qtitle { font-size: 13.5px; letter-spacing: .05em; color: var(--gold); }
#quest .qhint { margin-top: 5px; font-size: 11px; line-height: 1.55; color: var(--dim); }
#quest .qobjwrap { margin-top: 9px; }
#quest .routeline { margin-top: 10px; padding-top: 9px; border-top: 1px solid rgba(232,176,75,.22); font-size: 11.5px; line-height: 1.5; color: var(--gold); letter-spacing: .02em; }
#quest .routepips { display: flex; gap: 4px; margin-top: 7px; }
#quest .routepips .pip { width: 14px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.16); }
#quest .routepips .pip.on { background: var(--gold); }
.atlas { display: block; width: auto; height: 46vh; max-height: 420px; margin: 12px auto 6px; border: 1px solid rgba(255,255,255,.1); border-radius: 4px; }
.atlaslegend { display: flex; flex-wrap: wrap; gap: 6px 11px; justify-content: center; margin-bottom: 12px; font-size: 9px; letter-spacing: .05em; text-transform: uppercase; }
.atlaslegend .k { display: inline-flex; align-items: center; gap: 5px; color: var(--dim); }
.atlaslegend .k::before { content: ''; width: 9px; height: 2px; border-radius: 1px; background: currentColor; }
.atlaslegend .k.gold { color: var(--gold); }
.atlaslegend .k.green { color: #7d9a5a; }
.atlaslegend .k.white { color: #fff; }
.atlaslegend .k.white::before { width: 5px; height: 5px; border-radius: 50%; }
.atlaslegend .k.cage { color: #b8bec2; }
.atlaslegend .k.wall { color: #a89f8c; }
.atlaslegend .k.red { color: #e0783c; }
.atlaslegend .k.amber { color: #e08a3c; }
.atlaslegend .k.amber::before { width: 5px; height: 5px; border-radius: 50%; }
.atlaslegend .k.dot { color: #d9a833; }
.atlaslegend .k.dot::before { width: 5px; height: 5px; border-radius: 50%; }
.qobj { font-size: 10.5px; line-height: 1.75; color: var(--dim); letter-spacing: .04em; }
.qobj.done { color: #7d9a5a; text-decoration: line-through; text-decoration-color: rgba(125,154,90,.5); }

#vitals { position: absolute; left: 26px; bottom: 26px; width: 232px; }
.bar { position: relative; height: 11px; margin-bottom: 7px; border-radius: 6px; background: rgba(0,0,0,.52); overflow: hidden; box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.bar > i { position: absolute; inset: 0; width: 50%; border-radius: 6px; transition: width .18s linear, background .3s; }
.bar.health > i { background: linear-gradient(90deg, #8e2f1e, #d3563a); }
.bar.stamina > i { background: linear-gradient(90deg, #6a7f2e, #b9c95a); }
.bar.hunger > i { background: linear-gradient(90deg, #7a4a1e, #d99a3c); }
.bar > span { position: absolute; left: 8px; top: -1px; font-size: 8.5px; line-height: 13px; letter-spacing: .16em; text-transform: uppercase; color: rgba(255,255,255,.78); }
.bar.low > i { animation: throb .9s infinite; }
@keyframes throb { 50% { opacity: .45; } }

#prompt { position: absolute; left: 50%; bottom: 108px; transform: translateX(-50%); display: flex; align-items: center; gap: 9px; padding: 7px 15px; border-radius: 7px; background: rgba(10,9,7,.78); border: 1px solid var(--line); opacity: 0; transition: opacity .18s; }
#prompt.on { opacity: 1; }
#prompt .key { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 4px; background: rgba(232,176,75,.2); color: var(--gold); font-size: 10px; font-family: ui-monospace, monospace; }
#prompt .what { font-size: 12px; letter-spacing: .05em; }

#toasts { position: absolute; left: 50%; bottom: 168px; transform: translateX(-50%); width: 360px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.toast { padding: 6px 14px; border-radius: 6px; background: rgba(12,10,8,.86); border: 1px solid rgba(232,176,75,.2); font-size: 11.5px; letter-spacing: .05em; color: var(--ink); transition: opacity .45s, transform .45s; }
.toast.fade { opacity: 0; transform: translateY(-6px); }

#minimap { position: absolute; right: 26px; bottom: 26px; width: 132px; height: 132px; }
#minimap canvas { width: 100%; height: 100%; }
#minimap .ring { position: absolute; inset: 0; border-radius: 50%; border: 1px solid rgba(232,176,75,.24); box-shadow: inset 0 0 22px rgba(0,0,0,.7); }

/* ---- Title ---- */
#title { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: radial-gradient(ellipse at 50% 40%, rgba(20,16,11,.5), rgba(6,5,4,.93)); pointer-events: auto; }
#title .kicker { font-size: 10px; letter-spacing: .5em; text-transform: uppercase; color: var(--gold); }
#title h1 { margin: 14px 0 0; font-size: clamp(38px, 7.4vw, 78px); font-weight: 500; letter-spacing: .05em; line-height: .98; color: #fbf4e6; text-shadow: 0 8px 46px rgba(0,0,0,.92); }
#title h1 em { display: block; margin-top: 8px; font-size: clamp(13px, 1.7vw, 19px); font-style: normal; letter-spacing: .42em; text-transform: uppercase; color: var(--gold); }
#title .tag { margin-top: 20px; max-width: 520px; font-size: 12.5px; line-height: 1.8; color: var(--dim); }
#title .menu { margin-top: 28px; display: flex; flex-direction: column; align-items: center; gap: 9px; }
#title .keys { margin-top: 24px; font-size: 11px; line-height: 1.95; letter-spacing: .06em; color: var(--dim); opacity: .82; }
#title .keys kbd { padding: 1px 6px; margin: 0 2px; border-radius: 4px; background: rgba(255,255,255,.1); color: var(--ink); }
#title .best { margin-top: 15px; font-size: 11.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--gold); opacity: .85; }

.btn { pointer-events: auto; cursor: pointer; font-family: inherit; font-size: 12px; letter-spacing: .12em; text-transform: uppercase; padding: 9px 18px; border-radius: 6px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.03); color: var(--ink); transition: background .16s, border-color .16s; }
.btn:hover { background: rgba(232,176,75,.14); border-color: var(--line); }
.btn.primary { background: rgba(232,176,75,.18); border-color: var(--line); color: var(--gold); }
#title .menu .btn { min-width: 210px; padding: 11px 20px; font-size: 12.5px; }

/* ---- Ending ---- */
#ending { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: radial-gradient(ellipse at 50% 45%, rgba(12,10,8,.72), rgba(5,4,3,.96)); pointer-events: auto; }
#ending .verdict { font-size: 11px; letter-spacing: .46em; text-transform: uppercase; color: var(--gold); margin-bottom: 12px; }
#ending h2 { margin: 0; font-size: clamp(34px, 6vw, 66px); font-weight: 500; letter-spacing: .03em; color: #fbf4e6; text-shadow: 0 6px 40px rgba(0,0,0,.9); }
#ending h2.lost { color: #d3563a; }
#ending .line { margin-top: 16px; max-width: 520px; font-size: 13.5px; line-height: 1.7; color: var(--dim); }
#ending .stats { margin-top: 26px; display: grid; grid-template-columns: repeat(4, minmax(84px, 1fr)); gap: 14px 26px; }
#ending .stat { text-align: center; }
#ending .stat .v { font-size: 22px; color: var(--gold); }
#ending .stat .k { margin-top: 3px; font-size: 9.5px; letter-spacing: .18em; text-transform: uppercase; color: var(--dim); }
#ending .menu { margin-top: 30px; display: flex; gap: 10px; }

/* ---- Panels ---- */
#panel { position: absolute; inset: 0; pointer-events: auto; }
#panel .panel { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 30px; background: rgba(5,4,3,.72); }
#panel .card { width: min(680px, 100%); max-height: 82vh; overflow-y: auto; padding: 28px 30px; border-radius: 12px; background: var(--solid); border: 1px solid var(--line); box-shadow: 0 18px 48px rgba(0,0,0,.55); }
#panel h2 { margin: 0; font-size: 21px; font-weight: 500; letter-spacing: .08em; text-transform: uppercase; color: var(--gold); }
#panel .sub { margin-top: 6px; font-size: 11.5px; letter-spacing: .05em; color: var(--dim); }
#panel .sub b { color: var(--ink); }
#panel .line { font-size: 12px; line-height: 1.7; color: var(--dim); }

.row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,.055); font-size: 13px; }
.row .val { min-width: 44px; text-align: right; font-size: 12px; color: var(--gold); font-family: ui-monospace, monospace; }
.row input[type=range] { width: 190px; accent-color: #e8b04b; pointer-events: auto; }
.row .seg { display: flex; gap: 4px; }
.row .seg button { pointer-events: auto; cursor: pointer; font-family: inherit; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; padding: 5px 10px; border-radius: 5px; border: 1px solid rgba(255,255,255,.12); background: transparent; color: var(--dim); }
.row .seg button.on { background: rgba(232,176,75,.2); border-color: var(--line); color: var(--gold); }

.grid { margin-top: 18px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.slot { padding: 11px 10px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.07); text-align: center; }
.slot.empty { opacity: .3; }
.slot .ic { font-size: 21px; }
.slot .nm { margin-top: 5px; font-size: 10.5px; letter-spacing: .04em; }
.slot .ct { font-size: 10px; color: var(--gold); font-family: ui-monospace, monospace; }
.slot .ds { margin-top: 5px; font-size: 9.5px; line-height: 1.5; color: var(--dim); }

.recipe { display: flex; align-items: center; gap: 13px; padding: 11px 0; border-bottom: 1px solid rgba(255,255,255,.055); }
.recipe .ic { font-size: 20px; }
.recipe .body { flex: 1; }
.recipe .nm { font-size: 12.5px; }
.recipe .cost { margin-top: 3px; font-size: 10.5px; color: var(--dim); }
.recipe .cost .miss { color: #c9603f; }
.recipe .hint { margin-top: 3px; font-size: 10px; color: var(--dim); opacity: .8; }
.recipe button { pointer-events: auto; cursor: pointer; font-family: inherit; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; padding: 6px 12px; border-radius: 5px; border: 1px solid rgba(255,255,255,.14); background: transparent; color: var(--dim); }
.recipe.can button { border-color: var(--line); background: rgba(232,176,75,.16); color: var(--gold); }
.recipe button:disabled { opacity: .35; cursor: default; }

/* ---- Loading ---- */
#loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #0b0a08; pointer-events: auto; transition: opacity .5s; }
#loading .lt { font-size: 11px; letter-spacing: .42em; text-transform: uppercase; color: var(--gold); }
#loading .lb { margin-top: 16px; width: 210px; height: 2px; background: rgba(255,255,255,.1); overflow: hidden; }
#loading .lb > i { display: block; height: 100%; width: 0%; background: var(--gold); transition: width .2s; }
#loading.gone { opacity: 0; pointer-events: none; }

@media (max-width: 720px) {
  #vitals { width: 168px; left: 16px; bottom: 150px; }
  #quest { width: 200px; right: 14px; top: 14px; }
  #minimap { width: 104px; height: 104px; right: 14px; bottom: 150px; }
  #compass { width: 210px; }
  #toasts { width: 300px; }
  .grid { grid-template-columns: repeat(3, 1fr); }
}
`;

/** A small element builder: tag, attributes, children. Keeps the tree readable in source. */
function make(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** The whole UI tree, built once. Returns the handles the game updates. */
export function createUI(root) {
  document.head.appendChild(make('style', { text: STYLE }));

  const scoreValue = make('b', { text: '0' });
  const zoneName = make('div', { class: 'zname' });
  const zoneHint = make('div', { class: 'zhint' });
  const detectEye = make('div', { class: 'eye', text: 'Unseen' });
  const detectFill = make('i');
  const questTitle = make('div', { class: 'qtitle' });
  const questHint = make('div', { class: 'qhint' });
  const questObjs = make('div', { class: 'qobjwrap' });
  // The route line: one sentence naming the next gate, what it wants and how far it is, plus a row
  // of pips showing how many of the run's gates are behind you.
  const routeLine = make('div', { class: 'routeline' });
  const routePips = make('div', { class: 'routepips' });
  const promptWhat = make('span', { class: 'what' });
  const toastsEl = make('div', { id: 'toasts' });
  const bestEl = make('div', { class: 'best' });

  const minimapCanvas = make('canvas', { width: '336', height: '336' });
  const compassCanvas = make('canvas', { width: '600', height: '40' });

  // The vitals bars, built from one template so their markup cannot drift apart.
  const bars = {};
  const vitalsBars = ['health', 'stamina', 'hunger'].map((key) => {
    const fill = make('i');
    const bar = make('div', { class: `bar ${key}` }, [fill, make('span', { text: key })]);
    bars[key] = { bar, fill };
    return bar;
  });

  const hud = make('div', { id: 'hud' }, [
    make('div', { id: 'score' }, ['Score', scoreValue]),
    make('div', { id: 'compass' }, [compassCanvas]),
    make('div', { id: 'zone' }, [zoneName, zoneHint]),
    make('div', { id: 'detect' }, [detectEye, make('div', { class: 'track' }, [detectFill])]),
    make('div', { id: 'quest' }, [questTitle, questHint, questObjs, routeLine, routePips]),
    make('div', { id: 'vitals' }, vitalsBars),
    make('div', { id: 'prompt' }, [make('span', { class: 'key', text: 'E' }), promptWhat]),
    toastsEl,
    make('div', { id: 'minimap' }, [minimapCanvas, make('div', { class: 'ring' })]),
  ]);

  const menuButton = (act, label, primary) => make('button', {
    class: primary ? 'btn primary' : 'btn',
    'data-act': act,
    text: label,
  });

  const titleEl = make('div', { id: 'title' }, [
    make('div', { class: 'kicker', text: 'A Thanksgiving Escape' }),
    make('h1', { html: 'TURKEY ESCAPE<em>Hollow Creek</em>' }),
    make('div', {
      class: 'tag',
      text: 'You are the bird. The pen latch is wired shut, the yard gate is chained, and past the wood '
        + 'there is a hunter who has already hung his tag on the barn door.',
    }),
    make('div', { class: 'menu' }, [
      menuButton('play', 'Begin the escape', true),
      menuButton('continue', 'Continue'),
      menuButton('settings', 'Settings'),
      menuButton('credits', 'Credits'),
    ]),
    make('div', {
      class: 'keys',
      html: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp;·&nbsp; <kbd>Shift</kbd> run &nbsp;·&nbsp; '
        + '<kbd>X</kbd> sneak &nbsp;·&nbsp; <kbd>Space</kbd> jump / glide<br>'
        + '<kbd>E</kbd> interact &nbsp;·&nbsp; <kbd>I</kbd> inventory &nbsp;·&nbsp; <kbd>C</kbd> craft &nbsp;·&nbsp; '
        + '<kbd>Q</kbd> throw &nbsp;·&nbsp; <kbd>M</kbd> map &nbsp;·&nbsp; <kbd>Esc</kbd> pause',
    }),
    bestEl,
  ]);

  const endingEl = make('div', { id: 'ending', class: 'hidden' });
  const panelEl = make('div', { id: 'panel', class: 'hidden' });
  const loadingBar = make('i');
  const loadingEl = make('div', { id: 'loading' }, [
    make('div', { class: 'lt', text: 'Building the valley' }),
    make('div', { class: 'lb' }, [loadingBar]),
  ]);

  const el = make('div', { id: 'ui' }, [hud, titleEl, endingEl, panelEl, loadingEl]);
  root.appendChild(el);

  let zoneTimer = 0;
  let toastCount = 0;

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
    scoreValue.textContent = Math.round(score).toLocaleString();
  }

  function setVitals(vitals) {
    const apply = (key, value, max) => {
      const { bar, fill } = bars[key];
      const pct = Math.max(0, Math.min(100, (value / max) * 100));
      fill.style.width = `${pct}%`;
      bar.classList.toggle('low', pct < 26);
    };
    apply('health', vitals.health, vitals.maxHealth);
    apply('stamina', vitals.stamina, vitals.maxStamina);
    apply('hunger', vitals.hunger, vitals.maxHunger);
  }

  // The route line: one sentence naming the next gate, what it wants and how far it is. It sits
  // under the quest block because that is where a lost player looks first.
  function setRoute(text, progress) {
    if (!routeLine) return;
    routeLine.textContent = text;
    if (!routePips || !progress) return;
    if (routePips.childElementCount !== progress.total) {
      routePips.replaceChildren(...Array.from({ length: progress.total }, () => make('i', { class: 'pip' })));
    }
    Array.from(routePips.children).forEach((node, i) => {
      node.className = i < progress.done ? 'pip on' : 'pip';
    });
  }

  function setQuest(snapshot) {
    const active = snapshot.quests.find((item) => !item.complete);
    if (!active) {
      questTitle.textContent = 'The road is yours';
      questHint.textContent = 'You are out. Nothing left to prove.';
      questObjs.replaceChildren();
      return;
    }
    questTitle.textContent = active.title;
    questHint.textContent = active.hint;
    questObjs.replaceChildren(...active.objectives.map((objective) => make('div', {
      class: objective.done ? 'qobj done' : 'qobj',
      text: `${objective.done ? '✓' : '·'} ${objective.text}`,
    })));
  }

  function setZone(zone) {
    zoneName.textContent = zone.name;
    zoneHint.textContent = zone.hint;
    el.querySelector('#zone').classList.add('on');
    zoneTimer = 4.2;
  }

  function setDetection(level, chasing) {
    const node = el.querySelector('#detect');
    if (level <= 0.02) {
      node.classList.remove('on', 'chase');
      return;
    }
    node.classList.add('on');
    node.classList.toggle('chase', Boolean(chasing));
    detectFill.style.width = `${Math.min(100, level * 100)}%`;
    detectEye.textContent = chasing ? 'Spotted — run' : (level > 0.55 ? 'Watched' : 'Suspicious');
  }

  function setPrompt(text) {
    const node = el.querySelector('#prompt');
    if (!text) {
      node.classList.remove('on');
      return;
    }
    promptWhat.textContent = text;
    node.classList.add('on');
  }

  function toast(text, kind = '') {
    const node = make('div', { class: `toast ${kind}`, text });
    node.dataset.id = String(toastCount += 1);
    toastsEl.appendChild(node);
    while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
    setTimeout(() => {
      node.classList.add('fade');
      setTimeout(() => node.remove(), 460);
    }, 2600);
  }

  function setLoading(progress) {
    loadingBar.style.width = `${Math.round(progress * 100)}%`;
    if (progress >= 1) setTimeout(() => loadingEl.classList.add('gone'), 240);
  }

  /**
   * The dial: a fixed 190 m window centred on the bird, so the map reads the same at any speed.
   * Landmarks appear once discovered; enemies appear only when they are close and alert.
   */
  function drawMinimap(state) {
    const ctx = minimapCanvas.getContext('2d');
    const size = minimapCanvas.width;
    const half = size / 2;
    const scale = size / 190;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(30,34,22,.9)';
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.fill();

    const dial = (x, z) => ({
      x: half + (x - state.playerX) * scale,
      y: half + (z - state.playerZ) * scale,
    });
    const inside = (p) => Math.hypot(p.x - half, p.y - half) <= half - 6;

    // The valley's spine: one wide stroke from the farm down to the road.
    const top = dial(0, 74);
    const bottom = dial(0, -166);
    ctx.strokeStyle = 'rgba(232,176,75,.16)';
    ctx.lineWidth = 26 * scale;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.stroke();

    for (const mark of state.marks) {
      if (!mark.discovered) continue;
      const p = dial(mark.x, mark.z);
      if (!inside(p)) continue;
      ctx.fillStyle = mark.color ?? 'rgba(232,176,75,.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, mark.radius ?? 4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const enemy of state.enemies) {
      const p = dial(enemy.x, enemy.z);
      if (!inside(p)) continue;
      ctx.fillStyle = enemy.alert ? 'rgba(211,86,58,.95)' : 'rgba(211,86,58,.4)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, enemy.alert ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // The bird itself: a wedge, pointing where the camera looks.
    ctx.save();
    ctx.translate(half, half);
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

    ctx.fillStyle = 'rgba(232,176,75,.9)';
    ctx.font = 'bold 20px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 26);
  }

  /** A strip of headings centred on where the camera looks, with a diamond per quest mark. */
  function drawCompass(yaw, marks) {
    const ctx = compassCanvas.getContext('2d');
    const w = compassCanvas.width;
    const h = compassCanvas.height;
    const span = Math.PI * 1.15;
    const heading = -yaw;

    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Fold an angle into [-PI, PI] so the shortest way round is always the one measured.
    const fold = (delta) => {
      let d = delta;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    };
    const place = (delta) => w / 2 + (delta / (span / 2)) * (w / 2 - 20);

    for (const [angle, label] of [[0, 'N'], [Math.PI / 2, 'E'], [Math.PI, 'S'], [-Math.PI / 2, 'W']]) {
      const delta = fold(angle - heading);
      if (Math.abs(delta) > span / 2) continue;
      const strength = 1 - Math.abs(delta) / (span / 2);
      ctx.fillStyle = `rgba(244,236,224,${0.35 + strength * 0.6})`;
      ctx.font = `${Math.round(15 + strength * 7)}px ui-monospace, monospace`;
      ctx.fillText(label, place(delta), h / 2);
    }

    for (const mark of marks) {
      const delta = fold(Math.atan2(mark.dx, -mark.dz) - heading);
      if (Math.abs(delta) > span / 2) continue;
      const x = place(delta);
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
    if (zoneTimer <= 0) return;
    zoneTimer -= dt;
    if (zoneTimer <= 0) el.querySelector('#zone').classList.remove('on');
  }

  // ---- Panels ---------------------------------------------------------------------------------

  function openPanel(html) {
    panelEl.innerHTML = `<div class="panel"><div class="card">${html}</div></div>`;
    panelEl.classList.remove('hidden');
    // A click on the dim backdrop, not on the card, closes the panel.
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
    const carried = inventory.list();
    const cells = carried.map((item) => {
      const use = USE[item.id]
        ? `<button class="btn" data-use="${item.id}" style="margin-top:7px;padding:4px 10px;font-size:10px">Use</button>`
        : '';
      return `<div class="slot"><div class="ic">${item.icon}</div><div class="nm">${item.name}</div>`
        + `<div class="ct">×${item.count}</div><div class="ds">${item.desc}</div>${use}</div>`;
    });
    // Pad the grid so an almost-empty satchel still reads as a grid, not a stray row.
    for (let i = cells.length; i < 8; i += 1) {
      cells.push('<div class="slot empty"><div class="ic">·</div><div class="nm">empty</div></div>');
    }
    openPanel(`
      <h2>Satchel</h2>
      <div class="sub">${inventory.totalItems()} items carried · press <b>I</b> to close</div>
      <div class="grid">${cells.join('')}</div>
    `);
    for (const button of panelEl.querySelectorAll('[data-use]')) {
      button.addEventListener('click', () => {
        onUse(button.dataset.use);
        inventoryPanel(inventory, onUse);
      });
    }
  }

  function craftingPanel(inventory, onCraft) {
    const rows = RECIPES.map((recipe) => {
      const can = inventory.canCraft(recipe.id);
      const cost = Object.entries(recipe.cost).map(([id, needed]) => {
        const have = inventory.count(id);
        return `<b class="${have >= needed ? '' : 'miss'}">${ITEMS[id].icon} ${ITEMS[id].name} ${have}/${needed}</b>`;
      }).join(' &nbsp;+&nbsp; ');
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
    for (const button of panelEl.querySelectorAll('[data-craft]')) {
      button.addEventListener('click', () => {
        if (onCraft(button.dataset.craft)) craftingPanel(inventory, onCraft);
      });
    }
  }

  function mapPanel(state) {
    const rows = state.zones.map((zone) => {
      const marker = zone.current ? '●' : (zone.discovered ? '✓' : '·');
      const here = zone.current ? ' ← you are here' : '';
      const unseen = zone.discovered ? '' : ' (unvisited)';
      return `<div class="row"><label>${zone.name}${unseen}</label><span class="val">${marker}${here}</span></div>`;
    }).join('');

    openPanel(`
      <h2>The Valley</h2>
      <div class="sub">Hollow Creek Farm to Route 9 · press <b>M</b> to close</div>
      <canvas id="atlas" class="atlas"></canvas>
      <div class="atlaslegend"><span class="k cage">cage</span><span class="k wall">wall</span><span class="k gold">gate</span><span class="k green">open</span><span class="k red">hazard</span><span class="k amber">enemy</span><span class="k dot">pickup</span><span class="k white">you</span></div>
      ${rows}
      <div class="row" style="margin-top:16px;border:0"><label>Distance walked</label><span class="val">${Math.round(state.distance)} m</span></div>
      <div class="row" style="border:0"><label>Quests complete</label><span class="val">${state.questsDone}/${state.questsTotal}</span></div>
      <div class="row" style="border:0"><label>Items collected</label><span class="val">${state.items}</span></div>
    `);

    // The atlas is drawn after the panel exists, because it needs a canvas element to paint on. The
    // caller hands in the renderer; without one the panel still works, it just has no map.
    const canvas = el.querySelector('#atlas');
    if (canvas && state.atlas) state.atlas.draw(canvas);
  }

  function settingsPanel(settings, onChange) {
    const segment = (key, values, isOn) => `<div class="seg" data-seg="${key}">${values
      .map((value) => `<button data-v="${value}" class="${isOn(value) ? 'on' : ''}">${value}</button>`)
      .join('')}</div>`;
    const slider = (key, min, max, step, shown) => `<div class="row"><label>${key[0].toUpperCase()}${key.slice(1)}</label>`
      + `<input type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}" data-range="${key}">`
      + `<span class="val">${shown}</span></div>`;

    openPanel(`
      <h2>Settings</h2>
      <div class="sub">press <b>Esc</b> to close</div>
      <div class="row"><label>Graphics quality</label>${segment('quality', ['low', 'medium', 'high'], (v) => settings.quality === v)}</div>
      ${slider('sensitivity', 0.3, 2.4, 0.05, settings.sensitivity.toFixed(2))}
      ${slider('volume', 0, 1, 0.02, `${Math.round(settings.volume * 100)}%`)}
      ${slider('music', 0, 1, 0.02, `${Math.round(settings.music * 100)}%`)}
      <div class="row"><label>Invert look</label>${segment('invert', ['no', 'yes'], (v) => settings.invert === (v === 'yes'))}</div>
      <div class="row" style="border:0"><label>Show hints</label>${segment('hints', ['yes', 'no'], (v) => settings.hints === (v === 'yes'))}</div>
    `);

    for (const seg of panelEl.querySelectorAll('[data-seg]')) {
      for (const button of seg.querySelectorAll('button')) {
        button.addEventListener('click', () => {
          const key = seg.dataset.seg;
          const value = button.dataset.v;
          settings[key] = key === 'quality' ? value : (value === 'yes');
          onChange(settings);
          settingsPanel(settings, onChange);
        });
      }
    }

    for (const input of panelEl.querySelectorAll('[data-range]')) {
      input.addEventListener('input', () => {
        const key = input.dataset.range;
        settings[key] = Number(input.value);
        // The readout is the sibling .val, so it updates without rebuilding the panel mid-drag.
        input.parentElement.querySelector('.val').textContent = key === 'sensitivity'
          ? settings[key].toFixed(2)
          : `${Math.round(settings[key] * 100)}%`;
        onChange(settings);
      });
    }
  }

  function creditsPanel() {
    openPanel(`
      <h2>Credits</h2>
      <div class="sub">press <b>Esc</b> to close</div>
      <div class="row"><label>Design, code and art</label><span class="val">built for make.fun</span></div>
      <div class="row"><label>Engine</label><span class="val">three.js (vendored)</span></div>
      <div class="row"><label>Sound</label><span class="val">synthesised at run time</span></div>
      <div class="row" style="border:0"><label>Bounty</label><span class="val">turkey-run-game-01</span></div>
      <div class="line" style="margin-top:18px">
        Every tree, board and feather in the valley is generated from one seed, so the same seed
        always builds the same farm. No textures, no models, no audio files: the whole game is code.
      </div>
    `);
  }

  function pausePanel() {
    openPanel(`
      <h2>Paused</h2>
      <div class="sub">the valley waits</div>
      <div class="menu" style="margin-top:18px;display:flex;flex-direction:column;gap:9px;align-items:flex-start">
        <button class="btn primary" data-pause="resume">Resume</button>
        <button class="btn" data-pause="settings">Settings</button>
        <button class="btn" data-pause="restart">Restart the escape</button>
        <button class="btn" data-pause="menu">Back to title</button>
      </div>
    `);
  }

  function showEnding(result) {
    const won = result.escaped;
    const clock = `${Math.floor(result.time / 60)}:${String(Math.floor(result.time % 60)).padStart(2, '0')}`;
    const stats = [
      ['Score', Math.round(result.score).toLocaleString()],
      ['Time', clock],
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
    el,
    hud,
    titleEl,
    endingEl,
    panelEl,
    loadingEl,
    showHud,
    showTitle,
    setBest,
    setScore,
    setVitals,
    setQuest,
    setRoute,
    setZone,
    setDetection,
    setPrompt,
    toast,
    setLoading,
    drawMinimap,
    drawCompass,
    tick,
    openPanel,
    closePanel,
    panelOpen,
    inventoryPanel,
    craftingPanel,
    mapPanel,
    settingsPanel,
    creditsPanel,
    pausePanel,
    showEnding,
    hideEnding,
    get minimapCanvas() { return minimapCanvas; },
  };
}
