# Last Block

A zombie survival game in the browser, seen from 45° above, on real streets: Metrotown (Burnaby, Metro Vancouver) and Mong Kok (Hong Kong), built from OpenStreetMap. three.js, no build step.

- **Evacuation**: cross the district, call the pickup and hold out until it arrives.
- **Survival**: loot by day, hold out night after night.
- Buildings with up to 6 storeys to explore, over 100 items with weight, crafting, vehicles, and co-op for up to 4.

Published version (solo): https://jeanno.xyz/prototypes/last-block/

## Run

```
node server.mjs     # http://localhost:8080, nothing to install
```

Solo also runs on any static host. For co-op, press **Host**, open the invite link on another computer on the same network and press **Join**. The menu lists the controls. three.js loads from a CDN, so the game needs internet.

## Where things are

| Path | What |
|---|---|
| `src/main.js` | Game loop, input, player, zombies, HUD, co-op messages |
| `src/world.js`, `src/plan.js` | City, interiors, doors, colliders, nav grid; floor plans |
| `src/items.js`, `src/inv.js`, `src/kit.js` | Items, loot and recipes; inventory; modelling kit |
| `src/chars.js`, `src/picker.js`, `src/vehicles.js`, `src/loose.js` | People and zombies; survivor picker; vehicles; props that move |
| `src/fx.js`, `src/post.js`, `src/tex.js`, `src/groundmat.js`, `src/detail.js` | Effects, lighting pipeline, textures, street surface, facades |
| `src/cut.js`, `src/ghost.js` | What hides the player gets out of the way; outline of hidden survivors |
| `src/audio.js` | Sound: recorded clips and synthesis |
| `server.mjs`, `src/net.js` | Static server and co-op relay |
| `maps/`, `models/`, `textures/`, `sounds/` | Data and assets, rebuilt by `tools/fetch_*.mjs` |

## Credits

- Streets and buildings: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Shop names are invented.
- Props and textures: [Poly Haven](https://polyhaven.com), CC0.
- Sounds: [USC Sound Effects Archive](https://archive.org/details/usc-sound-effect-archive), CC0; every clip is listed in `sounds/SOURCES.md`.
