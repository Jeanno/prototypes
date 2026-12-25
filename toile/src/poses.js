import { lerp, smooth } from './math.js?v=4f4eaaa20b';

// arm: [upper arm, forearm], leg: [thigh, shin]. Directions, see Rig.build. With level, legs are aimed from the floor's
// point of view, so a hip can drop or turn and the feet stay where they are: x -.06 brings both feet nearly together.
const down = [[.17, -1, -.06], [.1, -1, .2]], stand = [[-.02, -1, .03], [-.05, -1, -.05]];

export const POSES = {
  rest: { name: 'Relaxed', plant: 'LR', level: true, pelvis: [2, 0, 2], waist: [-2, 0, -2], chest: [-2, 0, -1], head: [0, 4, 3], arm: down, hand: [-8, 0, 0],
    legL: stand, legR: [[-.02, -1, .12], [-.03, -1, -.12]], footL: [0, 8, 0], footR: [0, 14, 0], curl: .22 },
  contrapposto: { name: 'Contrapposto', plant: 'LR', level: true, pelvis: [3, -8, 9], waist: [-2, 4, -11], chest: [-4, 6, -7], neck: [4, 6, 5], head: [2, 8, 6],
    armL: [[.3, -1, -.12], [.22, -1, .22]], armR: [[.3, -1, -.06], [.04, -1, .34]], handL: [-14, 0, 0], handR: [-10, 0, 0],
    legL: [[-.05, -1, .02], [-.07, -1, -.04]], legR: [[-.05, -1, .3], [.05, -1, -.2]], footL: [0, 8, 0], footR: [6, 20, 0], curl: .2 },
  hips: { name: 'Hands on hips', plant: 'LR', level: true, pelvis: [2, 8, -9], waist: [-2, -2, 9], chest: [-4, -8, 6], neck: [0, 0, -4], head: [-2, -8, -4],
    arm: [[.8, -1, -.42], [-1.02, -.6, .62]], hand: [30, 40, 0], curl: .15,
    legR: [[-.05, -1, .02], [-.07, -1, -.04]], legL: [[-.02, -1, .26], [.1, -1, -.08]], footR: [0, 8, 0], footL: [2, 20, 0] },
  walk: { name: 'Stride', plant: 'LR', level: true, pelvis: [3, -9, 5], waist: [-1, 9, -6], chest: [-3, 9, -3], neck: [0, -4, 2], head: [-2, -4, 2],
    armL: [[.22, -1, -.42], [.16, -1, -.12]], armR: [[.22, -1, .3], [.06, -1, .6]], hand: [-12, 0, 0],
    legL: [[-.08, -1, .34], [-.09, -1, .22]], legR: [[-.06, -1, -.1], [-.09, -1, -.56]], footL: [-2, 4, 0], footR: [4, 4, 0], curl: .2 },
  run: { name: 'Run', level: true, pelvis: [10, -10, 3], waist: [2, 10, -3], chest: [2, 12, 0], neck: [-8, -5, 0], head: [-6, -7, 0],
    armL: [[.22, -.95, -.8], [.05, -.55, .9]], armR: [[.2, -1, .4], [-.35, .5, .9]], hand: [-10, 0, 0],
    legL: [[-.06, -.75, .9], [-.06, -1, -.35]], legR: [[-.04, -1, -.5], [-.06, -.35, -1]], footL: [6, 0, 0], footR: [38, 0, 0], curl: .32, offset: [0, .06, 0], free: true },
  reach: { name: 'Reach', plant: 'LR', level: true, pelvis: [-1, -6, 8], waist: [-4, 4, -10], chest: [-6, 4, -8], neck: [-8, 8, 0], head: [-10, 10, 4],
    armL: [[.22, 1, .15], [-.06, 1, .2]], armR: [[.36, -1, -.16], [.3, -1, .16]], handL: [-6, 0, 0], handR: [-22, 0, 0],
    legL: [[-.05, -1, .03], [-.07, -1, -.04]], legR: [[-.05, -1, -.06], [-.04, -1, -.42]], footL: [0, 8, 0], footR: [26, 10, 0], curlL: .1, curlR: .18 },
  tpose: { name: 'Arms wide', plant: 'LR', level: true, arm: [[1, .02, 0], [1, 0, .05]], leg: stand, foot: [0, 6, 0], curl: .08 },
  dance: { name: 'Arabesque', pelvis: [22, 0, 0], waist: [-10, 0, 0], chest: [-14, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0],
    armL: [[.6, .5, .75], [.25, .55, .85]], armR: [[1, -.08, -.2], [1, -.12, .12]],
    legL: [[-.05, -1, .4], [-.05, -1, .4]], legR: [[.06, -.35, -1], [.02, .02, -1]], footL: [0, 14, 0], footR: [52, 10, 0], hand: [-10, 0, 0], curl: .12 },
  lunge: { name: 'Lunge', plant: 'LR', level: true, pelvis: [4, -6, 0], waist: [-4, 4, 0], chest: [-6, 6, 0], neck: [0, -2, 0], head: [-4, -4, 3],
    armL: [[.62, -.35, -.75], [.6, -.4, -.45]], armR: [[.3, -.05, 1], [.02, .16, 1]], handL: [-16, 0, 0], handR: [-8, 0, 0],
    legL: [[-.05, -.62, 1], [-.04, -1, -.1]], legR: [[-.05, -1, -.72], [-.04, -.95, -.9]], footL: [2, 4, 0], footR: [36, 6, 0], curl: .15 },
  sit: { name: 'Seated', plant: 'LR', stool: 1, level: true, pelvis: [-3, 0, 0], waist: [2, 4, 3], chest: [1, 6, -3], neck: [3, 2, 0], head: [2, 6, 5],
    armL: [[.2, -1, .2], [-.42, -.42, 1]], armR: [[.2, -1, .22], [-.24, -.42, 1]],
    legL: [[-.065, -.08, 1], [.26, -1, -.12]], legR: [[-.065, -.08, 1], [-.4, -1, .02]], footL: [6, -4, 0], footR: [2, 6, 0], hand: [-10, -34, 0], curl: .2 },
  crossed: { name: 'Legs crossed', stool: 1, level: true, pelvis: [-4, 0, 2], waist: [2, 6, -4], chest: [2, 6, -3], neck: [3, 4, 2], head: [2, 8, 5],
    armL: [[.28, -1, .06], [-.42, -.6, 1]], armR: [[.3, -1, .12], [-.55, -.5, 1]],
    legL: [[-.16, .12, 1], [-.16, -1, .26]], legR: [[-.06, -.1, 1], [.2, -1, -.02]], footL: [26, 0, 0], footR: [0, 0, 0], hand: [-12, -28, 0], curl: .2 },
  kneel: { name: 'Kneel', plant: 'L', level: true, pelvis: [1, 0, -3], waist: [1, 6, 3], chest: [1, 6, 3], neck: [4, 0, 0], head: [3, 4, -5],
    armL: [[.18, -1, .3], [-.12, -.42, 1]], armR: [[.24, -1, -.1], [.12, -1, .22]], handL: [-10, -30, 0], handR: [-14, 0, 0],
    legL: [[0, -.08, 1], [0, -1, -.04]], legR: [[-.02, -1, .08], [-.03, -.12, -1]], footL: [0, 4, 0], footR: [36, 0, 0], curl: .2 },
  leap: { name: 'Leap', pelvis: [6, 0, 0], waist: [-6, 0, 0], chest: [-10, 6, 0], neck: [-6, 0, 0], head: [-6, 0, 0],
    armL: [[.6, .8, .4], [.25, .85, .5]], armR: [[1, .25, -.25], [1, .16, .1]],
    legL: [[0, -.3, 1], [0, -.42, .9]], legR: [[.04, -.55, -1], [0, -.1, -1]], footL: [44, 0, 0], footR: [50, 0, 0], hand: [-10, 0, 0], offset: [0, .42, 0], free: true, curl: .12 },
};

