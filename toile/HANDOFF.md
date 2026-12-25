# Handoff, 24 December 2026

Toile is a drawing reference for artists: simulated clothes on a see-through 3D doll. The bar set for it is a professional simulation. File map: [README](README.md).

## State

Live at `/prototypes/toile/`. A push to `main` deploys it through GitHub Pages; there is no build step. All work so far is on `main`.

The last two requests were "I can still see wobble" (twice) and "separate the items, each in their own view".

**One garment is the main mode.** The owner asked for it: "how do i focus on one garment? i want this to be the main mode". The page always opens on one garment, even if the last visit ended in the outfit. In that mode the Clothes tab lists everything by kind, and a tap shows that garment alone with the camera on it. The bar at the top switches between "One garment" and "Full outfit" and jumps between kinds. The state keeps the outfit in `wear`, each kind's garment in `solo`, the open view in `view`, and the kind to return to from the outfit in `alone`; `wearing(S)` in `looks.js` gives what the doll has on now. Fabric, cut and colours belong to the garment, so a change made on its own also shows in the outfit.

**Fabric and Fit are inside the Clothes tab.** The owner asked for it. `PARTS` in `panels.js` lists the three parts, Choose, Fabric and Fit. Their switch (`#parts`) sits above the scrolling panel, so a garment's settings are one tap away from anywhere in the list. `tab` in `main.js` holds the open part itself, so states stored by the older six tabs still open in the right place; coming back to Clothes from another tab opens the part it was left on. The Drawing tab is now "Light & style" (key still `draw`), also at the owner's request to rename it.

**Wobble.** Commit `06c30c4` made cloth come to rest. It still shook while the doll moved: in the walk, 3.4% of drawn points jumped back and forth by more than 1 mm from one frame to the next. Now it is about 0.3%:

| Fix | Where |
|---|---|
| Threads resist moving against each other more strongly (80 per second, was 30). At 200 a twirling skirt flares visibly less, so do not go that far | end of the substep loop, `cloth.js` |
| The picture shows the last three frames weighted 1 2 1, for skin and cloth alike, so it runs one frame behind | `steadied()`, `engine.js` |

Lifting sunken cloth out of the skin without giving it speed was tried and dropped: it left single points chattering in `sit` and `slip`. All 12 cases in `calm.mjs` come to rest 65 to 132 frames after the pose. The owner then reported it was still there; see Speed.

**One version of every file.** The browser may keep scripts for four hours. After a deploy it could run a new `view.js` with an old worker, which left the page without clothes and drew the doll from the T-shirt's points. `tools/stamp.mjs` now marks every script and data file with one version. Run `node toile/tools/stamp.mjs` before each commit that changes toile.

**Speed.** On an M5 Pro a walking frame took 31 ms, so motion ran at half speed with uneven frames (28 a second). It now takes about 13.5 ms and shows 60 a second.

| Change | Where |
|---|---|
| Contact searches keep typed tables and skip grid cells that cannot match; these gave bit-identical results | `cloth.js`, `flesh.js` |
| One point in each few millimetres of finger and toe answers for its neighbours | `thin()`, `cloth.js` |
| about 4,000 moving points and 8 substeps, was 6,500 and 10. Motion and stretch measured the same. The still picture keeps its own 21,000 | `BUDGET`, `engine.js` |
| A slower machine cuts the cloth coarser after about 2.5 s over budget | `lighten()`, `engine.js` |
| The page blends between frames at each screen refresh, one frame behind | `playback.js` |

**Sharp picture.** The owner found the shirt not crisp and the shadows boxy.

| Cause | Fix |
|---|---|
| The picture was capped at 3.6 million pixels, so a 1608 by 1203 window on a 2x screen was drawn at 1.37x and stretched | cap is 12 million in `fit()`, `main.js`; `pace()` lowers sharpness only while moving, and undoes it if that did not help |
| Eight sky shadow maps of 512 pixels, one unfiltered sample each | 1,024 pixels, ten samples in a disc about 3 cm wide while moving (`skyLight`, `shaders.js`) |
| No edge smoothing on a moving picture | `smoothed()` in `SHOW`, used for the first few samples |
| Seam and border distances averaged between mesh points, though the points themselves are smoothed | `away()` in `surface.js` measures them on the pattern |
| Seam lines pulled sideways by the uneven mesh beside them | `sew` in `surface.js`: a seam is smoothed along its own line |

**Limbs stay in their sleeves.** Arms and legs could end up outside the clothes, in 15 of 28 cases of changing clothes while the doll moved. Causes:

| Cause | Fix |
|---|---|
| After dressing, the doll eased to the first pose of the motion, but the motion's clock kept its old time, so the body jumped through the cloth in one frame | `mt = 0` when dressing ends, `tick()` in `engine.js` |
| Cloth could move 5.5 mm a substep, so going from 10 to 8 substeps lowered its top speed to 44 mm a frame; a hand in the twirl moves 58 mm | 55 mm a frame on top of the speed of the skin beside it, `step()` in `cloth.js`. A frame in which a joint moves more than 75 mm (a twirl faster than normal) is solved in parts, `tick()`; with silk, chiffon or organza from 50 mm, so a twirl in those takes twice the solving |
| Skin could push cloth 7 mm a substep, less than a twirling hand moves (58 mm in 8 substeps), so light cloth fell behind and the arm came through (blouse, hanfu) | The cap is on top of the way the skin itself comes, `step()` in `cloth.js` |

**Hanfu and scarf.** The detailed stage pulled the hanfu's front up over the left hand, and turned the scarf round the neck.

