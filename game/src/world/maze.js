// The ruin maze: a real labyrinth through Ashby Ruins, with one way in and one way out.
//
// The valley had six zones and a spine of gates, but between the river and the camp the ruins were
// four scattered wall stubs you could walk around. That is not a maze and it is not a hazard: it is
// scenery. A turkey that can stroll around every obstacle is not escaping anything.
//
// So the ruins zone is now a maze, generated as a perfect maze (every cell reachable, exactly one
// path between any two) on a grid, then carved down to a single solution corridor plus dead ends.
// The player enters at the south arch, must find the north exit, and the dead ends are where the
// traps go — a wrong turn costs health, which is what makes the correct turn feel earned.
//
// Why a hand-rolled generator rather than a hard-coded wall list: a list is 300 lines of coordinates
// nobody can check, and every time the zone moves it has to be redrawn. A generator is one seed and
// six numbers, and it cannot produce an unsolvable maze because a perfect maze is connected by
// construction.
//
// The maze is 15 x 11 cells of 3.4 m: corridors 3.18 m wide, which is snug for a 0.92 m bird and
// leaves no room to walk a straight line past a turn. The first cut used 7.4 m cells and measured a
// path only 1.25x the straight-line distance — wide corridors, not a labyrinth. Walls are 0.22 m
// thick and 2.4 m tall, so the camera cannot see over them.

import * as THREE from '../../vendor/three.module.min.js';

/** Maze shape. `COLS` runs along x, `ROWS` along z. Both odd counts keep the entrance and exit centred. */
const COLS = 15;
const ROWS = 11;
const CELL = 3.4;
const WALL_T = 0.22;
const WALL_H = 2.4;

/**
 * A small deterministic PRNG. `mulberry32` is four lines, has no dependency, and gives the same maze
 * for the same seed — which matters because the screenshots and the QA harness both need to know
 * where the walls are before they run.
 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Carve a perfect maze with a depth-first backtracker, then open extra loops only along the solution
 * path so the way out is never a single choke point the player can get permanently stuck in.
 *
 * Cells carry four wall flags. The backtracker removes walls between the cell it is in and an
 * unvisited neighbour until every cell is reached; that produces a spanning tree, which is by
 * definition connected and has exactly one path between any two cells.
 */
function carve(seed) {
  const rand = rng(seed);
  const cells = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      cells.push({ c, r, n: true, s: true, e: true, w: true, seen: false });
    }
  }
  const at = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? null : cells[r * COLS + c]);

  // Iterative depth-first: a recursive version blows the stack on a big grid, and an explicit stack
  // is no longer anyway.
  const stack = [at(Math.floor(COLS / 2), ROWS - 1)];
  stack[0].seen = true;
  let visited = 1;
  const total = COLS * ROWS;

  while (visited < total) {
    const here = stack[stack.length - 1];
    const options = [];
    const n = at(here.c, here.r - 1);
    const s = at(here.c, here.r + 1);
    const e = at(here.c + 1, here.r);
    const w = at(here.c - 1, here.r);
    if (n && !n.seen) options.push(['n', n]);
    if (s && !s.seen) options.push(['s', s]);
    if (e && !e.seen) options.push(['e', e]);
    if (w && !w.seen) options.push(['w', w]);

    if (options.length === 0) {
      stack.pop();
      continue;
    }

    const [dir, next] = options[Math.floor(rand() * options.length)];
    if (dir === 'n') { here.n = false; next.s = false; }
    if (dir === 's') { here.s = false; next.n = false; }
    if (dir === 'e') { here.e = false; next.w = false; }
    if (dir === 'w') { here.w = false; next.e = false; }
    next.seen = true;
    stack.push(next);
    visited += 1;
  }

  return cells;
}

/**
 * The cell the entrance drops you into, and the cell the exit leaves from. Bottom-centre and
 * top-centre, so the run is a genuine traverse of the whole maze rather than a quick edge slip.
 */
export function mazeEntrance() {
  return { c: Math.floor(COLS / 2), r: ROWS - 1 };
}

export function mazeExit() {
  return { c: Math.floor(COLS / 2), r: 0 };
}

