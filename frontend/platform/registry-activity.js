import {packagesMarkup} from './managed-packages.js';
// Read-only summaries. Runtime observations are not authorization or validation.
const esc=v=>String(v??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const words=v=>String(v??'unknown').replaceAll('_',' ');
const bool=v=>v===true?'Yes':v===false?'No':'Unknown';
const fields=entries=>`<dl class="output-fields">${entries.map(([label,value])=>`<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>`;
export function registryMarkup(a){
  const o=a.runtime_observation;
  const checks=[['Observed runtime status',words(o.status)],['Native readiness reported',bool(o.native_ready)]];
  if(Object.hasOwn(o,'preview'))checks.push(['Service preview mode',bool(o.preview)],['Missing checks',o.missing_count]);
  if(Object.hasOwn(o,'verified_count'))checks.push(['Bundle files verified',`${o.verified_count}/${o.expected_count}`],['Private interpreter detected',bool(o.private_environment_present)]);
  const scope=a.native_scope;
  const native=scope?`<h3>Native interface scope</h3>${fields([['Reference scope',words(scope.scope)],['Native argument mapping','Not implemented'],...scope.operations.map(o=>[o.review_operation,words(o.compatibility)])])}`:'';
  return `<article class="detail-panel"><h2>${esc(a.name)}</h2>${fields([['Reference package',a.reference_package],['Integration method',words(a.integration_method)],['Native compatibility',words(a.compatibility)],...checks,['Resource compatibility','Not assessed'],['Execution through this platform','Disabled']])}${native}<h3>Accepted review operations</h3>${a.review_contracts.map(c=>`<section class="detail-panel"><h3>${esc(c.operation)}</h3>${fields([['Review parameters',c.parameters.join(', ')||'None'],['Required review inputs',c.required_inputs.join(', ')||'None'],['Allowed review inputs',c.allowed_inputs.join(', ')||'None'],['Registered metadata by input role',Object.entries(c.resource_metadata_counts).map(([k,v])=>`${k}: ${v}`).join(', ')||'None']])}</section>`).join('')}</article>`;
}
export function filterActivity(records,query='',kind='all'){
  const q=query.trim().toLowerCase();return records.filter(r=>(kind==='all'||r.kind===kind)&&[r.source_id,r.algorithm_id,r.status].some(v=>String(v??'').toLowerCase().includes(q)));
}
export function activityMarkup(r){
  const mock=r.kind==='mock_review';
  return `<article class="detail-panel"><h2>${esc(r.source_id)}</h2><p>${mock?'Mock review · simulated, no model invoked':'Standalone observation · not a platform job'}</p>${fields([['Algorithm',r.algorithm_id],['Status',words(r.status)],['Operation',r.operation??'Not recorded'],[mock?'Job updated (UTC)':'Directory timestamp (UTC)',r.timestamp],['Artifact count',mock?'Not applicable':r.artifact_count],['Artifact observation',mock?'Not applicable':words(r.artifact_observation)],['Scientific validation',mock?'Not applicable':'Not assessed']])}<a class="text-action" href="${mock?'/review.html':'#experiment-results'}">${mock?'Open mock review history':'Open experiment results'}</a></article>`;
}
function validResponse(data,key){return data?.schema_version==='1.0'&&data.execution_enabled===false&&Array.isArray(data[key]);}
export function renderRegistry(root,heading,client){
  root.innerHTML=heading+`<div class="notice">Review capabilities are derived from the validator. Resource counts represent logical registrations only. Native execution is disabled.</div><section class="detail-panel" style="margin-top:16px"><button id="registry-refresh" type="button">Refresh registry</button><p id="registry-status" role="status">Loading…</p><div id="registry-list" class="standalone-run-list"></div></section>`;
  const button=root.querySelector('#registry-refresh'),status=root.querySelector('#registry-status'),list=root.querySelector('#registry-list');
  button.onclick=async()=>{button.disabled=true;list.replaceChildren();status.textContent='Checking registered integrations…';try{const data=await client.algorithmRegistry();if(!validResponse(data,'algorithms'))throw Error();list.innerHTML=(data.algorithms.map(registryMarkup).join('')||'<p>No algorithms registered.</p>')+'<h2>Local package declarations</h2>'+packagesMarkup(data.registered_packages);status.textContent=`${data.algorithms.length} registered review integrations · runtime observations only`;}catch{status.textContent='Unable to retrieve algorithm registry.';}finally{button.disabled=false;}};button.click();
}
export function renderActivity(root,heading,client){
  root.innerHTML=heading+`<div class="notice">This combines separate read-only histories. Mock status never represents scientific execution; standalone directory timestamps are not job completion times.</div><section class="detail-panel" style="margin-top:16px"><button id="activity-refresh" type="button">Refresh history</button><div class="search-row"><label>Search ID, algorithm or status <input id="activity-query" type="search"></label><label>Record type <select id="activity-kind"><option value="all">All</option><option value="mock_review">Mock reviews</option><option value="standalone_observation">Standalone observations</option></select></label></div><p id="activity-status" role="status">Loading…</p><div id="activity-list" class="standalone-run-list"></div></section>`;
  const el=id=>root.querySelector('#'+id),button=el('activity-refresh'),status=el('activity-status'),list=el('activity-list'),query=el('activity-query'),kind=el('activity-kind');let data=null;
  const draw=()=>{if(!data)return;const shown=filterActivity(data.records,query.value,kind.value);status.textContent=`${shown.length} of ${data.records.length} records · standalone scan: ${data.standalone_live_status} · saved history: ${data.standalone_saved_status}${data.mock_truncated||data.standalone_truncated?' · history limited':''}`;list.innerHTML=shown.map(activityMarkup).join('')||'<p>No matching records.</p>';};
  query.oninput=draw;kind.onchange=draw;button.onclick=async()=>{button.disabled=true;data=null;list.replaceChildren();status.textContent='Loading activity…';try{const response=await client.experimentActivity();if(!validResponse(response,'records'))throw Error();data=response;draw();}catch{data=null;status.textContent='Unable to retrieve activity history.';}finally{button.disabled=false;}};button.click();
}