| Cause | Fix |
|---|---|
| A sleeve and the bodice are pushed apart along the skin under each. A deep sleeve hangs below the hand, where the nearest skin is a fingertip facing the floor, so the front was pushed up, step after step | The rule only holds within 8 cm of that skin, `lies()` in `cloth.js`; further away it is ordinary cloth on cloth. Two trouser legs always keep it, or a hakama tangles |
| One end of the scarf was marked as lying on top all the way down, judged by its normal, but a loose tail turns over | Marked only to 3 cm past the neck, `scarf()` in `draped.js`. From 6 cm the scarf slides and tangles |

**Crisper cotton.** Poplin's `bend` is 2.7e-6, was 9e-6, in `fabrics.js`. In the detailed stage threads resist each other at 20 per second instead of 80 (`threads`, `tick()` in `engine.js`): it lasts only 85 frames, and at 80 small folds had no time to form. While moving it stays 80, or the wobble returns. Collars, cuffs and button bands (`stiff` or `firm` above 1) keep a `bend` of at least 9e-6 whatever the fabric, as interfacing does (`cloth.js`); without that the shirt's neck band went limp.

**Floor shadow.** It was cut off in a straight line. The light's box ends just behind the clothes, and floor further away counted as lit. `keyShadow` and `skyLight` in `shaders.js` now clamp the depth instead.

**Pleats.** `FOLDS` in `garments.js` describes one pleat of each kind (knife, box, inverted box, accordion) as faces at an outer or inner level; `pleated()` folds any of them. Each kind is its own skirt with its own tile. Folds do not overlap flat: they stand open a little, which keeps the cloth from passing through itself.

**Hem stripes.** Any skirt can have two stripes along its hem, following its shape (Clothes, Fabric; `hems` and `hem` in the skin). The pattern stores each point's distance to the bottom hem (`dL`), and the cloth shader draws the stripes from it.

**Button-up shirts.** Six styles share one front (`BUTTONED`, `fasten()` and `rows()` in `garments.js`): `shirt`, `flannel`, `fitted`, `camp`, `grandad` (band collar) and `shirtdress`. What to know:
- The two fronts overlap by 1.7 cm past the middle. Each done-up button is a `pin`: the solver keeps those two points together, one cloth thickness apart. `undone` opens buttons from the top down.
- Buttons and buttonholes are small meshes on the cloth (`trimming()` in `view.js`), coloured by `button` in the skin. The placket, its stitching and the chest pocket are drawn by the cloth shader.
- The pins run last in the solver, after stretch, tethers and the push between layers, three times over. Run earlier, those undid them: the top two pins sat 24 and 18 mm apart sideways, and buttoning a shirt back up left a hole between two done-up buttons. All pins now rest within about 5 mm.
- The pull at the buttons is no longer drawn. It read as a row of `><` marks down the front.
- The Buttons undone slider ends at the garment's own button count (`M.shirt.count`, sent with the layout; `limit()` in `tape()`). It used to run on past the last button.
- `limbs.mjs` reports `OUT` for `camp` and `shirtdress`, as for `tee`: it looks for forearms, and their sleeves are short.

**Cardigans.** Five, in the Coat view: `cardigan` (classic V-neck), `cropknit`, `cableknit`, `longknit` (open front, pockets) and `shawlknit`. They share `KNITTED` in `garments.js` and close with the shirts' `buttons()` and `fasten()`. What to know:
- `band` is the width of the ribbed band along every free edge of the fronts and neck. It is not a panel: the cloth is stiffer there (`firm`) and the shader draws the ribs from the distance to the edge. `ribs` is the spacing, in cm. The shawl collar's ribs follow the neckline through `tex`.
- Knitting is drawn as relief by the cloth shader (`knitting()`, `ribbing()`), because stitches and cables are far finer than the mesh. It fades out when a stitch is smaller than a few pixels. Chunky knit and Cable knit are also weaves that any garment can take.
- `trim` 7 to 11 marks the parts of a knitted garment for the shader (`worker.js`).
- Without a collar nothing keeps a wide V-neck on the shoulders: in the detailed stage the cable-knit one slid down to the elbows. Buttoned fronts without a collar are therefore held at the back of the neck, as open coats are (`hold` in `cut()`).
- With a ribbed hem the lowest button sits on the ribbing, which overlaps like the fronts.

**Qipaos.** `qipao` is the fitted dress, `schoolqipao` the loose cotton one worn as a uniform at some Hong Kong girls' schools. The owner said the first cut was wrong and asked for online references, so both follow photographs:

