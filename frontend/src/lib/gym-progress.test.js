// Progress of an exercise kept per gym (#2014): 20 kg on one gym's machine and 70 on the other's is
// two machines, not a jump. Every place that says how a lift is going compares within one gym.
import { describe, expect, it } from 'vitest'
import { EXDB, EXIDX } from './exercises.ts'
import { isGymSplit, progressPlace, progressView } from './gym-split.js'
import { strengthExerciseRows } from './strength-exercises.js'
import { topLiftsOf } from './report.js'
import { reportPrintHTML } from './report-print.js'
import { insightsFor, sessionInsights } from './coach-insights.js'
import { workoutPerformance } from './form-insights.js'
import { best1RM } from './onerm.ts'
import { isGymSplit as apiGymSplit } from '../../../api/coach/core/gym-split.js'
import { recordsOf } from '../../../api/coach/core/context.js'

// 0160 is a cable row; 0025 the barbell bench, shared between gyms.
const ROW = '0160', BENCH = '0025'
const set = (w, r = 10) => ({ w, r, done: true })
const workout = (d, gym, row, { bench = 60, brand } = {}) => ({
  id: 'w' + d, d, name: 'Pull', routineIds: ['r'], start: Date.parse(d + 'T10:00:00Z'), end: Date.parse(d + 'T11:00:00Z'),
  ...(gym ? { gym: { id: gym, name: 'Gym ' + gym.toUpperCase() } } : {}),
  entries: [{ id: ROW, sets: [set(row), set(row)], ...(brand ? { brand } : {}) }, { id: BENCH, sets: [set(bench, 5)] }],
})
const mixed = [workout('2026-10-05', 'a', 20), workout('2026-10-07', 'b', 70), workout('2026-10-12', 'a', 22), workout('2026-10-14', 'b', 72)]
const state = over => ({
  unit: 'kg', splitMachines: true, activeEquipId: 'a', routines: [], customEx: [], bodyweight: [],
  equipProfiles: [{ id: 'a', name: 'Gym A', equipment: [] }, { id: 'b', name: 'Gym B', equipment: [] }],
  workouts: mixed, ...over,
})
const loads = (S, id = ROW) => S.workouts.flatMap(w => w.entries.filter(e => e.id === id).map(e => e.sets[0].w))
const est = w => best1RM({ workouts: [workout('2026-10-01', 'a', w)] }, ROW).est

describe('the place progress is read at', () => {
  it('is the gym you are at', () => {
    expect(loads(progressView(state(), ROW))).toEqual([20, 22])
    expect(loads(progressView(state({ activeEquipId: 'b' }), ROW))).toEqual([70, 72])
    expect(progressPlace(state(), ROW).key).toBe('g:a')
  })
  it('is the last one it was done at when it was never done here: an empty chart helps nobody', () => {
    const S = state({ workouts: [mixed[0], mixed[1]], activeEquipId: 'c', equipProfiles: [...state().equipProfiles, { id: 'c', name: 'Gym C', equipment: [] }] })
    expect(loads(progressView(S, ROW))).toEqual([70])
    expect(progressPlace(S, ROW).key).toBe('g:b')
  })
  it('is the one asked for, by its key', () => {
    expect(loads(progressView(state(), ROW, 'g:b'))).toEqual([70, 72])
    expect(loads(progressView(state(), ROW, 'g:gone'))).toEqual([20, 22])
  })
  it('a gym asked for leaves out the machine of a brand there, as its history does', () => {
    const S = state({ workouts: [mixed[0], mixed[1], workout('2026-10-09', 'b', 40, { brand: 'Technogym' })] })
    expect(loads(progressView(S, ROW, 'g:b'))).toEqual([70])
    expect(loads(progressView(S, ROW, 'b:technogym'))).toEqual([40])
  })
  it('goes by the brand when there is one, at any gym', () => {
    const S = state({ exGym: { [ROW]: { brands: { a: 'Life Fitness' } } }, workouts: [workout('2026-10-05', 'b', 21, { brand: 'Life Fitness' }), workout('2026-10-07', 'b', 70), workout('2026-10-09', 'a', 22, { brand: 'Life Fitness' })] })
    expect(loads(progressView(S, ROW))).toEqual([21, 22])
    expect(progressPlace(S, ROW).key).toBe('b:life fitness')
  })
  it('is not a gym where it was skipped', () => {
    const skipped = workout('2026-10-20', 'a', 20)
    skipped.entries[0].sets = [{ w: 20, r: 10, done: false }]
    const S = state({ workouts: [mixed[1], skipped] })
    expect(progressPlace(S, ROW).key).toBe('g:b')
    expect(loads(progressView(S, ROW))).toEqual([70])
    expect(recordsOf(S, Date.parse('2026-10-20T12:00:00Z')).find(r => r.id === ROW).best).toBe(93.3)
  })
  it('sessions from before there were gyms stand in until one has a gym', () => {
    expect(loads(progressView(state({ workouts: [workout('2026-10-01', null, 30)] }), ROW))).toEqual([30])
    expect(progressPlace(state({ workouts: [workout('2026-10-01', null, 30)] }), ROW).key).toBeNull()
  })
  it('an exercise that is not split keeps its whole history, untouched', () => {
    const S = state()
    expect(progressView(S, BENCH)).toBe(S)
    expect(progressPlace(S, BENCH)).toBeNull()
    const off = state({ splitMachines: false })
    expect(progressView(off, ROW)).toBe(off)
    expect(progressView({}, ROW)).toEqual({})
  })
})

