export const SKY = 8;

/** Vertex stage shared by every object: push along the normal, and step back in depth only. */
const HEAD = /* glsl */`
precision highp float; precision highp int;
`;
export const VERT = /* glsl */`
uniform float uPush, uBack, uUnder;
in vec2 tex; in vec2 edge; in vec4 gather; in float strain, trim, part, hem, deep;
out vec3 vP, vN; out vec2 vUv, vTex, vEdge; out vec4 vGather; out float vStrain, vTrim, vPart, vDist, vHem;
void main() { vGather = gather;
  vec4 w = modelMatrix * vec4(position, 1.); vec3 n = normalize(mat3(modelMatrix) * normal); w.xyz += n * uPush;
  vP = w.xyz; vN = n; vUv = uv; vTex = tex; vEdge = edge; vStrain = strain; vTrim = trim; vPart = part; vHem = hem;
  vec4 v = viewMatrix * w; vDist = -v.z; gl_Position = projectionMatrix * v;
  // inner layers and skin sit a touch deeper than drawn, so they never graze through what covers them; every face by the same amount, or the inside of a fold shows through its outside
  float d = max(length(v.xyz), .01);
  vec4 b = projectionMatrix * vec4(v.xyz * (1. + (uBack * (part < -.5 ? .25 : 1.) + deep + uUnder) / d), 1.); gl_Position.z = b.z / b.w * gl_Position.w;
}`;

export const DEPTH_VERT = /* glsl */`
uniform float uPush; void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position + normal * uPush, 1.); }`;
export const DEPTH_FRAG = /* glsl */`precision highp float; out vec4 o; void main() { o = vec4(1.); }`;

const LIGHT = /* glsl */`
#define SKY ${SKY}
#define KEY 16
#define TAPS 10
uniform highp sampler2DShadow keyMap, skyMap; uniform mat4 keyM, skyM[SKY]; uniform vec3 keyDir, skyDir[SKY], keyCol, skyCol, gndCol; uniform float keyBlur, skyBlur, uFill;
uniform int uMode; uniform float uTones;
/** Evenly spread noise: neighbouring pixels differ, so blurred shadows show no pattern. */
float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
float keyShadow(vec3 P, vec3 N) {
  vec3 q = (keyM * vec4(P + N * .0035 + keyDir * .002, 1.)).xyz; if (any(lessThan(q, vec3(0.))) || any(greaterThan(q.xy, vec2(1.)))) return 1.; q.z = min(q.z, 1.); // the floor runs on behind the clothes, still in their shadow
  float s = 0., a = grain() * 6.283 * step(.0016, keyBlur);
  for (int i = 0; i < KEY; i++) { float r = sqrt((float(i) + .5) / float(KEY)) * keyBlur, t = float(i) * 2.39996 + a; s += texture(keyMap, vec3(q.xy + vec2(cos(t), sin(t)) * r, q.z - .0006)); }
  return s / float(KEY);
}
/** x: light from above, y: how open the spot is. */
vec2 skyLight(vec3 P, vec3 N) {
  float s = 0., o = 0., w = 0., a = grain() * 6.283;
  for (int i = 0; i < SKY; i++) {
    vec3 q = (skyM[i] * vec4(P + N * .005 + skyDir[i] * .003, 1.)).xyz; float c = dot(N, skyDir[i]), k = max(c, 0.), v = 1.;
    if (all(greaterThan(q, vec3(0.))) && all(lessThan(q.xy, vec2(1.)))) { q.z = min(q.z, 1.);
      v = 0.; vec2 cell = vec2(float(i % 4), float(i / 4)); // each light has its own tile, and the blur stays inside it
      for (int j = 0; j < TAPS; j++) { float r = sqrt((float(j) + .5) / float(TAPS)) * skyBlur, t = float(j) * 2.39996 + a + float(i); v += texture(skyMap, vec3((clamp(q.xy + vec2(cos(t), sin(t)) * r, .001, .999) + cell) * vec2(.25, .5), q.z - .0012 - r * .35)); }
      v /= float(TAPS);
    }
    s += k * v; float h = max(c + .35, 0.); o += h * v; w += h;
  }
  return vec2(s * 2. / float(SKY), w > 0. ? o / w : 1.);
}
vec3 shade(vec3 P, vec3 N, vec3 V, vec3 alb, float rough, float sheen, float gloss, float wrap, float back) {
  float nl = dot(N, keyDir), d = clamp((nl + wrap) / (1. + wrap), 0., 1.), sh = d > 0. ? keyShadow(P, N) : 0.; vec2 sk = skyLight(P, N);
  float open = sk.y * sk.y * .55 + sk.y * .45;
  vec3 amb = skyCol * sk.x + gndCol * (.5 - .5 * N.y) * open + skyCol * uFill * open;
  vec3 multi = mix(vec3(1.), alb, (1. - open) * .35); // light that bounces inside folds picks up their colour
  vec3 c = alb * (keyCol * d * sh + amb * multi);
  vec3 H = normalize(keyDir + V); float nh = max(dot(N, H), 0.), nv = max(dot(N, V), 1e-3), a = max(rough * rough, .02), a2 = a * a, D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.) + 1., 2.)), F = .04 + .96 * pow(1. - max(dot(H, V), 0.), 5.);
  c += keyCol * sh * max(nl, 0.) * min(D, 18.) * F * mix(.25, 1.1, gloss) * mix(vec3(1.), alb + .2, gloss * .6);
  float fr = pow(1. - nv, 3.); c += (alb * .7 + .12) * sheen * fr * (skyCol * open * .9 + keyCol * sh * max(nl + .3, 0.) * .5);
  vec3 R = reflect(-V, N); c += gloss * (skyCol * smoothstep(-.2, .9, R.y) * .22 + keyCol * .12 * smoothstep(.55, .95, dot(R, normalize(keyDir * vec3(-1., .4, 1.))))) * open * mix(vec3(1.), alb + .15, .5) * (.3 + fr);
  return c;
}
uniform float uLift;
/** Skin under or behind clothes stays pale: a dark veil would dirty the cloth it covers. */
vec3 lift(vec3 c, vec3 alb, vec3 N) { return mix(c, alb * (.80 + .16 * dot(N, keyDir) + .06 * N.y), uLift); }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec3 heat(float t) { t = clamp(t, -1., 1.); vec3 c = vec3(.93); return t > 0. ? (t < .5 ? mix(c, vec3(1., .72, .18), t * 2.) : mix(vec3(1., .72, .18), vec3(.8, .1, .12), t * 2. - 1.)) : mix(c, vec3(.2, .45, .85), -t); }
/** Drawing modes replace the finished colour. */
vec3 study(vec3 P, vec3 N, vec3 V, vec3 col, float strain) {
  if (uMode == 0) return col;
  vec3 g = shade(P, N, V, vec3(uMode == 4 ? .8 : .62), .8, .15, 0., .1, 0.);
  if (uMode == 1) return g;
  if (uMode == 2) { float l = pow(clamp(lum(g) * 1.12, 0., 1.), 1. / 2.2), k = (l - .16) / .8 * uTones, w = fwidth(k) * .75, f = floor(k); l = (clamp(f + smoothstep(1. - w, 1., k - f), 0., uTones - 1.) + .35) / (uTones - .3); return vec3(pow(l * .93 + .05, 2.2)); }
  if (uMode == 3) { float l = pow(lum(g), 1. / 2.2); return mix(vec3(.52, .53, .58), vec3(1.), smoothstep(.40, .43, l)); }
  return heat(strain) * lum(g) * 1.15;
}
`;