| Garment | Reference | What was taken from it |
|---|---|---|
| Fitted | Made in Hong Kong, 1950s to 1961: V&A [O86142](https://collections.vam.ac.uk/item/O86142/qipao-unknown), [O1287393](https://collections.vam.ac.uk/item/O1287393/qipao-unknown); knotted buttons and bound edges from [O86008](https://collections.vam.ac.uk/item/O86008/qipao-qipao-unknown) | Closing from the neck to the right armhole, high collar with rounded corners, skirt narrowing to mid-calf, slits of about 30 cm, hem a little higher at the sides |
| School | True Light's uniform, which the owner named as the one to follow: [Kowloon True Light, 2025](https://www.ktls.edu.hk/wp-content/uploads/2025/08/C_WhatsApp-Image-2025-06-28-at-12.55.05-6.jpeg) (sharp enough to see the stitches) and its [uniform page](https://www.ktls.edu.hk/zh/about-zh/school-uniform/), [The True Light School of Hong Kong](https://www.tlmshk.edu.hk/wp-content/uploads/2021/04/cover-photo-min-scaled.jpg) | Mid-blue cotton, loose with a slight waist, hem at the knee, short flat-ironed sleeves, low slits. The closing leaves the neck almost level and then drops. No binding or visible buttons, no badge or school name |

The closing is cut, not drawn (`lapped()` in `garments.js`), after the owner said the cloth on top must not look stitched to the one below: `Front` has a free edge from the neck to the right armhole and lies over `FrontUnder`, which is sewn in at the right shoulder. `slant` is how even the fall of that edge is, `flapEnd` how far up the armhole it ends; it ends higher by itself where the armhole would bow in across it. `slant()` in `shaders.js` and `frog()` follow the same curve, for the school one's stitches and the fitted one's knotted buttons. `hook` is the share of the fitted collar's height that is sewn shut. Eight hidden press studs (`snaps`, pins 12 mm inside the edge) hold them together. With none the weight of the dress pulled the edge straight and opened a 3 cm gap; with four it scalloped. On the school one the only stitching there is one row 12 mm in, the flap's own hem, as in the 2025 photo; the collar shows none.

The school collar is cut as an arc (`arc()`, `lean` = how much shorter its top edge is), so it leans in to the neck, and its left end covers the right by twice `cross`, held by two pins. `neckLow` lowers the point where the shoulder seam meets the neck: without it the shoulder seam is too long under such a close collar and folds beside it. `neckFall` replaces the 2.5 cm that other fronts lose beside the neck, which pulled the ends of this collar apart. `pressed` draws the second row of stitching along the slits and hems, the flap's hem, and one ironed line along the top of each sleeve, all in the shader. The ironed lines belong on the sleeves only: the owner rejected one down the middle of the body.

The front neckline has to be 6 to 7.5 cm deep: at 4.5 the front rides up in a fold under the collar.

**Fit presets.** `FITS` in `fits.js` gives each garment and hat a few rows of one-tap cuts (Fit, Length, Sleeves, Shape...). A choice only sets sliders that are already under Clothes, Fit, headed "Fine tuning"; a row shows no choice once its sliders are moved by hand. A new garment needs an entry there: `fits.mjs data` reports a missing one. The Length row is hidden for a tucked top, where length does nothing.

**A jump in size dresses the doll afresh.** Presets, resets and undo send `dress` instead of `alter` (`sync(true)` in `main.js`). Recutting in place from a loose shirt straight to a tight, cropped one left it tangled (3.7% of edges, 51 sunken points). Dragging a slider still recuts in place.

**Resets.** Every slider and colour has its own reset, shown only when it differs from the start (`base` and `reset` in `tape()`, `ui.js`); rows of buttons have it beside the heading (`head()`, `panels.js`). "Reset all" on each settings tab puts back everything in `SETTINGS` and all garments (`main.js`), keeps what is worn and the camera, and is one step to undo. `stance` in the state remembers which named pose a hand-made pose started from.

**Peaky cap.** `newsboy` in `hats.js` is an eight-panel cap, stiff like the other hats. With `gores` a sheet is cut into wedges, each with its own grain, so the print turns at every seam as it does on a real cap; normals are shared across the seams. The front of the crown ends on the peak, wherever Peak droop puts it, so no gap opens between them. The Herringbone print was added for it and works on every garment.

**Thumbnails.** They dated from an older solver, in plain cream, so some no longer looked like the garment (haori, hakama, hanfu, scarf). `node toile/tools/thumbs.mjs` now redraws the whole sheet in about 3 minutes. The Peaky cap's was drawn alone and pasted in as the 89th. So was the pleated skirt's when it went from navy to bottle green plaid; `mend()` in `main.js` moves stored navy skirts nobody recoloured to the new colours.

**Fitted dresses keep facing front.** In a twirl the heavy skirt dragged the bodice round the body, 130° for the gown. `cut()` lists the points round a fitted dress's waist in `M.stay`, and `Cloth.step()` lets each slide at most `PLAY` (8 mm) sideways from the skin it was cut over. Up, down and outwards stay free: pinning the points completely pressed a visible line into the slip, qipao and mermaid. The limit has to run after the stretch pass and before skin contact: before the stretch the waist creeps on (34° after 25 seconds of twirl, now 16°, both without `lighten()`), after the contact it ends up under the skin. `slip` and `dress` hold at 5 and 9°, `mermaid` and `qipao` at 21 and 14°. The empire shows 50° at the natural waist, because its seam sits well above it.

On the page the gown is also re-cut into fewer pieces mid-twirl by `lighten()`, and there `guard()` undid the limit. It put a tangled patch back shifted by the patch's mean motion. A patch right round the waist shifts by about 0 while the body turns under it, so it lost up to 1.3 cm a frame and ended on the far side of the body. It now goes back turned as well as shifted: the worst waist point stays within 3 cm instead of over 20. Test twirls with `lighten(36)` called mid-motion; without it the checks miss this.

**Skirts flare in a twirl instead of winding round the legs.** Points of cloth were capped at 3.3 m/s in the room. The doll turned 330° (5.76 rad) a second, so cloth 57 cm from its axis was already at the cap: 5.76 × 0.57 = 3.3. No skirt could flare wider, and a train beyond that was braked and wound itself up. Still air and the cloth's own damping braked it too.

| Now | Where |
|---|---|
| `Cloth.turning()` measures how fast the clothes turn as a whole. The cap and the damping act on speed relative to that turn, and the air goes round at the same rate | `cloth.js`, `blow()` in `wind.js` |
| The doll turns about the middle of its body. It turned about the hip joint, 7 cm further back, so the skirt swung to one side | `twirl` in `poses.js` |
| 240° a second, was 330°: without the cap a gown at 330° stood out 1.5 m, and one with a cape tangled | the same |

Gown with a cape after 15 to 20 seconds: no crossed edges and 20 ms a frame, was 62 ms. A share of the turn below 1 for the air (.25 to .85 were tried) winds the train up again.

**Skin through a bodice in a twirl.** Two causes:

| Cause | Fix |
|---|---|
| Contact pushes a point out by at most 7 mm a substep (`MAXPUSH`), but a twisted heavy skirt pulls harder, so the gown's bodice sank deeper with each turn: 8.8% of its points were under the skin | Dresses with a `stay` may be pushed out fully (`firm`, set in `bind()`): 1.0%, and 0.3% of drawn points |
| A flat triangle cuts through round skin between its corners, most on the chest | `Surface.update()` lifts drawn points clear of the skin's curve, estimated from the skin normals at both ends of an edge (`beneath()` in `cloth.js`, `CLEAR` and `LIFT` in `surface.js`). Only drawn points move, not the simulation |

**Trousers at the hip.** They stood out in a point at each side. Two causes:

| Cause | Fix |
|---|---|
| The side seam went from hip to waist in a plain S-curve. For the trousers that left 7.8 cm spare at one height and was 1.4 cm too tight 8 cm above it, so the spare cloth was pushed out in one place | `trousers()` in `garments.js` follows the body's own girth, and what is spare tapers evenly. Ease over 9 cm (harem, hakama, joggers) is mostly kept at the waist and gathered into the band (`o.drawn`) |
| In the walk the hands passed 1 mm from the thigh. Skin that close to other skin is ignored by the solver (`squeeze()`), so the hand slid under wide trousers and skirts and held them out | The arms swing a little wider, 3.7 cm clear at the nearest (`MOTIONS.walk` in `poses.js`). A pose made by hand can still put a hand under the cloth |

**Touch.** The owner found the knobs too small for a finger. Under `pointer:coarse` (`style.css`) every button, slider and colour is at least 44 px. The slider knob is 44 px to grab with 28 by 38 drawn (`--k`, `--e`), because iPhone sliders are dragged by the knob. A slider touched by a finger never keeps the focus (`tape()`, `ui.js`), as WebKit bug 266283 stops a focused one from being dragged. The touch areas of joint dots overlap on a phone, so a press goes to the dot whose middle is nearest (`nearest()`, `stage.js`). A double tap never zooms the page: `touch-action:manipulation` on everything. Safari 27 still zoomed on the "Toile" heading, so the heading lets touches through to the drawing, and the drawing cancels `touchstart` (iPad zoomed there too). Do not cancel `touchend` on the document instead: that made Safari drop quick double taps on buttons. In the iOS simulator the clothes are black: its graphics always answer 0 to a hardware depth comparison (`sampler2DShadow`). A swipe that starts on a slider's knob does not scroll the panel on iOS.

**Feminine poses.** The owner found the poses very manly, and the feet and stride too wide. All poses and motions in `poses.js` were redrawn: weight on one hip with the shoulders tilted the other way, knees close, hands open and soft.

| | Before | Now |
|---|---|---|
| Ankles apart, standing poses | 27 to 38 cm | 10 to 17 cm |
| Ankles apart, walk and run | 23 to 35 cm | 8 cm |
| Length of a walking step | 54 cm | 48 cm |

- `level: true` in a pose aims the legs from the floor's point of view (`build()` in `pose.js`), so a hip can tip or turn without moving the feet. Before, tipping a hip pushed both feet sideways.
- In the walk and run the hips and chest turned the wrong way: the hip went back as its leg went forward. Now the hip goes with its leg, and the shoulder with its arm.
- Hands stay 3.5 cm clear of the body in the walk (the fault under Trousers at the hip). Check this again after changing the arms or hips.
- The poses are the same for a masculine figure (Body, Feminine to masculine).

**Touch.** The owner found the knobs too small for a finger. Under `pointer:coarse` (`style.css`) every button, slider and colour is at least 44 px. The slider knob is 44 px to grab with 28 by 38 drawn (`--k`, `--e`), because iPhone sliders are dragged by the knob. A slider touched by a finger never keeps the focus (`tape()`, `ui.js`), as WebKit bug 266283 stops a focused one from being dragged. The touch areas of joint dots overlap on a phone, so a press goes to the dot whose middle is nearest (`nearest()`, `stage.js`). A double tap never zooms the page: `touch-action:manipulation` on everything. Checked with touch input in Chromium at 390 by 760, not in Safari.

## Six languages

The owner asked for English, Traditional Chinese, Simplified Chinese, Japanese, Korean and Spanish. The page opens in the first of the browser's languages it has, otherwise in English. The globe menu beside the title or the Undo buttons changes it at once, and the choice is kept (`toile-lang` in the browser's storage, apart from the state, so Undo does not touch it).

