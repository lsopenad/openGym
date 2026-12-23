/* Which sessions of an exercise compare with each other (#988, #2014).
 *
 * The same cable row is 20 kg in one gym and 70 in the other: two machines, not a jump. The app
 * keeps such an exercise's numbers per gym, and what the Coach is told about it has to do the same.
 *
 * Copied by hand from the app's lib/gym-split.js (isGymSplit, onMachine, matchesContext and
 * progressPlace) and lib/machine-kinds.js, which this image cannot import: change both together.
 * frontend/src/lib/gym-progress.test.js holds the two against each other. Nothing here leaves with
 * the payload: the name of a gym is the person's own text and stays home.
 */
import { LIB_BY_ID } from './library.js';

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const list = v => (Array.isArray(v) ? v : []);
const MACHINE_EQ = new Set(['leverage machine', 'sled machine', 'smith machine', 'assisted']);
const brandOf = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40).toLocaleLowerCase() : '');
const gymNow = S => S?.active?.gym?.id ?? S?.active?.backfill?.gym?.id ?? S?.activeEquipId ?? null;

// This catalogue leaves out the app's `mk: 'none'` (help from a person, a stretch): no kind, no machine.
const onMachine = id => {
  const ex = LIB_BY_ID.get(id);
  return !!ex && (ex.eq === 'cable' || (MACHINE_EQ.has(ex.eq) && !!ex.mk && ex.mk !== 'cardio'));
};

/** Whether exercise `id` keeps its numbers per gym: its own switch, else the one for all machines. */
export function isGymSplit(S, id) {
  const own = isMap(S?.exGym) && isMap(S.exGym[id]) ? S.exGym[id].split : undefined;
  if (typeof own === 'boolean') return own;
  return S?.splitMachines === true && !!S.equipProfiles?.length && gymNow(S) != null && onMachine(id);
}

const placeOf = (w, en) => ({ gym: isMap(w?.gym) && w.gym.id != null ? w.gym.id : null, brand: brandOf(en?.brand) });
// Where an exercise is done at gym `gym`: the gym and the brand the person gave it there.
const placeAt = (S, id, gym) => ({ gym, brand: gym != null && isMap(S.exGym?.[id]?.brands) ? brandOf(S.exGym[id].brands[gym]) : '' });
const nowhere = at => at.gym == null && !at.brand;
const matches = (a, b) => (a.brand && b.brand ? a.brand === b.brand : a.gym != null && a.gym === b.gym);

/**
 * `(workout, entry) => boolean`: whether that entry counts when the progress of its exercise is read
 * over `workouts` (oldest first): the ones done where it is done now, else where it was done last.
 */
export function atOnePlace(S, workouts) {
  const places = new Map();
  const placeFor = id => {
    const here = placeAt(S, id, gymNow(S));
    let last = null;
    for (const w of [...list(workouts)].reverse()) for (const en of list(w?.entries)) {
      if (!en || en.id !== id || !list(en.sets).some(s => s?.done || s?.sides?.L?.done || s?.sides?.R?.done)) continue;
      const at = placeOf(w, en);
      if (matches(at, here)) return here;
      if (!last && !nowhere(at)) last = at;
    }
    return last;
  };
  return (w, en) => {
    if (!isGymSplit(S, en.id)) return true;
    if (!places.has(en.id)) places.set(en.id, placeFor(en.id));
    const at = places.get(en.id);
    // No session with a gym yet: the ones from before there were any stand in.
    return at ? matches(placeOf(w, en), at) : nowhere(placeOf(w, en));
  };
}

/**
 * `(workout, entry, running) => number | undefined`: which place an entry of a split exercise was done
 * at, numbered in the order they come up, so the Coach can tell two machines apart without the names
 * of the gyms. Undefined for an exercise that is not split and for a session from before there were
 * gyms. `running`: the workout going on now, whose gym and brands are the ones of this moment.
 */
export function placeNumbers(S) {
  const numbers = new Map();
  return (w, en, running) => {
    if (!isGymSplit(S, en.id)) return undefined;
    const at = running ? placeAt(S, en.id, w?.gym?.id ?? gymNow(S)) : placeOf(w, en);
    if (nowhere(at)) return undefined;
    const key = at.brand ? 'b:' + at.brand : 'g:' + at.gym;
    if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
    return numbers.get(key);
  };
}
