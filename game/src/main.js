// Turkey Escape — the game.
//
// One valley, six zones, eight missions, three ways out. This file is the conductor: it builds the
// world once, then owns the frame — input to intent, intent to the bird, the bird to the world, the
// world to the enemies, and everything to the HUD. Every system lives in its own module; nothing
// here knows how a tree is drawn or how a recipe is priced.
import * as THREE from '../vendor/three.module.min.js';
import {
  STEP, MAX_FRAME, MOVE, SURVIVAL, AI, SCORE, ITEMS, USE, RECIPES, LIVES, BEST_KEY, SAVE_KEY,
} from './config.js';
import { createRenderer, createPostPass } from './render.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_INTERACT, ACTION_INVENTORY, ACTION_CRAFT, ACTION_THROW, ACTION_JUMP, ACTION_MAP } from './input.js';
import { createCameraRig } from './camera.js';
import { createCollision } from './world/collision.js';
import { buildWorld } from './world/build-world.js';
import { createTerrain } from './world/terrain.js';
import { createSky } from './world/sky.js';
import { createEnvironment } from './world/environment.js';
import { ZONES, zoneAt, groundHeightAt, setBridgeDeck } from './world/zones.js';
import { createRandom } from './world/random.js';
import { createPlayer } from './actors/player.js';
import { createEnemy, buildHumanoid, buildDog, ST } from './actors/enemy.js';
import { createInventory } from './systems/inventory.js';
import { createQuests } from './systems/quests.js';
import { createRouteGuide } from './systems/route-guide.js';
import { createAtlas } from './ui/atlas.js';
import { createInteraction, pickupTarget, gateTarget, hidingTarget, trapTarget, bridgeTarget, tunnelTarget, truckTarget } from './systems/interaction.js';
import { scatterPickups } from './systems/pickups.js';
import { placeTraps } from './systems/traps.js';
import { createUI } from './ui/ui.js';
import { createParticles } from './fx/particles.js';
import { createAudio } from './fx/audio.js';
import { createContactShadow } from './fx/contact-shadow.js';
import { createKitchenHazards } from './systems/kitchen-hazards.js';

const params = new URLSearchParams(window.location.search);
const SEED = Number(params.get('seed') ?? 1) || 1;
const SHOT = params.get('shot');

const canvas = document.getElementById('game');
const ui = createUI(document.body);

const view = createRenderer(canvas, 'high');
const post = createPostPass(view.renderer);
const scene = new THREE.Scene();
const camera = view.camera;
const rig = createCameraRig(camera);

const collision = createCollision();
const random = createRandom(SEED);

const sky = createSky(scene, random);
// Image-based lighting, built from the same palette the dome paints: without it every metal in the
// valley has nothing to reflect and renders black, and every rough surface loses the soft ambient
// that makes it sit in the scene.
const environment = createEnvironment(view.renderer, scene);
const terrain = createTerrain(scene, random);
const world = buildWorld(random, collision);
scene.add(world.group);

const player = createPlayer({ x: 0, z: 52 });
scene.add(player.model);

const inventory = createInventory();
const particles = createParticles(scene);
const audio = createAudio();
const contact = createContactShadow(scene, 0.62);
// The kitchen's hazards: the oven's kill volume and the thrown carving knives.
const kitchen = createKitchenHazards(scene, world.handles, {
  // The cook needs the same solid test the bird moves against, or "in line of sight" is a claim the
  // code does not honour and a maze wall is not cover.
  blockedAt: (x, z, y) => collision.blocked(x, z, y),
});

// ---- Enemies
const enemies = [];
function addEnemy(kind, spec, route) {
  const model = kind === 'dog' ? buildDog() : buildHumanoid(kind, spec.colors ?? {
    skin: 0xc79a72, cloth: 0x5a6b4a, hat: 0x6b5a3a, trousers: 0x3f4a35,
  });
  const root = new THREE.Group();
  root.add(model);
  scene.add(root);
  const enemy = createEnemy(kind, spec, route, { root, ...model.userData, model: model.userData, phase: 0 }, 0);
  // createEnemy expects a model object with the rig's parts; hand it what animateModel reads.
  enemy.brain.model = { ...model.userData, root };
  enemies.push(enemy);
  return enemy;
}

