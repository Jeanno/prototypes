// The crosshair is a real system cursor. The OS draws it, so it never waits for a game frame.
const GAPS = [4, 6, 8, 11, 14, 18, 23, 29], INK = ['#f2eee4', '#ff4a38', '#ffffff', '#ff5a3c', '#ffc56a'], TICK = 8; // plain, on a zombie, just hit one, killed one, killed one with a head shot
const draw = (gap, state, k) => {
  const hit = state > 1, len = state > 2 ? 13 : hit ? 9 : TICK, c = Math.ceil(gap + len + 3), cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = cv.height = 2 * c * k; g.scale(k, k); g.translate(c, c); if (hit) g.rotate(Math.PI / 4); g.lineCap = 'butt';
  for (const [w, col] of [[hit ? 5 : 4, '#000000a0'], [hit ? 3 : 2, INK[state]]]) { g.lineWidth = w; g.strokeStyle = g.fillStyle = col; const o = (w - (hit ? 3 : 2)) / 2; g.beginPath(); for (let i = 0; i < 4; i++) { const x = [1, 0, -1, 0][i], y = [0, 1, 0, -1][i]; g.moveTo(x * (gap - o), y * (gap - o)); g.lineTo(x * (gap + len + o), y * (gap + len + o)); } g.stroke(); if (!hit) g.fillRect(-w / 2, -w / 2, w, w); }
  return [cv.toDataURL(), c];
};
const css = INK.map((_, s) => GAPS.map(gap => { const [a, c] = draw(gap, s, 1), [b] = draw(gap, s, 2); return `-webkit-image-set(url(${a}) 1x, url(${b}) 2x) ${c} ${c}, crosshair`; }));
// Loaded up front, or the first change of size would flash the plain cursor.
const pre = document.createElement('div'); pre.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none'; for (const c of css.flat()) { const i = document.createElement('i'); i.style.cursor = c; pre.append(i); } document.body.append(pre);
let at = 2, was = '';
// gap in pixels; state 0 plain, 1 on target, 2 hit, 3 kill, 4 head-shot kill; null gives the normal pointer back
export function crosshair(el, gap, state = 0) {
  let c = ''; if (gap !== null) { let b = at; for (let i = 0; i < GAPS.length; i++) if (Math.abs(GAPS[i] - gap) < Math.abs(GAPS[b] - gap) - 0.6) b = i; at = b; c = css[state][at]; }
  if (c !== was) el.style.cursor = was = c;
}