**Adding or changing a text.** Write it in English in the code, as before, then add its line to `src/words.js`: the English text, then the five translations in the order given at the top of that file. Never leave a language out. Then run `node toile/tools/check/words.mjs`: it draws every panel for every garment, and fails on a text without an entry, an entry nobody uses, or a missing gap like `{x}`. `words.mjs list` prints the missing ones ready to paste.

- `h()`, `tape()`, `chips()` and `swatch()` in `ui.js` translate what they are given, so the panels need nothing more. Data files (garments, fabrics, poses, fits) stay in English.
- Text set directly (`textContent`, a title) goes through `t()`. A sentence with a value in it goes through `fill('Reset to {x}', { x })`; never join translated words with `+` where the order could differ.
- One English word can need several translations. Put the control's name before it: `print/Plain` is a print without a pattern, `weave/Plain` the plain weave. The name is a chip row's (`fit-Sleeves/Short`), a slider's or colour's id (`b-weight/Weight`), `row/` for a heading under Fit, `piece/` for a pattern piece, `joint/`, `view/`, `unit/` or `group/`. The check cannot tell that a bare word was the wrong one, so look at a new choice called Short, Full, Wide or the like. In Spanish it must also agree with its row: `Mangas: Cortas`, `Largo: Corto`.
- The two kinds of Chinese are written apart, with the words used in each place (洋裝 and 连衣裙, 版型 with 鬆份 and 放松量). Traditional follows Taiwan's sewing terms, but the school qipao is 長衫校服, as in Hong Kong.
- No native speaker has checked the translations yet.
- After adding long labels look at 390 by 760 in Spanish and Japanese, which run longest.