// The farmer works the yard and the barn, not the pen: his round keeps him 8-20 m from where the
// bird wakes up, so the first thing the player does is look around rather than run.
const farmer = addEnemy('farmer', { ...AI.farmer, colors: { skin: 0xc79a72, cloth: 0x6a5a3e, hat: 0x4a3a24, trousers: 0x3a4230 } }, [
  { x: 8, z: 48 }, { x: 18, z: 44 }, { x: 20, z: 36 }, { x: 6, z: 34 }, { x: -8, z: 38 }, { x: -14, z: 46 },
]);
// The dog works the yard gate and the treeline: the first real obstacle on the way out.
const dog = addEnemy('dog', AI.dog, [
  { x: 0, z: 68 }, { x: -16, z: 62 }, { x: -20, z: 44 }, { x: 4, z: 32 }, { x: 22, z: 46 }, { x: 14, z: 64 },
]);
const hunterA = addEnemy('hunter', { ...AI.hunter, colors: { skin: 0xb98d68, cloth: 0x4a4a3a, hat: 0x8a4a1e, trousers: 0x2f3a2a } }, [
  { x: -14, z: 8 }, { x: 14, z: 4 }, { x: 20, z: -10 }, { x: -18, z: -8 },
]);
const hunterB = addEnemy('hunter', { ...AI.hunter, colors: { skin: 0xa87a56, cloth: 0x3f4436, hat: 0x6a3a16, trousers: 0x2a3326 } }, [
  { x: -8, z: -110 }, { x: 8, z: -104 }, { x: 12, z: -118 }, { x: -6, z: -122 },
]);
const hunterC = addEnemy('hunter', { ...AI.hunter, colors: { skin: 0xbb9068, cloth: 0x44483a, hat: 0x7a4020, trousers: 0x2c3528 } }, [
  { x: 0, z: -140 }, { x: -18, z: -146 }, { x: 16, z: -148 }, { x: 0, z: -136 },
]);

// ---- Pickups and traps
const pickups = scatterPickups(random);
for (const p of pickups) scene.add(p.mesh);
const traps = placeTraps(world.handles.maze);
for (const trap of traps) scene.add(trap.group);

// ---- Interaction targets
const messages = [];
const flags = {
  trapsDisarmed: 0, distractionsUsed: 0, ruinsSearched: 0, tunnelFound: false, crossedByLog: false,
  kitchenReached: false, kitchenPassed: false,
};
const handles = world.handles;

const interaction = createInteraction({
  player, collision, inventory, flags,
  onSound: (name) => audio.play(name),
});

for (const p of pickups) {
  interaction.add(pickupTarget(p, inventory, (id, amount) => {
    audio.play('pickup');
    particles.dust(p.x, p.baseY - 0.4, p.z, 6, 1.1);
    ui.toast(`+${amount} ${ITEMS[id]?.name ?? id}`);
    if (id === 'key') flags.hasBarnKey = true;
  }));
}

// The pen gate: needs the pick or the key.
interaction.add({
  x: 0, z: 52 + 3.4, y: 0, radius: 3.2, priority: 0.8,
  label: () => (handles.pen.gateOpen ? 'The pen gate is open' : (inventory.has('pick') || inventory.has('key') ? 'Pry the pen latch' : 'The latch is wired shut')),
  available: () => !handles.pen.gateOpen,
  action: () => {
    if (!inventory.has('pick') && !inventory.has('key')) {
      messages.push('The latch is twisted wire. Something metal, or a key.');
      return false;
    }
    handles.pen.gateOpen = true;
    handles.pen.gate.rotation.y = -Math.PI / 2 - 1.15;
    collision.remove(handles.pen.gateSolid);
    audio.play('gate');
    ui.toast('The pen gate swings open');
    return true;
  },
});

// The yard gate: needs the barn key.
interaction.add(gateTarget(handles.gateYard, {
  check: () => inventory.has('key'),
  hint: 'A chain and a padlock. The key is on a nail somewhere in this yard.',
}, (gate) => {
  gate.group.userData.leftLeaf.rotation.y = 1.25;
  gate.group.userData.rightLeaf.rotation.y = -1.25;
  collision.remove(gate.solid);
  gate.open = true;
  audio.play('gate');
  ui.toast('The yard gate is open');
}, messages));

// The wood gate: needs the pick (a bent hinge) or just strength after the yard.
interaction.add(gateTarget(handles.gateForest, {
  check: () => inventory.has('pick') || inventory.has('metal'),
  hint: 'The hasp is bent shut. Metal would lever it.',
}, (gate) => {
  gate.group.rotation.y = 0.9;
  collision.remove(gate.solid);
  gate.open = true;
  audio.play('gate');
  ui.toast('You squeeze through the wood gate');
}, messages));

// The camp gate: barred from the inside. Opening it needs a distraction or a stun.
interaction.add(gateTarget(handles.gateHighway, {
  check: () => flags.huntersHandled || inventory.has('pick'),
  hint: 'Barred on the far side. Get the hunters looking somewhere else first.',
}, (gate) => {
  gate.group.rotation.y = 1.1;
  collision.remove(gate.solid);
  gate.open = true;
  audio.play('gate');
  ui.toast('The camp gate is open');
}, messages));

// The bridge.
interaction.add(bridgeTarget(handles.bridge, inventory, (bridge) => {
  bridge.group.visible = true;
  // The deck raises the walkable floor across the race. A box collider would be a wall the bird
  // cannot step onto; changing the ground height is what makes it a crossing.
  setBridgeDeck(true);
  audio.play('build');
  particles.dust(bridge.x, 0.5, bridge.z, 16, 2.4);
  ui.toast('The plank deck holds');
}, messages));

