import { lerp } from './math.js?v=3e29f2eea4';

// arm: [upper arm, forearm], leg: [thigh, shin]. Directions, see Rig.build.
const down = [[.24, -1, -.04], [.16, -1, .2]], stand = [[.1, -1, .02], [.04, -1, -.05]];

export const POSES = {
  rest: { name: 'Relaxed', plant: 'LR', arm: down, leg: stand, hand: [6, 0, 0], foot: [0, 8, 0], curl: .3 },
  contrapposto: { name: 'Contrapposto', plant: 'LR', pelvis: [2, -8, 7], waist: [0, 4, -9], chest: [-2, 6, -6], neck: [4, 8, 4], head: [2, 10, 5],
    armL: [[.42, -1, -.06], [.24, -1, .26]], armR: [[.42, -1, -.12], [-.05, -1, .42]],
    legL: [[.02, -1, .02], [.02, -1, -.03]], legR: [[.26, -1, .3], [.1, -1, -.2]], footL: [0, 10, 0], footR: [6, 26, 0], curl: .35 },
  hips: { name: 'Hands on hips', plant: 'LR', pelvis: [0, 6, -5], waist: [0, 0, 5], chest: [-3, -4, 3], head: [-2, -10, 0],
    arm: [[.95, -.95, -.35], [-1.02, -.55, .62]], hand: [32, 40, 0], curl: .2,
    legL: [[.3, -1, .08], [.12, -1, -.05]], legR: [[.12, -1, 0], [.03, -1, -.04]], foot: [0, 14, 0] },
  walk: { name: 'Stride', plant: 'LR', pelvis: [4, 8, 2], waist: [2, -8, -1], chest: [1, -10, -2], head: [-4, 8, 0],
    armL: [[.2, -1, -.42], [.12, -1, -.05]], armR: [[.2, -1, .4], [0, -1, .75]],
    legL: [[.04, -1, .46], [.02, -1, .3]], legR: [[.04, -1, -.16], [.02, -1, -.74]], footL: [-2, 4, 0], footR: [4, 4, 0], curl: .4 },
  run: { name: 'Run', pelvis: [14, 10, 0], waist: [4, -8, 0], chest: [4, -14, 0], neck: [-10, 4, 0], head: [-8, 8, 0],
    armL: [[.35, -.9, -.9], [.1, -.9, .75]], armR: [[.3, -.9, .6], [-.35, .35, 1]],
    legL: [[.05, -.75, .9], [.02, -1, -.35]], legR: [[.05, -1, -.5], [.02, -.35, -1]], footL: [-6, 0, 0], footR: [34, 0, 0], curl: .8, offset: [0, .06, 0], free: true },
  reach: { name: 'Reach', plant: 'LR', pelvis: [-2, -6, 4], waist: [-4, 4, -8], chest: [-6, 4, -8], neck: [-10, 8, 0], head: [-10, 10, 0],
    armL: [[.32, 1, .15], [.12, 1, .12]], armR: [[.5, -1, -.1], [.3, -1, .2]],
    legL: [[.04, -1, .04], [.02, -1, -.04]], legR: [[.16, -1, -.16], [.08, -1, -.4]], footL: [0, 6, 0], footR: [22, 10, 0], curlL: .1, curlR: .3 },
  tpose: { name: 'Arms wide', plant: 'LR', arm: [[1, .02, 0], [1, 0, .05]], leg: stand, foot: [0, 6, 0], curl: .08 },
  dance: { name: 'Arabesque', pelvis: [22, 0, 0], waist: [-10, 0, 0], chest: [-14, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0],
    armL: [[.8, .5, .6], [.65, .45, .7]], armR: [[1, -.1, -.35], [1, .02, -.25]],
    legL: [[.02, -1, .4], [.02, -1, .4]], legR: [[.12, -.35, -1], [.05, .02, -1]], footL: [0, 14, 0], footR: [48, 10, 0], hand: [10, 0, 0], curl: .15 },
  lunge: { name: 'Lunge', plant: 'LR', pelvis: [8, 0, 0], waist: [-2, 12, 0], chest: [2, 16, 0], neck: [0, -14, 0], head: [-6, -12, 0],
    armL: [[.45, -.15, 1], [.1, .1, 1]], armR: [[.75, -.35, -.8], [-.1, .1, .95]],
    legL: [[.18, -.62, 1], [.06, -1, -.12]], legR: [[.2, -1, -.72], [.1, -.95, -.9]], footL: [2, 6, 0], footR: [34, 10, 0], curl: .85 },
  sit: { name: 'Seated', plant: 'LR', stool: 1, pelvis: [-6, 0, 0], waist: [4, 0, 0], chest: [6, 0, 0], neck: [4, 0, 0], head: [2, 8, 0],
    armL: [[.3, -1, .3], [-.12, -.5, 1]], armR: [[.3, -1, .3], [-.12, -.5, 1]],
    legL: [[.24, -.06, 1], [.04, -1, .12]], legR: [[.2, -.06, 1], [0, -1, -.1]], footL: [0, 6, 0], footR: [0, 6, 0], hand: [-10, -30, 0], curl: .25 },
  crossed: { name: 'Legs crossed', stool: 1, pelvis: [-8, 0, 3], waist: [6, 4, -4], chest: [6, 6, -2], neck: [4, 6, 0], head: [2, 10, 4],
    armL: [[.45, -1, -.1], [-.15, -.7, 1]], armR: [[.5, -1, .1], [-.7, -.6, 1]],
    legL: [[-.02, .12, 1], [-.3, -1, .42]], legR: [[.12, -.08, 1], [.08, -1, .05]], footL: [22, 0, 0], footR: [0, 6, 0], hand: [-12, -20, 0], curl: .3 },
  kneel: { name: 'Kneel', plant: 'L', pelvis: [2, 0, 0], waist: [4, 0, 0], chest: [6, 0, 0], neck: [6, 0, 0], head: [4, 0, 0],
    armL: [[.25, -1, .32], [-.2, -.5, 1]], armR: [[.36, -1, -.05], [.1, -1, .35]],
    legL: [[.22, -.08, 1], [.04, -1, .02]], legR: [[.14, -1, .08], [.02, -.12, -1]], footL: [0, 4, 0], footR: [28, 0, 0], curl: .3 },
  leap: { name: 'Leap', pelvis: [6, 0, 0], waist: [-6, 0, 0], chest: [-10, 6, 0], neck: [-6, 0, 0], head: [-6, 0, 0],
    armL: [[.8, .75, .3], [.6, .8, .4]], armR: [[1, .4, -.4], [1, .5, -.2]],
    legL: [[.1, -.35, 1], [.05, -.55, .85]], legR: [[.12, -.55, -1], [.05, -.1, -1]], footL: [38, 0, 0], footR: [46, 0, 0], offset: [0, .42, 0], free: true, curl: .15 },
};

