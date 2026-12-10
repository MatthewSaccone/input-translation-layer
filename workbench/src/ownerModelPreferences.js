// Local account resource preferences only. No installation or execution operations.
const IDS = new Map([['mac-amp','mac_amp'],['rl-diffusion','rl_diffusion']]);
export const ownerResourceId = modelId => IDS.get(modelId) ?? null;

export function modelPreferenceFromInventory(body, modelId) {
  const id = ownerResourceId(modelId);
  if (!id) throw Error('Catalog-only model');
  if (!Array.isArray(body?.resources)) throw Error('Invalid inventory');
  const rows = body.resources.filter(row => row?.id === id);
  if (rows.length !== 1 || typeof rows[0].saved !== 'boolean' ||
      typeof rows[0].directory_present !== 'boolean') throw Error('Invalid inventory entry');
  return {saved: rows[0].saved, directoryPresent: rows[0].directory_present};
}

export async function readModelPreference(modelId, fetcher = globalThis.fetch, signal) {
  if (!ownerResourceId(modelId)) throw Error('Catalog-only model');
  const response = await fetcher('/api/hulab/owner-resources', {method:'GET', credentials:'same-origin', cache:'no-store', signal});
  if (!response.ok) throw Error('Inventory unavailable');
  return modelPreferenceFromInventory(await response.json(), modelId);
}

export async function saveModelPreference(modelId, saved, fetcher = globalThis.fetch, signal) {
  const id = ownerResourceId(modelId);
  if (!id || typeof saved !== 'boolean') throw Error('Invalid preference');
  const response = await fetcher('/api/hulab/owner-resources/' + id, {
    method:'PUT', credentials:'same-origin', cache:'no-store', signal,
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({saved}),
  });
  if (!response.ok) throw Error('Preference unavailable');
  const preference = modelPreferenceFromInventory(await response.json(), modelId);
  if (preference.saved !== saved) throw Error('Preference not confirmed');
  return preference;
}