const S = Math.sin, C = Math.cos, TAU = 2 * Math.PI;
// Joint angles through one stride, heel strike first: [phase, hip, knee, ankle], flexion positive.
const WALK = [[0, 25, 2, -2], [.1, 23, 13, -8], [.2, 16, 15, 0], [.3, 7, 10, 4], [.4, -4, 11, 13], [.5, -7, 27, 9], [.6, 0, 48, -10], [.7, 12, 62, -7], [.8, 24, 46, 0], [.9, 28, 13, 2]];
const RUN = [[0, 27, 14, 0], [.09, 24, 34, 12], [.19, 12, 36, 24], [.29, -4, 24, 8], [.36, -14, 16, -16], [.46, -15, 42, -22], [.56, 6, 88, -10], [.66, 32, 106, 2], [.76, 50, 92, 5], [.86, 55, 54, 4], [.94, 46, 24, 2]];
function at(K, p, k) { p = ((p % 1) + 1) % 1; const n = K.length; let i = n - 1; while (i && K[i][0] > p) i--; const g = j => { const q = K[((j % n) + n) % n]; return [q[0] + Math.floor(j / n), q[k]]; }, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], h = c[0] - b[0], t = (p - b[0]) / h, m0 = (c[1] - a[1]) / (c[0] - a[0]) * h, m1 = (d[1] - b[1]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1; }
/** One leg at a phase; reach: how far the thigh swings, 1 for a long stride. */
function stride(K, p, reach) { const D = Math.PI / 180, h = at(K, p, 1) * reach * D, k = h - at(K, p, 2) * D; return { leg: [[-.055, -C(h), S(h)], [-.08, -C(k), S(k)]], foot: [-at(K, p, 3), 5, 0] }; }
export const MOTIONS = {
  walk: { name: 'Walk', beat: 1 / .85, pose(rig, t) {
    const p = t * .85, a = p * TAU, L = stride(WALK, p, .7), R = stride(WALK, p + .5, .7), arm = q => [[.275, -1, -.04 + .32 * S(q)], [.17, -1, .2 + .36 * S(q)]];
    // the hip on the standing leg rises and the other swings forward; the shoulders answer the other way
    return rig.build({ level: true, pelvis: [3, -8 * C(a), 6 * S(a)], waist: [-1, 8 * C(a), -7 * S(a)], chest: [-3, 6 * C(a), -2 * S(a)], head: [0, -5 * C(a), 2 * S(a)], legL: L.leg, legR: R.leg, footL: L.foot, footR: R.foot, armL: arm(a - TAU / 4), armR: arm(a + TAU / 4), hand: [-10, 0, 0], curl: .2 });
  } },
  run: { name: 'Run', beat: 1 / .8, bounce: .03, pose(rig, t) {
    const p = t * .8, a = p * TAU, L = stride(RUN, p, .82), R = stride(RUN, p + .5, .82);
    const arm = q => { const k = .5 + .5 * S(q); return [[.24, -1, lerp(-.8, .25, k)], [lerp(.02, -.34, k), lerp(-.45, .6, k), 1]]; };
    return rig.build({ level: true, pelvis: [7, -8 * C(a), 4 * S(a)], waist: [1, 8 * C(a), -4 * S(a)], chest: [1, 9 * C(a), -1 * S(a)], neck: [-4, -4 * C(a), 0], head: [-3, -5 * C(a), 0], legL: L.leg, legR: R.leg, footL: L.foot, footR: R.foot, armL: arm(a - TAU / 4), armR: arm(a + TAU / 4), hand: [-8, 0, 0], curl: .32 });
  } },
  twirl: { name: 'Twirl', quick: true, pose(rig, t) {
    const w = Math.min(1, t / 1.6), k = w * w * (3 - 2 * w), yaw = (t - 1.6 * Math.min(1, t / 1.6) * .5) * 240 * k, arms = .6 * k, r = yaw / 360 * TAU;
    // about the middle of the body, which is ahead of the hip joint
    return rig.build({ offset: [-.07 * S(r), 0, .07 - .07 * C(r)], pelvis: [0, yaw % 360, 0], chest: [-5, 0, 0], head: [-3, 0, 4], arm: [[.36 + arms * 1.2, -1 + arms * 1.35, .12 + arms * .3], [.2 + arms * .7, -1 + arms * 1.35, .34 + arms * .5]], legL: [[-.04, -1, .03], [-.06, -1, -.04]], legR: [[-.05, -1, .16], [.02, -1, -.2]], hand: [-10, 0, 0], footR: [14, 14, 0], footL: [0, 8, 0], curl: .12 });
  } },
  sway: { name: 'Sway', pose(rig, t) {
    // the weight goes from foot to foot: the hips travel over feet that stay put, and the free knee softens
    const a = t * TAU * .42, s = S(a), c = C(a), k = .07 * s, soft = q => .04 + .2 * smooth(-.2, 1, q), leg = (x, q) => [[-.03 + x, -1, soft(q)], [-.03 + x, -1, -soft(q)]];
    return rig.build({ level: true, plant: 'LR', offset: [k * .8, 0, 0], pelvis: [2, 7 * s, 9 * s], waist: [-1, -3 * s, -10 * s], chest: [-4, -6 * s, -6 * s], neck: [2, 0, 4 * s], head: [0, 6 * c, 4 * s], armL: [[.42 + .1 * s, -1, .1 + .14 * c], [.3, -.85, .6]], armR: [[.42 - .1 * s, -1, .1 - .14 * c], [.3, -.85, .6]], legL: leg(-k, -s), legR: leg(k, s), hand: [-18, 0, 0], foot: [0, 12, 0], curl: .16 });
  } },
};
