import {reviewLabels,compareInventories,downloadMetadata} from './experiment-review-tools.js';
// Metadata only. Never dereference artifact paths or interpret scientific contents.
const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const availability={observed_in_current_scan:'Observed in current scan',not_observed_in_current_scan:'Not observed in current scan',current_availability_unknown:'Current availability unknown'};
export function filterResults(records,query='',mode='all') {
  const q=query.trim().toLowerCase();
  return records.filter(r=>(!q||r.run_id.toLowerCase().includes(q))&&
    (mode==='all'||(mode==='saved'&&r.saved_inventory!==null)||
     (mode==='current'&&r.current_inventory!==null)));
}
function inventoryMarkup(record,label){
  if(!record)return `<section class="detail-panel"><h3>${esc(label)}</h3><p>No observation available.</p></section>`;
  return `<section class="detail-panel"><h3>${esc(label)}</h3><p>${esc(record.artifact_count)}/${esc(record.expected_count)} non-empty expected files · ${esc(record.total_bytes)} bytes</p><dl class="output-fields">${record.artifacts.map(a=>`<dt>${esc(a.name)} · ${esc(a.format)}</dt><dd>${esc(a.status)}${a.size_bytes===null?'':' · '+esc(a.size_bytes)+' bytes'}</dd>`).join('')}</dl></section>`;
}
function reviewMarkup(r){
  const review=r.administrative_review;
  if(!r.saved_inventory)return '<p>Save an observation before adding administrative notes.</p>';
  return `<form class="experiment-review-form" data-run-id="${esc(r.run_id)}" data-revision="${esc(review?.revision??0)}"><h3>Administrative review</h3><p>Local notes only; not scientific validation. Do not include secrets or scientific data. Notes are not sent to the language model.</p><label>Review status <select name="label">${Object.entries(reviewLabels).map(([value,label])=>`<option value="${value}"${(review?.label??'unreviewed')===value?' selected':''}>${label}</option>`).join('')}</select></label><label>Notes <textarea name="note" maxlength="1000" rows="3">${esc(review?.note??'')}</textarea></label><p>Last edited: <span class="review-timestamp">${esc(review?.updated_at)}</span></p><button type="submit">Save review</button><p role="status" class="review-message"></p></form>`;
}
function comparisonMarkup(r){
  const comparison=compareInventories(r.current_inventory,r.saved_inventory);
  if(comparison.state==='unavailable')return '<p>Comparison unavailable: both observations are required.</p>';
  if(comparison.state==='matches')return '<p>Current and saved file names, sizes and availability match. Contents are not compared.</p>';
  const state=x=>x?`${x.status} · ${x.size_bytes??'unknown'} bytes`:'Not listed';
  return `<section class="detail-panel"><h3>Inventory changes</h3><dl class="output-fields">${comparison.changes.map(c=>`<dt>${esc(c.name)}</dt><dd>${esc(state(c.before))} → ${esc(state(c.after))}</dd>`).join('')}</dl></section>`;
}
export function resultMarkup(r){
  return `<article class="detail-panel"><h2>${esc(r.run_id)}</h2><p>RL-Diffusion · Standalone directory</p><dl class="output-fields"><dt>Current availability</dt><dd>${esc(availability[r.availability]||'Unknown')}</dd><dt>Directory timestamp (UTC)</dt><dd>${esc(r.directory_timestamp_utc)}</dd><dt>First saved observation</dt><dd>${esc(r.first_observed_at)}</dd><dt>Last saved observation</dt><dd>${esc(r.last_observed_at)}</dd><dt>Execution status</dt><dd>Not tracked by platform</dd><dt>Configuration</dt><dd>Not recorded</dd><dt>Scientific validation</dt><dd>Not assessed</dd></dl><div class="detail-grid">${inventoryMarkup(r.current_inventory,'Current scan')}${inventoryMarkup(r.saved_inventory,'Saved observation')}</div>${comparisonMarkup(r)}<button type="button" data-export-run="${esc(r.run_id)}">Export metadata (JSON)</button>${reviewMarkup(r)}</article>`;
}
export function previousLocationsMarkup(history){
  if(!history||!Array.isArray(history.collections))return '<p>Previous location history unavailable.</p>';
  return '<p>Saved records from other local source locations. These files are not scanned or attributed to the selected package. Read-only; collection numbers are display labels, not permanent IDs.</p>'+(history.truncated?'<p>History limited to 50 records.</p>':'')+(history.collections.length?history.collections.map(c=>`<section class="detail-panel"><h3>Other location ${esc(c.collection_number)}</h3>${c.records.map(r=>`<article class="detail-panel"><h4>${esc(r.run_id)}</h4><p>Last saved: ${esc(r.last_observed_at)}</p><p>Current availability unknown · Scientific validation not assessed</p>${inventoryMarkup(r.saved_inventory,'Saved observation')}${r.administrative_review?`<h4>Saved administrative review</h4><p>${esc(reviewLabels[r.administrative_review.label]??'Unknown')} · Revision ${esc(r.administrative_review.revision)}</p><p>${esc(r.administrative_review.note)}</p>`:'<p>No administrative review.</p>'}</article>`).join('')}</section>`).join(''):'<p>No saved records from other locations.</p>');
}
export function interfaceMarkup(report){
  return `<p>Reference: ${esc(report.reference_package)} · standalone inference demo</p><p>Review operations: ${esc(report.review_operations.join(', '))}. Native execution compatibility is not established.</p><p>Current sampling review fields: ${esc((report.review_parameters||[]).join(', '))}. Required review resource references: ${esc((report.required_review_inputs||[]).join(', '))}.</p><dl class="output-fields">${report.findings.map(f=>`<dt>${esc(f.area)}</dt><dd>${esc(f.detail)}</dd>`).join('')}</dl>`;
}
export function renderResultsWorkspace(root,heading,client){
  root.innerHTML=heading+`<div class="notice">Standalone metadata only. File presence is not scientific validation or platform execution. Scientific contents are not opened.</div><section class="detail-panel" style="margin-top:16px"><div class="settings-row"><button id="refresh-results" type="button">Refresh results</button><a class="secondary" href="#standalone-runs">Save observations</a><a class="secondary" href="/review.html">Mock review jobs</a></div><div class="search-row"><label>Search run ID <input id="result-query" type="search"></label><label>Show <select id="result-mode"><option value="all">All observations</option><option value="current">Current scan</option><option value="saved">Saved records</option></select></label></div><p id="results-status" role="status">Loading…</p><div id="result-list" class="standalone-run-list"></div></section><section class="detail-panel" style="margin-top:16px"><h2>Previous package locations</h2><div id="previous-locations" role="status">Loading…</div></section><section class="detail-panel" style="margin-top:16px"><h2>RL-Diffusion interface compatibility</h2><p id="interface-status" role="status">Loading…</p><div id="interface-findings"></div></section>`;
  const el=id=>root.querySelector('#'+id);
  const refresh=el('refresh-results'),query=el('result-query'),mode=el('result-mode'),status=el('results-status'),list=el('result-list'),interfaceStatus=el('interface-status'),findings=el('interface-findings');
  const previous=el('previous-locations');
  let data=null;
  function draw(){if(!data)return;const shown=filterResults(data.records,query.value,mode.value);status.textContent=`${shown.length} of ${data.records.length} records · current scan: ${data.live_status} · saved history: ${data.saved_status}${data.truncated?' · observations limited; some runs may not be listed':''}`;list.innerHTML=shown.length?shown.map(resultMarkup).join(''):'<p>No matching records.</p>';}
  list.onclick=event=>{const button=event.target.closest('button[data-export-run]');if(!button||!data)return;const r=data.records.find(r=>r.run_id===button.dataset.exportRun);if(r){try{downloadMetadata(r);}catch{status.textContent='Unable to export metadata.';}}};
  let saving=false;
  list.onsubmit=async event=>{const form=event.target;if(!form.matches('.experiment-review-form'))return;event.preventDefault();if(saving||!data)return;const r=data.records.find(r=>r.run_id===form.dataset.runId);if(!r)return;const message=form.querySelector('.review-message'),button=form.querySelector('button');const fields=new FormData(form);saving=true;button.disabled=true;form.elements.label.disabled=true;form.elements.note.disabled=true;refresh.disabled=true;query.disabled=true;mode.disabled=true;
    try{const saved=await client.saveExperimentReview(r.run_id,Number(form.dataset.revision),fields.get('label'),fields.get('note'));r.administrative_review=saved;form.dataset.revision=String(saved.revision);form.querySelector('.review-timestamp').textContent=saved.updated_at;message.textContent='Review saved locally.';}
    catch(e){message.textContent=e.message||'Unable to save review.';}
    finally{saving=false;button.disabled=false;form.elements.label.disabled=false;form.elements.note.disabled=false;refresh.disabled=false;query.disabled=false;mode.disabled=false;}
  };
  query.oninput=draw;mode.onchange=draw;
  refresh.onclick=async()=>{refresh.disabled=true;data=null;status.textContent='Loading experiment metadata…';list.replaceChildren();previous.textContent='Loading previous location history…';interfaceStatus.textContent='Loading interface review…';findings.replaceChildren();
    try{const [results,review]=await Promise.allSettled([client.experimentResults(),client.rlDiffusionInterfaceReview()]);
      if(results.status==='fulfilled'){try{if(results.value.schema_version!=='1.0'||!Array.isArray(results.value.records))throw Error();data=results.value;draw();previous.innerHTML=previousLocationsMarkup(data.previous_locations);}catch{data=null;status.textContent='Invalid results response.';previous.textContent='Previous location history unavailable.';}}
      else {status.textContent='Unable to retrieve experiment metadata.';previous.textContent='Previous location history unavailable.';}
      if(review.status==='fulfilled'){try{findings.innerHTML=interfaceMarkup(review.value);interfaceStatus.textContent='Static compatibility review · no native execution.';}catch{interfaceStatus.textContent='Invalid interface review response.';}}
      else interfaceStatus.textContent='Unable to retrieve interface review.';
    }finally{refresh.disabled=false;}
  };refresh.click();
}
