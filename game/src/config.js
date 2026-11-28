// Every number that decides how the game feels, in one place. Distances are metres, times are
// seconds, angles are radians.

export const STEP = 1 / 60;
export const MAX_FRAME = 0.1;

/** The turkey's own movement. */
export const MOVE = Object.freeze({
  walk: 2.35,
  run: 4.6,
  sprint: 6.9,
  sneak: 1.25,
  accel: 16,
  decel: 20,
  turnRate: 11,
  jumpSpeed: 5.1,
  gravity: -17.5,
  glideFall: -1.5,
  glideStamina: 13,
  radius: 0.46,
  height: 1.05,
  stepUp: 0.55,
});

/** Stamina and hunger: sprinting and gliding cost, food pays back. */
export const SURVIVAL = Object.freeze({
  maxHealth: 100,
  maxStamina: 100,
  maxHunger: 100,
  sprintDrain: 19,
  glideDrain: 26,
  jumpDrain: 7,
  staminaRegen: 15,
  regenDelay: 0.75,
  hungerDrain: 0.42,
  starveDamage: 1.1,
  healthRegen: 1.5,
});

/** How the world decides it can see you. */
export const STEALTH = Object.freeze({
  /** Metres a walker is spotted at in the open, per posture multiplier. */
  sightRange: 26,
  sightRangeSneak: 11,
  fovCos: Math.cos(1.12),
  peripheroCos: Math.cos(1.55),
  /** Detection fills per second at point-blank in the open, scaled by the rest. */
  detectRate: 1.35,
  detectDecay: 0.55,
  suspiciousAt: 0.28,
  alertedAt: 0.62,
  chaseAt: 0.95,
  bushConceal: 0.22,
  hideConceal: 0.02,
  darkConceal: 0.55,
  noiseRun: 16,
  noiseSprint: 24,
  noiseWalk: 7,
  noiseSneak: 1.5,
  noiseDecay: 9,
});

/** Enemy brains. */
export const AI = Object.freeze({
  farmer: { speed: 2.5, chaseSpeed: 4.35, sight: 24, hearing: 20, memory: 6.5, turnRate: 3.6, captureRange: 1.5, damage: 34, label: 'Farmer Hale' },
  dog: { speed: 3.4, chaseSpeed: 6.4, sight: 17, hearing: 34, memory: 9, turnRate: 5.6, captureRange: 1.35, damage: 26, label: 'Rust the dog' },
  hunter: { speed: 2.3, chaseSpeed: 4.9, sight: 30, hearing: 26, memory: 7, turnRate: 3.2, captureRange: 1.5, damage: 44, label: 'Hunter' },
  searchRadius: 13,
  giveUp: 11,
});

/** Crafting: what the wood and the ruins give, and what it buys. */
export const ITEMS = Object.freeze({
  wood: { name: 'Wood', icon: '🪵', desc: 'Split planks and branches. Builds a crossing, feeds a fire.' },
  stone: { name: 'Stone', icon: '🪨', desc: 'River cobbles. A heavy weight, a blunt edge.' },
  rope: { name: 'Rope', icon: '🪢', desc: 'Twine from the coop. Ties, hauls and lowers.' },
  cloth: { name: 'Cloth', icon: '🧣', desc: 'Sacking and rag. Muffles a sound or a smell.' },
  metal: { name: 'Metal scrap', icon: '⚙️', desc: 'A sprung hinge. Bends into a pick or a blade.' },
  feather: { name: 'Feather', icon: '🪶', desc: 'Your own moult. Light, warm, a good decoy.' },
  herb: { name: 'Herb', icon: '🌿', desc: 'Bitter leaf from the ridge. Staunches a wound.' },
  corn: { name: 'Corn', icon: '🌽', desc: 'Dried feed corn. Eats hunger, buys a friend.' },
  bone: { name: 'Bone', icon: '🦴', desc: 'A picked-clean rib. Thin, hard, pries a hasp.' },
  key: { name: 'Barn key', icon: '🗝️', desc: "Hale's key on a bootlace. Opens the yard gate." },
  pick: { name: 'Improvised pick', icon: '🔧', desc: 'Metal scrap filed to a point. A lock has no answer to it.' },
  plank: { name: 'Plank bundle', icon: '🪵', desc: 'Four planks lashed square: a bridge deck for one.' },
  distraction: { name: 'Corn decoy', icon: '🎯', desc: 'Corn on a rope. Throw it and something else is interesting.' },
  smoke: { name: 'Smoke bundle', icon: '💨', desc: 'Green wood and cloth. Burns dirty and blinds a clearing.' },
  poultice: { name: 'Herb poultice', icon: '🩹', desc: 'Herb and cloth. Closes a wound where you stand.' },
  shovel: { name: 'Half-shovel', icon: '⛏️', desc: 'A rusted blade off the tractor. Digs the tunnel mouth.' },
  truckKey: { name: 'Truck key', icon: '🔑', desc: 'Off the hunter camp table. Route 9, if the tank is not dry.' },
});

/** Recipes the crafting bench offers, in show order. */
export const RECIPES = Object.freeze([
  { id: 'pick', out: 'pick', label: 'Improvised pick', cost: { metal: 1, stone: 1 }, hint: 'Pries a hasp the key will not.' },
  { id: 'plank', out: 'plank', label: 'Plank bundle', cost: { wood: 3, rope: 1 }, hint: 'A deck across the mill race.' },
  { id: 'distraction', out: 'distraction', label: 'Corn decoy', cost: { corn: 1, feather: 2, rope: 1 }, hint: 'A throw that buys you eight seconds.' },
  { id: 'smoke', out: 'smoke', label: 'Smoke bundle', cost: { wood: 1, cloth: 2, herb: 1 }, hint: 'Breaks line of sight in a clearing.' },
  { id: 'poultice', out: 'poultice', label: 'Herb poultice', cost: { herb: 2, cloth: 1 }, hint: 'Heals 34 on the spot.' },
  { id: 'rope', out: 'rope', label: 'Twist rope', cost: { cloth: 2, feather: 1 }, hint: 'Turns rag into rope.' },
  { id: 'shovel', out: 'shovel', label: 'Half-shovel', cost: { metal: 2, wood: 1 }, hint: 'For the tunnel behind the ruins.' },
]);

/** What using a carried item does. */
export const USE = Object.freeze({
  corn: { hunger: 30, health: 4, text: 'Ate the corn.' },
  herb: { health: 9, text: 'Chewed the leaf. Bitter, but it helps.' },
  poultice: { health: 34, text: 'Bound the wound.' },
});

export const SCORE = Object.freeze({
  perMetre: 1.6,
  perItem: 40,
  perQuest: 350,
  perCraft: 120,
  undetectedBonus: 900,
  perSecondLeft: 3,
  routeBonus: 700,
});

/** The six beats of the escape, in order. */
export const QUEST_ORDER = ['pen', 'yard', 'wood', 'crossing', 'ruins', 'camp', 'kitchen', 'road'];

export const BEST_KEY = 'turkey-escape.best.v1';
export const SAVE_KEY = 'turkey-escape.save.v1';

export const LIVES = 3;