const OUT = /* glsl */`
layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oGeo;
uniform float uId; uniform vec2 uRange;
// depth is stored relative to the scene's centre, which keeps half floats precise to under a millimetre
void emit(vec3 c, vec3 N, float id) { oCol = vec4(c, 1.); oGeo = vec4(normalize(mat3(viewMatrix) * N).xy, (vDist - uRange.x) / uRange.y, id); }
`;
const IN = /* glsl */`in vec3 vP, vN; in vec2 vUv, vTex, vEdge; in vec4 vGather; in float vStrain, vTrim, vPart, vDist, vHem;`;

/** Woven cloth: print, weave, seams, hems and stitching, all in pattern space. */
export const CLOTH = HEAD + IN + OUT + LIGHT + /* glsl */`
uniform vec3 c1, c2, c3, cTrim, cThread, cHem; uniform int uPrint, uWeave; uniform float uScale, uShift, uRough, uSheen, uGloss, uDepth, uAlpha, uSide, uStitch, uCon, uSeed, uHem, uPlacket; uniform vec4 uPocket; uniform float uPockets; uniform vec4 uSlant; uniform float uPiping, uPressed, uBand, uRib;
float band(float x, float c, float w) { float f = abs(fract(x - c + .5) - .5), a = max(fwidth(x), 1e-5); return mix(clamp((w - f) / a + .5, 0., 1.), 2. * w, smoothstep(.35, 1., a)); }
vec3 sett(vec3 c, float t) {
  vec3 lo = c1 * .45;
  c = mix(c, c2, .30 * band(t, .5, .125)); c = mix(c, lo, .5 * (band(t, .345, .022) + band(t, .655, .022)) + .35 * band(t, .06, .05));
  c = mix(c, mix(c2, vec3(1.), .25), .55 * band(t, .5, .024)); c = mix(c, c2, .35 * (band(t, .43, .008) + band(t, .57, .008)));
  c = mix(c, mix(c2, vec3(1.), .35), .5 * band(t, .215, .005) + .38 * band(t, .185, .004) + .45 * band(t, .8, .005));
  return c;
}
vec3 print(vec2 t) {
  vec2 q = t / uScale; q.x += uShift; vec3 c = c1;
  if (uPrint == 1) c = mix(c, c2, band(q.x * 1.6, 0., .25));
  else if (uPrint == 2) c = mix(c, c2, band(q.y * 2.6, 0., .2));
  else if (uPrint == 3) c = mix(c, c2, .85 * band(q.x * 5., 0., .05));
  else if (uPrint == 4) { float a = band(q.x * 3.2, 0., .25), b = band(q.y * 3.2, 0., .25); c = mix(c1, c2, (a + b) * .5); }
  else if (uPrint == 5) { c = sett(sett(c, q.x), q.y); float r = max(band(q.x, 0., .017), band(q.y, 0., .02)); c = mix(c, c3 * (r > .99 ? 1. : .97), r * .93); }
  else if (uPrint == 6) c = mix(c, c2, .9 * max(band(q.x * 1.3, 0., .018), band(q.y * 1.3, 0., .018)));
  else if (uPrint == 7) { vec2 g = q * 2.6; g.x += .5 * mod(floor(g.y), 2.); float d = length(fract(g) - .5), a = fwidth(q.x * 2.6) + 1e-5; c = mix(c, c2, mix(clamp((.2 - d) / a + .5, 0., 1.), .126, smoothstep(.3, .9, a))); }
  else if (uPrint == 8) { vec2 g = vec2(q.x * 1.5, q.y * 1.05), f = abs(fract(g) - .5); float dd = f.x + f.y, a = fwidth(g.x) + fwidth(g.y) + 1e-5; bool odd = mod(floor(g.x) , 2.) > .5; c = mix(c, odd ? c3 : c2, clamp((.47 - dd) / a + .5, 0., 1.)); vec2 h = g + .5; float l = min(abs(fract(h.x + h.y) - .5), abs(fract(h.x - h.y) - .5)); c = mix(c, mix(c2, vec3(1.), .4), .6 * clamp((.012 - l) / a + .5, 0., 1.)); }
  else if (uPrint == 9) c = mix(c, c2, .85 * band((q.y + abs(fract(q.x) - .5) * 1.3) * 7., 0., .25)); // slanted lines that turn back at every column
  return c;
}
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float weave(vec2 p) {
  if (uWeave == 1) { vec2 q = p * 3700.; return .5 * (sin(q.x) * sign(sin(q.y * .5)) + sin(q.y) * sign(sin(q.x * .5))) * .8; }
  if (uWeave == 2) { vec2 q = p * vec2(2900., 3300.) + n2(p * vec2(40., 700.)) * 3.; return .4 * (sin(q.x) + sin(q.y)) + 1.1 * (n2(p * vec2(60., 1500.)) + n2(p * vec2(1500., 60.)) - 1.); }
  if (uWeave == 3) return sin((p.x + p.y) * 2900.) * .8 + .3 * sin((p.x - p.y) * 2100.);
  if (uWeave == 4) { vec2 q = p * vec2(2000., 1700.); return sin(q.x) * .9 + .5 * sin(q.y + abs(fract(q.x / 6.283) - .5) * 9.); }
  if (uWeave == 5) return (n2(p * 900.) + n2(p * 2100.) - 1.) * 1.2;
  if (uWeave == 6) return (n2(p * 420.) * 1.2 + n2(p * 1100.) * .7 + n2(p * 90.) * .8 - 1.3);
  return 0.;
}
float aa0(float px) { return px * 500.; }
/** Relief in millimetres from seams, hems and top-stitching. */
float relief(vec2 e, float hw) {
  float s = e.x * 1000., h = e.y * 1000., r = 0.;
  r -= .9 * exp(-s * s / 1.6) ; r += .35 * smoothstep(9., 5., s);
  if (uStitch > .5) r += .5 * smoothstep(hw + 2.5, hw + 1.5, h);
  return r;
}
/** Hand knitting. Heights are in millimetres, x = height, y = how deep in a hollow the spot is. One stocking stitch is a V about 8 mm wide. */
float stitch(vec2 p) { vec2 q = p / vec2(.0085, .0066); float x = abs(fract(q.x) - .5), a = (x - .25) * 4., f = abs(fract(q.y - x * 1.5) - .5) * 2.; return (1. - a * a) * (1. - .65 * f * f); }
/** Two strands wound round each other: a = how far they swing, w = half the width of one, l = one full turn, all in metres. */
vec2 rope(float x, float y, float a, float w, float l) { float p = y / l * 6.2832, h = 0., s = 0.; for (float i = -1.; i < 2.; i += 2.) { float c = i * a * cos(p), d = (x - c) / w, z = max(1. - d * d, 0.); z = z > 0. ? sqrt(z) * (.72 + .28 * i * sin(p)) : 0.; if (z > h) { h = z; s = x - c; } } return vec2(h, s); }
vec2 knitting(vec2 p, bool cable, float px) {
  float f = smoothstep(.0042, .0016, px), s = f * stitch(p); if (!cable) return vec2(1.1 * s, f * (1. - s) * .8);
  float x = (fract(p.x / .078) - .5) * .078, g = smoothstep(.013, .004, px); vec2 r = rope(x, p.y, .0095, .0098, .105); float h = r.x * 4.6, w = .0205;
  float y = .039 - abs(x); if (abs(x) > w) { r = rope(y, p.y, .0042, .0046, .042); h = r.x * 2.6; if (y > .0098) { r.x = .35; h = .3; } }
  s = r.x > .02 ? f * stitch(vec2(r.y, p.y)) : 0.; return vec2((h + .7 * s) * g, g * (1. - smoothstep(0., .75, r.x)) + .35 * f * (1. - s));
}
vec2 ribbing(float t, float px) { float r = sqrt(abs(sin(3.14159 * t / uRib))), g = smoothstep(uRib * .6, uRib * .28, px); return vec2(uRib * 260. * r, 1. - smoothstep(.2, .85, r)) * g; }
/** Shirt fronts: x = how far inside the placket's fold line, y = inside the edge of the chest pocket, in mm. */
vec2 front(float side) {
  float x = vUv.x * side; vec2 r = vec2(uPlacket * 2000. - (x + uPlacket) * 1000., -99.);
  if (side < 0.) r.x = -99.; // the lower front is hemmed plainly
  if (uPockets > (side > 0. ? .5 : 1.5)) { vec2 q = vec2(abs(x - uPocket.x), uPocket.y - vUv.y) * 1000.; float w = uPocket.z * 1000., l = uPocket.w * 1000.; r.y = min(min(w - q.x, q.y), (l - q.y - q.x * .3) * .958); }
  return r;
}
/** A qipao's front laps over from the middle of the neck to the right armhole: how far inside that edge, in mm. uSlant: its height at the neck, how far out it runs, how far it falls, and how much of the fall is even (the rest comes near the arm). */
/** Cloth gathered into a seam: narrow folds side by side, each as long as chance makes it. The finest die out first and leave broad ones. Height in mm. */
float folds(vec2 p, float pitch, float lo, float hi) {
  float t = p.x / pitch + 1.1 * n2(vec2(p.x / .09, p.y / .22 + pitch * 900.)), k = floor(t), f = .5 - .5 * cos((t - k) * 6.2832), a = fract(sin(k * 91.7 + pitch * 1e4) * 4375.85), b = fract(a * 57.3), l = mix(lo, hi, b * b);
  return f * (.45 + .55 * a) * (1. - smoothstep(l * .25, l, p.y));
}
float gathered(vec2 p) { return 3.2 * folds(p, .022, .05, .26) + 8. * folds(p, .052, .16, .85); }
float gathers(vec4 g) { return min(1.4, sqrt(max(g.w, 0.)) * 1.3) * (g.z > 5. ? gathered(g.xy) : max(gathered(g.xy), gathered(vec2(g.x + 7., g.z)))); }
float slant() { float t = clamp(-vUv.x / uSlant.y, 0., 1.2), k = uSlant.z / uSlant.y, a = uSlant.w, b = 1. - a; return vUv.x > 0. ? 99. : (uSlant.x - uSlant.z * t * (a + b * t * t) - vUv.y) / sqrt(1. + pow(k * (a + 3. * b * t * t), 2.)) * 1000.; }
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN) * uSide; float px = max(length(fwidth(vUv)), 1e-6);
  if (uAlpha < 1.) { float a = mix(uAlpha, 1., pow(1. - abs(dot(N, V)), 2.) * .8); a = min(1., a + .3 * smoothstep(.02, .018, vEdge.y)); if (fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed, vec2(.06711056, .00583715)))) > a) discard; }
  bool tr = vTrim > .5 && vTrim < 1.5, plk = vTrim > 1.5 && vTrim < 3.5; vec2 E = vEdge; float hw = tr ? 4. : vTrim > 1.5 && vTrim < 5.5 ? vTrim > 4.5 ? 5. : 7. : 18.; vec2 fr = vec2(-99.); if (plk) { E.y = vHem; fr = front(vTrim < 2.5 ? 1. : -1.); } // on shirt fronts only the bottom is a hem
  float sl = vTrim > 5.5 && vTrim < 6.5 && uSide > 0. ? slant() : 99.; float fl = 99.; if (uPressed > .5 && vTrim > 5.5 && vTrim < 6.5) { if (vUv.y > uSlant.x - uSlant.z - .05) { hw = -99.; fl = sl; } sl = 99.; } if (uPressed > .5 && (vTrim > 11.5 || vTrim > 4.5 && vTrim < 5.5)) hw = -99.; // the school one is cut along that line, and has one row of stitching there, its own hem
  vec3 alb = tr ? cTrim : print(vTex);
  // flat braid sewn on along the hem: stripes 7 mm wide, 14 mm apart, the lowest 26 mm up
  float hb = vHem * 1000. - 29.5, hr = floor(hb / 14. + .5), ha = fwidth(vHem) * 1000. + 1e-4; if (!tr && uSide > 0. && hr >= 0. && hr < uHem) alb = mix(alb, cHem, clamp((3.5 - abs(hb - hr * 14.)) / ha + .5, 0., 1.));
  // tangent frame from the pattern itself
  vec3 p1 = dFdx(vP), p2 = dFdy(vP); vec2 u1 = dFdx(vUv), u2 = dFdy(vUv); vec3 q1 = cross(p2, N), q2 = cross(N, p1), T = q1 * u1.x + q2 * u2.x, B = q1 * u1.y + q2 * u2.y; float m = 1. / sqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); T *= m; B *= m;
  float e = max(px * .5, .0002), k = uDepth * smoothstep(.0011, .00025, px), w0 = weave(vUv); vec2 dw = vec2(weave(vUv + vec2(e, 0)), weave(vUv + vec2(0, e))) - w0;
  vec3 Nd = N - (T * dw.x + B * dw.y) * k * .16 * min(1., .0003 / e);
  // knitwear: ribbing on cuffs, hem and collar and in a band along the free edges, knitting everywhere else
  vec2 kt = vec2(0.); bool body = vTrim > 6.5 && vTrim < 9.5, ribbed = vTrim > 10.5 && vTrim < 11.5 || body && vEdge.y < uBand;
  if (body && uPockets > .5 && vTrim < 8.5) { vec2 q = vec2(abs(abs(vUv.x) - uPocket.x), uPocket.y - vUv.y) * 1000.; fr.y = min(min(uPocket.z * 1000. - q.x, q.y), uPocket.w * 1000. - q.y); if (fr.y > 0. && q.y < 30.) ribbed = true; }
  float bd = uSide > 0. ? body ? abs(vEdge.y - uBand) * 1000. : 99. : 99.;
  if (ribbed) kt = ribbing(vTrim > 10.5 ? vTex.x : vEdge.y < uBand ? vEdge.y : vUv.x, px); else if (uWeave > 6) kt = knitting(vUv, uWeave == 8, px);
  if (uWeave > 6 && !ribbed) kt *= uDepth; kt.x -= 1.2 * exp(-bd * bd / 1.5);
  // uniform sleeves are ironed flat, which leaves a sharp fold along the top of each
  float press = uPressed > .5 && vTrim > 9.5 && vTrim < 10.5 ? 8. * exp(-abs(vUv.x) * 1000. / 15.) * uSide : 0.;
  // stitched relief, by screen differences of the seam distances
  float r0 = kt.x + relief(E, hw) + .5 * smoothstep(-.4, .6, fr.x) + .5 * smoothstep(-.4, .6, fr.y) + .7 * smoothstep(-.4, .6, sl) + press; vec2 dr = vec2(dFdx(r0), dFdy(r0)); vec3 g = (q1 * dr.x + q2 * dr.y) / max(abs(dot(p1, q1)), 1e-12) * .001, Ns = N;
  if (vGather.w > 0.) { float a = gathers(vGather); vec2 da = vec2(gathers(vGather + dFdx(vGather)), gathers(vGather + dFdy(vGather))) - a; float w = smoothstep(.011, .004, length(vec2(dFdx(vGather.x), dFdy(vGather.x)))); vec3 d = w * uSide * (q1 * da.x + q2 * da.y) / max(abs(dot(p1, q1)), 1e-12) * .001; g += d; Ns = normalize(N - d * min(1., .9 / max(length(d), 1e-4))); alb *= 1. - .22 * w * smoothstep(2.6, 0., uSide > 0. ? a : 6. - a) * smoothstep(.4, 0., min(vGather.y, vGather.z)); }
  g *= min(1., .9 / max(length(g), 1e-4)); Nd = normalize(Nd - g);
  alb *= 1. + k * w0 * .07; alb *= 1. - .42 * kt.y; alb *= 1. - .3 * uCon * smoothstep(1.4 + aa0(px), .3, bd); if (body) alb *= 1. - .4 * uCon * smoothstep(1.1 + aa0(px), .2, abs(fr.y));
  float s = vEdge.x * 1000., h = E.y * 1000., aa = px * 1000.;
  alb *= 1. - .5 * uCon * smoothstep(.9 + aa * .5, .2, s); // the seam line itself
  if (press != 0.) alb *= 1. - .3 * uCon * smoothstep(1. + aa * .5, .2, abs(vUv.x) * 1000.);
  // top-stitching: dashes 3 mm long
  float along = dot(vUv, normalize(vec2(-dFdy(vEdge.x + vEdge.y) * 0. + 1., 1.))) * 1000., dash = smoothstep(.12, .2, abs(fract(along / 3.4) - .5));
  float line = 0.; if (uStitch > .5) line = max(uStitch > 1.5 ? max(smoothstep(.55 + aa * .5, .25, abs(s - 3.)), smoothstep(.55 + aa * .5, .25, abs(s - 8.))) : 0., smoothstep(.5 + aa * .5, .2, abs(h - hw)));
  if (tr) line = max(line, smoothstep(.5 + aa * .5, .2, abs(h - hw)));
  // sewn twice: a second row along the hems and slits
  if (uPressed > .5 && uStitch > .5) { if (hw > 15.) line = max(line, smoothstep(.5 + aa * .5, .2, abs(h - hw + 6.))); else if (hw < 0.) line = 0.; line = max(line, smoothstep(.5 + aa * .5, .2, abs(fl - 12.)) * step(uSlant.x - uSlant.z - .022, vUv.y)); } // its collar is faced, with no stitches showing
  float dn = smoothstep(.12, .2, abs(fract(vUv.y * 1000. / 3.4) - .5));
  if (plk && uStitch > .5) { float w = .5 + aa * .5, a = max(smoothstep(w, .2, abs(fr.x - 5.)), smoothstep(w, .2, abs(fr.x - uPlacket * 2000. + 5.))), b = max(smoothstep(w, .2, abs(fr.y - 2.5)), fr.y > 0. ? smoothstep(w, .2, abs((uPocket.y - vUv.y) * 1000. - 24.)) : 0.); line = max(line, max(a, b)); if (a > .01) dash = dn; }
  if (plk) alb *= 1. - .4 * uCon * max(smoothstep(.7 + aa * .5, .1, abs(fr.x)), smoothstep(.7 + aa * .5, .1, abs(fr.y)));
  if (vTrim > 1.5 && vTrim < 2.5) alb *= 1. - .45 * uCon * smoothstep(1.6 + aa * .5, .6, uPlacket * 2000. - fr.x); // the edge that lies on top
  alb *= 1. - .55 * uCon * smoothstep(1.8 + aa * .5, .3, abs(sl + .7)); if (sl < 0.) alb *= 1. - .16 * uCon * smoothstep(-7., 0., sl);
  alb = mix(alb, cThread, line * mix(dash, .6, smoothstep(.5, 1.5, aa)) * (tr ? .75 : .7));
  alb = mix(alb, tr ? cTrim * .35 : c1 * .3, uCon * .8 * step(uPiping, 0.) * smoothstep(3.4 + aa * .5, 2.6, h)); // bound edge
  if (uPiping > 0.) { float p = min(h, sl < 0. ? 99. : sl); alb = mix(alb, cTrim, smoothstep(uPiping + aa * .5, uPiping - aa * .5, p)); alb *= 1. - .3 * uCon * smoothstep(.5 + aa * .5, .1, abs(p - uPiping)); } // edges bound in the trim colour
  if (uSide < 0.) alb *= .9;
  vec3 col = shade(vP, Nd, V, alb, uRough, uSheen, uGloss, .12, 0.);
  emit(study(vP, Ns, V, col, vStrain * uSide * uSide), N, uId + (tr ? .5 : 0.));
}`;