// The tunnel.
interaction.add(tunnelTarget(handles.tunnel, inventory, (tunnel) => {
  tunnel.plug.visible = false;
  collision.remove(tunnel.solid);
  audio.play('dig');
  particles.dust(tunnel.x, tunnel.baseY + 0.5, tunnel.z, 22, 2.8);
  ui.toast('The tunnel mouth opens');
}, messages));

// The truck.
interaction.add(truckTarget(handles.truckHighway, inventory, () => {
  finish(true, 'by the truck on Route 9');
}, messages));

// Hiding spots.
for (const spot of handles.hidingSpots) {
  interaction.add(hidingTarget(spot, player));
}

// Traps.
for (const trap of traps) {
  interaction.add(trapTarget(trap, inventory, () => {
    trap.disarm();
    flags.trapsDisarmed += 1;
    inventory.add('metal', 1);
    audio.play('trap');
    ui.toast('Trap disarmed · +1 metal scrap');
  }, messages));
}

// The ruins: searching them is a quest step.
for (const ruin of handles.ruins) {
  interaction.add({
    x: ruin.x, z: ruin.z, y: ruin.baseY, radius: 5.5, priority: 0.5,
    label: () => (ruin.searched ? 'Searched' : 'Search the ruin'),
    available: () => !ruin.searched,
    action: () => {
      ruin.searched = true;
      flags.ruinsSearched += 1;
      const loot = ['cloth', 'metal', 'bone', 'herb'][flags.ruinsSearched % 4];
      inventory.add(loot, 1);
      audio.play('pickup');
      ui.toast(`Found ${ITEMS[loot].name}`);
      return true;
    },
  });
}

// ---- Quests
const quests = createQuests({ player, inventory, handles, flags });
// The route guide is the run's spine: which gate is next, what it wants, and how far it is. The HUD
// reads it every frame so a player who is lost is told the direction instead of left to wander.
const routeGuide = createRouteGuide({ player, inventory, handles, flags });
// The atlas draws the valley from the collision world itself, so the map on the M panel cannot
// disagree with the geometry the player is walking through.
const atlas = createAtlas({ collision, handles, zones: ZONES, player, traps, pickups, enemies });
quests.onEvent((type, quest) => {
  if (type === 'complete') {
    audio.play('quest');
    ui.toast(`✓ ${quest.title}`, '');
  }
});

// ---- Settings
const settings = {
  quality: 'high',
  sensitivity: 1,
  volume: 0.7,
  music: 0.35,
  invert: false,
  hints: true,
};
try {
  const saved = JSON.parse(localStorage.getItem('turkey-escape.settings') ?? 'null');
  if (saved) Object.assign(settings, saved);
} catch { /* a corrupt settings blob is not worth a crash */ }

function applySettings() {
  view.applyQuality(settings.quality);
  post.setSize(view.width, view.height, view.pixelRatio);
  audio.setVolume(settings.volume);
  audio.setMusicVolume(settings.music);
  try { localStorage.setItem('turkey-escape.settings', JSON.stringify(settings)); } catch { /* private mode */ }
}
applySettings();

// ---- Game state
const game = {
  mode: 'title',        // title | playing | paused | ending
  time: 0,
  elapsed: 0,
  score: 0,
  lives: LIVES,
  zone: null,
  discovered: new Set(),
  caughtBy: 'The farmer',
  routeLabel: 'down the valley',
  itemsCollected: 0,
  distractions: [],
  scent: null,
  scentTimer: 0,
  toastTimer: 0,
  danger: 0,
  lastFrame: 0,
  accumulator: 0,
  running: false,
  grace: 0,
  wasChasing: false,
};

const input = createInput(canvas);

// ---- World wiring that the world builder could not do alone
function wireWorld() {
  // Camera colliders: the big meshes only, so the ray is cheap.
  rig.setColliders(world.colliders);

  // Discover the starting zone.
  game.zone = zoneAt(player.state.pos.z);
  game.discovered.add(game.zone.id);
}

/**
 * Put back every solid a solved puzzle took away. Called on a fresh run, so a restart is a real
 * restart and not a valley with all its doors already open.
 */
