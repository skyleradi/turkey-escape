"""Play Turkey Escape from the pen to an escape, headless, using only the game's own API.

This is the test that matters: it walks the bird with the same intent the keyboard produces, presses
the same interact action, and asserts the world actually changed. If a gate's collider is still
solid, the walk fails and the test says where it got stuck.
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8412/game/index.html"

SCRIPT = r"""
async () => {
  const t = window.__turkey;
  const log = [];
  const ok = (name, cond, detail) => { log.push({ name, pass: !!cond, detail: detail ?? null }); return !!cond; };

  // Walk toward a point with the same intent the keyboard produces. When the bird stops making
  // progress it does what a player does: strafe around the obstacle. Without this the test would
  // call a fence post a bug, which is how a straight-line walker lies to you.
  function walkTo(x, z, maxSteps = 1200, tolerance = 2.0) {
    const p = t.player.state;
    let lastX = p.pos.x, lastZ = p.pos.z, stalled = 0;
    let sidestep = 0, sidestepDir = 1, sideTimer = 0;
    for (let i = 0; i < maxSteps; i += 1) {
      const dx = x - p.pos.x, dz = z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < tolerance) return { reached: true, d, steps: i, stalled: false };
      t.rig.state.yaw = Math.atan2(-dx, -dz);
      // While sidestepping, push sideways instead of forward so the bird slides along the obstacle.
      const strafe = sideTimer > 0 ? sidestepDir : 0;
      t.player.update(1 / 60, { forward: 1, strafe, run: true, crouch: false, jump: false, glide: false }, t.collision, t.rig.state.yaw);
      t.game.grace = 999;
      if (sideTimer > 0) sideTimer -= 1;
      const moved = Math.hypot(p.pos.x - lastX, p.pos.z - lastZ);
      lastX = p.pos.x; lastZ = p.pos.z;
      if (moved < 0.004) {
        stalled += 1;
        if (stalled > 20 && sideTimer <= 0) {
          // Pick the side that makes progress and commit to it for a moment.
          sidestepDir = -sidestepDir;
          sideTimer = 45;
          stalled = 0;
        }
        if (stalled > 240) return { reached: false, d, steps: i, stalled: true };
      } else stalled = 0;
    }
    return { reached: false, d: Math.hypot(x - p.pos.x, z - p.pos.z), steps: maxSteps, stalled: false };
  }

  // Walk a route of waypoints, the way a player crosses a farmyard: around the pen, not through it.
  function walkPath(points, tolerance = 2.0) {
    let last = null;
    for (const [px, pz] of points) {
      last = walkTo(px, pz, 1400, tolerance);
      if (!last.reached) return last;
    }
    return last ?? { reached: true, d: 0, stalled: false };
  }

  function use() {
    const focus = t.interaction.update();
    if (!focus) return { used: false, label: '(nothing in reach)' };
    const label = focus.label ? focus.label() : '';
    const used = t.interaction.activate();
    return { used, label };
  }

  // Walk to a thing, then press E on it.
  function goUse(x, z, tolerance = 2.0) {
    const walk = walkTo(x, z, 1600, tolerance);
    const act = use();
    return { walk, act };
  }

  t.start(true);
  t.game.grace = 999;

  // ---- 1. The pen must actually hold the bird.
  const penGate = { x: t.handles.pen.x, z: t.handles.pen.z + t.handles.pen.radius };
  const outOfPen = walkTo(0, 62, 300, 1.6);
  ok('pen holds the bird at spawn', !outOfPen.reached, `got ${outOfPen.d.toFixed(1)} m from the gate, stalled=${outOfPen.stalled}`);

  // ---- 2. Without a tool the latch refuses.
  walkTo(penGate.x, penGate.z + 1.4, 300, 1.6);
  const noTool = use();
  ok('pen latch refuses without a tool', !t.handles.pen.gateOpen, noTool.label);

  // ---- 3. Craft a pick, open the pen.
  t.inventory.add('metal', 1);
  t.inventory.add('stone', 1);
  const picked = t.inventory.craft('pick');
  ok('craft an improvised pick', !!picked, picked ? picked.label : 'recipe refused');
  const penTry = use();
  ok('pen gate opens with the pick', t.handles.pen.gateOpen, penTry.label);

  // ---- 4. The opened gate must be walkable.
  const throughPen = walkTo(0, 60, 600, 1.8);
  ok('walk out through the opened pen gate', throughPen.reached, `stopped ${throughPen.d.toFixed(1)} m short, stalled=${throughPen.stalled}`);

  // ---- 5. The yard gate: locked, then open with the key.
  const yard = { x: t.handles.gateYard.x, z: t.handles.gateYard.z };
  walkPath([[4.5, 58], [4.5, 34], [yard.x, yard.z + 2.2]], 2.0);
  const yardLocked = use();
  ok('yard gate refuses without the key', !t.handles.gateYard.open, yardLocked.label);
  t.inventory.add('key', 1);
  walkTo(yard.x, yard.z + 2.2, 400, 1.8);
  const yardTry = use();
  ok('yard gate opens with the key', t.handles.gateYard.open, yardTry.label);

  // ---- 6. Around the pen, out through the north gate, into the wood.
  const intoWood = walkPath([[4.5, 58], [4.5, 34], [0, 30], [0, 20]], 2.6);
  ok('walk from the yard into the wood', intoWood.reached, `stopped ${intoWood.d.toFixed(1)} m short, stalled=${intoWood.stalled}`);

  // ---- 7. Disarm a trap with the pick.
  const trap = t.traps[0];
  const before = t.flags.trapsDisarmed;
  const trapGo = goUse(trap.x, trap.z, 2.2);
  ok('disarm a hunter trap with the pick', t.flags.trapsDisarmed > before, `${trapGo.act.label} | walk ${trapGo.walk.d.toFixed(1)}m stalled=${trapGo.walk.stalled}`);

  // ---- 7b. A second trap, so the traps quest closes.
  const trap2 = t.traps[1];
  const before2 = t.flags.trapsDisarmed;
  const trap2Go = goUse(trap2.x, trap2.z, 2.2);
  ok('disarm a second trap', t.flags.trapsDisarmed > before2, `${trap2Go.act.label} | walk ${trap2Go.walk.d.toFixed(1)}m`);

  // ---- 8. Craft a decoy.
  t.inventory.add('corn', 1);
  t.inventory.add('feather', 2);
  t.inventory.add('rope', 1);
  const decoy = t.inventory.craft('distraction');
  ok('craft a corn decoy', !!decoy, decoy ? decoy.label : 'recipe refused');
  // Throwing it is what the quest counts, and it is a real action: it consumes the item.
  const decoyBefore = t.inventory.count('distraction');
  t.throwDistraction();
  ok('throw the decoy', t.flags.distractionsUsed > 0 && t.inventory.count('distraction') < decoyBefore,
     `used=${t.flags.distractionsUsed}`);

  // ---- 9. The wood gate.
  const wood = { x: t.handles.gateForest.x, z: t.handles.gateForest.z };
  const woodGo = goUse(wood.x, wood.z + 2.2, 2.0);
  ok('wood gate opens', t.handles.gateForest.open, `${woodGo.act.label} | walk ${woodGo.walk.d.toFixed(1)}m stalled=${woodGo.walk.stalled}`);

  // ---- 10. The race: refuses without planks, then lays.
  const bridge = { x: t.handles.bridge.x, z: t.handles.bridge.z };
  const bridgeGo = goUse(bridge.x, bridge.z + 16, 2.6);
  ok('crossing refuses without planks', !t.handles.bridge.placed, `${bridgeGo.act.label} | walk ${bridgeGo.walk.d.toFixed(1)}m stalled=${bridgeGo.walk.stalled}`);
  t.inventory.add('wood', 3);
  t.inventory.add('rope', 1);
  const planks = t.inventory.craft('plank');
  ok('craft a plank bundle', !!planks, planks ? planks.label : 'recipe refused');
  walkTo(bridge.x, bridge.z + 16, 500, 2.6);
  const bridgeTry = use();
  ok('lay the plank crossing', t.handles.bridge.placed, `${bridgeTry.label} | z=${t.player.state.pos.z.toFixed(1)}`);

  // ---- 11. Cross the race on the deck.
  const crossed = walkTo(bridge.x, bridge.z - 16, 1400, 3.0);
  ok('cross the mill race on the deck', crossed.reached, `stopped ${crossed.d.toFixed(1)} m short, stalled=${crossed.stalled}`);

  // ---- 12. Search two ruins, which is what the quest asks for.
  const ruin = t.handles.ruins[0];
  const ruinGo = goUse(ruin.x, ruin.z, 3.0);
  ok('search a ruined building', t.flags.ruinsSearched > 0, `${ruinGo.act.label} | walk ${ruinGo.walk.d.toFixed(1)}m stalled=${ruinGo.walk.stalled}`);
  const ruin2 = t.handles.ruins[1];
  const ruin2Go = goUse(ruin2.x, ruin2.z, 3.0);
  ok('search a second ruin', t.flags.ruinsSearched > 1, `${ruin2Go.act.label} | walk ${ruin2Go.walk.d.toFixed(1)}m stalled=${ruin2Go.walk.stalled}`);

  // ---- 13. The tunnel: refuses without a shovel, then digs.
  const tunnel = { x: t.handles.tunnel.x, z: t.handles.tunnel.z };
  const tunnelGo = goUse(tunnel.x, tunnel.z + 2.4, 2.4);
  ok('tunnel refuses without a shovel', !t.handles.tunnel.dug, `${tunnelGo.act.label} | walk ${tunnelGo.walk.d.toFixed(1)}m stalled=${tunnelGo.walk.stalled}`);
  t.inventory.add('metal', 2);
  t.inventory.add('wood', 1);
  const shovel = t.inventory.craft('shovel');
  ok('craft a half-shovel', !!shovel, shovel ? shovel.label : 'recipe refused');
  walkTo(tunnel.x, tunnel.z + 2.4, 400, 2.4);
  const tunnelTry = use();
  ok('dig out the tunnel', t.handles.tunnel.dug, tunnelTry.label);

  // ---- 14. The camp gate.
  const camp = { x: t.handles.gateHighway.x, z: t.handles.gateHighway.z };
  const campGo = goUse(camp.x, camp.z + 2.4, 2.4);
  ok('camp gate opens', t.handles.gateHighway.open, `${campGo.act.label} | walk ${campGo.walk.d.toFixed(1)}m stalled=${campGo.walk.stalled}`);

  // ---- 15. Reach the road and escape.
  const road = walkPath([[-4, -140], [4, -148], [4, -158]], 4.0);
  for (let i = 0; i < 90; i += 1) t.step(1);
  ok('reaching Route 9 ends the run as an escape',
     t.game.mode === 'ending' && t.player.state.escaped === true,
     `mode=${t.game.mode} escaped=${t.player.state.escaped} z=${t.player.state.pos.z.toFixed(1)} walk=${road.d.toFixed(1)} stalled=${road.stalled}`);

  // Let the quest runner see the final state before reporting.
  for (let i = 0; i < 10; i += 1) t.quests.update();

  return {
    log,
    passed: log.filter((l) => l.pass).length,
    failed: log.filter((l) => !l.pass).length,
    quests: t.quests.snapshot().quests.map((q) => ({ id: q.id, complete: q.complete })),
    score: Math.round(t.game.score),
    items: t.inventory.list().map((i) => `${i.id}x${i.count}`),
  };
}
"""

with sync_playwright() as p:
    browser = p.chromium.launch(args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox",
    ])
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?seed=1", wait_until="load", timeout=90000)
    page.wait_for_timeout(7000)
    result = page.evaluate(SCRIPT)
    browser.close()

result["pageErrors"] = errors
for entry in result["log"]:
    print(("PASS " if entry["pass"] else "FAIL "), entry["name"], "|", entry["detail"])
print()
print(f"passed {result['passed']} / failed {result['failed']} | score {result['score']}")
print("quests:", ", ".join(f"{q['id']}={'done' if q['complete'] else 'open'}" for q in result["quests"]))
if errors:
    print("page errors:", errors[:5])
sys.exit(0 if result["failed"] == 0 and not errors else 1)