/** The doll: matte and featureless, so it reads as a stand and not as skin. */
export const DOLL = HEAD + IN + OUT + LIGHT + /* glsl */`
uniform vec3 c1, c3; uniform float uRough, uSheen, uShod;
void main() {
  if (vTex.x * uShod > .5) discard; // feet are inside the shoes
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN), alb = vTex.y > .5 ? c3 : c1;
  vec3 col = lift(shade(vP, N, V, alb, uRough, uSheen, 0., .15, 0.), alb, N);
  emit(study(vP, N, V, col, 0.), N, uId);
}`;

/** Shoes: knit or leather upper with its overlays, foam and rubber sole, laces. Lengths in millimetres. */
export const SHOE = HEAD + IN + OUT + LIGHT + /* glsl */`
uniform vec3 c1, c2, c3, c4, cLace, cLining; uniform float uLeather, uCon, uSole;
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (!gl_FrontFacing) { N = -N; }
  float x = vUv.x * 1000., z = vUv.y * 1000., y = vEdge.x * 1000., f = abs(vTex.x), v = vTex.y, d = abs(vTrim) * 1000., px = max(length(fwidth(vUv)), length(fwidth(vEdge))) * 1000. + 1e-4, r = 0., rough = .85, sheen = .15, gloss = 0., line = 0., st = 0.; vec3 a = c1;
  int P = int(vPart + .5);
  float along = (z + y) * .8 + x * .5, dash = smoothstep(.12, .22, abs(fract(along / 3.) - .5));
  #define SEAM(s) line = max(line, smoothstep(.55 + px * .5, .15, abs(s))); st = max(st, smoothstep(.45 + px * .5, .15, abs(s + 2.4)));
  if (!gl_FrontFacing || P == 1) { a = cLining; r = .25 * sin(z * 3.) * sin(y * 3. + x * 3.); sheen = .4; }
  else if (P == 0) {
    float ft = 175. * (.61 - v), throat = smin(-max(d - 9., ft + 5.) , 60., 4.) * -1., eye = -smin(-(d - 25. - 5. * smoothstep(.6, .95, v)), -ft, 14.);
    if (uLeather > .5) {
      rough = .5; sheen = 0.; gloss = .18; r = .10 * (n2(vec2(x + y * .7, z) * 1.6) + .6 * n2(vec2(x, z + y) * 4.)); a *= .93 + .14 * n2(vec2(x + y, z) * .12); // worn grain
      float apron = y - 35. - 26. * smoothstep(.86, .6, f), heel = z - 46. - (y - 20.) * .35, cuff = (.90 - v) * 90.;
      if (f > .52 && eye > 0.) { r += .9 * smoothstep(3.5, .4, abs(apron)) ; SEAM(apron) if (apron > 0.) a *= 1.05; }
      if (heel < 0. && f < .5) { a = c2; r += .5 * smoothstep(0., -1., heel); } SEAM(heel * step(f, .5) + 99. * step(.5, f))
      if (eye < 0.) { a = c2; r += .6 * smoothstep(0., -1., eye); } SEAM(eye)
      if (cuff < 0. && f < .62) { a = mix(c2, cLining, .25); r += .8 * smoothstep(0., -5., cuff); SEAM(cuff) }
    } else {
      vec2 k = vec2(x * .9 + y * .55, z * .9); float hole = smoothstep(.5, .1, length(fract(vec2(k.x * .42 + .5 * mod(floor(k.y * .5), 2.), k.y * .5)) - .5)); // engineered mesh, more open over the toes
      float open = smoothstep(.45, .8, f) * smoothstep(.62, .3, v); a *= 1. - .30 * hole * open * smoothstep(1.2, .4, px); r = -.35 * hole * open + .10 * sin(k.x * 5.2) * sin(k.y * 4.4);
      float guard = y - 13. - 11. * smoothstep(.8, 1., f) - 5. * smoothstep(.3, .1, f), heel = z - 34. - (y - 10.) * .42 + 10. * smoothstep(60., 84., y), sad = abs(z - 128. + y * .62 + .004 * (y - 30.) * (y - 30.)) - 8. + .07 * y;
      if (sad < 0. && f < .9 && eye > 0.) { a = c2; r += .5 * smoothstep(0., -.7, sad); } if (eye > 0. && f < .9) SEAM(sad)
      if (guard < 0.) { a = mix(c1, c2, .16); r += .6 * smoothstep(0., -.8, guard); } SEAM(guard)
      if (heel < 0. && f < .5) { a = c2; r += .7 * smoothstep(0., -.8, heel); } SEAM(heel * step(f, .5) + 99. * step(.5, f))
      if (eye < 0.) { a = mix(c1, c2, .16); r += .7 * smoothstep(0., -.8, eye); } SEAM(eye)
    }
    if (throat < 0. && v < .985) { a = uLeather > .5 ? c2 * .8 : mix(c1, cLining, .55); r = -1.6 * smoothstep(0., -1.4, throat) + .15 * sin(z * 3.); st = 0.; } line = max(line, .8 * smoothstep(.8 + px * .5, .2, abs(throat)) * step(v, .985));
    a *= mix(.55, 1., smoothstep(0., 1.6 + px, (v - .012) * 150.)); // tucked into the sole
  } else if (P == 2) {
    a = c3; rough = .8; sheen = .1; float w = v - .46 - (uLeather > .5 ? 0. : .10 * sin(z * .055 + 1.) * smoothstep(0., .4, 1. - f)); r = -.9 * smoothstep(.05, .015, abs(w));
    if (uLeather > .5) { float q = abs(fract(vTex.x * 95.) - .5); r -= .4 * smoothstep(.2, .05, q) * smoothstep(.0, .06, w) ; st = smoothstep(.09, .05, abs(v - .16)) * dash * .8; line = .3 * smoothstep(.02, .0, v); } else { r += .12 * n2(vec2(z, y + x) * 1.4); if (w > 0. && f < .52) a = mix(c3, c2, .9 * smoothstep(.52, .5, f)); }
  } else if (P == 3) { a = c4; rough = .9; if (v > 1.03) { vec2 t = vec2(x, vEdge.y * 1000.); float lug = min(abs(fract(t.x / 9. + .5 * mod(floor(t.y / 10.5), 2.)) - .5), abs(fract(t.y / 10.5 + .286) - .5) * 1.1); r = 1.2 * smoothstep(.03, .10, lug); a *= .75 + .35 * smoothstep(.03, .1, lug); } }
  else { a = cLace; float t = vTex.y * 6.283; r = .22 * sin(vTex.x * 260.) * sin(t * 3.); rough = .95; sheen = .3; }
  float fade = smoothstep(1.6, .4, px); r *= mix(.25, 1., fade); vec3 p1 = dFdx(vP), p2 = dFdy(vP), q1 = cross(p2, N), q2 = cross(N, p1); vec3 g = (q1 * dFdx(r) + q2 * dFdy(r)) / max(abs(dot(p1, q1)), 1e-12) * .001; g *= min(1., .8 / max(length(g), 1e-4)); vec3 Nd = normalize(N - g * (dot(p1, q1) < 0. ? -1. : 1.));
  a = mix(a, mix(a, vec3(1.), .5), st * dash * .55 * fade); a *= 1. - .6 * uCon * line;
  vec3 col = shade(vP, Nd, V, a, rough, sheen, gloss, .12, 0.);
  emit(study(vP, N, V, col, 0.), N, uId + vPart * .5);
}`;

