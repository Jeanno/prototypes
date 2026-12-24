# Handoff, 24 December 2026

Toile is a drawing reference for artists: simulated clothes on a see-through 3D doll. The bar set for it is a professional simulation. File map: [README](README.md).

## State

Live at `/prototypes/toile/`. A push to `main` deploys it through GitHub Pages; there is no build step. All work so far is on `main`.

The last two requests were "I can still see wobble" (twice) and "separate the items, each in their own view".

**Views.** The bar at the top opens one kind of item alone on the doll (dress, top, skirt, trousers, coat, belt, scarf, hat, shoes) or the full outfit. The state keeps the outfit in `wear`, each view's item in `solo`, and the open view in `view`; `wearing(S)` in `looks.js` gives what the doll has on now. Fabric, cut and colours belong to the item, so a change made in its view also shows in the outfit.

**Wobble.** Commit `06c30c4` made cloth come to rest. It still shook while the doll moved: in the walk, 3.4% of drawn points jumped back and forth by more than 1 mm from one frame to the next. Now it is about 0.3%:

| Fix | Where |
|---|---|
| Threads resist moving against each other more strongly (80 per second, was 30). At 200 a twirling skirt flares visibly less, so do not go that far | end of the substep loop, `cloth.js` |
| The picture shows the last three frames weighted 1 2 1, for skin and cloth alike, so it runs one frame behind | `steadied()`, `engine.js` |

Lifting sunken cloth out of the skin without giving it speed was tried and dropped: it left single points chattering in `sit` and `slip`. All 12 cases in `calm.mjs` come to rest 65 to 132 frames after the pose. Nobody has confirmed by eye on a real machine that the wobble is gone.

**Pleats.** `FOLDS` in `garments.js` describes one pleat of each kind (knife, box, inverted box, accordion) as faces at an outer or inner level; `pleated()` folds any of them. Each kind is its own skirt with its own tile. Folds do not overlap flat: they stand open a little, which keeps the cloth from passing through itself.

**Hem stripes.** Any skirt can have two stripes along its hem, following its shape (Fabric tab, `hems` and `hem` in the skin). The pattern stores each point's distance to the bottom hem (`dL`), and the cloth shader draws the stripes from it.

## Open

1. **Ask whether the wobble is gone.** If not, find out when it shows: at rest, while walking, or in wind.
2. **Look at https://aki-maron.site/skirt/**, sent as something to look at; the purpose was not stated. The owner has agreed to accepting its generative AI notice. On 24 December 2026 the cloud session's network settings blocked the site, so it has still not been read.
3. Not tested on a real phone, in Safari or in Firefox. The live page has not been opened either, only the same files served locally.
4. Weak spots: a robe with crossed arms tangles a little (about 3% of edges); the scarf counts 8% but looks clean; cloth moving in wind or a motion uses the coarser mesh.
5. No overalls or armour yet. Hats are stiff: they follow the head and do not react to wind, hoods or being pulled.

## Decisions already made

- The clothes are the focus, so the doll stays semi-transparent.
- The anime doll was dropped in favour of garment physics. The doll comes from MakeHuman (CC0).
- The default outfit is a plain circle skirt and a shirt, chosen to replace the pleated skirt.
- Pleats should look pressed and crisp, not wrinkled.
- Fabric properties stay adjustable by the user.
- Steadiness comes first: earlier versions were called "blinking, unusable" and "floating in the air".

## Checks

Run from the repo root with a recent Node. Each script takes about a minute; run them side by side.

| Script | What it checks | Expect |
|---|---|---|
| `node toile/tools/check/calm.mjs def,sit,hips` | How soon cloth is still, how much it trembles. Also: `robe coat gown pleat box inv acc cloak hood hak puf slip` | Still before 135 |
| `node toile/tools/check/all.mjs 0 4` | Every garment and outfit, part 0 of 4 (about 5 minutes for all four at once) | `nan 0`. `!!` marks a case to look at; the stretch marks on trousers, belt, leggings and the accordion skirt are normal |
| `node toile/tools/check/stress.mjs edits,wind` | Extreme fabrics and live edits. Also: `box inv acc light heavy lightstretch heavystretch stiffcoat thickrobe pull body` | `bad 0` |
| `node toile/tools/check/interrupt.mjs pose` | Interrupts the hidden detailed stage. Also: `dress alter fabric wind shoes shape grab` | `ok`, `mismatched 0` |
| `node toile/tools/check/page.mjs 1280 800 out wait:20000 shot:1` | The real page in Chromium, with a screenshot | No errors. Needs `playwright` and `three@0.170.0` installed; software rendering is slow |

A comparison of whole screenshots misses trembling cloth. Measure how points move, as `calm.mjs` does.