const S = Math.sin, C = Math.cos, TAU = 2 * Math.PI;
// Joint angles through one stride, heel strike first: [phase, hip, knee, ankle], flexion positive.
const WALK = [[0, 25, 2, -2], [.1, 23, 13, -8], [.2, 16, 15, 0], [.3, 7, 10, 4], [.4, -4, 11, 13], [.5, -7, 27, 9], [.6, 0, 48, -10], [.7, 12, 62, -7], [.8, 24, 46, 0], [.9, 28, 13, 2]];
const RUN = [[0, 27, 14, 0], [.09, 24, 34, 12], [.19, 12, 36, 24], [.29, -4, 24, 8], [.36, -14, 16, -16], [.46, -15, 42, -22], [.56, 6, 88, -10], [.66, 32, 106, 2], [.76, 50, 92, 5], [.86, 55, 54, 4], [.94, 46, 24, 2]];
function at(K, p, k) { p = ((p % 1) + 1) % 1; const n = K.length; let i = n - 1; while (i && K[i][0] > p) i--; const g = j => { const q = K[((j % n) + n) % n]; return [q[0] + Math.floor(j / n), q[k]]; }, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], h = c[0] - b[0], t = (p - b[0]) / h, m0 = (c[1] - a[1]) / (c[0] - a[0]) * h, m1 = (d[1] - b[1]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1; }
/** One leg at a phase; lean: how far the pelvis tips forward. */
function stride(K, p, lean) { const D = Math.PI / 180, h = (at(K, p, 1) + lean) * D, k = h - at(K, p, 2) * D; return { leg: [[.045, -C(h), S(h)], [.02, -C(k), S(k)]], foot: [-at(K, p, 3), 5, 0] }; }
export const MOTIONS = {
  walk: { name: 'Walk', beat: 1 / .85, pose(rig, t) {
    const p = t * .85, a = p * TAU, L = stride(WALK, p, 3), R = stride(WALK, p + .5, 3), arm = q => [[.3, -1, .36 * S(q)], [.2, -1, .3 + .42 * S(q)]];
    return rig.build({ pelvis: [3, 7 * C(a), 3 * S(a)], waist: [1, -7 * C(a), -3 * S(a)], chest: [1, -8 * C(a), 0], head: [-2, 7 * C(a), 0], legL: L.leg, legR: R.leg, footL: L.foot, footR: R.foot, armL: arm(a - TAU / 4), armR: arm(a + TAU / 4), curl: .4 });
  } },
  run: { name: 'Run', beat: 1 / .8, bounce: .03, pose(rig, t) {
    const p = t * .8, a = p * TAU, L = stride(RUN, p, 9), R = stride(RUN, p + .5, 9);
    const arm = q => { const k = .5 + .5 * S(q); return [[.34, -1, lerp(-.95, .35, k)], [lerp(.05, -.3, k), lerp(-.75, .55, k), 1]]; };
    return rig.build({ pelvis: [9, 9 * C(a), 2 * S(a)], waist: [2, -8 * C(a), -2 * S(a)], chest: [3, -14 * C(a), 0], neck: [-5, 5 * C(a), 0], head: [-5, 8 * C(a), 0], legL: L.leg, legR: R.leg, footL: L.foot, footR: R.foot, armL: arm(a - TAU / 4), armR: arm(a + TAU / 4), hand: [4, 0, 0], curl: .85 });
  } },
  twirl: { name: 'Twirl', quick: true, pose(rig, t) {
    const w = Math.min(1, t / 1.6), k = w * w * (3 - 2 * w), yaw = (t - 1.6 * Math.min(1, t / 1.6) * .5) * 330 * k, arms = .6 * k;
    return rig.build({ pelvis: [0, yaw % 360, 0], chest: [-4, 0, 0], head: [-3, 0, 0], arm: [[.5 + arms, -1 + arms * 1.5, .1], [.4 + arms, -1 + arms * 1.6, .35]], legL: [[.05, -1, .03], [.02, -1, -.04]], legR: [[.1, -1, .12], [.03, -1, -.2]], footR: [10, 14, 0], footL: [0, 6, 0], curl: .15 });
  } },
  sway: { name: 'Sway', pose(rig, t) {
    const a = t * TAU * .42, s = S(a), c = C(a);
    return rig.build({ pelvis: [2, 10 * s, 9 * s], waist: [0, -4 * s, -10 * s], chest: [-3, 6 * s, -7 * s], neck: [2, 0, 5 * s], head: [0, 10 * c, 4 * s], armL: [[.45 + .2 * s, -.8, .3 * c], [.35, -.55, .8]], armR: [[.45 - .2 * s, -.8, -.3 * c], [.35, -.55, .8]], legL: [[.12 - .06 * s, -1, .1 + .1 * s], [.06, -1, -.12 - .1 * s]], legR: [[.12 + .06 * s, -1, .1 - .1 * s], [.06, -1, -.12 + .1 * s]], foot: [0, 10, 0], curl: .3 });
  } },
};
