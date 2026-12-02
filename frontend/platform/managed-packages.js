// Metadata-only local package declarations. No install or launch actions.
const esc=v=>String(v??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const words=v=>String(v??'unknown').replaceAll('_',' ');
export function packageMarkup(p){
  const status=p.review_adapter_registered===true?'Review adapter registered':'Declaration only';
  return `<article class="detail-panel"><h3>${esc(p.name)}</h3><p>${esc(p.algorithm_id)} · ${esc(p.reference_release)}</p><dl class="output-fields"><dt>Location preference (next launch)</dt><dd>${esc(words(p.location_preference??'auto'))}</dd><dt>Location mode</dt><dd>${esc(words(p.location_mode))}</dd><dt>Directory observation</dt><dd>${esc(words(p.directory_status))}</dd><dt>Integration</dt><dd>${status}</dd><dt>Compatibility</dt><dd>Not assessed</dd><dt>Execution</dt><dd>Disabled</dd></dl></article>`;
}
export function packagesMarkup(packages){
  return Array.isArray(packages)?packages.map(packageMarkup).join('')||'<p>No package declarations.</p>':'<p>Package declarations are unavailable from this backend.</p>';
}
export async function loadPackageCatalog(section,client){
  section.innerHTML='<h2>Local package declarations</h2><p role="status">Loading registered metadata…</p>';
  try{
    const data=await client.algorithmRegistry();
    if(data?.schema_version!=='1.0'||data.execution_enabled!==false||!Array.isArray(data.registered_packages))throw Error('Unavailable');
    section.innerHTML='<h2>Local package declarations</h2><p>Declared packages are not executable integrations. Directory presence does not establish compatibility. Location preferences are managed locally and applied at application restart.</p>'+packagesMarkup(data.registered_packages);
  }catch{section.innerHTML='<h2>Local package declarations</h2><p role="status">Unable to retrieve local package declarations. Reference catalog below is still available.</p>';}
}