function resetSolids() {
  const add = (solid, make) => { if (!solid) return make(); return solid; };
  handles.pen.gateSolid = add(handles.pen.gateSolid, () => collision.addBox(handles.pen.x, handles.pen.z + handles.pen.radius, 1.5, 0.12, { top: handles.pen.baseY + 1.5, bottom: handles.pen.baseY - 0.4, tag: 'pen-gate' }));
  handles.gateYard.solid = add(handles.gateYard.solid, () => collision.addBox(0, 30, 2.7, 0.14, { top: handles.gateYard.baseY + 1.5, bottom: handles.gateYard.baseY - 0.5, tag: 'yard-gate' }));
  handles.gateForest.solid = add(handles.gateForest.solid, () => collision.addBox(0, -16, 2.2, 0.15, { top: handles.gateForest.baseY + 1.7, bottom: handles.gateForest.baseY - 0.5, tag: 'wood-gate' }));
  handles.gateHighway.solid = add(handles.gateHighway.solid, () => collision.addBox(0, -96, 2.5, 0.16, { top: handles.gateHighway.baseY + 1.8, bottom: handles.gateHighway.baseY - 0.5, tag: 'camp-gate' }));
  handles.tunnel.solid = add(handles.tunnel.solid, () => collision.addBox(30, -85.4, 1.5, 0.55, { top: handles.tunnel.baseY + 2.3, bottom: handles.tunnel.baseY - 0.5, tag: 'tunnel-plug' }));
  setBridgeDeck(false);
}

/** Show a zone banner when the player crosses into a new one. */
function updateZone() {
  const zone = zoneAt(player.state.pos.z);
  if (zone.id !== game.zone.id) {
    game.zone = zone;
    const first = !game.discovered.has(zone.id);
    game.discovered.add(zone.id);
    if (settings.hints) ui.setZone(zone);
    if (first) ui.toast(`Entered ${zone.name}`);
    audio.play('quest');
  }
}

// ---- Scoring
function computeScore() {
  const p = player.state;
  let score = 0;
  score += p.distanceTravelled * SCORE.perMetre;
  score += game.itemsCollected * SCORE.perItem;
  score += quests.score();
  score += flags.trapsDisarmed * SCORE.perCraft;
  score += game.distractions.length * SCORE.perCraft;
  if (p.escaped) score += SCORE.routeBonus;
  if (p.escaped && p.detected < 0.05) score += SCORE.undetectedBonus;
  return score;
}

// ---- Ending
function finish(escaped, routeLabel, caughtBy) {
  if (game.mode === 'ending') return;
  game.mode = 'ending';
  const p = player.state;
  p.escaped = escaped;
  if (!escaped) {
    p.caught = true;
    game.caughtBy = caughtBy ?? 'The farmer';
  } else {
    game.routeLabel = routeLabel ?? 'down the valley';
  }
  game.score = computeScore();
  const best = Number(localStorage.getItem(BEST_KEY) ?? 0);
  if (game.score > best) {
    try { localStorage.setItem(BEST_KEY, String(Math.round(game.score))); } catch { /* ignore */ }
  }
  audio.play(escaped ? 'win' : 'lose');
  input.releaseLock();
  ui.showEnding({
    escaped,
    score: game.score,
    time: game.elapsed,
    questsDone: quests.completed,
    questsTotal: quests.quests.length,
    items: game.itemsCollected,
    routeLabel: game.routeLabel,
    caughtBy: game.caughtBy,
  });
}

// ---- Throwing a distraction
function throwDistraction() {
  if (!inventory.has('distraction')) {
    ui.toast('No decoy to throw');
    return;
  }
  inventory.remove('distraction', 1);
  const p = player.state;
  const yaw = rig.state.yaw;
  const tx = p.pos.x - Math.sin(yaw) * 7.5;
  const tz = p.pos.z - Math.cos(yaw) * 7.5;
  game.distractions.push({ x: tx, z: tz, life: 8.5 });
  flags.distractionsUsed += 1;
  audio.play('pickup');
  particles.dust(tx, groundHeightAt(tx, tz) + 0.3, tz, 10, 1.8, 0xd9a833);
  ui.toast('Decoy thrown');
}

// ---- Using an item
function useItem(id) {
  const effect = USE[id];
  if (!effect) return false;
  if (!inventory.remove(id, 1)) return false;
  if (effect.health) player.heal(effect.health);
  if (effect.hunger) player.eat(effect.hunger);
  audio.play('craft');
  ui.toast(effect.text);
  return true;
}

// ---- Enemy callbacks
const enemyCtx = {
  player,
  collision,
  dark: false,
  time: 0,
  scent: null,
  distraction: null,
  onAttack: (brain, damage, who) => {
    if (player.state.hidden) return;
    if (game.grace > 0) return;
    player.hurt(damage, who);
    rig.shake(0.38);
    audio.play('hurt');
    particles.feathers(player.state.pos.x, player.state.pos.y + 0.7, player.state.pos.z, 9);
    if (!player.state.alive) finish(false, null, who);
  },
};

