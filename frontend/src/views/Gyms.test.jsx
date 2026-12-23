// @vitest-environment happy-dom
// Settings → Gyms (#2014): the places you train on a page of their own, out of Equipment.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('../lib/api.js', async orig => ({ ...(await orig()), api: vi.fn(() => Promise.resolve({})) }))
vi.mock('react-router-dom', async orig => ({ ...(await orig()), useNavigate: () => () => {}, useLocation: () => ({ pathname: '/settings', search: '' }) }))

import { useStore, DEF } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from '../components/ui.jsx'
import { GymsPage } from './Gyms.jsx'
import { PAGES, pageTrail, searchSettings } from './settings-pages.js'

globalThis.__APP_VERSION__ ??= 'test'
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const plates = n => ({ kg: { 20: n, _ts: 5 } })
const gym = (id, name, n = 1) => ({ id, name, equipment: ['barbell'], plates: plates(n), dumbbells: {}, barDefaults: {}, stackWeights: {} })
let host, root, toast
const S = () => useStore.getState().S
const mount = over => {
  useStore.setState({ S: { ...structuredClone(DEF), ...over } })
  act(() => root.render(<GymsPage />))
}
const two = over => ({ equipProfiles: [gym('a', 'Basic', 1), gym('b', 'Iron', 3)], activeEquipId: 'a', invGym: 'a', plates: plates(1), ...over })
const titles = () => [...host.querySelectorAll('.lrow .lrow-t')].map(e => e.textContent)
const rowTitled = title => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
// The sheet opened last, on screen: its text, and a tap on a button in it.
const sheet = fn => {
  const el = document.createElement('div'); document.body.appendChild(el)
  const r = createRoot(el), top = useUI.getState().sheets.at(-1)
  act(() => r.render(top.render(() => {})))
  try { return fn(el) } finally { act(() => r.unmount()); el.remove() }
}
const tap = (el, label) => act(() => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === label).click())

beforeEach(() => {
  bindUI(useUI)
  toast = vi.fn()
  useUI.setState({ sheets: [], toast })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('Settings → Gyms', () => {
  it('with none yet, says what a gym is for and offers the first', () => {
    mount()
    expect(titles()).toEqual(['Add a gym'])
    expect(host.textContent).toContain('Train in more than one place?')
    act(() => rowTitled('Add a gym').click())
    sheet(el => expect(el.querySelector('h3').textContent).toBe('Add a gym'))
  })

  it('has the active one, what follows it, and the list', () => {
    mount(two())
    expect(titles()).toEqual(['Active gym', 'Machines and cables per gym', 'Basic', 'Iron', 'Add a gym'])
    expect(rowTitled('Active gym').querySelector('.lrow-v').textContent).toBe('Basic')
    // The row's two buttons sit side by side: a button may not hold another.
    expect(host.querySelector('button button')).toBeNull()
    act(() => rowTitled('Iron').querySelector('button').click())
    sheet(el => {
      expect(el.querySelector('h3').textContent).toBe('Your gym')
      expect(el.querySelector('input').value).toBe('Iron')
    })
  })

  it('removing the active gym moves on to the next, a running workout too, and says so', () => {
    const entry = { id: '0025', target: { sets: 2, reps: 5, weight: 60, mode: 'reps' }, sets: [{ w: 60, r: 5, done: true }, { w: 60, r: 5, done: false }] }
    mount(two({ exGym: { '0025': { split: true, _ts: 1 } },
      workouts: [{ id: 'w', d: '2026-10-01', start: 1, end: 2, name: 'Push', gym: { id: 'b', name: 'Iron' }, entries: [{ ...entry, sets: [{ w: 100, r: 5, done: true }, { w: 100, r: 5, done: true }] }] }],
      active: { id: 's', d: '2026-10-05', start: 1, name: 'Push', entries: [entry] } }))
    act(() => rowTitled('Basic').querySelector('.iconbtn').click())
    sheet(el => {
      expect(el.textContent).toContain('Remove this gym?')
      expect(el.textContent).toContain('Iron: Sets you haven’t done yet move onto the plates, dumbbells and stacks there.')
      tap(el, 'Remove')
    })
    expect(S().equipProfiles.map(p => p.id)).toEqual(['b'])
    expect(S().activeEquipId).toBe('b')
    expect(S().plates.kg[20]).toBe(3)
    expect(S().active.entries[0].sets.map(s => s.w)).toEqual([60, 100])
    expect(toast).toHaveBeenCalledWith('Using Iron equipment')
  })

  it('removing another gym, or the last one, switches nothing', () => {
    mount(two())
    act(() => rowTitled('Iron').querySelector('.iconbtn').click())
    sheet(el => { expect(el.textContent).not.toContain('Sets you haven’t done yet'); tap(el, 'Remove') })
    expect(S().activeEquipId).toBe('a')
    act(() => rowTitled('Basic').querySelector('.iconbtn').click())
    sheet(el => tap(el, 'Remove'))
    expect(S().equipProfiles).toEqual([])
    expect(S().activeEquipId).toBeNull()
    expect(S().plates.kg[20]).toBe(1)
    expect(toast).not.toHaveBeenCalled()
  })

  it('is what the search finds, on the page', () => {
    const hits = searchSettings('gym', { profiles: true, gymSplit: true }, s => s)
    for (const title of ['Active gym', 'Machines and cables per gym', 'Add a gym']) expect(hits.find(h => h.title === title)?.page).toBe('gyms')
    expect(pageTrail('gyms', s => s)).toContain(PAGES.gyms.title)
    // On a phone too, where the reminder has a page of that name: it is found by its own.
    const phone = searchSettings('add a gym', { profiles: true, mobile: true }, s => s)
    expect(phone.filter(h => h.title === 'Add a gym').map(h => h.page)).toEqual(['gyms'])
    expect(phone.map(h => h.title)).toContain('Gym reminder')
  })
})
