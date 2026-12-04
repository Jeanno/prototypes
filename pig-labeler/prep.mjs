// Precomputes each recording's detected moments and spectrogram overview: node prep.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const { Analyzer } = await import('../pig-listener/dsp.js');
const { StripWriter } = await import('../pig-listener/rec.js');
const { guess } = await import('../pig-listener/classify.js');
const sr = 48000, LEAD = 2;
const recs = readFileSync('recordings.tsv', 'utf8').trim().split('\n').map(l => { const [id, lic, user, title, url, note] = l.split('\t'); return { id, lic, user, title, url, note }; });
for (const r of recs) {
  if (!existsSync(`raw/${r.id}.mp3`)) execFileSync('curl', ['-sfL', '-o', `raw/${r.id}.mp3`, r.url]);
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', `raw/${r.id}.mp3`, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  // Lead-in of the file's own room tone, so the background estimate has settled by the first call.
  const C = sr / 20, chunks = [];
  for (let i = 0; i + C <= x.length; i += C) { let a = 0; for (let j = 0; j < C; j++) a += x[i + j] ** 2; chunks.push([a, i]); }
  chunks.sort((a, b) => a[0] - b[0]);
  const quiet = chunks.slice(0, Math.max(1, Math.round(chunks.length * 0.1))), lead = new Float32Array(sr * LEAD);
  for (let k = 0; k < LEAD * 20; k++) { const i0 = quiet[k % quiet.length][1]; lead.set(x.subarray(i0, i0 + C), k * C); }
  let saved = [];
  const strips = new StripWriter(r.id, 0, cs => { saved = cs; });
  const markers = [];
  const an = new Analyzer(sr, {
    onFrame: f => { const t = (an.idx / an.fps - LEAD) * 1000; if (t >= 0) strips.add(t, f.col); },
    onEvent: e => {
      const t = ((e.endSample / sr) - LEAD - e.dur) * 1000;
      markers.push({ id: `${r.id}_${markers.length}`, rec: r.id, t: Math.round(t), dur: +e.dur.toFixed(3), loud: +e.loud.toFixed(1), d: e.d, vec: Array.from(e.vec, v => +v.toFixed(4)), guess: guess(e.d)[0] });
    },
  });
  an.push(lead);
  for (let i = 0; i < x.length; i += 2048) an.push(x.subarray(i, i + 2048));
  an.push(new Float32Array(sr)); an.flush(); strips.save();
  const out = { id: r.id, dur: Math.round(x.length / sr * 1000), strips: Object.fromEntries(saved.map(c => [c.ci, Buffer.from(c.data).toString('base64')])), markers };
  writeFileSync(`data/${r.id}.json`, JSON.stringify(out));
  console.log(r.id.padEnd(7), String(markers.length).padStart(4), r.title);
}
writeFileSync('data/recordings.json', JSON.stringify(recs));