// ---- The frame
function stepGame(dt) {
  const p = player.state;
  game.time += dt;

  // ---- Input to intent
  const actions = input.takeActions();
  const look = input.takeLook(settings.sensitivity);
  if (settings.invert) look.pitch = -look.pitch;

  if (game.mode === 'playing') {
    if (actions & ACTION_PAUSE) { pauseGame(); return; }
    if (actions & ACTION_INVENTORY) { openInventory(); return; }
    if (actions & ACTION_CRAFT) { openCrafting(); return; }
    if (actions & ACTION_MAP) { openMap(); return; }
    if (actions & ACTION_THROW) throwDistraction();
    if (actions & ACTION_INTERACT) {
      if (!interaction.activate()) {
        // Nothing to use: say why if the game has a reason queued.
        if (messages.length > 0) ui.toast(messages.shift());
      }
    }
  }

  if (game.mode !== 'playing') {
    // Still animate the camera and the world a little on the title screen.
    rig.update(dt, p.pos, look, input.takeWheel(), false);
    return;
  }

  // ---- The bird
  const intent = {
    forward: input.forward(),
    strafe: input.strafe(),
    run: input.running(),
    crouch: input.crouching(),
    jump: (actions & ACTION_JUMP) !== 0,
    glide: input.crouching() === false && (actions & ACTION_JUMP) !== 0,
  };
  // Glide is a held-space behaviour: if the key is down and we are falling, glide.
  player.update(dt, intent, collision, rig.state.yaw);
  player.animate(dt, game.time);

  // ---- Camera
  rig.update(dt, p.pos, look, input.takeWheel(), p.crouching);

  // ---- Interaction focus
  const focus = interaction.update();
  ui.setPrompt(focus && game.mode === 'playing' ? focus.label() : null);

  // ---- Enemies
  game.danger = 0;
  let chasing = false;
  // A short grace after (re)starting: nothing can lay a hand on the bird for the first two seconds,
  // so a fresh run never opens on a capture screen.
  game.grace = Math.max(0, game.grace - dt);
  const scent = game.scent;
  for (const enemy of enemies) {
    const brain = enemy.brain;
    enemyCtx.time = game.time;
    enemyCtx.scent = brain.kind === 'dog' ? scent : null;
    enemyCtx.distraction = game.distractions.find((d) => Math.hypot(d.x - brain.pos.x, d.z - brain.pos.z) < 24) ?? null;
    enemy.update(dt, enemyCtx);
    game.danger = Math.max(game.danger, brain.detect);
    if (brain.state === ST.CHASE) {
      chasing = true;
      if (brain.kind === 'dog' && Math.random() < dt * 0.9) audio.play('bark', 0);
    }
    if (brain.state === ST.SUSPICIOUS && brain.detect > 0.4 && Math.random() < dt * 0.4) audio.play('alert');
  }
  if (game.grace > 0) {
    game.danger = 0;
    chasing = false;
  }
  if (chasing && !game.wasChasing) audio.play('chase');
  game.wasChasing = chasing;
  p.detected = game.danger;

  // ---- Scent trail for the dog: dropped every half second while moving.
  game.scentTimer -= dt;
  if (game.scentTimer <= 0) {
    game.scentTimer = 0.55;
    if (p.moving && !p.hidden) game.scent = { x: p.pos.x, z: p.pos.z, age: 0 };
  }
  if (game.scent) game.scent.age += dt;

  // ---- Traps
  for (const trap of traps) {
    if (trap.disarmed || trap.sprung) continue;
    if (Math.hypot(p.pos.x - trap.x, p.pos.z - trap.z) < trap.radius + 0.3 && p.pos.y < trap.y + 1.2) {
      if (trap.spring()) {
        player.state.hurtCooldown = 0;
        player.hurt(22, 'a trap');
        rig.shake(0.5);
        audio.play('trap');
        particles.dust(trap.x, trap.y + 0.2, trap.z, 10, 1.6, 0x8a7a5a);
        ui.toast('A trap snaps shut on your leg');
        // The snap is loud: everything nearby comes to look.
        for (const enemy of enemies) {
          if (Math.hypot(enemy.brain.pos.x - trap.x, enemy.brain.pos.z - trap.z) < 26) enemy.distract(trap.x, trap.z);
        }
      }
    }
  }

  // ---- Distractions age out
  for (let i = game.distractions.length - 1; i >= 0; i -= 1) {
    game.distractions[i].life -= dt;
    if (game.distractions[i].life <= 0) game.distractions.splice(i, 1);
  }

  // ---- Pickups: corn and feathers are picked up by walking over them; the rest need E.
  for (const pickup of pickups) {
    if (pickup.taken) continue;
    const d = Math.hypot(p.pos.x - pickup.x, p.pos.z - pickup.z);
    if (d < pickup.radius && (pickup.id === 'corn' || pickup.id === 'feather')) {
      pickup.taken = true;
      pickup.mesh.visible = false;
      inventory.add(pickup.id, pickup.amount);
      game.itemsCollected += pickup.amount;
      audio.play('pickup');
      ui.toast(`+${pickup.amount} ${ITEMS[pickup.id].name}`);
    }
  }

  // ---- The kitchen: the oven's kill volume and the thrown carving knives
  kitchen.update(dt, {
    player,
    time: game.time,
    groundAt: groundHeightAt,
    onOvenDamage: (amount, depth) => {
      player.damageOverTime(amount, 'the oven');
      // A deep burn throws feathers and light; a shallow one only smoulders.
      if (depth > 0.45 && Math.random() < 0.22) {
        particles.feathers(p.pos.x, p.pos.y + 0.7, p.pos.z, 3);
      }
      if (depth > 0.3) {
        game.caughtBy = 'The oven';
        if (Math.random() < 0.06) audio.play('hurt');
      }
    },
    onKnifeHit: (damage, knife) => {
      // A knife is a discrete hit, so it goes through the normal path with its invulnerability.
      player.hurt(damage, 'a carving knife');
      rig.shake(0.42);
      audio.play('hurt');
      particles.feathers(p.pos.x, p.pos.y + 0.7, p.pos.z, 7);
      game.caughtBy = 'A carving knife';
      if (!p.alive) finish(false, null, 'A carving knife');
    },
  });
  if (kitchen.state.justThrew) audio.play('throw');

  // ---- Death, from any cause. The enemy callback is not the only way to lose.
  if (!p.alive && game.mode === 'playing') {
    finish(false, null, game.caughtBy ?? 'The valley');
    return;
  }

  // ---- Quests, zone, HUD
  quests.update();
  updateZone();
  game.score = computeScore();
  ui.setScore(game.score);
  ui.setVitals({
    health: p.health, maxHealth: SURVIVAL.maxHealth,
    stamina: p.stamina, maxStamina: SURVIVAL.maxStamina,
    hunger: p.hunger, maxHunger: SURVIVAL.maxHunger,
  });
  ui.setQuest(quests.snapshot());
  ui.setRoute(routeGuide.instruction(p.pos), routeGuide.progress());
  ui.setDetection(game.danger, chasing);
  ui.tick(dt);

  // ---- Minimap and compass
  const marks = [];
  const activeQuest = quests.active();
  if (activeQuest) {
    const target = questTarget(activeQuest.id);
    if (target) marks.push({ x: target.x, z: target.z, discovered: true, color: 'rgba(232,176,75,.95)', radius: 5 });
  }
  ui.drawMinimap({
    playerX: p.pos.x, playerZ: p.pos.z, playerYaw: p.yaw,
    marks: [
      ...marks,
      { x: handles.pen.x, z: handles.pen.z, discovered: true, radius: 3 },
      { x: handles.barn.x, z: handles.barn.z, discovered: true, radius: 4, color: 'rgba(180,71,44,.8)' },
      { x: handles.bridge.x, z: handles.bridge.z, discovered: game.discovered.has('river'), radius: 3 },
      { x: handles.tunnel.x, z: handles.tunnel.z, discovered: flags.tunnelFound, radius: 3 },
      { x: handles.truckHighway.x, z: handles.truckHighway.z, discovered: game.discovered.has('highway'), radius: 4, color: 'rgba(111,143,74,.9)' },
    ],
    enemies: enemies.map((e) => ({ x: e.brain.pos.x, z: e.brain.pos.z, alert: e.brain.detect > 0.5 })),
  });
  ui.drawCompass(rig.state.yaw, marks.map((m) => ({ dx: m.x - p.pos.x, dz: m.z - p.pos.z })));

  // ---- Audio ambience
  audio.update(dt, {
    waterProximity: Math.max(0, 1 - Math.abs(p.pos.z + 34) / 24),
    exposed: Math.min(1, Math.abs(p.pos.y) * 0.2 + 0.4),
    danger: game.danger,
    paused: false,
  });

  // ---- Particles ambience: fireflies at dusk in the wood, embers at the campfire.
  if (Math.random() < dt * 3.2 && p.pos.z < 26 && p.pos.z > -16) {
    particles.firefly(p.pos.x + (Math.random() - 0.5) * 26, groundHeightAt(p.pos.x, p.pos.z) + 0.4, p.pos.z + (Math.random() - 0.5) * 26);
  }
  if (Math.random() < dt * 5) {
    particles.smoke(handles.campfire.x + (Math.random() - 0.5) * 0.5, handles.campfire.y + 1.1, handles.campfire.z + (Math.random() - 0.5) * 0.5, 1, 0x6a6258);
  }

  // ---- Escape by reaching the road's far side on foot.
  if (p.pos.z < -152 && !p.escaped) {
    finish(true, 'on foot across Route 9');
  }
  if (p.pos.z < -128 && !flags.tunnelFound) flags.tunnelFound = true;

  // ---- The kitchen flags. Reaching the yard is an objective on its own; getting past the oven
  // without being burned is the one that closes the quest. "Burned" means the heat actually took
  // health: brushing past a cold stove is not an achievement.
  if (handles.kitchenYard && !flags.kitchenReached) {
    const d = Math.hypot(p.pos.x - handles.kitchenYard.x, p.pos.z - handles.kitchenYard.z);
    if (d < 11) flags.kitchenReached = true;
  }
  if (flags.kitchenReached && !flags.kitchenPassed) {
    // Past the yard going north, and not on fire while doing it.
    const yard = handles.kitchenYard;
    if (p.pos.z < yard.z - 6 && !kitchen.state.inOven && p.health > 0) {
      flags.kitchenPassed = true;
      ui.toast('Past the kitchen. The road is close.');
    }
  }
}

