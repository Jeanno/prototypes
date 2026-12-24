# Handoff, 24 December 2026

Toile is a drawing reference for artists: simulated clothes on a see-through 3D doll. The bar set for it is a professional simulation. File map: [README](README.md).

## State

Live at `/prototypes/toile/`. A push to `main` deploys it through GitHub Pages; there is no build step. All work so far is on `main`.

The last request was "I can still see wobble". Commit `06c30c4` answers it:

| Cause | Fix | Where |
|---|---|---|
| Nothing damped ripples inside the cloth | Threads resist moving against each other | end of the substep loop, `cloth.js` |
| Points caught between two contacts jumped back and forth every frame | A point that turns round every frame takes smaller and smaller steps | `steady()`, `cloth.js` |
| The skin contact under a point flipped at knees and elbows | It turns gradually, and another body part takes over only when clearly nearer | `collide()`, `cloth.js` |
| One new crossing froze a whole tangled area, which then snapped (hakama) | Only freshly crossed cloth is put back | `guard()`, `cloth.js` |
| Cloth crept for seconds after a pose | Movement fades out 80 to 170 frames after the pose | `cool`, `engine.js` |
| Visible jump when the detailed mesh took over | It settles out of sight, then the picture dissolves into it | `hidden` in `engine.js` and `worker.js`, `dissolve()` in `view.js` |

Measured with `calm.mjs`: all 12 hard cases now come to rest 65 to 131 frames after the pose. Before, none did within 240. Nobody has confirmed by eye on a real machine that the wobble is gone.

## Open

1. **Ask whether the wobble is gone.** If not, find out when it shows: at rest, while walking, or in wind. Cloth in motion still has some sharp moves, such as a hand brushing the trousers in the walk, or a light slip in a gale.
2. **Look at https://aki-maron.site/skirt/**, sent as something to look at; the purpose was not stated. It opens on a page saying the site was made with generative AI and asks visitors to agree before use. That is the owner's choice, so it has not been accepted and nothing past it has been read. The host is already allowed in the owner's default cloud environment.
3. Not tested on a real phone, in Safari or in Firefox. The live page has not been opened either, only the same files served locally.
4. Weak spots: a robe with crossed arms tangles a little (about 3% of edges); the scarf counts 8% but looks clean; cloth moving in wind or a motion uses the coarser mesh.
5. No hats, overalls or armour yet.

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
| `node toile/tools/check/calm.mjs def,sit,hips` | How soon cloth is still, how much it trembles. Also: `robe coat gown pleat cloak hood hak puf slip` | Still before 135 |
| `node toile/tools/check/all.mjs 0 4` | Every garment and outfit, part 0 of 4 (about 5 minutes for all four at once) | `nan 0`. `!!` marks a case to look at; the stretch marks on trousers, belt and leggings are normal |
| `node toile/tools/check/stress.mjs edits,wind` | Extreme fabrics and live edits. Also: `light heavy lightstretch heavystretch stiffcoat thickrobe pull body` | `bad 0` |
| `node toile/tools/check/interrupt.mjs pose` | Interrupts the hidden detailed stage. Also: `dress alter fabric wind shoes shape grab` | `ok`, `mismatched 0` |
| `node toile/tools/check/page.mjs 1280 800 out wait:20000 shot:1` | The real page in Chromium, with a screenshot | No errors. Needs `playwright` and `three@0.170.0` installed; software rendering is slow |

A comparison of whole screenshots misses trembling cloth. Measure how points move, as `calm.mjs` does.