/** Plain painted objects: buttons, buckles, stool. */
export const PLAIN = HEAD + IN + OUT + LIGHT + /* glsl */`
uniform vec3 c1, c2; uniform float uRough, uSheen, uGloss, uSide;
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN) * uSide, alb = vPart > 1.5 ? c2 : vPart > .5 ? c1 * .2 : c1;
  vec3 col = shade(vP, N, V, alb, uRough, uSheen, uGloss, .15, 0.);
  emit(study(vP, N, V, col, 0.), N, uId);
}`;

/** The floor only darkens the backdrop. */
export const FLOOR = HEAD + IN + OUT + LIGHT + /* glsl */`
void main() {
  vec3 N = vec3(0, 1, 0); float k = keyShadow(vP, N); vec2 s = skyLight(vP, N); float lit = (lum(keyCol) * max(keyDir.y, 0.) * k + lum(skyCol) * s.x) / (lum(keyCol) * max(keyDir.y, 0.) + lum(skyCol) * 1.);
  float a = clamp(1. - lit, 0., 1.) * .62 * smoothstep(1.9, .5, length(vP.xz)); if (uMode == 3) a *= .5;
  oCol = vec4(vec3(.10, .11, .16) * a, a); oGeo = vec4(0., 0., 0., 0.);
}`;

