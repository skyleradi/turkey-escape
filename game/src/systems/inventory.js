// Inventory: a small stack of item ids with counts, and the recipes that consume them. Pure data
// operations, no DOM, so it can be unit-tested and driven by a menu without touching the renderer.
import { ITEMS, RECIPES } from '../config.js';

export function createInventory() {
  const counts = new Map();
  const listeners = [];

  function changed() {
    for (const fn of listeners) fn(counts);
  }

  function add(id, n = 1) {
    if (!ITEMS[id]) return 0;
    const before = counts.get(id) ?? 0;
    const after = before + n;
    counts.set(id, after);
    if (after !== before) changed();
    return after;
  }

  function remove(id, n = 1) {
    const before = counts.get(id) ?? 0;
    if (before < n) return false;
    if (before === n) counts.delete(id);
    else counts.set(id, before - n);
    changed();
    return true;
  }

  function has(id, n = 1) {
    return (counts.get(id) ?? 0) >= n;
  }

  function count(id) {
    return counts.get(id) ?? 0;
  }

  /** Is a recipe payable right now? */
  function canCraft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    return Object.entries(recipe.cost).every(([id, n]) => has(id, n));
  }

  /** Pay a recipe's cost and add its output. Returns the recipe, or null. */
  function craft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe || !canCraft(recipeId)) return null;
    for (const [id, n] of Object.entries(recipe.cost)) remove(id, n);
    add(recipe.out, 1);
    return recipe;
  }

  /** Everything held, in the config's display order, for the inventory panel. */
  function list() {
    const order = Object.keys(ITEMS);
    const out = [];
    for (const id of order) {
      const n = counts.get(id) ?? 0;
      if (n > 0) out.push({ id, count: n, ...ITEMS[id] });
    }
    return out;
  }

  function totalItems() {
    let total = 0;
    for (const n of counts.values()) total += n;
    return total;
  }

  function serialise() {
    return Object.fromEntries(counts);
  }

  function load(data) {
    counts.clear();
    if (data && typeof data === 'object') {
      for (const [id, n] of Object.entries(data)) {
        if (ITEMS[id] && typeof n === 'number' && n > 0) counts.set(id, Math.floor(n));
      }
    }
    changed();
  }

  function clear() {
    counts.clear();
    changed();
  }

  function onChange(fn) {
    listeners.push(fn);
  }

  return { add, remove, has, count, canCraft, craft, list, totalItems, onChange, serialise, load, clear, counts };
}
