// What a model run will actually do, in a form the confirm card can show and the
// person can correct before anything is submitted. Phase 4 of the expert-workflow
// design: a cluster job costs real time, so it is never submitted on parameters
// the person has not seen.
//
// Pure: the manifest's parameter schema in, rows out; no bridge, no store.

const label = (spec, key) => spec?.title?.en || spec?.title || key;

/** The rows of the confirm card: one per parameter the run will use. */
export function describeRunParams(input = {}, manifest, enums = {}) {
  const properties = manifest?.parameters?.properties || {};
  const rows = [];
  for (const [key, spec] of Object.entries(properties)) {
    const list = spec['x-enum-from'] && enums[spec['x-enum-from']];
    const options = Array.isArray(spec.enum) ? spec.enum.map(id => ({id, name: id}))
      : Array.isArray(list) ? list.map(item => ({id: item.id ?? item, name: item.name ?? item.id ?? item})) : null;
    const value = input[key];
    rows.push({
      key, label: label(spec, key), type: spec.type === 'integer' || spec.type === 'number' ? 'number' : options ? 'choice' : 'text',
      value: value === undefined || value === null ? '' : value,
      unit: spec['x-unit'] || '', min: spec.minimum, max: spec.maximum, options,
      set: value !== undefined && value !== null && value !== '',
    });
  }
  // Anything the model passed that the manifest does not describe is still shown.
  for (const [key, value] of Object.entries(input)) {
    if (key === 'preferred_location' || key === 'location' || properties[key]) continue;
    rows.push({key, label: key, type: 'text', value, unit: '', options: null, set: true, extra: true});
  }
  return rows;
}

/** One line under the card's title: the parameters the person will recognise. */
export function runSummary(rows, limit = 3) {
  return rows.filter(row => row.set).slice(0, limit)
    .map(row => `${row.label} ${row.value}${row.unit ? ' ' + row.unit : ''}`).join(' · ');
}

const clamp = (value, min, max) => Math.min(Math.max(value, min ?? -Infinity), max ?? Infinity);

/**
 * The person's edits on the card, applied to the call the model made. A number
 * outside the manifest's range is pulled back into it rather than refused, and an
 * unknown key is ignored, so a card edit can never submit something invalid.
 */
export function applyParamEdits(input = {}, edits = {}, manifest) {
  const properties = manifest?.parameters?.properties || {};
  const next = {...input};
  for (const [key, raw] of Object.entries(edits)) {
    const spec = properties[key];
    if (!spec && !(key in input)) continue;
    if (raw === '' || raw === null || raw === undefined) { delete next[key]; continue; }
    if (spec && (spec.type === 'integer' || spec.type === 'number')) {
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      next[key] = clamp(spec.type === 'integer' ? Math.round(value) : value, spec.minimum, spec.maximum);
      continue;
    }
    if (spec && Array.isArray(spec.enum) && !spec.enum.includes(raw)) continue;
    next[key] = raw;
  }
  return next;
}

/** What changed between the model's call and what will run, for the step card. */
export function editedKeys(input = {}, next = {}) {
  return [...new Set([...Object.keys(input), ...Object.keys(next)])]
    .filter(key => String(input[key] ?? '') !== String(next[key] ?? ''));
}