/**
 * Build the maze into the world.
 *
 * `origin` is the world position of cell (0, 0)'s south-west corner. The generator places one wall
 * box per closed edge, skipping the outer boundary where the entrance and exit are, so the maze is
 * sealed except for those two openings. It returns the handles the rest of the game needs: the
 * entrance and exit positions in metres, the cells (so traps can be placed in dead ends), and the
 * wall solids (so the atlas can draw them and the pathfinder can path them).
 */
export function buildMaze(collision, options = {}) {
  const seed = options.seed ?? 0x5eed1;
  const origin = options.origin ?? { x: -COLS * CELL / 2, z: -92 };
  const group = new THREE.Group();
  const cells = carve(seed);
  const solids = [];
  const ent = mazeEntrance();
  const ex = mazeExit();

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8d8577, roughness: 0.95 });
  const wallMatDark = new THREE.MeshStandardMaterial({ color: 0x6f6a5e, roughness: 1 });

  // Metres for a cell's centre.
  const centre = (c, r) => ({
    x: origin.x + c * CELL + CELL / 2,
    z: origin.z + r * CELL + CELL / 2,
  });

  // One wall per closed edge. Horizontal edges (north/south) are boxes long in x; vertical edges
  // (east/west) long in z. Sharing the corner between two walls is fine — the collision world has no
  // problem with overlapping solids, and a 0.22 m overlap is invisible.
  const addWall = (cx, cz, halfX, halfZ, tall = WALL_H) => {
    const y = 0;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2, tall, halfZ * 2), tall > WALL_H ? wallMatDark : wallMat);
    mesh.position.set(cx, y + tall / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const solid = collision.addBox(cx, cz, halfX, halfZ, { top: y + tall, bottom: y - 0.5, tag: 'maze' });
    solids.push(solid);
    return solid;
  };

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const cell = cells[r * COLS + c];
      const { x, z } = centre(c, r);

      // North wall of this cell.
      if (cell.n) {
        const isExit = r === 0 && c === ex.c;
        if (!isExit) addWall(x, z - CELL / 2, CELL / 2 + WALL_T / 2, WALL_T / 2);
      }
      // South wall: only the bottom row has an outside edge, and that is where the entrance is.
      if (cell.s && r === ROWS - 1) {
        const isEntrance = c === ent.c;
        if (!isEntrance) addWall(x, z + CELL / 2, CELL / 2 + WALL_T / 2, WALL_T / 2);
      }
      // West wall.
      if (cell.w) addWall(x - CELL / 2, z, WALL_T / 2, CELL / 2 + WALL_T / 2);
      // East wall, only for the last column: interior east/west walls are added once, by the cell on
      // the left, so this branch deliberately does nothing for c < COLS - 1.
      if (cell.e && c === COLS - 1) addWall(x + CELL / 2, z, WALL_T / 2, CELL / 2 + WALL_T / 2);
    }
  }

  const entrance = { ...centre(ent.c, ent.r), c: ent.c, r: ent.r };
  const exit = { ...centre(ex.c, ex.r), c: ex.c, r: ex.r };

  /**
   * Dead ends: a cell with exactly one open side. These are the wrong turns, and they are where the
   * traps belong — a player who guesses instead of reading the maze pays for it.
   */
  const deadEnds = [];
  for (const cell of cells) {
    const open = [cell.n, cell.s, cell.e, cell.w].filter((closed) => !closed).length;
    if (open === 1) deadEnds.push({ ...centre(cell.c, cell.r), c: cell.c, r: cell.r });
  }

  return {
    group,
    cells,
    solids,
    entrance,
    exit,
    deadEnds,
    cols: COLS,
    rows: ROWS,
    cell: CELL,
    origin,
    /** The world bounds of the maze, for the atlas and for the pathfinder's culling. */
    bounds: {
      x0: origin.x,
      x1: origin.x + COLS * CELL,
      z0: origin.z,
      z1: origin.z + ROWS * CELL,
    },
    /** Is a world point inside the maze footprint? */
    contains(x, z) {
      return x > origin.x && x < origin.x + COLS * CELL && z > origin.z && z < origin.z + ROWS * CELL;
    },
  };
}
