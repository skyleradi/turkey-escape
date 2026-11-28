// Interaction: the game finds the one thing near the bird that pressing E would do, and says so.
// Every interactable is a plain object with a position, a radius, a label and an action, so a gate,
// a pickup, a hiding spot and a trap all go through the same path.
import * as THREE from '../../vendor/three.module.min.js';

/**
 * @param {object} deps { player, collision, inventory, quests, onToast, onSound, world }
 */
export function createInteraction(deps) {
  const targets = [];
  let current = null;

  /** Register something the player can use. */
  function add(target) {
    targets.push(target);
    return target;
  }

  function remove(target) {
    const index = targets.indexOf(target);
    if (index >= 0) targets.splice(index, 1);
  }

  function clear() {
    targets.length = 0;
    current = null;
  }

  /**
   * The nearest usable thing, by distance to the bird and within its own reach. Hiding spots win
   * ties because when you are being chased you want the bush, not the crate you cannot open.
   */
  function findBest() {
    const p = deps.player.state;
    let best = null;
    let bestScore = Infinity;
    for (const t of targets) {
      if (t.disabled) continue;
      if (t.available && !t.available()) continue;
      const dx = t.x - p.pos.x;
      const dz = t.z - p.pos.z;
      const reach = t.radius ?? 2.1;
      let d = Math.hypot(dx, dz);
      // A long thing (a bridge deck, a fence run) is reachable from anywhere along its length.
      if (t.reachFrom && t.reachFrom.halfLength) {
        const along = Math.max(0, Math.abs(dz) - t.reachFrom.halfLength);
        d = Math.hypot(dx, along);
      }
      if (d > reach) continue;
      // Height matters: a gate on a wall is not reachable from a rooftop.
      if (t.y !== undefined && Math.abs(t.y - p.pos.y) > 4.0) continue;
      let score = d / reach;
      if (t.priority) score -= t.priority;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  /** Refresh the current target; returns it so the HUD can show its prompt. */
  function update() {
    current = findBest();
    if (current && current.onFocus) current.onFocus();
    return current;
  }

  /** Do the thing. Returns true when something happened. */
  function activate() {
    if (!current) return false;
    const target = current;
    const result = target.action ? target.action(deps) : false;
    if (result !== false) {
      if (deps.onSound && target.sound) deps.onSound(target.sound);
      if (target.once) remove(target);
    }
    return result !== false;
  }

  return { add, remove, clear, update, activate, get current() { return current; }, targets };
}

/** A pickup as an interactable: walk up and press E (or just walk over it, for corn). */
export function pickupTarget(pickup, inventory, onCollect) {
  return {
    x: pickup.x,
    z: pickup.z,
    radius: 1.9,
    priority: 0.35,
    label: () => `Collect ${pickup.label ?? pickup.id}`,
    sound: 'pickup',
    once: true,
    action: () => {
      if (pickup.taken) return false;
      pickup.taken = true;
      const id = pickup.kind === 'truckKey' ? 'truckKey' : pickup.id;
      inventory.add(id, pickup.amount);
      pickup.mesh.visible = false;
      onCollect(id, pickup.amount, pickup);
      return true;
    },
  };
}

/** A gate that opens when you have the thing it wants. */
export function gateTarget(gate, requirements, onOpen, messages) {
  return {
    x: gate.x,
    z: gate.z,
    y: gate.baseY,
    radius: 4.2,
    priority: 0.6,
    label: () => (gate.open ? 'Gate is open' : (requirements.check() ? `Open ${gate.name ?? 'gate'}` : `${gate.name ?? 'Gate'} — locked`)),
    sound: 'gate',
    available: () => !gate.open,
    action: () => {
      if (gate.open) return false;
      if (!requirements.check()) {
        messages.push(requirements.hint);
        return false;
      }
      gate.open = true;
      onOpen(gate);
      return true;
    },
  };
}

/** A hiding spot: press E to duck in, press E again to come out. */
export function hidingTarget(spot, player) {
  return {
    x: spot.x,
    z: spot.z,
    radius: 2.0,
    priority: 0.9,
    label: () => (player.state.hidden ? 'Leave hiding place' : `Hide (${spot.kind})`),
    sound: 'hide',
    action: () => {
      if (player.state.hidden) {
        player.state.hidden = false;
        player.state.hideSpot = null;
        player.state.inBush = false;
        return true;
      }
      player.state.hidden = true;
      player.state.hideSpot = spot;
      player.state.inBush = spot.kind === 'bush';
      return true;
    },
  };
}

/** A trap: needs the trap disabler (or a pick) and pays out scrap. */
export function trapTarget(trap, inventory, onDisarm, messages) {
  return {
    x: trap.x,
    z: trap.z,
    radius: 2.2,
    priority: 0.7,
    label: () => (trap.disarmed ? 'Trap disabled' : (inventory.has('pick') ? 'Disable trap (pick)' : 'Disable trap — need a pick')),
    sound: 'trap',
    available: () => !trap.disarmed,
    action: () => {
      if (trap.disarmed) return false;
      if (!inventory.has('pick')) {
        messages.push('The spring is too stiff for a beak. Craft an improvised pick.');
        return false;
      }
      trap.disarmed = true;
      onDisarm(trap);
      return true;
    },
  };
}

/** A bridge that needs the plank bundle. */
export function bridgeTarget(bridge, inventory, onPlace, messages) {
  return {
    x: bridge.x,
    z: bridge.z,
    // The deck is long; its reach is measured to the near end, not the centre.
    radius: 4.6,
    reachFrom: { halfLength: 13.5 },
    priority: 0.7,
    label: () => (bridge.placed ? 'Crossing is sound' : (inventory.has('plank') ? 'Lay the plank bundle' : 'The race is too wide — need planks')),
    sound: 'build',
    available: () => !bridge.placed,
    action: () => {
      if (bridge.placed) return false;
      if (!inventory.has('plank')) {
        messages.push('Three planks and a rope would span it. Craft a plank bundle.');
        return false;
      }
      inventory.remove('plank', 1);
      bridge.placed = true;
      onPlace(bridge);
      return true;
    },
  };
}

/** The tunnel mouth: needs the half-shovel. */
export function tunnelTarget(tunnel, inventory, onDig, messages) {
  return {
    x: tunnel.x,
    z: tunnel.z,
    y: tunnel.baseY,
    radius: 4.0,
    priority: 0.7,
    label: () => (tunnel.dug ? 'The tunnel is open' : (inventory.has('shovel') ? 'Dig out the tunnel' : 'Packed earth — need a shovel')),
    sound: 'dig',
    available: () => !tunnel.dug,
    action: () => {
      if (tunnel.dug) return false;
      if (!inventory.has('shovel')) {
        messages.push('The earth is packed hard. Craft a half-shovel from scrap.');
        return false;
      }
      tunnel.dug = true;
      onDig(tunnel);
      return true;
    },
  };
}

/** The truck: needs the truck key, and it is the last door in the game. */
export function truckTarget(truck, inventory, onDrive, messages) {
  return {
    x: truck.x,
    z: truck.z,
    radius: 3.2,
    priority: 0.8,
    label: () => (inventory.has('truckKey') ? 'Get in the truck' : 'Truck — keys are missing'),
    sound: 'truck',
    action: () => {
      if (!inventory.has('truckKey')) {
        messages.push("The keys are on the camp table, and the camp is awake.");
        return false;
      }
      onDrive(truck);
      return true;
    },
  };
}

export { THREE };
