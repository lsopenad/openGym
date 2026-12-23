// @vitest-environment happy-dom
// #2014: the Exercise progress card charts an exercise kept per gym one gym at a time, yours first,
// so the heavier machine at the other gym is no jump in the line. The other gyms are one pick away.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'
import { useStatsPick } from '../lib/stats-pick.ts'
import { pickFrom, pickerOptions } from './stats-pick.test-util.js'

const mocks = vi.hoisted(() => ({ charts: [], S: null }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit',
}))
vi.mock('../components/LineChart.jsx', () => ({ default: props => { mocks.charts.push(props); return null } }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const ROW = '0160', DAY = 86400000
const session = (ago, gym, w) => {
  const start = Date.now() - ago * DAY
  return {
    id: 'w' + ago, d: new Date(start).toISOString().slice(0, 10), start, end: start + 3600000, name: 'Pull',
    gym: { id: gym, name: 'Gym ' + gym.toUpperCase() },
    entries: [{ id: ROW, target: { id: ROW, sets: 1, reps: 10 }, sets: [{ w, r: 10, done: true }] }],
  }
}
let root, host
afterEach(() => { act(() => root.unmount()); host.remove(); mocks.charts = []; useStatsPick.getState().reset() })

function mount(over) {
  mocks.S = {
    body: 'male', effort: 'none', unit: 'kg', targetW: null, bodyweight: [], routines: [], exWeights: {},
    splitMachines: true, activeEquipId: 'a',
    equipProfiles: [{ id: 'a', name: 'Gym A', equipment: [] }, { id: 'b', name: 'Gym B', equipment: [] }],
    workouts: [session(20, 'a', 20), session(18, 'b', 70), session(10, 'a', 22), session(8, 'b', 72)], ...over,
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => { useStatsPick.setState({ id: ROW }) })
  act(() => root.render(<Stats />))
}
const card = () => [...host.querySelectorAll('.card')].find(c => c.querySelector('h2')?.textContent === 'Exercise progress')
const shown = () => [...card().querySelectorAll('.lrow-v')].map(v => v.textContent)
const exercise = () => shown()[0]
const line = () => mocks.charts.filter(c => c.h === 150).at(-1).points.map(p => p.y)

describe('Exercise progress, kept per gym', () => {
  it('opens on the gym you are at', () => {
    mount()
    expect(line()).toEqual([20, 22])
    expect(shown()).toContain('Gym A')
    expect(exercise()).toContain('· 22 kg')
    expect(card().textContent).toContain('Best: 22 kg')
    expect(card().querySelectorAll('[data-ex-days] .ex-day')).toHaveLength(2)
  })

  it('switches to the other gym, or to every session', () => {
    mount()
    expect(pickerOptions(card(), 'Gym')).toEqual(['Gym B', 'Gym A', 'All gyms'])
    pickFrom(card(), 'Gym', 'Gym B')
    expect(line()).toEqual([70, 72])
    expect(exercise()).toContain('· 72 kg')
    expect(card().textContent).toContain('Best: 72 kg')
    pickFrom(card(), 'Gym', 'All gyms')
    expect(line()).toEqual([20, 70, 22, 72])
  })

  it('is still on the picked gym after leaving Stats and coming back', () => {
    mount()
    pickFrom(card(), 'Gym', 'Gym B')
    act(() => root.unmount()); host.remove()
    mount()
    expect(shown()).toContain('Gym B')
    expect(line()).toEqual([70, 72])
    // Back on yours it follows you again, instead of staying on the gym this one was.
    pickFrom(card(), 'Gym', 'Gym A')
    act(() => root.unmount()); host.remove()
    mount({ activeEquipId: 'b' })
    expect(line()).toEqual([70, 72])
  })

  it('follows you to the other gym', () => {
    mount({ activeEquipId: 'b' })
    expect(line()).toEqual([70, 72])
    expect(shown()).toContain('Gym B')
  })

  it('leaves out a gym where the exercise was only skipped', () => {
    const skipped = session(3, 'a', 20)
    skipped.entries[0].sets = [{ w: 20, r: 10, done: false }]
    mount({ workouts: [session(18, 'b', 70), session(8, 'b', 72), skipped] })
    expect(line()).toEqual([70, 72])
    expect(pickerOptions(card(), 'Gym')).toEqual([])
  })

  it('offers no choice where there is none to make', () => {
    mount({ workouts: [session(20, 'a', 20), session(10, 'a', 22)] })
    expect(line()).toEqual([20, 22])
    expect(pickerOptions(card(), 'Gym')).toEqual([])
  })

  it('still offers the sessions from before there were gyms', () => {
    const { gym, ...before } = session(40, 'a', 30)
    mount({ workouts: [before, session(20, 'a', 20), session(10, 'a', 22)] })
    expect(gym.id).toBe('a')
    expect(line()).toEqual([20, 22])
    expect(pickerOptions(card(), 'Gym')).toEqual(['Gym A', 'All gyms'])
    pickFrom(card(), 'Gym', 'All gyms')
    expect(line()).toEqual([30, 20, 22])
  })

  it('shows no gym choice for an exercise compared across gyms', () => {
    mount({ splitMachines: false })
    expect(line()).toEqual([20, 70, 22, 72])
    expect(pickerOptions(card(), 'Gym')).toEqual([])
  })
})
