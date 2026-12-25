# Toile

A dress-form studio for artists: put simulated clothes and shoes on a see-through 3D doll, pose it or let it walk and run, tune the fabric, light it, and save the result as drawing reference.

Static files, no build step. Serve the repo and open `toile/`, for example `python3 -m http.server` from the repo root.

| File | What |
|---|---|
| `src/garments.js`, `pattern.js` | Garments as flat sewing patterns, sewn into meshes round the body |
| `src/draped.js` | Cloth worn flat: poncho, tabard, chiton, kaftan, scarf, apron |
| `src/creases.js` | Worn-in creases, as a height field the cloth wants to bend to |
| `src/cloth.js`, `engine.js` | Cloth solver (XPBD), collisions between cloth and cloth, and the wardrobe behind it; runs in `worker.js` |
| `src/wind.js` | Air pressure and drag on every triangle, gusts, shelter behind the body |
| `src/flesh.js` | The body as cloth feels it: skin pressed on skin at bent joints is bridged |
| `src/fabrics.js` | Fabric presets in SI units |
| `src/fits.js` | One-tap cuts under Clothes, Fit: slim, cropped, short sleeves and so on, for every garment and hat |
| `src/shoes.js` | Running and walking shoes that bend and crease under the ball of the foot |
| `src/hats.js` | Hats shaped round the head and carried by it; drawn as cloth, not simulated |
| `src/pose.js`, `poses.js`, `posing.js` | Rig, poses, walk and run cycles, dragging joints |
| `src/view.js`, `shaders.js`, `surface.js` | Drawing: soft light, ink lines, prints, weaves |
| `src/playback.js` | Blends simulated frames at each screen refresh, so motion is even |
| `src/main.js`, `panels.js`, `stage.js`, `ui.js`, `looks.js` | Page, controls, camera, outfits and dyes. `ITEMS` in `looks.js` lists the views: one per kind of item, and the full outfit |
| `src/words.js`, `i18n.js` | Every text in Traditional and Simplified Chinese, Japanese, Korean and Spanish, and what puts it on the page |
| `tools/build_body.py` | Rebuilds `data/body.*` from a MakeHuman checkout |
| `tools/thumbs.html`, `thumbs.mjs` | Redraws the picker thumbnails in `data/thumbs.webp`: each garment as the page first shows it, in its own colours. Run it when a garment, its colours or the list in `src/thumbs.js` changes |
| `tools/check/` | Solver and page checks; how to run them is in [HANDOFF.md](HANDOFF.md) |

The doll is built from [MakeHuman](https://github.com/makehumancommunity/makehuman)'s base mesh and targets (CC0). Drawing uses [three.js](https://threejs.org) (MIT).
