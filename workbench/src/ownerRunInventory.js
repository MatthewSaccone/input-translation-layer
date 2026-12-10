// Read-only metadata contract; never accept an artifact URL or arbitrary directory.
export async function readRunInventory(fetcher=globalThis.fetch,signal){
  const response=await fetcher('/api/hulab/owner-run-inventory',{method:'GET',credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)throw Error('Inventory unavailable');
  const b=await response.json();
  if(b?.execution_enabled!==false||b.scientific_validation!=='not_assessed'||!Array.isArray(b.runs)||b.runs.length>50||typeof b.truncated!=='boolean'||!['ok','not_configured','no_runs_directory','scan_limit_exceeded','directory_unavailable'].includes(b.status))throw Error('Invalid inventory');
  for(const r of b.runs){
    if(!/^[0-9]{8}T[0-9]{6}_[0-9]{6}Z$/.test(r.run_id)||typeof r.directory_timestamp_utc!=='string'||!Array.isArray(r.artifacts)||r.artifacts.length>5||!Number.isInteger(r.artifact_count)||!Number.isInteger(r.expected_count))throw Error('Invalid record');
    for(const a of r.artifacts)if(typeof a.name!=='string'||!['present','empty','unavailable'].includes(a.status)||!(a.size_bytes===null||(Number.isSafeInteger(a.size_bytes)&&a.size_bytes>=0)))throw Error('Invalid artifact');
  }
  return b;
}
