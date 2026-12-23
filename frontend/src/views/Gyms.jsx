// Settings → Gyms (#2014): the places you train, each an equipment profile (lib/gym-inventory.ts).
// Which one you are at, which numbers follow it, and the list itself. What the active one has to
// load is Settings → Equipment.
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { nameIn, said } from '../lib/a11y-name.js'
import { activeGym, gymLabel, gymsOf } from '../lib/gym-inventory.ts'
import { switchToGym } from '../lib/gym-auto.js'
import { MACHINE_EQ, machinesSummary } from '../lib/machine-kinds.js'
import { confirmSheet, equipmentProfileSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Section, Row, SelectRow, Switch } from '../components/ui.jsx'

// "9 equipment types · 14 machines": what a gym has, in one line (the machines, #923, in their own words).
function gymLine(p) {
  const types = (p.equipment || []).filter(e => !MACHINE_EQ.includes(e)).length
  return t('{0} equipment types', types) + ' · ' + machinesSummary(p)
}

// The gym that takes over when gym `id` is removed: the next one when it is the active one, or none.
const nextAfter = (S, id) => (S.activeEquipId === id && gymsOf(S).find(p => p.id !== id)) || null

/** Whether the machines and cables switch has something to do: two gyms, or it was left on. */
export const splitShown = S => gymsOf(S).length > 1 || (S.splitMachines === true && gymsOf(S).length > 0)

export function GymsPage() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const gyms = gymsOf(S)
  // Each gym has its own plates, dumbbells, bars and stacks (#808): switching here switches all of
  // it, a running workout too.
  const gym = activeGym(S)
  const running = !!S.active && !S.active.editingWorkoutId && !S.active.backfill
  const moves = t('Sets you haven’t done yet move onto the plates, dumbbells and stacks there.')
  const pickGym = id => {
    const g = gyms.find(p => p.id === id)
    if (!g || id === S.activeEquipId) return
    const pick = () => switchToGym(id)
    // With a workout running its open sets move, so it asks first, as the workout's header does.
    if (!running) { pick(); return }
    confirmSheet({
      title: t('Switch to {0}?', gymLabel(g)),
      message: moves,
      confirmText: t('Switch'),
      onConfirm: pick,
    })
  }
  // Removing the active gym makes the next one active, with its own lists.
  const remove = p => {
    const to = running && nextAfter(S, p.id)
    const gone = t('"{0}" and its equipment list will be removed.', gymLabel(p))
    confirmSheet({
      title: t('Remove this gym?'), message: to ? gone + ' ' + nameIn(gymLabel(to), moves) : gone,
      confirmText: t('Remove'), danger: true,
      onConfirm: () => {
        const next = nextAfter(useStore.getState().S, p.id)
        if (next) switchToGym(next.id)
        update(s => {
          s.equipProfiles = (s.equipProfiles || []).filter(x => x.id !== p.id)
          if (s.activeEquipId === p.id) s.activeEquipId = null
          if (s.invGym === p.id) delete s.invGym
        })
      },
    })
  }
  return <>
    {gyms.length > 0 && <Section footer={t('Plates, dumbbells, bars and machine stacks are kept per gym. Switch gyms and all of it switches.')}>
      <SelectRow icon="house" iconTint="var(--blue)" title={t('Active gym')} value={gym?.id || ''} onChange={pickGym}
        options={[...(gym ? [] : [{ value: '', label: t('Pick a gym') }]), ...gyms.map(p => ({ value: p.id, label: gymLabel(p) }))]} />
      {/* Every machine and cable kept per gym at once (lib/gym-split.js). */}
      {splitShown(S) && <Row icon="mapPin" iconTint="var(--indigo)" title={t('Machines and cables per gym')}
        subtitle={t('Last time, the next weight and records follow the gym. Free weights stay shared.')}>
        <Switch aria-label={t('Machines and cables per gym')} checked={S.splitMachines === true} onChange={v => update(s => { s.splitMachines = v })} />
      </Row>}
    </Section>}
    <Section title={t('Your gyms')} footer={gyms.length ? undefined : t('Train in more than one place? Add a profile for each gym and each keeps its own plates, dumbbells and bars.')}>
      {gyms.map(p => (
        // Two buttons side by side, as a routine slot's backups are: a button may not hold another.
        <div key={p.id} className="lrow backup-row">
          <button type="button" className="backup-open" onClick={() => equipmentProfileSheet(p)}>
            <span className="lrow-i" style={{ '--tint': 'var(--teal)' }}><Icon name="house" /></span>
            <span className="lrow-m"><span className="lrow-t">{gymLabel(p)}</span><span className="lrow-s">{gymLine(p)}</span></span>
            <Icon name="chevronRight" className="lrow-c" />
          </button>
          <button type="button" className="iconbtn" aria-label={t('Delete {0}', said(gymLabel(p)))} onClick={() => remove(p)}><Icon name="trash" /></button>
        </div>
      ))}
      <Row icon="plus" iconTint="var(--acc)" title={t('Add a gym')} accessory="chevron" onClick={() => equipmentProfileSheet(null)} />
    </Section>
  </>
}
