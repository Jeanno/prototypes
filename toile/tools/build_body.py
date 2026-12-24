"""Builds data/body.bin + data/body.json from a MakeHuman checkout (CC0 assets).

    python3 tools/build_body.py <makehuman-repo>

Needs numpy and scipy.
"""
import json, sys
import numpy as np
import scipy.sparse as sp, scipy.sparse.linalg as spl

D = sys.argv[1].rstrip('/') + '/makehuman/data/'
OUT = __file__.rsplit('/', 2)[0] + '/data/' if '/' in __file__ else '../data/'
NB = 13380
EYES = (14598, 14742)

V, F, EF, g = [], [], [], None
for l in open(D + '3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '):
        f = [int(t.split('/')[0]) - 1 for t in l.split()[1:]]
        if g == 'body': F.append(f)
        elif g in ('helper-l-eye', 'helper-r-eye'): EF.append(f)
V = np.array(V)

def target(p):
    d = np.zeros_like(V)
    for l in open(D + 'targets/macrodetails/' + p + '.target'):
        if l[0] == '#' or not l.strip(): continue
        s = l.split()
        d[int(s[0])] = [float(x) for x in s[1:4]]
    return d

U = 'universal-{}-young-{}muscle-{}weight'
def shapes(gd):
    n = V + sum(target(f'{r}-{gd}-young') for r in ('caucasian', 'asian', 'african')) / 3
    a = target(U.format(gd, 'average', 'average'))
    n = n + a
    ideal = target(f'proportions/{gd}-young-averagemuscle-averageweight-idealproportions')
    n = n + .5 * ideal
    return [n,
            target(U.format(gd, 'average', 'max')) - a,
            target(U.format(gd, 'average', 'min')) - a,
            target(U.format(gd, 'max', 'average')) - a,
            target(U.format(gd, 'min', 'average')) - a]

S = shapes('female') + shapes('male')
NAMES = [f'{g}_{k}' for g in 'fm' for k in ('base', 'heavy', 'light', 'strong', 'slight')]

# --- mannequin pass: a masked Laplacian, applied to every shape because it is linear
E = set()
for f in F:
    for a, b in zip(f, f[1:] + f[:1]): E.add((min(a, b), max(a, b)))
E = np.array(sorted(E))
A = sp.coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(NB, NB)).tocsr()
L = sp.diags(1 / A.sum(1).A1) @ A - sp.eye(NB)

fb, mb = S[0][:NB], S[5][:NB]
def ball(b, c, r0, r1):
    d = np.linalg.norm(b - c, axis=1)
    return np.clip((r1 - d) / (r1 - r0), 0, 1)

pt = np.zeros(len(V))
for l in open(D + 'targets/breast/breast-point-incr.target'):
    if l[0] != '#' and l.strip():
        q = l.split(); pt[int(q[0])] = np.linalg.norm([float(x) for x in q[1:4]])
# the chest is refilled as one smooth dome: a thin plate through the surrounding skin
chest = np.zeros(NB, bool)
for s in (1, -1): chest |= np.linalg.norm(fb - fb[np.argmax(pt[:NB] * (V[:NB, 0] * s > 0))], axis=1) < .5
T = np.array([t for f in F for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))])
C, area = sp.csr_matrix((NB, NB)), np.zeros(NB)
for k in range(3):
    a, i, j = T[:, k], T[:, (k + 1) % 3], T[:, (k + 2) % 3]
    u, v = fb[i] - fb[a], fb[j] - fb[a]
    x = np.linalg.norm(np.cross(u, v), axis=1) + 1e-9
    np.add.at(area, a, x / 6)
    C = C + sp.coo_matrix((np.tile(np.clip((u * v).sum(1) / x, .02, 20) / 2, 2), (np.r_[i, j], np.r_[j, i])), shape=(NB, NB))
C = C - sp.diags(np.asarray(C.sum(1)).ravel())
LL = (C @ sp.diags(1 / area) @ C).tocsr()
fill = spl.factorized(LL[chest][:, chest].tocsc())
mask = np.zeros(NB)
for b in (fb, mb):
    top, h = b[:, 1].max(), np.ptp(b[:, 1])
    crotch = b[(np.abs(b[:, 0]) < .12) & (b[:, 1] < top - .4 * h)]
    c = crotch[np.argmin(crotch[:, 1])]
    mask = np.maximum(mask, ball(b, c, .5, 1.1) * .4)
head = fb[:, 1] > fb[:, 1].max() - 2.25
front = np.clip((fb[:, 2] - .55) / .5, 0, 1)
face = np.where(head & (np.abs(fb[:, 0]) < .72), front, 0) * .5

M1, M2 = sp.diags(mask) @ L * .6, sp.diags(face) @ L * .5
def smooth(x):
    x = x.copy(); b = -(LL[chest][:, ~chest] @ x[~chest]); x[chest] = np.c_[tuple(fill(b[:, k]) for k in range(3))]
    for _ in range(150): x += M1 @ x
    for _ in range(3): x += M2 @ x
    return x

keep = np.r_[np.arange(NB), np.arange(*EYES)]
remap = -np.ones(len(V), int); remap[keep] = np.arange(len(keep))
P = [np.r_[smooth(s[:NB]), s[EYES[0]:EYES[1]]] * .1 for s in S]
faces = np.array([[remap[i] for i in f] for f in F + EF])
tris = np.r_[faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]]