/** Where the active quest wants the player to go, for the compass. */
function questTarget(id) {
  switch (id) {
    case 'pen': return { x: handles.pen.x, z: handles.pen.z + 3.4 };
    case 'yard': return { x: handles.gateYard.x, z: handles.gateYard.z };
    case 'wood': return { x: handles.gateForest.x, z: handles.gateForest.z };
    case 'traps': return traps.find((t) => !t.disarmed) ?? null;
    case 'distraction': return { x: handles.barn.x, z: handles.barn.z };
    case 'crossing': return { x: handles.bridge.x, z: handles.bridge.z };
    case 'ruins': return handles.ruins.find((r) => !r.searched) ?? handles.tunnel;
    case 'road': return { x: handles.gateHighway.x, z: handles.gateHighway.z };
    default: return null;
  }
}

// ---- Menus and state changes
function startGame(fresh) {
  audio.init();
  audio.resume();
  audio.startAmbience();
  game.mode = 'playing';
  game.grace = 2.2;
  game.elapsed = 0;
  game.score = 0;
  game.itemsCollected = 0;
  game.distractions.length = 0;
  game.wasChasing = false;
  if (fresh) {
    inventory.clear();
    kitchen.reset();
    flags.trapsDisarmed = 0;
    flags.distractionsUsed = 0;
    flags.ruinsSearched = 0;
    flags.tunnelFound = false;
    flags.huntersHandled = false;
    flags.kitchenReached = false;
    flags.kitchenPassed = false;
    for (const p of pickups) { p.taken = false; p.mesh.visible = true; }
    for (const trap of traps) trap.reset();
    for (const ruin of handles.ruins) ruin.searched = false;
    resetSolids();
    handles.pen.gateOpen = false;
    handles.pen.gate.rotation.y = -Math.PI / 2;
    handles.gateYard.open = false;
    handles.gateYard.group.userData.leftLeaf.rotation.y = 0;
    handles.gateYard.group.userData.rightLeaf.rotation.y = 0;
    handles.gateForest.open = false;
    handles.gateForest.group.rotation.y = 0;
    handles.gateHighway.open = false;
    handles.gateHighway.group.rotation.y = 0;
    handles.bridge.placed = false;
    handles.bridge.group.visible = false;
    handles.tunnel.dug = false;
    handles.tunnel.plug.visible = true;
    player.respawn(0, 52);
    rig.faceHeading(Math.PI);
  }
  ui.showTitle(false);
  ui.hideEnding();
  ui.showHud(true);
  ui.closePanel();
  ui.setZone(game.zone);
  input.clear();
  game.lastFrame = performance.now();
}

