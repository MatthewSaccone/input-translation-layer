// A local, read-only metadata view. This is not a job result or an LLM turn.
const names = ['molecules.sdf','molecules.smi','molecules_grid.png','samples.json','samples.xyz'];
const runId = /^[0-9]{8}T[0-9]{6}_[0-9]{6}Z$/;
const sizes = value => Number.isSafeInteger(value) && value >= 0;
const statuses = ['present','empty','unavailable'];
const availability = {
  observed_in_current_scan: 'Observed in current directory scan',
  not_observed_in_current_scan: 'Not observed in current scan',
  current_availability_unknown: 'Current availability unknown',
};
function projectInventory(inv, kind) {
  if (inv === null) return null;
  if (!inv || inv.kind !== kind || !Array.isArray(inv.artifacts) || inv.artifacts.length !== names.length) throw Error('Invalid experiment inventory');
  const artifacts = names.map(name => {
    const matches = inv.artifacts.filter(a => a?.name === name);
    const a = matches[0];
    if (matches.length !== 1 || !statuses.includes(a.status) ||
        (a.status === 'present' ? !sizes(a.size_bytes) || a.size_bytes === 0 : a.status === 'empty' ? a.size_bytes !== 0 : a.size_bytes !== null)) throw Error('Invalid artifact metadata');
    return {name, status: a.status, size_bytes: a.size_bytes};
  });
  const count = artifacts.filter(a => a.status === 'present').length;
  const total = artifacts.reduce((sum, a) => sum + (a.size_bytes ?? 0), 0);
  if (!sizes(total) || inv.artifact_count !== count || inv.expected_count !== names.length || inv.total_bytes !== total) throw Error('Inconsistent experiment inventory');
  return {kind, artifact_count: count, expected_count: names.length, total_bytes: total, artifacts};
}
export function observedResults(payload) {
  if (!payload || payload.source !== 'standalone_metadata' || payload.schema_version !== '1.0' || payload.execution_enabled !== false || payload.scientific_validation !== 'not_assessed' || !Array.isArray(payload.records) || typeof payload.truncated !== 'boolean') throw Error('Unexpected experiment response');
  const records = payload.records.map(r => {
    if (r?.algorithm_id !== 'rl_diffusion' || r.origin !== 'standalone_directory' || typeof r.run_id !== 'string' || !runId.test(r.run_id) || r.execution_status !== 'not_tracked' || r.scientific_validation !== 'not_assessed' || !Object.hasOwn(availability,r.availability)) throw Error('Unexpected experiment record');
    const current = projectInventory(r.current_inventory, 'current_scan');
    const saved = projectInventory(r.saved_inventory, 'saved_observation');
    if ((!current && !saved) || Boolean(current) !== (r.availability === 'observed_in_current_scan')) throw Error('Inconsistent experiment availability');
    const token = r.saved_reference_token;
    if (token != null && (!saved || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token))) throw Error('Invalid saved observation reference');
    return {run_id:r.run_id, availability:availability[r.availability], current, saved, ...(token ? {savedReferenceToken:token} : {})};
  });
  if (new Set(records.map(r=>r.run_id)).size !== records.length) throw Error('Duplicate experiment records');
  records.sort((a,b)=>b.run_id.localeCompare(a.run_id));
  return {records, truncated:payload.truncated, scanAvailable:payload.live_status==='ok', savedAvailable:payload.saved_status==='ok'};
}
export function observedResultLines(record) {
  const lines = [`Run ID: ${record.run_id}`,record.availability,'Execution: external to platform; not tracked','Scientific validation: not assessed'];
  for (const [label, inv] of [['Current scan',record.current],['Saved observation (historical)',record.saved]]) {
    if (!inv) {lines.push(`${label}: unavailable`);continue;}
    lines.push(`${label}: ${inv.artifact_count}/${inv.expected_count} non-empty files, ${inv.total_bytes.toLocaleString('en-US')} bytes`);
    for (const a of inv.artifacts) lines.push(`${a.name}: ${a.status}${a.size_bytes===null?'':` · ${a.size_bytes.toLocaleString('en-US')} bytes`}`);
  }
  return lines;
}
