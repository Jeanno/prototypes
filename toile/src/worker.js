import { Engine } from './engine.js?v=c98449de41';

/** Runs the solver. post sends a message out; the returned function takes one in. */
export function host(post) {

  let E, playing = false, sent = 0, timer = 0, spare = [], cost = 0, due = 0, tried = 0, eased = 0, wait = 300, raised = false;

  function send() {
    const o = E.render(), b = E.body, N = o.n * 7 + b.n * 6 + E.surfaces.reduce((s, q) => s + q.marks.length, 0) * 9;
    let f = spare.pop(); while (f && f.length !== N) f = spare.pop(); f ||= new Float32Array(N);
    let at = 0; for (const a of [o.pos, o.nrm, o.str, o.body.pos, o.body.nrm]) { f.set(a, at); at += a.length; }
    E.surfaces.forEach(s => { for (const m of s.marks) { for (const [a, k] of [[o.pos, 0], [o.nrm, 0], [o.pos, 1]]) for (let c = 0; c < 3; c++) f[at++] = m.v.reduce((q, v, i) => q + a[(s.at + v) * 3 + c] * (k ? m.up : m.w)[i], 0); } });
    const info = { t: 'frame', f, v: E.version, worn: E.list.map((_, i) => E.worn(i)), idle: E.idle, busy: E.phase === 'dress' || !!E.target || !!E.stale, detail: E.refined ? 2 : E.refining ? 1 : 0, cost, span: E.span, joints: E.jointPositions(o.body.M), grabs: E.grabPoints(), feet: E.feet(o.body.M), head: E.head(o.body.M), pose: E.pose, k: E.phase === 'dress' ? (E.stage + E.stageT / 31) / (E.stages.length || 1) : 1 };
    if (E.cloth.stool) info.stool = E.cloth.stool;
    if (E.anew) { info.anew = true; E.anew = false; }
    post(info, [f.buffer]); sent++;
  }

  function layout(fade) {
    const g = E.list.map((q, i) => { const s = E.surfaces[i]; return { type: q.type, layer: q.layer, thick: q.fabric.thick, creased: q.mesh.panels.some(p => p.pleat), count: s.count, index: s.index, uv: s.uv, tex: s.tex, edge: s.edge, hem: s.hem, gather: s.gather, rim: s.rim, trim: Uint8Array.from(s.panel, p => { const P = q.mesh.panels[p]; return q.mesh.knit ? P.rib || P.name.startsWith('Lapel') ? 11 : { FrontL: 7, FrontR: 8, Back: 9 }[P.name] || 10 : P.trim ? 1 : P.placket ? P.placket > 0 ? 2 : 3 : P.narrow ? 5 : q.mesh.slant && P.name === 'Front' ? 6 : q.mesh.pressed && P.name.startsWith('Sleeve') ? 10 : P.name === 'FrontUnder' ? 12 : q.mesh.shirt ? 4 : 0; }), shirt: q.mesh.shirt, knit: q.mesh.knit, slant: q.mesh.slant, piping: q.mesh.piping, pressed: q.mesh.pressed, marks: s.marks.map(m => ({ kind: m.kind, r: m.r })), panels: q.mesh.panels.map(p => ({ label: p.label || p.name, outline: p.outline })) }; });
    post({ t: 'layout', v: E.version, fade, g, n: E.cloth.n, h: E.h });
  }

  // browsers stretch a short repeated timer to 4 ms; a message to oneself comes at once and still lets other messages in
  const bell = typeof MessageChannel === 'undefined' ? null : new MessageChannel(); if (bell) bell.port1.onmessage = () => loop();
  const soon = ms => { if (ms > 4 || !bell) return setTimeout(loop, Math.max(0, ms - 1)); bell.port2.postMessage(0); return -1; };

  let shown = -1, quiet = false, fine = false;
  function loop() {
    timer = 0; if (!playing) return;
    // the page returns each buffer once drawn: it holds two and may keep three more in hand
    if (sent > 4) { timer = setTimeout(loop, 4); return; }
    const t = performance.now(), live = E.tick();
    // the detailed mesh settles out of sight; the page dissolves into it once it is still
    if (E.hidden) { if (!quiet) { quiet = true; post({ t: 'detail' }); } }
    else if (quiet = false, shown !== E.version) { const fade = E.refined ? 450 : fine && E.phase !== 'dress' ? 180 : 0; shown = E.version; fine = !!E.refined; layout(fade); send(); }
    else if (live && !E.same || E.dirty) { E.dirty = false; send(); }
    const d = (performance.now() - t) / E.span; if (live && !E.aside && !E.refining) cost = cost ? cost * .9 + d * .1 : d; // neither the hidden stage nor cutting says how fast the clothes can move
    if (!live) { playing = false; if (!E.hidden) send(); post({ t: 'rest' }); return; }
    const now = performance.now(); due = now - due > 60 ? now : due + E.span * 1000 / 60; timer = soon(E.hidden || E.same ? 5 : due - now); // out of sight nothing has to keep time // by the clock, so that late frames do not add up
    // too slow: first longer steps, which cannot be seen, then clothes cut from larger pieces; sooner the further behind, but not for a single slow frame
    const over = Math.min(cost, d) / (E.twice ? 15.5 : 11); tried = !live || E.quiet ? 0 : over > 1 ? tried + E.span * Math.min(4, over * over) : Math.max(0, tried - E.span * 2); if (tried > 40 && !E.twice && E.phase === 'live') { E.twice = true; tried = cost = 0; } else if (tried > 150 && E.lighten(cost)) { tried = cost = eased = 0; if (raised) wait *= 4; raised = false; }
    // and back after five seconds with time to spare, or longer each time that turned out too much
    eased = live && !E.quiet && E.scale < 1 && cost < 12.5 ? eased + E.span : 0; if (eased > wait) { eased = 0; if (E.enrich(cost)) { raised = true; tried = cost = 0; } }
  }
  function go() { playing = true; if (!timer) timer = setTimeout(loop, 0); }

  const on = {
    init({ meta, buf }) { E = new Engine(meta, buf); },
    set(m) { E.pace = m.pace; E.configure(m); },
    dress(m) { E.dress(m.items, m.tuck, m.quality); },
    alter(m) { E.alter(m.items); },
    shape(m) { E.reshape(m.shape); },
    pose(m) { E.setPose(m.pose, m.live); },
    motion(m) { if (m.pace) E.pace = m.pace; if ('name' in m) E.setMotion(m.name); },
    shoes(m) { E.setShoes(m.type); },
    freeze(m) { E.frozen = m.on; },
    wind(m) { E.setWind(m.w, m.gust); },
    grab(m) { E.grab(m); }, pull(m) { E.pull(m); }, drop(m) { E.drop(m.id); },
    shake() { E.shake(); },
  };
  return m => {
    if (m.t === 'back') { sent--; spare.push(m.f); return; }
    on[m.t](m); if (E.rig) go();
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { const take = host((m, t) => self.postMessage(m, t)); self.onmessage = e => take(e.data); self.postMessage({ t: 'ready' }); }
