// Administrative review and metadata export only. No artifact contents or scientific scores.
export const reviewLabels={unreviewed:'Not reviewed',metadata_reviewed:'Metadata reviewed',follow_up:'Needs follow-up'};
const safeName=/^[0-9]{8}T[0-9]{6}_[0-9]{6}Z$/;
export function compareInventories(current,saved){
  if(!current||!saved)return {state:'unavailable',changes:[]};
  const a=new Map(current.artifacts.map(x=>[x.name,x])), b=new Map(saved.artifacts.map(x=>[x.name,x]));
  const changes=[];
  for(const name of [...new Set([...a.keys(),...b.keys()])].sort()){
    const now=a.get(name),old=b.get(name);
    if(!now||!old||now.status!==old.status||now.size_bytes!==old.size_bytes)changes.push({name,before:old?{status:old.status,size_bytes:old.size_bytes}:null,after:now?{status:now.status,size_bytes:now.size_bytes}:null});
  }
  return {state:changes.length?'changed':'matches',changes};
}
const projectInventory=o=>o?{kind:o.kind,inventory_status:o.inventory_status,artifact_count:o.artifact_count,expected_count:o.expected_count,total_bytes:o.total_bytes,artifacts:o.artifacts.map(a=>({name:a.name,format:a.format,category:a.category,status:a.status,size_bytes:a.size_bytes}))}:null;
export function metadataReport(r){
  if(!safeName.test(r.run_id))throw Error('Invalid record ID');
  return {schema_version:'1.0',report_type:'standalone_inventory_metadata',run_id:r.run_id,algorithm_id:r.algorithm_id,origin:r.origin,directory_timestamp_utc:r.directory_timestamp_utc,availability:r.availability,execution_status:'not_tracked',scientific_validation:'not_assessed',configuration_status:'not_recorded',first_observed_at:r.first_observed_at,last_observed_at:r.last_observed_at,current_inventory:projectInventory(r.current_inventory),saved_inventory:projectInventory(r.saved_inventory),comparison:compareInventories(r.current_inventory,r.saved_inventory)};
}
export function downloadMetadata(r){
  const report=metadataReport(r), url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`experiment-${report.run_id}-metadata.json`;document.body.append(a);
  try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
