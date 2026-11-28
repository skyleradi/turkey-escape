// The eight missions, as data plus a small runner. A quest is a title, a hint, a predicate that
// says whether it is done, and an optional list of sub-objectives the HUD ticks off. The runner
// watches the predicates each frame and fires the completion callbacks in order.
import { QUEST_ORDER, SCORE } from '../config.js';

/**
 * Build the quest list against the live world. `refs` carries the handles the world builder
 * returned plus the player, inventory and a few flags the game sets.
 */
export function createQuests(refs) {
  const { player, inventory, handles, flags } = refs;
  const quests = [];
  const listeners = [];
  let activeIndex = 0;
  let completed = 0;

  function quest(id, title, hint, done, objectives = []) {
    quests.push({ id, title, hint, done, objectives, complete: false, notified: false });
  }

  // 1 — Escape the cage. The pen gate opens with the pick, or with the key if you found it.
  quest(
    'pen',
    'Get out of the pen',
    'The latch is wired shut. Something metal would pry it.',
    () => handles.pen.gateOpen,
    [
      { text: 'Find something to pry the latch', done: () => inventory.has('pick') || inventory.has('key') },
      { text: 'Open the pen gate', done: () => handles.pen.gateOpen },
    ],
  );

  // 2 — Cross the farmyard and get through the yard gate.
  quest(
    'yard',
    'Get out of the farmyard',
    'The yard gate is chained. Hale keeps the key on him, or in his shed.',
    () => handles.gateYard.open,
    [
      { text: 'Find the barn key', done: () => inventory.has('key') },
      { text: 'Open the yard gate', done: () => handles.gateYard.open },
    ],
  );

  // 3 — Through the wood, past the dog.
  quest(
    'wood',
    'Cross Ridgeback Wood',
    'The dog works the treeline. Move quiet, use the bushes, and find the wood gate.',
    () => handles.gateForest.open,
    [
      { text: 'Gather wood, rope and cloth', done: () => inventory.has('wood') && inventory.has('rope') },
      { text: 'Open the wood gate', done: () => handles.gateForest.open },
    ],
  );

  // 4 — Disarm a hunter's trap.
  quest(
    'traps',
    'Disarm the hunter traps',
    'Spring traps on the trails. An improvised pick will hold the jaw open.',
    () => flags.trapsDisarmed >= 2,
    [
      { text: 'Craft an improvised pick', done: () => inventory.has('pick') },
      { text: 'Disarm two traps', done: () => flags.trapsDisarmed >= 2 },
    ],
  );

  // 5 — Build and use a distraction.
  quest(
    'distraction',
    'Make a distraction',
    'Corn, feathers and a length of rope. Throw it and something else becomes interesting.',
    () => flags.distractionsUsed >= 1,
    [
      { text: 'Craft a corn decoy', done: () => inventory.has('distraction') || flags.distractionsUsed > 0 },
      { text: 'Throw it near an enemy', done: () => flags.distractionsUsed >= 1 },
    ],
  );

  // 6 — Cross the mill race.
  quest(
    'crossing',
    'Cross Cold Mill',
    'The race is too wide to jump. Three planks and a rope make a deck.',
    () => handles.bridge.placed || flags.crossedByLog,
    [
      { text: 'Craft a plank bundle', done: () => inventory.has('plank') || handles.bridge.placed },
      { text: 'Lay the crossing', done: () => handles.bridge.placed },
    ],
  );

  // 7 — Through the ruins, find the tunnel.
  quest(
    'ruins',
    'Search the Ashby ruins',
    'Somebody lived here. Somebody left in a hurry. Look for a way under the bank.',
    () => flags.ruinsSearched >= 2,
    [
      { text: 'Search two ruined buildings', done: () => flags.ruinsSearched >= 2 },
      { text: 'Find the tunnel mouth', done: () => flags.tunnelFound },
    ],
  );

  // 9 — The kitchen. The last zone, and the only one with a fire in it.
  quest(
    'kitchen',
    'Get past the kitchen',
    'The cook is between you and the road. The oven is lit and the knives are sharp.',
    () => flags.kitchenPassed,
    [
      { text: 'Reach the kitchen yard', done: () => flags.kitchenReached },
      { text: 'Get past the oven without burning', done: () => flags.kitchenPassed },
    ],
  );

  // 10 — The final escape. Any of the routes closes it.
  quest(
    'road',
    'Reach the road',
    'Route 9 is past the hunters. The gate, the tunnel, or the truck — pick one.',
    () => player.state.escaped,
    [
      { text: 'Get past the hunters', done: () => handles.gateHighway.open || handles.tunnel.dug },
      { text: 'Escape', done: () => player.state.escaped },
    ],
  );

  function active() {
    return quests[activeIndex] ?? null;
  }

  /** Advance: mark finished quests and move the pointer. Called once a frame. */
  function update() {
    let changed = false;
    for (let i = 0; i < quests.length; i += 1) {
      const q = quests[i];
      if (q.complete) continue;
      if (q.done()) {
        q.complete = true;
        completed += 1;
        changed = true;
        for (const fn of listeners) fn('complete', q);
        // Only advance the pointer past the active quest; a later quest completing early (a
        // shortcut, say) still counts but does not skip the story.
        while (activeIndex < quests.length && quests[activeIndex].complete) activeIndex += 1;
      }
    }
    return changed;
  }

  function onEvent(fn) {
    listeners.push(fn);
  }

  function snapshot() {
    return {
      activeIndex,
      completed,
      quests: quests.map((q) => ({
        id: q.id,
        title: q.title,
        hint: q.hint,
        complete: q.complete,
        objectives: q.objectives.map((o) => ({ text: o.text, done: o.done() })),
      })),
    };
  }

  function score() {
    return completed * SCORE.perQuest;
  }

  return {
    quests,
    update,
    active,
    onEvent,
    snapshot,
    score,
    get completed() { return completed; },
    get activeIndex() { return activeIndex; },
    order: QUEST_ORDER,
  };
}