export const QUAD = /* glsl */`out vec2 vQ; void main() { vQ = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Backdrop, ink lines and tone. */
export const COMPOSE = /* glsl */`
precision highp float; in vec2 vQ; out vec4 o;
uniform sampler2D tCol, tGeo, tDoll, tDollGeo; uniform float uGhost; uniform vec2 px; uniform float uInk, uWide, uFull; uniform vec3 bg0, bg1, inkCol; uniform float uClear;
uniform vec2 uRange;
float D(vec4 g) { return g.w <= 0. ? 60. : g.z * uRange.y + uRange.x; } float I(vec4 g) { return floor(g.w * 2. + .1); } vec3 Nz(vec4 g) { return vec3(g.xy, sqrt(max(0., 1. - dot(g.xy, g.xy)))); }
/** Line strength at a pixel: outlines and overlaps from depth and object, folds from normals. */
float lines(sampler2D geo, vec4 g, float wide) {
  float ink = 0., d0 = D(g), id = I(g);
  for (int k = 0; k < 8; k++) {
    float a = float(k) * .7854; vec2 q = vec2(cos(a), sin(a)) * wide * px; vec4 A = texture(geo, vQ + q), B = texture(geo, vQ - q); float da = D(A) - d0, db = d0 - D(B);
    float jump = da - max(db, -.004), t = .006 * d0 / 3.; ink = max(ink, smoothstep(t, t * 2.4, jump)); // a break in depth beyond the surface's own slope, on the near side only
    if (I(A) != id && da > .0008 * d0) ink = max(ink, .95);
    if (k < 4 && I(A) == id && I(B) == id) ink = max(ink, .55 * smoothstep(.62, .12, dot(Nz(A), Nz(B))) * step(abs(da) + abs(db), .05));
  }
  return ink;
}
void main() {
  vec4 c = texture(tCol, vQ), g = texture(tGeo, vQ); vec3 bg = mix(bg1, bg0, smoothstep(.15, 1.05, length((vQ - vec2(.5, .55)) * vec2(1.15, 1.))));
  if (uInk > 0. && g.w > 0.) { vec3 dark = mix(c.rgb * c.rgb * .25, inkCol, uFull); c.rgb = mix(c.rgb, dark, lines(tGeo, g, uWide) * uInk); }
  // the doll is a veil over whatever is behind it: thin where it faces us, denser at its edges
  vec4 dg = texture(tDollGeo, vQ), dc = texture(tDoll, vQ);
  if (dg.w > 0.) {
    float rim = pow(1. - Nz(dg).z, 2.), a = min(1., dc.a * mix(clamp(uGhost * (.62 + 1.1 * rim), 0., 1.), 1., smoothstep(.85, 1., uGhost))), l = lines(tDollGeo, dg, uWide * .8) * uInk * min(1., uGhost * 1.8) * .6;
    vec3 k = mix(dc.rgb, dc.rgb * dc.rgb * .3, l); a = mix(a, max(a, .8), l); c = vec4(mix(c.rgb, k * 1., a) + 0. * bg, mix(c.a, 1., a));
  }
  vec3 h = c.rgb; h = mix(h, 1. - exp(-(h - .6) / .4) * .4, step(.6, h)); // soft shoulder
  c.a = min(c.a, 1.); o = uClear > .5 ? vec4(h, c.a) : vec4(h + bg * (1. - c.a), 1.);
}`;

export const SHOW = /* glsl */`
precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D tAcc, tWas; uniform float uSeed, uFade, uSoft; uniform vec2 px;
/** Edge smoothing for a picture made of one sample: averages around an edge, leaves flat areas alone. Blending along the edge instead broke the one-pixel outline into dots. */
float tone(vec4 c) { return sqrt(max(dot(c.rgb, vec3(.299, .587, .114)), 0.)); }
vec4 smoothed(vec2 q) {
  vec4 M = texture(tAcc, q); float m = tone(M), a = tone(texture(tAcc, q + vec2(-1, -1) * px)), b = tone(texture(tAcc, q + vec2(1, -1) * px)), c = tone(texture(tAcc, q + vec2(-1, 1) * px)), d = tone(texture(tAcc, q + vec2(1, 1) * px));
  float lo = min(m, min(min(a, b), min(c, d))), hi = max(m, max(max(a, b), max(c, d))); if (hi - lo < max(.04, hi * .08)) return M;
  return .25 * (texture(tAcc, q + vec2(.33, .66) * px) + texture(tAcc, q + vec2(-.66, .33) * px) + texture(tAcc, q + vec2(-.33, -.66) * px) + texture(tAcc, q + vec2(.66, -.33) * px));
}
void main() { vec4 c = uSoft > 0. ? smoothed(vQ) : texture(tAcc, vQ); if (uFade > 0.) c = mix(c, texture(tWas, vQ), uFade); vec3 s = max(c.rgb, 0.); if (c.a > 0. && c.a < 1.) s /= c.a; s = mix(1.055 * pow(s, vec3(1. / 2.4)) - .055, s * 12.92, step(s, vec3(.0031308)));
  o = vec4(s + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., c.a); if (c.a < 1.) o.rgb *= c.a; }`;
