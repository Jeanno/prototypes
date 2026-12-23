// Co-op transport: one WebSocket to server.mjs. Player 0 is the host and runs the zombies.
export class Net {
  constructor() { this.on = false; this.id = 0; this.host = false; this.code = ''; this.names = new Map(); this.handlers = {}; }
  connect(first) { // resolves once we are in a room; rejects with a readable message
    return new Promise((ok, no) => {
      const ws = this.ws = new WebSocket(new URL('api/ws', location.href.replace(/^http/, 'ws'))); let joined = false; const fail = m => { no(new Error(m)); ws.onclose = null; ws.close(); };
      ws.onopen = () => ws.send('c|' + JSON.stringify(first)); ws.onclose = () => { if (!joined) return no(new Error('Could not reach the co-op server')); if (this.on) { this.on = false; this.handlers.closed?.(); } };
      ws.onmessage = e => {
        const k = e.data.indexOf('|'), from = e.data.slice(0, k); let m; try { m = JSON.parse(e.data.slice(k + 1)); } catch { return; }
        if (from !== 's') { if (this.on && Array.isArray(m)) this.handlers[m[0]]?.(m[1], +from); return; }
        if (m.t === 'err') fail(m.m); else if (m.t === 'map') { fail('Loading that map…'); this.handlers.map(m.map); } else if (m.t === 'room' || m.t === 'joined') { joined = this.on = true; this.id = m.id; this.host = m.id === 0; this.code = m.code; for (const [i, n] of m.peers || []) this.names.set(i, n); ok(m); }
        else if (m.t === 'came') { this.names.set(m.id, m.name); this.handlers.came?.(m.id); } else if (m.t === 'left') { this.handlers.left?.(m.id); this.names.delete(m.id); } else if (m.t === 'closed') { this.on = false; this.handlers.closed?.(); }
      };
    });
  }
  send(t, data, to = '') { if (this.on && this.ws.readyState === 1 && this.names.size) this.ws.send(`${to}|${JSON.stringify([t, data])}`); }
}