# --- rig: 163 MakeHuman bones folded into the ones a cloth doll needs
rig = json.load(open(D + 'rigs/default.mhskel'))
W = json.load(open(D + 'rigs/default_weights.mhw'))['weights']
B = [('root', None), ('spine05', 'root'), ('spine04', 'spine05'), ('spine03', 'spine04'), ('spine02', 'spine03'),
     ('spine01', 'spine02'), ('neck01', 'spine01'), ('neck02', 'neck01'), ('neck03', 'neck02'), ('head', 'neck03')]
for s in ('.L', '.R'):
    B += [(n + s, p if p in ('root', 'spine01') else p + s) for n, p in [
        ('clavicle', 'spine01'), ('shoulder01', 'clavicle'), ('upperarm01', 'shoulder01'), ('upperarm02', 'upperarm01'),
        ('lowerarm01', 'upperarm02'), ('lowerarm02', 'lowerarm01'), ('wrist', 'lowerarm02'),
        ('upperleg01', 'root'), ('upperleg02', 'upperleg01'), ('lowerleg01', 'upperleg02'), ('lowerleg02', 'lowerleg01'),
        ('foot', 'lowerleg02'), ('toes', 'foot')]]
    for f in range(1, 6):
        for k in range(1, 4): B.append((f'finger{f}-{k}{s}', 'wrist' + s if k == 1 else f'finger{f}-{k-1}{s}'))
bi = {n: i for i, (n, _) in enumerate(B)}

def fold(n):
    while n not in bi:
        if n.startswith('toe'): return 'toes' + n[-2:]
        if n.startswith('pelvis'): return 'root'
        n = rig['bones'][n]['parent']
    return n

w = np.zeros((len(V), len(B)))
for n, l in W.items():
    for i, x in l: w[i, bi[fold(n)]] += x
w = w[keep]
w[NB:] = 0; w[NB:, bi['head']] = 1
top4 = np.argsort(-w, 1)[:, :4]
tw = np.take_along_axis(w, top4, 1); tw /= tw.sum(1, keepdims=True)
q = np.round(tw * 255).astype(int); q[:, 0] += 255 - q.sum(1)

J = rig['joints']
def joint(name, shape):
    h = lambda b: S[shape][J[rig['bones'][b]['head']]].mean(0) * .1
    if name.startswith('toes'): return np.mean([h(f'toe{k}-1{name[-2:]}') for k in range(1, 6)], 0)
    return h(name)
JP = [np.array([joint(n, k) for n, _ in B]) for k in range(len(S))]
tips = {n + s: J[rig['bones'][n + s]['tail']] for n in ('finger1-3', 'finger2-3', 'finger3-3', 'finger4-3', 'finger5-3') for s in ('.L', '.R')}

# margin between the two strongest body segments: its zero line is where the joint grooves go
SEG = {}
for n, _ in B:
    b = n.split('.')[0]
    SEG[n] = ('head' if b == 'head' else 'neck' if b.startswith('neck') else
              'pelvis' if b in ('root', 'spine05') else 'chest' if b.startswith(('spine', 'clav', 'should')) else
              b[:8] if b.startswith(('upper', 'lower')) else 'foot' if b in ('foot', 'toes') else 'hand') + n[len(b):]
sn = sorted(set(SEG.values()))
sw = np.zeros((len(keep), len(sn)))
for n, i in bi.items(): sw[:, sn.index(SEG[n])] += w[:, i]
o = np.sort(sw, 1)
margin = np.clip((o[:, -1] - o[:, -2]) / np.maximum(o[:, -1] + o[:, -2], 1e-6), 0, 1)
torso = np.isin(np.argmax(sw, 1), [sn.index('chest'), sn.index('pelvis')] + [sn.index(x) for x in sn if x.startswith('chest')])
groove = np.where(torso, margin, -margin)

SC = 16000.
chunks, meta, off = [], {}, 0
def put(name, a, t):
    global off
    b = a.astype(t).tobytes(); b += b'\0' * (-len(b) % 4)
    meta[name] = {'offset': off, 'type': np.dtype(t).name, 'length': int(a.size)}
    chunks.append(b); off += len(b)
floor = {'f': P[0][:NB, 1].min(), 'm': P[5][:NB, 1].min()}
for k in range(len(S)):
    if k % 5 == 0:
        P[k][:, 1] -= floor[NAMES[k][0]]; JP[k][:, 1] -= floor[NAMES[k][0]]
    assert np.abs(P[k]).max() * SC < 32767, (NAMES[k], np.abs(P[k]).max())
    put('p_' + NAMES[k], np.round(P[k] * SC), '<i2')
    put('j_' + NAMES[k], JP[k], '<f4')
put('tris', tris, '<u2'); put('skinIndex', np.take_along_axis(top4, np.arange(4)[None].repeat(len(keep), 0), 1), 'u1')
put('skinWeight', q, 'u1'); put('groove', np.round(groove * 127), 'i1')
json.dump({'scale': SC, 'verts': len(keep), 'bodyVerts': NB, 'bones': [n for n, _ in B], 'parents': [bi[p] if p else -1 for _, p in B],
           'shapes': NAMES, 'arrays': meta}, open(OUT + 'body.json', 'w'), separators=(',', ':'))
open(OUT + 'body.bin', 'wb').write(b''.join(chunks))
print(off, 'bytes', len(keep), 'verts', len(tris), 'tris', len(B), 'bones', 'max', max(np.abs(p).max() for p in P))