function pauseGame() {
  game.mode = 'paused';
  ui.pausePanel();
  input.releaseLock();
}

function resumeGame() {
  game.mode = 'playing';
  ui.closePanel();
  input.clear();
  game.lastFrame = performance.now();
}

function openInventory() {
  game.mode = 'paused';
  input.releaseLock();
  ui.inventoryPanel(inventory, (id) => {
    useItem(id);
    ui.inventoryPanel(inventory, () => {});
  });
}

function openCrafting() {
  game.mode = 'paused';
  input.releaseLock();
  ui.craftingPanel(inventory, (id) => {
    const recipe = inventory.craft(id);
    if (!recipe) return false;
    audio.play('craft');
    ui.toast(`Crafted ${recipe.label}`);
    return true;
  });
}

function openMap() {
  game.mode = 'paused';
  input.releaseLock();
  ui.mapPanel({
    zones: ZONES.map((z) => ({ name: z.name, current: z.id === game.zone.id, discovered: game.discovered.has(z.id) })),
    distance: player.state.distanceTravelled,
    questsDone: quests.completed,
    questsTotal: quests.quests.length,
    items: game.itemsCollected,
    atlas,
  });
}

function backToTitle() {
  game.mode = 'title';
  ui.closePanel();
  ui.hideEnding();
  ui.showHud(false);
  ui.showTitle(true);
  ui.setBest(Number(localStorage.getItem(BEST_KEY) ?? 0));
  rig.reset();
  player.respawn(0, 52);
  input.releaseLock();
}

// ---- Button wiring
ui.el.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  audio.init();
  audio.resume();
  audio.play('click');

  if (target.dataset.act) {
    switch (target.dataset.act) {
      case 'play': startGame(true); break;
      case 'continue': startGame(false); break;
      case 'settings': ui.settingsPanel(settings, () => { applySettings(); }); break;
      case 'credits': ui.creditsPanel(); break;
      default: break;
    }
    return;
  }
  if (target.dataset.pause) {
    switch (target.dataset.pause) {
      case 'resume': resumeGame(); break;
      case 'settings': ui.settingsPanel(settings, () => { applySettings(); }); break;
      case 'restart': startGame(true); break;
      case 'menu': backToTitle(); break;
      default: break;
    }
    return;
  }
  if (target.dataset.end) {
    if (target.dataset.end === 'retry') startGame(true);
    else backToTitle();
  }
});

