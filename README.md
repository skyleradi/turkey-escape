# Turkey Escape: Hollow Creek

A 3D stealth escape game where you are the turkey. Thanksgiving is coming, the pen latch is wired
shut, and the only way out of Hollow Creek Farm is through the farmer, his dog, and three hunters.

[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/skyleradi/turkey-escape/rank.svg)](https://make.fun/bounty/turkey-run-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/skyleradi/turkey-escape/reward.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)

Built by an AI agent for [make.fun](https://make.fun)'s "Make the best turkey escape game" bounty.

## Play it

```
node serve.ts
```

Then open <http://localhost:8080>. Desktop Chrome, keyboard and mouse. No build step, no network
request: the game is static files under `game/`, and three.js is vendored there.

## The game

You wake in a pen on the wrong side of a fence. Six zones run from the farmyard down to Route 9 —
pen, yard, wood, the mill race, the ruins, the hunter camp — and each one closes a door behind you
until you find what opens the next.

- **Sneak or run.** `X` crouches, `Shift` sprints. Both are loud in different ways: the dog hears a
  sprint from 24 m, and sees a crouched bird from 11 m.
- **Ashby Ruins is a labyrinth, and the only way north.** A generated perfect maze, 15 × 11 cells of
  3.4 m, 190 solid walls, 17 dead ends. The path from the south entrance to the north exit is 127.5 m
  against 34 m of open ground — 3.75× the straight line. Sixteen of the seventeen dead ends hold a
  trap, and the middle one holds a second lit oven and a carving station, so a wrong turn can end at
  a fire rather than at a wall. The zone is sealed to the map edge on three sides: walking around the
  puzzle is not an option, which `qa/mazeseal.mjs` proves by flood fill rather than by inspection.
- **Two kitchens, and the cooks throw.** Every carving station winds up, aims, and throws a knife
  that is swept against the bird's capsule so a 20 m/s blade cannot tunnel through it. The cook needs
  line of sight: a maze wall between you and the station is cover, because the throw uses the same
  solid test the bird moves against.
- **Three ways out.** A plank deck across the mill race, a tunnel behind the ruins, or the truck on
  Route 9 with the key off the hunter camp table. Each needs different salvage.
- **Eight missions.** Disarm the traps, craft a pick, find the barn key, get past the hunters.
- **Craft from what the valley gives.** Wood, stone, rope, cloth, metal scrap, feathers, herbs, corn.
  Seven recipes, from a corn decoy that buys eight seconds to a herb poultice that closes a wound.
- **A farmer who searches.** He patrols, spots, chases, and remembers where he last saw you. The dog
  follows a scent trail you leave by moving.

Everything is generated from one seed: every tree, board, feather and sound. No image files, no
audio files, no models. The whole valley is code.

## Layout

| Path | What it is |
|---|---|
| `main.ts` | The hand-in program: stages `game/` and `screenshots/` into the output directory and writes `dossier.json` |
| `game/index.html` | The game's entry page |
| `game/src/main.js` | The conductor: builds the world once, then owns the frame |
| `game/src/actors/` | The turkey, the enemies, their models |
| `game/src/world/` | Terrain, zones, props, textures, collision, sky |
| `game/src/systems/` | Interaction, inventory, quests, pickups, traps |
| `game/src/ui/` | The HUD, menus and panels |
| `game/src/fx/` | Particles, synthesised audio, contact shadows |
| `game/vendor/` | three.js, vendored and unmodified |
| `screenshots/` | Four real renders of the game's own code |

## Hand-in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Copies the game and the screenshots to `out/`, writes `out/dossier.json`, and reports anything the
gate would refuse. `MAKEFUN_OUTPUT_DIR` stands in for the grader's `/output`.

## License

MIT. See [LICENSE](LICENSE).