describe('what says how a lift is going', () => {
  it('the strength list estimates it from the gym you are at', () => {
    const rowOf = S => strengthExerciseRows(S, Date.parse('2026-10-14T12:00:00Z')).find(x => x.id === ROW)
    expect(rowOf(state()).est).toBe(est(22))
    expect(rowOf(state({ activeEquipId: 'b' })).est).toBe(est(72))
    expect(rowOf(state({ splitMachines: false })).est).toBe(est(72))
  })

  it('the report charts one gym and names it; a range without yours takes the last one in it', () => {
    const lift = (S, from, to) => topLiftsOf(S, S.workouts.filter(w => w.d >= from && w.d <= to), { from, to }).find(l => l.id === ROW)
    const all = lift(state(), '2026-10-01', '2026-10-31')
    expect(all.points.map(p => p.w)).toEqual([20, 22])
    expect(all.change).toBeCloseTo(est(22) - est(20), 1)
    expect(all.place).toBe('Gym A')
    const only = lift(state(), '2026-10-13', '2026-10-31')
    expect(only.points.map(p => p.w)).toEqual([72])
    expect(only.place).toBe('Gym B')
    expect(lift(state({ splitMachines: false }), '2026-10-01', '2026-10-31').points).toHaveLength(4)
    expect(topLiftsOf(state(), mixed, { from: '2026-10-01', to: '2026-10-31' }).find(l => l.id === BENCH)).not.toHaveProperty('place')
  })

  it('a report on the time before there were gyms still has the lift', () => {
    const S = state({ workouts: [workout('2026-09-01', null, 30), workout('2026-09-08', null, 32), ...mixed] })
    const range = { from: '2026-09-01', to: '2026-09-30' }
    const lift = topLiftsOf(S, S.workouts.slice(0, 2), range).find(l => l.id === ROW)
    expect(lift.points.map(p => p.w)).toEqual([30, 32])
    expect(lift).not.toHaveProperty('place')
  })

  it('the printed report shows the gym, escaped', () => {
    const S = state({ workouts: mixed.map(w => (w.gym.id === 'a' ? { ...w, gym: { id: 'a', name: '<b>Iron</b> & co' } } : w)) })
    const html = reportPrintHTML(S, { range: 'custom', from: '2026-10-01', to: '2026-10-31', today: '2026-10-31' })
    expect(html).toContain('&lt;b&gt;Iron&lt;/b&gt; &amp; co')
    expect(html).not.toContain('<b>Iron</b>')
  })

  it('a Coach card says how it went at one gym', () => {
    const up = insightsFor(state(), {}).strength.find(x => x.id === ROW)
    expect([up.sessions, up.pct]).toEqual([2, 10])
    // One session at each gym is no trend.
    expect(insightsFor(state({ workouts: mixed.slice(0, 2) }), {}).strength.find(x => x.id === ROW)).toBeUndefined()
    expect(insightsFor(state(), {}).strength.find(x => x.id === BENCH).sessions).toBe(4)
  })

  it('a debrief holds a workout against the last one at its gym', () => {
    const S = state()
    const { lifts, prevDate } = sessionInsights(S, mixed[3])
    expect(lifts.find(l => l.id === ROW).prev).toBeCloseTo(est(70), 1)
    expect(prevDate).toBe('2026-10-07')
    // The first time at a gym there is no total to hold it against; the bench still has its last time.
    const first = sessionInsights(state({ workouts: mixed.slice(0, 2) }), mixed[1])
    expect(first.then).toBeNull()
    expect(first.lifts.find(l => l.id === ROW).prev).toBeNull()
    expect(first.lifts.find(l => l.id === BENCH).prev).toBeGreaterThan(0)
    expect(sessionInsights(state({ splitMachines: false }), mixed[3]).prevDate).toBe('2026-10-12')
  })

  it('the first debrief at a gym is held against the time before there were gyms', () => {
    const before = workout('2026-09-28', null, 20)
    const S = state({ workouts: [before, ...mixed] })
    expect(sessionInsights(S, mixed[0]).prevDate).toBe('2026-09-28')
    expect(sessionInsights(S, mixed[0]).lifts.find(l => l.id === ROW).prev).toBeCloseTo(est(20), 1)
    // Once there is one at this gym, that one.
    expect(sessionInsights(S, mixed[2]).prevDate).toBe('2026-10-05')
  })

  it('a day with the heavier machine is no better day (daily form)', () => {
    const days = Array.from({ length: 8 }, (_, i) => workout('2026-10-' + String(10 + i), i % 2 ? 'b' : 'a', i % 2 ? 70 : 20))
    const perf = workoutPerformance(state({ workouts: days }))
    expect(perf.map(p => p.strength).filter(x => x != null).every(x => x === 1)).toBe(true)
    expect(perf.map(p => p.volume).filter(x => x != null).every(x => x === 1)).toBe(true)
    expect(perf.at(-1).volume).toBe(1)
  })
})

