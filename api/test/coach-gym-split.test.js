/* An exercise kept per gym (#2014) as the Coach is told about it: 20 kg on one gym's machine and 70
 * on the other's must not read as a jump, and the names of the gyms stay home. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempData } from './helpers.mjs';

tempData();
const { build } = await import('../coach/core/payload.js');

// 0160 is a cable row; 0025 the barbell bench, shared between gyms.
const ROW = '0160', BENCH = '0025';
const NOW = Date.parse('2026-10-20T12:00:00Z');
const workout = (d, gym, w, done = true) => ({
  id: 'w' + d, d, name: 'Pull', start: Date.parse(d + 'T10:00:00Z'), end: Date.parse(d + 'T11:00:00Z'),
  ...(gym ? { gym: { id: gym, name: 'Secret ' + gym } } : {}),
  entries: [
    { id: ROW, target: { sets: 1, reps: 10, weight: w }, sets: [{ w, r: done ? 10 : 6, done: true }] },
    { id: BENCH, target: { sets: 1, reps: 5, weight: 60 }, sets: [{ w: 60, r: 5, done: true }] }
  ]
});
const state = over => ({
  unit: 'kg', splitMachines: true, activeEquipId: 'a', customEx: [], week: {}, coach: {},
  equipProfiles: [{ id: 'a', name: 'Secret a', equipment: [] }, { id: 'b', name: 'Secret b', equipment: [] }],
  routines: [{ id: 'r', name: 'Pull', ex: [{ id: ROW, sets: 1, reps: 10, prog: 'linear' }, { id: BENCH, sets: 1, reps: 5, prog: 'linear' }] }],
  workouts: [
    workout('2026-09-30', null, 30), workout('2026-10-05', 'a', 20), workout('2026-10-07', 'b', 70),
    workout('2026-10-12', 'a', 22, false), workout('2026-10-14', 'b', 72)
  ], ...over
});
const go = (S, opts) => build(S, { handle: 'h', now: NOW, ...opts });
const places = (ws, id = ROW) => ws.map(w => w.entries.find(e => e.id === id).place);
const stalls = p => p.aggregates.exercises.find(e => e.id === ROW);

test('every logged entry of a split exercise says which place it was done at, by number only', () => {
  const p = go(state(), { kind: 'review' });
  assert.deepEqual(places(p.window.workouts), [undefined, 1, 2, 1, 2]);
  assert.deepEqual(places(p.window.workouts, BENCH), [undefined, undefined, undefined, undefined, undefined]);
  assert.ok(!JSON.stringify(p).includes('Secret'));
});

test('an older, compact workout says it too', () => {
  const S = state();
  S.workouts = Array.from({ length: 40 }, (_, i) => workout(new Date(Date.parse('2026-09-01T12:00:00Z') + i * 86400000).toISOString().slice(0, 10), i % 2 ? 'b' : 'a', i % 2 ? 70 : 20));
  const { workouts } = go(S, { kind: 'ask', note: 'hi' }).window;
  assert.equal(workouts[0].compact, true);
  assert.deepEqual(places(workouts.slice(0, 3)), [1, 2, 1]);
  assert.notEqual(places(workouts.slice(-1))[0], places(workouts.slice(-2))[0]);
});

test('stalls are counted at the gym they are at', () => {
  // The last session at a missed its target; the later one at b, on another machine, did not make up for it.
  assert.deepEqual([stalls(go(state(), { kind: 'review' })).stalls, stalls(go(state(), { kind: 'review' })).lastOk], [1, false]);
  assert.equal(stalls(go(state({ splitMachines: false }), { kind: 'review' })).lastOk, true);
});

test('a debrief reads the stalls at the gym the workout was done at', () => {
  const S = state({ activeEquipId: 'b' });
  const p = go(S, { kind: 'debrief', workoutId: 'w2026-10-12' });
  assert.equal(p.session.entries[0].place, p.previous.at(-2).entries[0].place);
  assert.notEqual(p.session.entries[0].place, p.previous.at(-1).entries[0].place);
  assert.equal(stalls(p).lastOk, false);
});

test('a new plan starts from what they lift here', () => {
  const best = S => go(S, { kind: 'create' }).history.workingWeights.find(w => w.id === ROW).best;
  assert.equal(best(state()), 22);
  assert.equal(best(state({ activeEquipId: 'b' })), 72);
  assert.equal(best(state({ splitMachines: false })), 72);
});

test('the running workout is at its own gym, or at the active one when the phone does not say', () => {
  const today = gym => go(state(), { kind: 'adapt', today: { ...workout('2026-10-20', gym, 22), end: null }, focus: { entry: 0 } });
  const here = today(null), there = today('b');
  assert.equal(here.today.entries[0].place, here.window.workouts.find(w => w.d === '2026-10-12').entries[0].place);
  assert.equal(there.today.entries[0].place, there.window.workouts.find(w => w.d === '2026-10-14').entries[0].place);
});

test('nothing changes for a profile that does not split', () => {
  const S = state({ splitMachines: false });
  assert.ok(!/"place"/.test(JSON.stringify(go(S, { kind: 'review' }))));
});
