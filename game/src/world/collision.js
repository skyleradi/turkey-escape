// The collision world: a flat list of circles (trees, posts, barrels), boxes (walls, crates,
// vehicles) and one height function. Movement resolves against them in two passes so sliding
// along a fence feels smooth instead of sticky.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt, halfWidthAt } from './zones.js';

export function createCollision() {
  const circles = [];
  const boxes = [];

  /** A solid upright cylinder: trees, posts, barrels, hay bales. */
  function addCircle(x, z, radius, options = {}) {
    const solid = {
      x, z, radius,
      top: options.top ?? 12,
      bottom: options.bottom ?? -4,
      blockSight: options.blockSight !== false,
      tag: options.tag ?? 'prop',
    };
    circles.push(solid);
    return solid;
  }

  /** An axis-aligned box in world space: walls, fences, crates, trucks. */
  function addBox(cx, cz, halfX, halfZ, options = {}) {
    const solid = {
      cx, cz, halfX, halfZ,
      yaw: options.yaw ?? 0,
      top: options.top ?? 3,
      bottom: options.bottom ?? 0,
      blockSight: options.blockSight !== false,
      tag: options.tag ?? 'wall',
    };
    boxes.push(solid);
    return solid;
  }

  /** A fence run as a chain of thin boxes between two points. */
  function addFence(x1, z1, x2, z2, options = {}) {
    const made = [];
    const steps = Math.max(1, Math.round(Math.hypot(x2 - x1, z2 - z1) / 2.4));
    for (let i = 0; i < steps; i += 1) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const ax = x1 + (x2 - x1) * t0;
      const az = z1 + (z2 - z1) * t0;
      const bx = x1 + (x2 - x1) * t1;
      const bz = z1 + (z2 - z1) * t1;
      made.push(addBox((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) / 2 + 0.09, Math.abs(bz - az) / 2 + 0.09, options));
    }
    return made;
  }

  /**
   * Slide a circle of `radius` from (x,z) by (dx,dz). Returns the resolved position and whether
   * anything was hit. Two passes: X then Z, so a glancing push still slides.
   */
  function move(x, z, dx, dz, radius, y) {
    let nx = x + dx;
    let nz = z + dz;
    let hitX = false;
    let hitZ = false;

    // Hold every mover inside the valley. The terrain ends at halfWidthAt(z), but nothing used to
    // enforce it, so an actor could walk off the world entirely - measured: a probe walked to x = 120
    // past every wall. Clamping here rather than in the player fixes it for every actor at once.
    {
      const limit = Math.max(20, halfWidthAt(nz) - 1.5);
      const clampedX = Math.max(-limit, Math.min(limit, nx));
      if (clampedX !== nx) { nx = clampedX; hitX = true; }
      // North and south ends of the valley, from the zone table.
      if (nz > 78) { nz = 78; hitZ = true; }
      if (nz < -172) { nz = -172; hitZ = true; }
    }

    for (let pass = 0; pass < 2; pass += 1) {
      for (const c of circles) {
        if (y > c.top || y + 1.6 < c.bottom) continue;
        const ox = nx - c.x;
        const oz = nz - c.z;
        const minDist = radius + c.radius;
        const d2 = ox * ox + oz * oz;
        if (d2 < minDist * minDist && d2 > 1e-7) {
          const d = Math.sqrt(d2);
          const push = (minDist - d) / d;
          nx += ox * push;
          nz += oz * push;
          if (Math.abs(ox) > Math.abs(oz)) hitX = true; else hitZ = true;
        }
      }
      for (const b of boxes) {
        if (y > b.top || y + 1.6 < b.bottom) continue;
        // Rotate the point into the box's frame so a yawed box is exact.
        const cos = Math.cos(-b.yaw);
        const sin = Math.sin(-b.yaw);
        const pdx = nx - b.cx;
        const pdz = nz - b.cz;
        const lx = pdx * cos - pdz * sin;
        const lz = pdx * sin + pdz * cos;
        const ex = b.halfX + radius;
        const ez = b.halfZ + radius;
        if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
          // Push out along the shallower axis in the box's own frame.
          const penX = ex - Math.abs(lx);
          const penZ = ez - Math.abs(lz);
          let outX = 0;
          let outZ = 0;
          if (penX < penZ) outX = Math.sign(lx || 1) * penX;
          else outZ = Math.sign(lz || 1) * penZ;
          const wcos = Math.cos(b.yaw);
          const wsin = Math.sin(b.yaw);
          nx += outX * wcos - outZ * wsin;
          nz += outX * wsin + outZ * wcos;
          if (Math.abs(outX) > Math.abs(outZ)) hitX = true; else hitZ = true;
        }
      }
    }
    return { x: nx, z: nz, hitX, hitZ };
  }

  /** Is a point inside any solid (used for spawning and for line-of-sight ends)? */
  function blocked(x, z, y = 1) {
    // The world edge. `move` clamps to the same limit, so a mover and a query agree about where the
    // valley stops. Without this the atlas, the QA probes and the enemy AI all believed the void
    // outside halfWidthAt was walkable, which is how a "sealed" maze still had a route around it.
    {
      const limit = Math.max(20, halfWidthAt(z) - 1.5);
      if (x < -limit || x > limit) return true;
      if (z > 78 || z < -172) return true;
    }
    for (const c of circles) {
      if (y > c.top || y < c.bottom) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < c.radius * c.radius) return true;
    }
    for (const b of boxes) {
      if (y > b.top || y < b.bottom) continue;
      const cos = Math.cos(-b.yaw);
      const sin = Math.sin(-b.yaw);
      const pdx = x - b.cx;
      const pdz = z - b.cz;
      const lx = pdx * cos - pdz * sin;
      const lz = pdx * sin + pdz * cos;
      if (Math.abs(lx) < b.halfX && Math.abs(lz) < b.halfZ) return true;
    }
    return false;
  }

  /**
   * Segment-versus-world test for sight: true when nothing solid sits between the two points.
   * Circles are tested against the segment's distance, boxes by sampling along the run (a dozen
   * samples is plenty at these ranges and avoids a slab-intersection routine's corner cases).
   */
  function clearLine(ax, az, bx, bz, eyeY, targetY) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return true;
    const ux = dx / len;
    const uz = dz / len;

    for (const c of circles) {
      if (!c.blockSight) continue;
      if (eyeY > c.top || eyeY < c.bottom) continue;
      // Distance from the circle's centre to the segment.
      const px = c.x - ax;
      const pz = c.z - az;
      const proj = px * ux + pz * uz;
      if (proj < 0 || proj > len) continue;
      const perpX = px - ux * proj;
      const perpZ = pz - uz * proj;
      if (perpX * perpX + perpZ * perpZ < c.radius * c.radius) return false;
    }

    const samples = Math.min(26, Math.max(4, Math.round(len / 1.6)));
    const lowY = Math.min(eyeY, targetY);
    for (let i = 1; i < samples; i += 1) {
      const t = i / samples;
      const y = lowY + (Math.max(eyeY, targetY) - lowY) * t;
      if (blocked(ax + dx * t, az + dz * t, y)) return false;
    }
    return true;
  }

  /** Every solid that can hide the player from a camera ray (passed to the camera rig). */
  function cameraColliders(meshes) {
    return meshes;
  }

  /**
   * Take a solid out of the world. A gate that has swung open, a plug that has been dug out: the
   * collider has to go with the mesh or the player walks into an invisible door.
   */
  function remove(solid) {
    if (!solid) return false;
    if (Array.isArray(solid)) {
      let any = false;
      for (const item of solid) any = remove(item) || any;
      return any;
    }
    let index = circles.indexOf(solid);
    if (index >= 0) { circles.splice(index, 1); return true; }
    index = boxes.indexOf(solid);
    if (index >= 0) { boxes.splice(index, 1); return true; }
    return false;
  }

  function reset() {
    circles.length = 0;
    boxes.length = 0;
  }

  return {
    addCircle,
    addBox,
    addFence,
    move,
    blocked,
    clearLine,
    cameraColliders,
    remove,
    reset,
    groundHeightAt,
    get circles() { return circles; },
    get boxes() { return boxes; },
  };
}

export { THREE };
