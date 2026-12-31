// Parking rules, written against a small interface so they can be tested without AWS.
export const TAG = 'nightshift';
export const SAVED = 'nightshift-desired';

/** Returns what to change for one service, or null to leave it alone. */
export function plan(action, service) {
  if (service.tags[TAG] !== 'true') return null;
  if (action === 'park') return service.desired > 0 ? { desired: 0, save: service.desired } : null;
  const saved = Number(service.tags[SAVED]);
  // Someone who scaled a parked service up by hand keeps their setting
  return service.desired === 0 && Number.isInteger(saved) && saved > 0 ? { desired: saved } : null;
}

export async function shift(action, api) {
  if (action !== 'park' && action !== 'wake') throw new Error('Action must be park or wake');
  const changed = [];
  const failed = [];
  for (const service of await api.list()) {
    const change = plan(action, service);
    if (!change) continue;
    try {
      // Record the size before scaling down, so it can never be lost
      if (change.save) await api.save(service, change.save);
      await api.scale(service, change.desired);
      changed.push({ service: service.name, from: service.desired, to: change.desired });
    } catch (error) {
      failed.push({ service: service.name, error: error.message });
    }
  }
  return { action, changed, failed };
}
