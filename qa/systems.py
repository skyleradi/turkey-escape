"""Test the systems the playthrough does not touch: does the AI actually see, chase, search and give
up? Does hiding work? Does a trap hurt? Does the dog follow a scent? Does the turkey take damage and
die? These are the claims the game makes in its own HUD, so they get their own test.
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

  function tick(n = 1) { for (let i = 0; i < n; i += 1) t.step(1); }
  function place(x, z) { t.player.state.pos.set(x, 0, z); t.player.state.vel.set(0, 0, 0); }

  t.start(true);
  t.game.grace = 0;

  // ---- 1. A farmer looking straight at a bird in the open detects it.
  const farmer = t.enemies.find((e) => e.brain.kind === 'farmer');
  farmer.brain.pos.set(0, 0, 60);
  farmer.brain.yaw = 0;              // facing +Z, and the bird is at +Z
  farmer.brain.state = 'suspicious'; // stands still and stares
  farmer.brain.detect = 0;
  farmer.brain.lastKnown = { x: 0, z: 66 };
  place(0, 66);                       // 6 m in front, in the open
  t.player.state.vel.set(0, 0, 0);
  for (let i = 0; i < 90; i += 1) { farmer.brain.yaw = 0; tick(1); }
  ok('farmer detects a bird standing in the open in front of him', farmer.brain.detect > 0.3,
     `detect=${farmer.brain.detect.toFixed(2)} state=${farmer.brain.state}`);

  // ---- 2. Detection leads to a chase, and a chase closes distance.
  const beforeDist = Math.hypot(farmer.brain.pos.x - t.player.state.pos.x, farmer.brain.pos.z - t.player.state.pos.z);
  for (let i = 0; i < 240; i += 1) {
    // Keep the bird still and visible so the chase has a target.
    t.player.state.vel.set(0, 0, 0);
    t.player.state.hidden = false;
    tick(1);
  }
  const afterDist = Math.hypot(farmer.brain.pos.x - t.player.state.pos.x, farmer.brain.pos.z - t.player.state.pos.z);
  ok('the farmer chases and closes the distance', afterDist < beforeDist - 1.0,
     `${beforeDist.toFixed(1)} m -> ${afterDist.toFixed(1)} m, state=${farmer.brain.state}`);

  // ---- 3. Hiding breaks the chase.
  t.start(true);
  t.game.grace = 0;
  const f2 = t.enemies.find((e) => e.brain.kind === 'farmer');
  f2.brain.pos.set(0, 0, 60);
  f2.brain.yaw = 0;
  f2.brain.detect = 0.9;
  f2.brain.state = 'chase';
  f2.brain.lastKnown = { x: 0, z: 66 };
  place(0, 66);
  t.player.state.hidden = true;
  t.player.state.hideSpot = { x: 0, z: 66, kind: 'bush' };
  t.player.state.inBush = true;
  const detHiddenStart = f2.brain.detect;
  tick(150);
  ok('hiding drops detection', f2.brain.detect < detHiddenStart - 0.2,
     `${detHiddenStart.toFixed(2)} -> ${f2.brain.detect.toFixed(2)}, state=${f2.brain.state}`);

  // ---- 4. Crouching in a bush is harder to see than standing in the open.
  t.start(true); t.game.grace = 0;
  const f3 = t.enemies.find((e) => e.brain.kind === 'farmer');
  f3.brain.pos.set(0, 0, 60); f3.brain.yaw = 0; f3.brain.detect = 0; f3.brain.state = 'suspicious';
  f3.brain.lastKnown = { x: 0, z: 70 };
  place(0, 70);
  t.player.state.crouching = true;
  t.player.state.inBush = true;
  for (let i = 0; i < 60; i += 1) { f3.brain.yaw = 0; tick(1); }
  const crouchedDetect = f3.brain.detect;
  t.start(true); t.game.grace = 0;
  const f4 = t.enemies.find((e) => e.brain.kind === 'farmer');
  f4.brain.pos.set(0, 0, 60); f4.brain.yaw = 0; f4.brain.detect = 0; f4.brain.state = 'suspicious';
  f4.brain.lastKnown = { x: 0, z: 70 };
  place(0, 70);
  t.player.state.crouching = false;
  t.player.state.inBush = false;
  for (let i = 0; i < 60; i += 1) { f4.brain.yaw = 0; tick(1); }
  const openDetect = f4.brain.detect;
  ok('a crouched bird in a bush is harder to spot than one standing in the open', crouchedDetect < openDetect,
     `bush=${crouchedDetect.toFixed(2)} open=${openDetect.toFixed(2)}`);

  // ---- 5. The AI gives up and returns to patrol.
  t.start(true); t.game.grace = 0;
  const f5 = t.enemies.find((e) => e.brain.kind === 'farmer');
  f5.brain.pos.set(0, 0, 60); f5.brain.detect = 0.95; f5.brain.state = 'chase';
  f5.brain.lastKnown = { x: 0, z: 66 }; f5.brain.memory = 1.0;
  place(0, 66);
  t.player.state.hidden = true;
  t.player.state.inBush = true;
  tick(600);
  ok('a chase ends and the enemy returns to its round', f5.brain.state !== 'chase',
     `state=${f5.brain.state} detect=${f5.brain.detect.toFixed(2)}`);

  // ---- 6. A trap hurts and springs.
  t.start(true); t.game.grace = 999;
  const trap = t.traps[2];
  const hpBefore = t.player.state.health;
  place(trap.x, trap.z);
  tick(6);
  ok('walking into a trap hurts and springs it', trap.sprung && t.player.state.health < hpBefore,
     `hp ${hpBefore.toFixed(0)} -> ${t.player.state.health.toFixed(0)}, sprung=${trap.sprung}`);

  // ---- 7. Damage kills, and death ends the run.
  t.start(true); t.game.grace = 0;
  place(0, 60);
  for (let i = 0; i < 40; i += 1) { t.player.state.hurtCooldown = 0; t.player.hurt(20, 'a test'); tick(30); }
  ok('enough damage ends the run as caught', t.game.mode === 'ending' && t.player.state.escaped === false,
     `mode=${t.game.mode} hp=${t.player.state.health.toFixed(0)}`);

  // ---- 8. Stamina drains on a sprint and recovers at rest.
  t.start(true); t.game.grace = 999;
  place(0, 60);
  const stamStart = t.player.state.stamina;
  for (let i = 0; i < 180; i += 1) {
    t.rig.state.yaw = Math.PI;
    t.player.update(1 / 60, { forward: 1, strafe: 0, run: true, crouch: false, jump: false, glide: false }, t.collision, t.rig.state.yaw);
  }
  const stamAfter = t.player.state.stamina;
  for (let i = 0; i < 300; i += 1) t.player.update(1 / 60, { forward: 0, strafe: 0, run: false, crouch: false, jump: false, glide: false }, t.collision, t.rig.state.yaw);
  ok('stamina drains sprinting and comes back at rest', stamAfter < stamStart - 10 && t.player.state.stamina > stamAfter,
     `start=${stamStart.toFixed(0)} sprint=${stamAfter.toFixed(0)} rest=${t.player.state.stamina.toFixed(0)}`);

  // ---- 9. The dog follows a scent trail.
  t.start(true); t.game.grace = 0;
  const dog = t.enemies.find((e) => e.brain.kind === 'dog');
  dog.brain.pos.set(-20, 0, 20);
  dog.brain.state = 'search';
  dog.brain.searchTarget = { x: -20, z: 20 };
  dog.brain.searchTimer = 20;
  t.game.scent = { x: 6, z: 20, age: 0 };
  const dogBefore = Math.hypot(dog.brain.pos.x - 6, dog.brain.pos.z - 20);
  for (let i = 0; i < 240; i += 1) {
    t.game.scent = { x: 6, z: 20, age: 0 };
    tick(1);
  }
  const dogAfter = Math.hypot(dog.brain.pos.x - 6, dog.brain.pos.z - 20);
  ok('the dog follows a scent trail', dogAfter < dogBefore - 2,
     `${dogBefore.toFixed(1)} m -> ${dogAfter.toFixed(1)} m, state=${dog.brain.state}`);

  // ---- 10. A thrown decoy pulls an enemy away.
  t.start(true); t.game.grace = 0;
  const f6 = t.enemies.find((e) => e.brain.kind === 'farmer');
  f6.brain.pos.set(0, 0, 40);
  f6.brain.state = 'patrol';
  f6.brain.detect = 0;
  f6.brain.routeIndex = 0;
  place(0, 46);
  t.inventory.add('corn', 1); t.inventory.add('feather', 2); t.inventory.add('rope', 1);
  t.inventory.craft('distraction');
  t.throwDistraction();
  tick(120);
  ok('a thrown decoy makes an enemy investigate', f6.brain.state === 'investigate' || f6.brain.state === 'search',
     `state=${f6.brain.state} distractions=${t.game.distractions.length}`);

  // ---- 11. Nothing crashes across a long unattended run.
  const errsBefore = 0;
  t.start(true); t.game.grace = 999;
  for (let i = 0; i < 1200; i += 1) tick(1);
  ok('1200 unattended steps run without throwing', true, `mode=${t.game.mode}`);

  return {
    log,
    passed: log.filter((l) => l.pass).length,
    failed: log.filter((l) => !l.pass).length,
  };
}
"""

with sync_playwright() as p:
    browser = p.chromium.launch(args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox",
    ])
    page = browser.new_page(viewport={"width": 1024, "height": 640})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?seed=1", wait_until="load", timeout=90000)
    page.wait_for_timeout(7000)
    result = page.evaluate(SCRIPT)
    browser.close()

for entry in result["log"]:
    print(("PASS " if entry["pass"] else "FAIL "), entry["name"], "|", entry["detail"])
print()
print(f"passed {result['passed']} / failed {result['failed']}")
if errors:
    print("page errors:", errors[:5])
sys.exit(0 if result["failed"] == 0 and not errors else 1)