describe('the Coach’s own numbers (api/coach/core)', () => {
  const NOW = Date.parse('2026-10-20T12:00:00Z')
  it('knows the same exercises to be split as the app', () => {
    for (const over of [{}, { splitMachines: false }, { activeEquipId: null }, { equipProfiles: [] }, { exGym: { [ROW]: { split: false }, [BENCH]: { split: true } } }]) {
      const S = state(over)
      const differ = EXDB.filter(e => EXIDX[e.id] && isGymSplit(S, e.id) !== apiGymSplit(S, e.id)).map(e => e.id)
      expect(differ).toEqual([])
    }
  })
  it('sends the records of one gym, and never its name', () => {
    const S = state({ workouts: [workout('2026-09-01', 'a', 20), workout('2026-09-03', 'b', 70), workout('2026-10-12', 'a', 22), workout('2026-10-14', 'b', 72)] })
    const row = recordsOf(S, NOW).find(r => r.id === ROW)
    expect([row.best, row.recent, row.before, row.trendPct]).toEqual([29.3, 29.3, 26.7, 10])
    expect(recordsOf({ ...S, workouts: S.workouts.slice(0, 2).concat(S.workouts[3]) }, NOW).find(r => r.id === ROW).best).toBe(26.7)
    expect(recordsOf({ ...S, splitMachines: false }, NOW).find(r => r.id === ROW).best).toBe(96)
    expect(JSON.stringify(recordsOf(S, NOW))).not.toContain('Gym')
  })
})