## Longer steps for slow outfits

A solver frame spends most of its time on work done once a frame (finding contacts, posing the body, building the surface), not on the substeps. So when a frame costs more than 11 ms, `worker.js` sets `E.twice` and `tick()` does two frames' worth in one: 16 substeps, but the once-a-frame work only once. `Playback` draws the frames between, still 60 a second. Only if that is not enough does `lighten()` cut the clothes from larger pieces.

Share of real speed in the walk, on the page, about 7 and 15 seconds after the clothes went on:

| Outfit | Before | After |
|---|---|---|
| Dress, trench coat | 96%, 95% | 99%, 101%, with twice the drawn points |
| Gown, cloak | 45%, 61% | 101%, 99% |
| Sweater, trousers, coat, scarf | 65%, 77% | 101%, 102% |

- In a twirl (`quick` in `poses.js`) only while no cloth is crossed (`C.nHit`), as a cape tangles in long steps. Not used while a pose changes or while cloth is pulled, nor in a frame where a limb moves over 10 cm (5 cm with thin fabrics).
- Twirl, share of real speed: gown 86 to 90% before, 99 to 101% after; with a cape 47% and 99%.
- The first seconds are still slow, until the switch and the re-cut. Frames count towards both by how far over they are (`tried` in `worker.js`): one at 31 ms counts four times one at 15.5. Only frames that are slow themselves count (`Math.min(cost, d)`); going by the average alone, one slow frame at the start had a dress re-cut from 18,348 to 10,122 drawn points for nothing.
- `lighten()` used to be for good: one busy moment, or one heavy outfit, left everything worn afterwards coarse until the page was reloaded. After 5 seconds with frames under 12.5 ms, `enrich()` now cuts the clothes finer again, as fine as the time allows. If that turns out too much, the wait grows fourfold (20 s, 80 s), so it does not go back and forth.
- `TWICE=1` before any check runs it with the longer steps.
- The page opens on one garment at a time. A page test of an outfit must set `toile.app.S.view = 'outfit'` first, or each `wear()` replaces the last.

## Changing the doll

"When changing the doll, the change is really slow." A Doll slider restarted a 22-frame ease with every message, so the doll barely moved until the slider was let go. Then everything stopped while the clothes were cut again, and the detailed stage held up the next change.

| Now | Where |
|---|---|
| The doll takes the slider's shape in the next frame and the clothes are carried along: each point goes with the skin round it, and threads grow or shrink with the doll | `reform()` in `engine.js`, `carry()` in `cloth.js` |
| The clothes are cut to the new sizes only after a pause of `PAUSE` frames, one piece a frame while the picture goes on. A new change drops that work. Anything that needs the cut at once calls `settle()` | `refit()`, `cutting()` in `engine.js` |
| New cloth starts at the size of the carried cloth and takes its own over about half a second. Without this the gown's deep folds went through each other (87 crossed edges, now 0) | `easeIn()` in `cloth.js` |
| The detailed stage is cut and solved in parts, so a change does not wait for it | `fining()`, `steps()` |
| Cutting is about 5 times faster with the same result: searches skip what cannot be near | `Border` in `pattern.js`, `Near` in `flesh.js`, `levels()` in `body.js` |
| A frame of a new shape is shown at once, without the 1 2 1 blend. The hidden stage and cutting no longer count as frame time, which had slowed playback after every rest | `anew`, `aside` in `engine.js`, `worker.js`, `playback.js` |

`shape.mjs` runs with a slowed solver too: at a third of the speed the leg slider was still 18 cm behind on letting go and took 4.3 s to catch up; now it is 1.3 cm behind and there in the next picture. A hanfu with a sash still tangles when its doll changes shape in a twirl; if over 3% of the points are crossed, the clothes are put on afresh.

## Shoulders and hips

The owner found the doll's shoulders very wide and asked for the body shape of Asian women, or a knob. Both are in: a new default and "Shoulder width" on the Doll tab (`shoulders`, 88 to 120%). MakeHuman's figure is changed in `widths()` in `body.js` (`NATURAL`), not in `data/body.*`, so rebuilding the data keeps it.

