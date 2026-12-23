/* An exercise kept per gym (#2014) as a trainer and the instance's comparison read it: at one gym,
 * so the heavier machine at the other is no jump. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempData, writeState, sampleState } from './helpers.mjs';

const DIR = tempData();
const { project } = await import('../trainers/projections.js');
const cfg = await import('../coach/config.js');
const jobs = await import('../coach/jobs.js');
const cohort = await import('../coach/cohort.js');

const ROW = '0160';   // a cable row
const today = new Date().toISOString().slice(0, 10);
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const workout = (ago, gym, w) => ({
  id: 'w' + ago, d: daysAgo(ago), name: 'Pull', start: 1, end: 60001, prs: [],
  ...(gym ? { gym: { id: gym, name: 'Secret ' + gym } } : {}),
  entries: [{ id: ROW, sets: [{ w, r: 1, done: true }] }]
});
const state = (workouts, over) => sampleState({
  unit: 'kg', splitMachines: true, activeEquipId: 'a', workouts,
  equipProfiles: [{ id: 'a', name: 'Secret a', equipment: [] }, { id: 'b', name: 'Secret b', equipment: [] }], ...over
});
const lift = S => project(S, { metrics: 'view', workouts: 'view' }, { today }).metrics.stats.lifts.find(l => l.id === ROW);

test('a trainer sees how a lift goes at one gym', () => {
  const ws = [workout(200, 'a', 20), workout(150, 'b', 65), workout(20, 'a', 22), workout(10, 'b', 70)];
  assert.deepEqual(lift(state(ws)), { id: ROW, e1rm: 22, before: 20 });
  assert.deepEqual(lift(state(ws, { activeEquipId: 'b' })), { id: ROW, e1rm: 70, before: 65 });
  assert.deepEqual(lift(state(ws, { splitMachines: false })), { id: ROW, e1rm: 70, before: 65 });
  // The member moved: the first 120 days at the new gym have nothing before them there.
  assert.deepEqual(lift(state([workout(150, 'a', 20), workout(10, 'b', 70)], { activeEquipId: 'b' })), { id: ROW, e1rm: 70, before: null });
});

test('a lift not done lately at the gym they are at is still there, from the other one', () => {
  assert.deepEqual(lift(state([workout(150, 'a', 20), workout(10, 'b', 70)])), { id: ROW, e1rm: 70, before: null });
});

test('the comparison with others takes one gym per person', () => {
  cfg.save({ enabled: true, provider: 'fixture', community: true });
  writeState(DIR, 'me', state([workout(20, 'a', 20), workout(10, 'b', 70)]));
  for (const uid of ['x', 'y']) writeState(DIR, uid, state([workout(5, 'a', 30)]));
  for (const uid of ['me', 'x', 'y']) jobs.setShare(uid, true);
  const row = cohort.computeCohort('me').exercises.find(e => e.id === ROW);
  assert.equal(row.you, Math.round(20 * (1 + 1 / 30) * 10) / 10);
});