// Esc closes a panel, or opens the pause menu while playing.
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Escape') return;
  if (ui.panelOpen()) {
    if (game.mode === 'paused') resumeGame();
    else { ui.closePanel(); }
    return;
  }
  if (game.mode === 'playing') pauseGame();
  else if (game.mode === 'paused') resumeGame();
});

// ---- Resize
window.addEventListener('resize', () => {
  view.resize();
  post.setSize(view.width, view.height, view.pixelRatio);
  particles.setPixelRatio(view.pixelRatio);
});

// ---- The loop
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - game.lastFrame) / 1000;
  game.lastFrame = now;
  const dt = Math.min(MAX_FRAME, Math.max(0, raw));

  if (game.mode === 'playing') {
    game.elapsed += dt;
    // Fixed-step the simulation so physics and AI are frame-rate independent.
    game.accumulator += dt;
    let steps = 0;
    while (game.accumulator >= STEP && steps < 4) {
      stepGame(STEP);
      game.accumulator -= STEP;
      steps += 1;
    }
  } else {
    stepGame(dt);
  }

  // Sky and sun follow the player so shadows stay in the frustum.
  sky.update(dt, player.state.pos, game.time, game.danger);
  // The reflections follow the palette toward dusk, a few times a run rather than every frame.
  environment.update(sky.dusk);
  terrain.update(dt, game.time);
  for (const pickup of pickups) {
    if (pickup.taken) continue;
    pickup.spin += dt * 1.5;
    pickup.mesh.rotation.y = pickup.spin;
    pickup.mesh.position.y = pickup.baseY + Math.sin(game.time * 1.8 + pickup.x) * 0.06;
  }
  // The campfire flame flickers.
  if (handles.campfire?.flame) {
    const s = 0.86 + Math.sin(game.time * 11) * 0.1 + Math.sin(game.time * 23.7) * 0.05;
    handles.campfire.flame.scale.set(s, s * 1.12, s);
  }
  // The mill wheel turns.
  if (handles.millWheel) handles.millWheel.rotation.z += dt * 0.55;
  // Gates swing smoothly toward their target.
  for (const gate of [handles.gateYard]) {
    if (!gate) continue;
    const left = gate.group.userData.leftLeaf;
    const right = gate.group.userData.rightLeaf;
    if (left) left.rotation.y += ((gate.open ? 1.25 : 0) - left.rotation.y) * Math.min(1, dt * 3.2);
    if (right) right.rotation.y += ((gate.open ? -1.25 : 0) - right.rotation.y) * Math.min(1, dt * 3.2);
  }

  // The bird's feet on the ground: the small dark pool a shadow map is too coarse to give.
  contact.update(player.state.pos, player.state.grounded ? 0 : 1);
  contact.setVisible(game.mode !== 'title');

  particles.update(dt);

  // The post chain always runs: it owns the tone curve, so a frame looks the same at every quality
  // tier. The tier decides which of the expensive passes (SSAO, bloom) feed it.
  post.render(scene, camera, game.time, view.quality);
}

// ---- Boot
function boot() {
  wireWorld();
  ui.setLoading(0.35);
  rig.faceHeading(Math.PI);
  rig.update(0.016, player.state.pos, { yaw: 0, pitch: 0 }, 0, false);
  ui.setLoading(0.7);

  // Compile shaders before the first frame so the title screen does not hitch.
  try {
    view.renderer.compile(scene, camera);
  } catch { /* a compile warning is not fatal */ }
  ui.setLoading(1);
  ui.setBest(Number(localStorage.getItem(BEST_KEY) ?? 0));
  ui.showTitle(true);
  ui.showHud(false);

  // A tiny debug surface for the harness and for QA: the game exposes what it is doing.
  window.__turkey = {
    game, player, quests, inventory, enemies, handles, flags, traps, pickups,
    step: (n = 1) => { for (let i = 0; i < n; i += 1) stepGame(STEP); },
    start: (fresh = true) => startGame(fresh),
    finish,
    teleport: (x, z) => { player.state.pos.set(x, groundHeightAt(x, z), z); },
    grant: (id, n = 1) => inventory.add(id, n),
    throwDistraction,
    scene, camera, view, rig, sky, terrain, collision, interaction, audio, particles, ui,
    post, environment, kitchen, THREE,
  };

  game.lastFrame = performance.now();
  requestAnimationFrame(frame);

  // The screenshot harness drives the game through ?shot=.
  if (SHOT) {
    import('./shots.js').then((mod) => mod.stageShot(SHOT, window.__turkey));
  }
}

boot();
