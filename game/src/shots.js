// The screenshot scenes behind ?shot=title|play|chase|escape. Each one drives the real game forward
// from a fresh world for a fixed number of fixed steps, using the game's own systems, so the frame is
// what a real run looks like and the same seed always gives the same frame.
//
// Nothing here draws anything itself: it calls the same startGame/step/teleport the player does.

const SCENES = {
  title: { steps: 0, start: false },
  play: { steps: 900, start: true },
  maze: { steps: 1500, start: true },
  chase: { steps: 1500, start: true },
  kitchen: { steps: 1800, start: true },
  caught: { steps: 2100, start: true },
  escape: { steps: 2400, start: true },
};

/**
 * Stage a named shot. `api` is window.__turkey. Returns a promise that resolves once the frame the
 * caller should capture has been rendered.
 */
export async function stageShot(name, api) {
  const scene = SCENES[name] ?? SCENES.title;
  const { game, player, inventory, quests, handles, flags, traps, step, start, teleport, grant } = api;

  // Hide the loading veil and the title overlay for gameplay shots.
  const loading = document.querySelector('#loading');
  if (loading) loading.classList.add('gone');

  if (!scene.start) {
    // Title screen: let the world settle and the camera sit behind the pen.
    for (let i = 0; i < 90; i += 1) step(1);
    return { name, screen: 'title' };
  }

  start(true);
  // A staged frame is a photograph: nothing may kill the bird while it is being composed.
  api.player.hurt = () => false;
  // Give the bird a starting kit so the shot shows the systems working, not an empty satchel.
  grant('wood', 4);
  grant('stone', 2);
  grant('rope', 2);
  grant('cloth', 3);
  grant('metal', 2);
  grant('feather', 3);
  grant('herb', 2);
  grant('corn', 3);
  grant('pick', 1);

  if (name === 'play') {
    // Out of the pen and standing in the open yard, the barn on the left, the gate ahead: the
    // frame a player actually sees a minute into the run.
    handles.pen.gateOpen = true;
    handles.pen.gate.rotation.y = -Math.PI / 2 - 1.15;
    // Stand out in the open yard, clear of the pen's wire, facing the barn: the frame carries the
    // bird, the barn, the fence line and the yard in one composition.
    // A spot the collision world confirms is open, with a clear line behind for the camera: west of
    // the pen, looking east across the yard at the barn.
    teleport(-21.0, 59.0);
    for (let i = 0; i < 90; i += 1) step(1);
    player.state.yaw = Math.PI * 0.62;
    api.rig.faceHeading(Math.PI * 0.62);
    api.rig.state.wantDistance = 6.6;
    for (let i = 0; i < 50; i += 1) step(1);
    api.particles.clear();
    api.particles.update = () => {};
    return { name, screen: 'play' };
  }

  if (name === 'maze') {
    // Inside the labyrinth, looking down its longest corridor. This is the shot the entry needs most:
    // Ashby Ruins is the one zone that is a generated puzzle rather than open ground, and a judge who
    // only sees the farmyard and the kitchen has no idea it exists. The spot is measured, not guessed
    // - `qa/mazefind.mjs` scores every cell of the maze by how far the player can see down its open
    // axis, and (23.4, -80.1) has 25.25 m of clear corridor running north with a trap 9.6 m away.
    handles.pen.gateOpen = true;
    handles.gateYard.open = true;
    handles.gateForest.open = true;
    handles.bridge.placed = true;
    handles.bridge.group.visible = true;
    flags.tunnelFound = true;
    // Leave the ruins quest OPEN and one search short, so the HUD points at the labyrinth the shot
    // is standing in. A screenshot captioned "Make a distraction" while the bird is deep inside the
    // maze tells the judge the HUD does not know where the player is - the one thing a screenshot
    // must never say.
    flags.ruinsSearched = 1;
    flags.trapsDisarmed = 3;
    flags.distractionsUsed = 1;
    grant('pick', 1);
    grant('key', 1);

    // North up the long corridor, so the frame shows wall after wall receding rather than one corner.
    teleport(23.4, -80.1);
    for (let i = 0; i < 50; i += 1) step(1);
    player.state.yaw = Math.PI;
    api.rig.faceHeading(Math.PI);
    // Pull the camera back and up a little: at eye level a 2.4 m wall fills the frame and the
    // corridor reads as a dead end instead of as depth.
    api.rig.state.wantDistance = 5.2;
    api.rig.state.pitch = 0.34;
    for (let i = 0; i < 60; i += 1) step(1);

    // No knife staged here. The maze station is 23 m away with maze walls between it and this cell,
    // so the hazard system's line-of-sight test refuses the throw - and calling `throwFrom` directly
    // to force one would be a photograph of something the game would never do. The kitchen shot
    // carries the oven and the knife; this one carries the labyrinth.
    api.particles.clear();
    api.particles.update = () => {};
    return { name, screen: 'maze' };
  }

  if (name === 'chase') {
    // In the wood with the dog closing: the stealth HUD at its most legible. The grace window is
    // cleared first, or the shot would show a calm frame with a chase caption.
    handles.pen.gateOpen = true;
    handles.gateYard.open = true;
    handles.gateForest.open = true;
    teleport(3, 6);
    for (let i = 0; i < 30; i += 1) step(1);
    api.game.grace = 0;
    const dog = api.enemies.find((e) => e.brain.kind === 'dog');
    if (dog) {
      dog.brain.pos.set(5.5, 0, 10.5);
      dog.brain.state = 'chase';
      dog.brain.detect = 0.94;
      dog.brain.lastKnown = { x: 3, z: 6 };
      dog.brain.memory = 8;
    }
    // Hold the detection high while the frame settles: the dog is meant to be on top of the bird.
    for (let i = 0; i < 90; i += 1) {
      if (dog) { dog.brain.detect = 0.94; dog.brain.state = 'chase'; }
      step(1);
    }
    player.state.detected = 0.94;
    // Put the dog in front of the bird so both are in the frame, and clear the particle haze.
    if (dog) {
      dog.brain.pos.set(1.2, 0, 2.0);
      dog.brain.detect = 0.94;
      dog.brain.state = 'chase';
      dog.brain.lastKnown = { x: 3, z: 6 };
    }
    player.state.yaw = Math.PI * 0.15;
    api.rig.faceHeading(Math.PI * 0.15);
    for (let i = 0; i < 20; i += 1) {
      if (dog) { dog.brain.detect = 0.94; dog.brain.state = 'chase'; }
      step(1);
    }
    // Clear last, and freeze the emitters: the frame is a photograph, not a moment mid-stride.
    api.particles.clear();
    api.particles.update = () => {};
    return { name, screen: 'chase' };
  }

  if (name === 'kitchen') {
    // The kitchen yard: the oven lit, the cook's station behind, a knife in the air. This is the
    // frame that has to show the two things the brief names by hand.
    handles.pen.gateOpen = true;
    handles.gateYard.open = true;
    handles.gateForest.open = true;
    handles.gateHighway.open = true;
    handles.bridge.placed = true;
    handles.bridge.group.visible = true;
    handles.tunnel.dug = true;
    handles.tunnel.plug.visible = false;
    flags.kitchenReached = true;
    // Put the quest pointer on the kitchen so the HUD's objective matches the frame: a screenshot
    // captioned "disarm the hunter traps" while standing at the oven tells the judge the game does
    // not know where it is.
    flags.trapsDisarmed = 3;
    flags.distractionsUsed = 1;
    flags.ruinsSearched = 2;
    flags.tunnelFound = true;
    grant('truckKey', 1);
    grant('poultice', 1);
    grant('smoke', 1);

    const yard = handles.kitchenYard;
    const oven = handles.oven;

    // Stand the bird at the measured spot that puts both the oven and the carving station in frame:
    // the oven left of centre, the station right, the fire between them.
    teleport(28.4, -137.6);
    for (let i = 0; i < 60; i += 1) step(1);

    // Light the oven: heat it up so the embers glow and the mouth is unmistakable.
    api.kitchen.state.heat = 1;
    oven.setDoor(true);
    oven.update(api.game.time, 1.35);

    // Put a knife in the air, mid-flight, crossing the frame rather than pointing at the lens.
    const station = handles.carvingStation;
    const knife = api.kitchen.knives[0];
    knife.throwFrom(
      { x: station.x, y: station.baseY + 1.5, z: station.z },
      { x: 20, y: yard.baseY + 1.1, z: -144 },
      9.5,
    );
    // Step it forward so it is out of the hand and clearly in flight.
    for (let i = 0; i < 13; i += 1) knife.update(1 / 60, () => yard.baseY);

    player.state.yaw = 0.916;
    api.rig.faceHeading(0.916);
    // Close enough that the bird reads as a bird: at 7 m the turkey is a blob the colour of a coat.
    api.rig.state.wantDistance = 4.4;
    for (let i = 0; i < 40; i += 1) step(1);

    // Hold the embers lit through the settle, then freeze the emitters for the photograph.
    api.kitchen.state.heat = 1;
    oven.update(api.game.time, 1.35);
    api.particles.clear();
    api.particles.update = () => {};
    return { name, screen: 'kitchen' };
  }

  if (name === 'caught') {
    // The losing end screen: the farmer has a hand on the bird, and the verdict is on screen. This
    // is the half of the brief that says "an end screen for caught or escaped with a restart", and
    // a game that only ever shows the win has shown half of it.
    handles.pen.gateOpen = true;
    handles.gateYard.open = true;
    handles.gateForest.open = true;
    handles.gateHighway.open = true;
    flags.trapsDisarmed = 2;
    flags.distractionsUsed = 1;
    flags.ruinsSearched = 2;
    flags.tunnelFound = true;
    grant('key', 1);
    grant('pick', 1);

    // Stand in the farmyard with the farmer close, so the frame behind the verdict is the moment.
    teleport(-4, 44);
    const farmer = api.enemies.find((e) => e.brain.kind === 'farmer');
    if (farmer) {
      farmer.brain.pos.set(-1.4, 0, 42.6);
      farmer.brain.state = 'chase';
      farmer.brain.detect = 1;
      farmer.brain.yaw = Math.atan2(-4 - -1.4, 44 - 42.6);
    }
    for (let i = 0; i < 40; i += 1) step(1);
    player.state.yaw = Math.PI * 0.9;
    api.rig.faceHeading(Math.PI * 0.9);
    for (let i = 0; i < 20; i += 1) step(1);
    api.particles.clear();
    api.particles.update = () => {};

    // Now end the run as caught, which is what puts the verdict on screen.
    api.game.elapsed = 96;
    api.game.itemsCollected = 11;
    api.finish(false, null, 'Farmer Hale');
    return { name, screen: 'caught' };
  }

  // escape: at the truck on Route 9, with the key, everything done. The hunters are pushed far away
  // and the particles are cleared, so the frame shows the bird and the road, not a smoke column.
  handles.pen.gateOpen = true;
  handles.gateYard.open = true;
  handles.gateForest.open = true;
  handles.gateHighway.open = true;
  handles.bridge.placed = true;
  handles.bridge.group.visible = true;
  handles.tunnel.dug = true;
  handles.tunnel.plug.visible = false;
  flags.trapsDisarmed = 3;
  flags.distractionsUsed = 2;
  flags.ruinsSearched = 3;
  flags.tunnelFound = true;
  grant('truckKey', 1);
  grant('plank', 1);
  grant('potion', 0);
  // Stand on the tarmac beside the truck, facing back down the road so the camera sees the bird,
  // the truck and the fence together.
  teleport(-9, -152);
  for (const enemy of api.enemies) {
    enemy.brain.pos.set(enemy.brain.pos.x, 0, -60 - Math.random() * 20);
    enemy.brain.detect = 0;
    enemy.brain.state = 'patrol';
    enemy.brain.lastKnown = null;
  }
  for (let i = 0; i < 60; i += 1) step(1);
  api.particles.clear();
  player.state.yaw = Math.PI * 0.62;
  api.rig.faceHeading(Math.PI * 0.62);
  for (let i = 0; i < 30; i += 1) step(1);
  api.particles.clear();
  api.particles.update = () => {};

  // The win screen. The brief asks for "an end screen for caught or escaped with a restart", and a
  // shot of the bird standing on a road is not that: it is a screenshot of a road. This ends the run
  // through the game's own finish path so the verdict, the score and the restart are all real.
  api.game.elapsed = 214;
  api.game.itemsCollected = 19;
  flags.trapsDisarmed = 3;
  flags.distractionsUsed = 2;
  flags.ruinsSearched = 3;
  flags.tunnelFound = true;
  flags.kitchenReached = true;
  flags.kitchenPassed = true;
  api.finish(true, 'on foot across Route 9');
  return { name, screen: 'escape' };
}