| | Doll before | Doll now | Measured women |
|---|---|---|---|
| Across the upper arms, relaxed pose | 42.4 cm | 39.2 | Hong Kong 38.5, Japan 39.5 ([CityU](https://personal.cityu.edu.hk/meachan/Online%20Anthropometry/Chapter2/Ch2-17.htm), medians; the page names no survey) |
| Top of the shoulder above the floor | 131 to 132 | 129.5 to 130.5 | Korea 130.5 at 160.5 cm tall; Japan 126.8 at 157.8 |
| Hip breadth | 35.6 | 33.6 | Korea 32.3, Beijing 32.2, Shanghai 31.8, Japan 33.6 |
| Hip girth | 93.3 | 89.9 | Korea 90.9, Japan 91.2 |
| Chest breadth at the bust | 28.1 | about 26.6 | Korea 26.7, Japan 27.4 |

Korea and China: women in their early twenties, 479 Korean, [Chang and Sohn 2010](https://koreascience.kr/article/JAKO201013354300243.pdf). Japan: 48 young women, [AIST/HQL 2003](https://www.airc.aist.go.jp/dhrt/fbodydb/2003_Statistics.pdf). The doll is 159.4 cm tall. Its legs are longer than measured (crotch at 75.6 cm, Japan 70.1) and were left alone.

- Arms move sideways whole; the trunk gives way between neck and arm. Leg joints do not move, so the feet stay where the poses put them. The masculine figure is unchanged at 100%.
- With narrower shoulders the hands would come within 1 cm of the hips and get under skirts. `Rig.part` opens hanging arms a little to keep the distance (3.5 cm in the walk). The page sends a named pose again when the shape changes; poses made by hand keep their angles.
- Neck widths and cut-in armholes shrink with narrow shoulders (`part`, `inset` in `bodice()`), or straps got half as wide.
- `SHAPE='{"shoulders":0.88}'` before `all.mjs` runs it on another doll.
- The picker thumbnails were not redrawn: they show the wider shoulders.

## Fitting the doll

The owner: "the garment should automatically fit the doll". Girths always came from the doll's own measurements; these did not:

| Fault | Now |
|---|---|
| Lengths grew with the doll's total height, so long legs or a large head made a jacket longer, and left jeans short: a T-shirt ended 95% of the way up the thigh on the default doll, 78% with the longest legs | `sizing()` in `garments.js`: lengths are given for the default doll (`MODEL`), and `drop()` ends them at the same place between floor, ankle, knee, crotch, underarm and neck on any other. Slits follow the legs, buttons the trunk |
| Necklines had fixed depths, so collars sat too high and tight on a thick neck | Neck depths follow the neck's radius, and what is deeper than 7 cm the chest (`neck()`) |
| Sleeves were as wide as the armhole made them, too narrow for strong arms or broad shoulders | `sleeveCap()` keeps `ROOM` round the thickest part of the arm: first a flatter, wider sleeve head, then a deeper armhole (`deeper`) |
| Slim jeans had 11 cm to spare at the knee, the blazer 28 at the waist | `close` lets narrow legs follow knee and calf (it fades out by a 42 cm hem, so Straight and Baggy are unchanged); the blazer's `shape` is .9 |
| A large change of the doll could leave the recut clothes tangled | 40 frames after a recut the engine looks again (`LOOK`, `engine.js`) and puts them on afresh if over 3% of the points are crossed |

The sliders still show the lengths on the default doll. That doll's other clothes are cut as before, to the millimetre. If the default doll changes, measure `MODEL` again. `tools/check/dolls.mjs` checks hems and sleeves on ten dolls.

## Cloth on shoes

- The solver lands cloth on the foot padded out to the shoe (`Cloth.shod()`), not on the shoe itself. True shoe contact was tried and dropped: a cuff that climbs over the collar or tongue cannot get back down, and rode up over the ankle in up to 48% of the walk. `tools/check/hem.mjs` counts this; no film is long enough to.
- What still shows is settled in the drawing. `Shoe.hull()` works out the distance to the shoe on a 7 mm grid, once per shoe and body (about 0.1 s each); `Shoe.near()` reads it, with the bend at the toes undone; `Surface.update()` lifts drawn points clear by it. Shoes are also drawn 14 mm deeper than they are (`uBack` in view.js), so laces and the collar edge stay under a cuff.
- A long step now runs as two halves, and the search for touching cloth is done again in the second. Without that, with shoes on, the gown went from 14 crossings on average to 96 in the walk (full size cut); now about 10. Test long steps with shoes on.
- A trouser leg does not feel the other shin and foot (`no` in `collide()`). It did, and the foot going past dragged a corner of the cuff up to 30 cm along: a spike in 21% of the walk, now 4%.
- `pairUp()` looks up the cells round a point once per cell (`Grid.around()`), and lists triangles only at the end of a step. For a gown with a cape the search is a third of the time, posing and drawing a tenth, so workers of their own for those would gain little.
- The page speeds in the table above were taken before this and are due another measurement on a quiet machine.

## Arms and skirts

A wide sleeveless gown swallowed both arms in the walk: its points sit 27 to 32 mm apart and a finger is 16 mm thick, so a finger slips between them, and once through, the far side of the arm pulls the rest of the cloth after it.

- `digits()` in `cloth.js` looks at it from the other side: spots along each finger, across the palm and round the arm push the triangle nearest to them, and each remembers which side of the cloth it is on (`sideOf`, and `palm` for the hand as a whole). `faced()` leaves out a layer that a finger is behind and leaving, such as the back of a fold. `collide()` skips skin on the far side of an arm.
- The two halves of a long step are not enough for it: cloth folds over the hand before the self-contact checks run. While cloth is at an arm (`nTip`), `tick()` runs two steps in full (`Cloth.pair()`), and poses the doll and draws once. In the gown this costs about a quarter more.
- An outfit of more than 10,000 points at full size (`HEAVY`, such as a gown with a cape) that already needs long steps goes without all this (`Cloth.feel`): with it, the walk fell from full speed to 56% on a busy Mac.
- `deep` in `view.js` draws fingers 9 mm and wrists 4 mm further back, for what is left. More cuts the fingers off a hand that is really in front.

## Layers in the drawing

- Each garment is drawn 6 mm deeper for every layer worn over it (`uBack` + `uUnder` in view.js), so it does not graze through. Every face has to move by the same amount: only the outside did, so under a jacket or coat the dark inside of a skirt's folds showed through the front as ragged black slots.

## Which garments touch

- `home` marks each cloth point with the limbs it covers (torso 1, sleeves 2 and 4, trouser legs 8 and 16). Two garments only touch where they share a limb, so a sleeve and the body of another garment pass each other. That is right for a waistcoat, but every sleeve came through ponchos, tabards, capes and cloaks, which hang over the arms.
- `mantle` (set in `cut()`) marks those garments, and `meets` in cloth.js is `home` with both sleeves added for them. Points of the sweater passing through the poncho: 861 to 81 standing, 604 to 23 walking. The cape over the gown did not change (321 standing).

## High waists and necklines

- `rise` puts a waist seam above the waist. At 11 cm the seam met the bottom of the armhole and left 1 cm of side seam, which kinked. `bodice()` now keeps it 6.5 cm below the armhole, just under the bust, and the skirt is cut shorter by the same amount, so the hem stays where it was.
- The corner of a neckline at the shoulder is tied to the skin. It was tied as far out as it was cut (12 to 15 mm) while the cloth beside it lies 3 to 4 mm off, so it stood up in a spike. `flush` ties it close to the skin.
- Open necklines still stood up in a horn at each end of the shoulder seam. Three causes: the front was cut 2 to 3 cm too long beside the neck (`fall` in `bodice()` takes it off), the pins sat up to 4 cm in front of the ridge of the shoulder (`cut()` now puts them on `F.top()`), and collarless cardigans were held about 2 cm off the skin (`flush` now covers them, with room for a layer below: `under` in `bind()`). Free neckline edges are also 3% short (`TAPE`), as a neckband is.
- `fall` is 0 for shirt collars and open lapels, which fly out without the length, and for sleeveless tops.
- Straps of sleeveless garments (tank, slip, gown, mermaid, waistcoat) are held at one point, the middle of the shoulder seam, on the skin (`seat` in `cut()`), and cut 1 cm shorter (`trim` in `bodice()`). Held at every point of the seam, 1.5 cm up, the seam stretched from 25 to 37 mm as the arms came down and its corner stood up by the neck. Moving all the pins onto the ridge without shortening flipped the tank over the neck. On narrow shoulders the tank and gown still show a small tip on one side. The waistcoat's `M.hold` also carries the two ties of its crossed fronts at the waist, so only the shoulder points are taken out of it; clearing it all made the waistcoat fall open. Its front is cut 2 cm shorter beside the neck (`neckFall: 2`), or the straps curl up there.
- Chest width right at the armpit takes in the start of the arm (196 mm a quarter, 171 mm 5 cm lower), so the side seams of the slip and mermaid gown stood out 3 cm in a point with the arms up. Sleeveless closed garments without their own `drop` (`bare` in `bodice()`) take most of the width from 5 cm lower and have the armhole 3 cm down. The gown (`drop: 4`) is left out: taken in as well, the body showed through at the chest when walking. The tank (`drop: 3`) only gets the deeper armhole: taken in as well, its chest was stretched 4% across.
- Turned-back collars (`lapel()`) fold along the neckline, so its back rises 1.6 cm (`neckBack: -1.6`), like the stand of a real one. Cut 1 cm low as before, the collar stood up in a horn on each side of the neck and its fold split open there. The front has to keep its length beside the neck (camp `neckFall: 1`): 2.5 cm shorter, the camp's lapels flipped up on narrow and thin dolls. On the trench `neckFall: 2` roughened the fold of the lapel.
- A coat starts wide and snaps to the neck in its first frame: its back moved 5 cm, and contacts, looked up once a frame, reach 2. It went straight through the collar of a shirt, whose edge then stuck out through the back of the coat. The first frame of each layer is therefore taken in 8 parts, and the first 7 for a coat over a folded collar (`tick()` in `engine.js`). Such a coat is also held 1.2 cm farther from the skin at the back of the neck (`over`, `room` in `bind()`). Look at it from behind in a twirl over a shirt: standing, the coat's own collar hides it.
- After any change to necklines, shoulders or pins, look at the collar of the school qipao up close, front and side.

## Wrapped fronts

`wrap` is how far the edge passes centre front at the waist, in cm; `across` is how far it has got by the hem, as a share of the way to the far side seam. The kimono, robe, hanfu and wrap dress had only `wrap: 15` to `17` all the way down, so the fronts swung apart at each step. Photographs of worn kimono ([Commons](https://commons.wikimedia.org/wiki/Category:Women_wearing_kimono)) show the outer edge running down close to the wearer's right side, so they now have `across: .85` to `.9`. Walking kimono, how far round the body the fronts overlap at the hem: median -8 degrees (a gap) before, 16 after, and 34 to 66 a quarter of the way up. Holding a ring of points at the waist as well closed the skirt no better and drew a hard crease across the back of the robe in a turn, so it was dropped.

## Gathers

Cloth points sit about 27 mm apart, so the solver cannot fold cloth narrower than about 8 cm: a gathered skirt hung in a few fat folds, and starting it with more waves only made them merge. The narrow folds under a gathered seam are drawn per pixel instead: `Surface.gather` holds how far along the seam a point lies, how far below it and above the next gathered seam (9 for none), and how much fuller the cloth is, and `gathers()` in `shaders.js` turns that into relief. It changes the light only, never the outline, so ink lines ignore it. A panel gets it through `gather`, a function of the pattern point, in `skirt()` and `sleeve()`: the head of a puffed sleeve and a wide sleeve sewn into a plain cuff. Harem trousers and shirt cuffs do not have it.

## Sitting on the stool

The solver kept only points of cloth out of the stool, so the triangles between them cut across the edge of the seat and it showed through skirts from behind: 3 to 5 mm on a fine cut, up to 9 mm on the coarse one a slow page gets. Now `cloth.js` also keeps out the middles of triangles and of their sides, for the triangles near the edge (`rim`), and the seat is drawn with a rounded edge, 5 mm narrower than the one the cloth meets (`seat()` in `view.js`). Either alone left slivers on a coarse cut. `tools/check/stool.mjs` measures it; run it at cut scale .5 too.

## Framing and outlines on a phone

On a phone the buttons under the drawing cover a fifth of it, and they hid the hem of every long garment. `Stage.frame()` takes the view it should show (`want`); `clear()` measures the buttons (`covered()`) and moves that view up and back until its subject stands above them. `refit()` does it again when the drawing changes size. This holds only until the user moves the camera (`follow`, kept with the camera in local storage). A saved picture has no buttons, so it uses `want`.

Moving pictures have one sample per pixel. Their edge smoothing blended along the edge (FXAA), which broke the one-pixel ink outline into dots. `smoothed()` now averages four points around it.

**iPhone simulator.** Its GPU has no depth comparison: every `sampler2DShadow` lookup answers 0, so all clothes are black there. That is the simulator, not iOS; Apple's A8 chips have the same limit. To test there, serve `shaders.js` with a plain `sampler2D` and `step()`, and `view.js` with nearest filtering and no `compareFunction`.

## Waistbands

Every garment with a waistband was marked as knitwear, because `M.knit` looked only at `o.band`, which is a cardigan's ribbed band and also the height of a waistband. The shader drew cardigan ribbing on trousers, 4 cm down from the waist. `M.knit` now needs `o.rib` as well.

The bottom of the band lay behind the cloth sewn into it and showed through in patches. `Surface.lapped()` finds, for each drawn point of that cloth near the band's bottom edge, the spot of the band in front of it, and `update()` draws the cloth 1.5 mm behind that spot. Move the cloth and not the band: a band pushed out over the cloth takes on every ripple. The edge sewn into the band is no longer drawn as a hem.

Trousers close in the middle, skirts at the wearer's side. Elastic waists and hakama (`ties`) have no button.

## Open

1. Phones and slower computers are untested; `lighten()` has only run on this Mac.
2. **Look at https://aki-maron.site/skirt/**, sent as something to look at; the purpose was not stated. The owner has agreed to accepting its generative AI notice. On 24 December 2026 the cloud session's network settings blocked the site, so it has still not been read.
3. Not tested on a real phone, in Safari or in Firefox. The live page has not been opened either, only the same files served locally.
4. **Full outfits are still slow for the first few seconds of any motion** (after dressing, a coat outfit takes 1 to 1.5 s to reach full speed, a gown with a cape 1 s in the walk and 4 s in a twirl). Next steps: body posing and surface building in their own workers, then the solver on the graphics card.
5. Weak spots: a robe with crossed arms tangles a little (about 3% of edges); cloth moving in wind or a motion uses the coarser mesh.
6. In a strong wind (5 of 9) a gown still wraps itself round the turning doll. At 2.5 it now flares.
7. Dragging the Ease slider very fast from loose to tight can still tangle a shirt, as it recuts in place; any preset, reset or undo clears it.
9. No overalls or armour yet. Hats are stiff: they follow the head and do not react to wind, hoods or being pulled.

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
| `node toile/tools/check/pace.mjs dress 12 "6:4 40:1"` | How finely the clothes are cut on a pretend clock, so a busy Mac does not matter: garments, ms per 10,000 points, then seconds:load | Scale drops under load, comes back 5 to 10 s after, and does not swing |
| `node toile/tools/check/interrupt.mjs pose` | Interrupts the hidden detailed stage. Also: `dress alter fabric wind shoes shape grab` | `ok`, `mismatched 0` |
| `node toile/tools/check/hem.mjs` | Trousers on a walking doll: how often a cuff rides up over the ankle. Garments, cut scale, 1 for long steps. |
| `node toile/tools/check/hands.mjs gown walk 1 1` | Arms of a moving doll against skirts: frames with cloth through a hand, and with a wrist inside. Garments, motion, cut scale, 1 for long steps, frames | all 0% |
| `node toile/tools/check/reach.mjs gown,slip` | The same from pose to pose: how often each arm, left/right, passes through the cloth once it has settled | mostly 0/0 |
| `node toile/tools/check/limbs.mjs walk,run` | Puts clothes on a moving doll and looks for arms and legs outside them. Also: `twirl sway`; then garments, then speed (1.6 is the slider's top) | `bad 0` |
| `node toile/tools/check/fits.mjs 0 7` | Every Fit preset, part 0 of 7, each dressed afresh. `data` instead of a part checks only the table | `wrong 0`, no `nan`. `!!` marks a case to look at |
| `node toile/tools/check/shape.mjs circle contrapposto 3` | How fast the doll follows a Doll slider, here with a solver 3 times slower. `PLAIN=1` leaves out the detailed stage | Little to go on letting go; `bad 0` |
| `node toile/tools/check/shapes.mjs circle+shirt,gown` | Clothes after the Doll sliders went to their ends and back; then a pose or motion | `bad 0`, few crossed |
| `node toile/tools/check/dolls.mjs` | Every garment cut for ten dolls: hems at the same place on the body, sleeves wide enough. Half a minute | `bad 0` |
| `node toile/tools/check/words.mjs` | Every text in all six languages, about 15 seconds | `wrong 0` |
| `node toile/tools/check/page.mjs 1280 800 out wait:20000 shot:1` | The real page in Chromium, with a screenshot | No errors. Needs `playwright` and `three@0.170.0` installed; software rendering is slow |

`node toile/tools/stamp.mjs --check` tells whether the version stamp is current.

A comparison of whole screenshots misses trembling cloth. Measure how points move, as `calm.mjs` does.
