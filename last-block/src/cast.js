// Who there is: the survivors to choose from, and the dead by type.
import { clips } from './anim.js';
export const CLIPS = 'clips.glb', MIRRORED = ['death-a', 'death-b', 'death-c', 'hit-knockback'];
const lazy = (o, k, names) => { let v; Object.defineProperty(o, k, { enumerable: true, get: () => v ??= names.map(n => clips[n]) }); return o; }; // clips come later than this file
const person = (name, note, body, sex) => lazy(lazy({ name, note, body, sex, idle: sex + '_idle_breathe_01' }, 'set', ['_walk_neutral', '_run_neutral', '_run_fast_01'].map(k => sex + k)), 'hurt', ['f_walk_injured', sex + '_run_injured']);
export const CAST = [
  person('Alex', 'Track jacket', 'track', 'm'), person('Casey', 'Runner', 'runner', 'f'), person('Sam', 'Courier', 'courier', 'm'), person('Robin', 'Leather jacket', 'leather', 'f'), person('Jo', 'Hoodie', 'afro', 'm'),
  person('Kit', 'Night shift', 'bob', 'f'), person('Lee', 'Utility vest', 'utility', 'm'), person('Ray', 'Paramedic', 'medic', 'f'), person('Max', 'Cap and hoodie', 'hoodie', 'm'), person('Drew', 'Police officer', 'guard', 'm'),
];
export const HORDE = {};
