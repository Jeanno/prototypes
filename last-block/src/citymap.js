// The full-screen district map. Streets, buildings and names are drawn once per size, everything that moves on each refresh.
const FONT = '"Avenir Next Condensed","PingFang HK","Noto Sans TC","Microsoft JhengHei","Arial Narrow",sans-serif', TAU = Math.PI * 2;

export function cityMap(W, area) {
  const { N, MAP } = W, base = document.createElement('canvas'); let drawn = 0;
  const line = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); }, shape = (g, p) => { line(g, p); g.closePath(); };

  // One name per street and 110 m, on the straightest stretch that has room for it.
  function names(g, k) {
    const spots = {}; for (const r of MAP.roads) { if (!r.name) continue; let run = null; const end = () => { if (run && run.len > 14) (spots[r.name] ??= []).push({ ...run, w: r.w, text: r.local ? `${r.name} ${r.local}` : r.name }); run = null; };
      for (let i = 0; i + 3 < r.p.length; i += 2) { const [ax, az, bx, bz] = r.p.slice(i, i + 4), l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 2)); for (let s = 0; s < n; s++) { const x = ax + (bx - ax) * (s + 0.5) / n, z = az + (bz - az) * (s + 0.5) / n, a = Math.atan2(bz - az, bx - ax); if (x < 4 || z < 4 || x > N - 4 || z > N - 4) { end(); continue; } if (run && Math.abs(Math.sin(a - run.a)) > 0.16) end(); if (!run) run = { a, x0: x, z0: z, len: 0 }; run.x1 = x; run.z1 = z; run.len += l / n; } } end(); }
    const used = []; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const name in spots) { const mine = []; for (const s of spots[name].sort((a, b) => b.len - a.len)) { const size = Math.max(3.1, Math.min(4.6, s.w * 0.5)); g.font = `600 ${size}px ${FONT}`; const w = g.measureText(s.text).width; if (w > s.len + 6) continue;
      const parts = Math.max(1, Math.floor(s.len / 110)); for (let q = 0; q < parts; q++) { const t = (q + 0.5) / parts, x = s.x0 + (s.x1 - s.x0) * t, z = s.z0 + (s.z1 - s.z0) * t; if (mine.some(o => Math.hypot(o[0] - x, o[1] - z) < 110) || used.some(o => Math.hypot(o[0] - x, o[1] - z) < (o[2] + w) * 0.32)) continue; mine.push([x, z]); used.push([x, z, w]);
        let a = s.a; if (Math.cos(a) < -0.01) a += Math.PI; g.save(); g.translate(x, z); g.rotate(a); g.lineWidth = 1.3; g.strokeStyle = '#1b2229'; g.strokeText(s.text, 0, 0); g.fillStyle = '#e6e2d6'; g.fillText(s.text, 0, 0); g.restore(); } } }
    void k;
  }
  function still(size) {
    drawn = size; base.width = base.height = size; const g = base.getContext('2d'), k = size / N; g.scale(k, k); g.lineJoin = g.lineCap = 'round';
    g.fillStyle = '#1d252c'; g.fillRect(0, 0, N, N); g.fillStyle = '#27382d'; for (const p of MAP.parks) { shape(g, p); g.fill(); }
    for (const [w, c, d] of [[1.4, '#141a20', '#141a20'], [0, '#48525b', '#6b5d48']]) for (const r of MAP.roads) { line(g, r.p); g.lineWidth = r.w + w; g.strokeStyle = r.k === 'pedestrian' ? d : c; g.stroke(); }
    for (const b of W.buildings) { const p = area(b); g.fillStyle = b.open ? '#8d99a3' : '#56616a'; g.fill(p); }
    g.fillStyle = '#ffd27a'; for (const d of W.doors) g.fillRect(d.x - 0.7, d.z - 0.7, 1.4, 1.4);
    for (const r of MAP.rails) { line(g, r); g.lineWidth = 3.4; g.strokeStyle = '#11161bcc'; g.stroke(); line(g, r); g.lineWidth = 1.1; g.setLineDash([3, 2.4]); g.strokeStyle = '#9fc3dd'; g.stroke(); g.setLineDash([]); }
    names(g, k);
  }
  const dot = (g, x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, z, r, 0, TAU); g.fill(); };
  const tag = (g, x, z, text, c, size = 4.2) => { g.font = `700 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; const w = g.measureText(text).width / 2 + 1; x = Math.max(w, Math.min(N - w, x)); if (z < size + 1) z += size + 9; g.lineWidth = 1.4; g.strokeStyle = '#0d1216'; g.strokeText(text, x, z); g.fillStyle = c; g.fillText(text, x, z); };

  // s: { me: {x, z, yaw, view}, here, trail(g, scale), evac, start, crates, cars, zombies, mates: [{x, z, name, dead}], time }
  return function draw(canvas, s) {
    const px = Math.max(320, Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1))); if (canvas.width !== px) canvas.width = canvas.height = px; if (drawn !== px) still(px);
    const g = canvas.getContext('2d'), k = px / N; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base, 0, 0); g.setTransform(k, 0, 0, k, 0, 0);
    if (s.here) { g.fillStyle = '#e8d49a66'; g.fill(area(s.here)); } s.trail(g, 1.15);
    if (s.start) { g.strokeStyle = '#ff9d3d'; g.lineWidth = 0.9; g.beginPath(); g.arc(s.start[0], s.start[1], 2.2, 0, TAU); g.stroke(); }
    for (const o of s.cars) { g.save(); g.translate(o.x, o.z); g.rotate(-o.ry); g.fillStyle = '#7fc8e8'; g.fillRect(-o.T.W, -o.T.L, o.T.W * 2, o.T.L * 2); g.restore(); }
    for (const c of s.crates) { g.fillStyle = c.full ? '#ffc940' : '#7a6a3c'; g.fillRect(c.x - 1.2, c.z - 1.2, 2.4, 2.4); }
    for (const z of s.zombies) dot(g, z.x, z.z, 1.1, '#ff4a3a');
    if (s.evac) { const [x, z] = s.evac, p = s.time * 0.8 % 1; g.strokeStyle = `rgba(77,255,160,${1 - p})`; g.lineWidth = 0.9; g.beginPath(); g.arc(x, z, 5 + p * 7, 0, TAU); g.stroke(); dot(g, x, z, 3.6, '#4dffa0'); tag(g, x, z - 7, 'Pickup', '#7dffb8'); }
    for (const m of s.mates) { dot(g, m.x, m.z, 2.2, m.dead ? '#ff8f78' : '#8be07a'); tag(g, m.x, m.z - 3.6, m.dead ? `${m.name}, down` : m.name, m.dead ? '#ff8f78' : '#a6dd8e', 3.6); }
    const { me } = s; g.save(); g.translate(me.x, me.z); const f = g.createRadialGradient(0, 0, 0, 0, 0, 20); f.addColorStop(0, '#ffffff55'); f.addColorStop(1, '#ffffff00'); g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 20, Math.PI / 2 - me.yaw - 0.5, Math.PI / 2 - me.yaw + 0.5); g.fill(); g.rotate(-me.yaw); g.beginPath(); g.moveTo(0, 4); g.lineTo(2.6, -2.8); g.lineTo(0, -1.4); g.lineTo(-2.6, -2.8); g.closePath(); g.lineWidth = 1.1; g.strokeStyle = '#0d1216'; g.stroke(); g.fillStyle = '#fff'; g.fill(); g.restore();
  };
}
