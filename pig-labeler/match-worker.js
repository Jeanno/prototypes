import { Matcher } from './matcher.js';
import { MATCH } from './spec-common.js';
let ready;
onmessage = async ({ data }) => {
  if (data.init) ready = Promise.all(data.init.map(async id => [id, new Uint8Array(await (await fetch(`data/${id}.mspec`)).arrayBuffer())]))
    .then(es => new Matcher(Object.fromEntries(es), MATCH));
  if (data.run) {
    const M = await ready;
    const r = M.suggest(data.run.labels, data.run.rejects, (i, n) => postMessage({ progress: [i, n] }), data.run.only);
    postMessage({ id: data.run.id, list: r.list });
  }
  if (data.near) {
    const M = await ready;
    postMessage({ id: data.near.id, near: M.nearest(data.near.labels, data.near.items, (i, n) => postMessage({ progress: [i, n] })) });
  }
};
