// Presentation only: fixed non-scientific fixtures and observed file metadata.
const labels = Object.freeze({present:'Present',empty:'Empty',unavailable:'Unavailable'});
const formats = Object.freeze({'molecules.sdf':'Structure file · SDF','molecules.smi':'Structure text · SMILES','molecules_grid.png':'Visualization · PNG','samples.json':'Structured data · JSON','samples.xyz':'Coordinates · XYZ'});
export const MAC_COLUMNS = Object.freeze(['#','Sequence placeholder','MIC (µM)','AMP (Macrel)','Safety risk (ToxinPred3)','Structure (OmegaFold)']);
export const macTableRows = () => Array.from({length:16}, (_,i)=>[String(i+1),`DEMO-${String(i+1).padStart(3,'0')}`,'—','—','—','—']);
export function fixtureCsv(){return ['"DEMONSTRATION ONLY — NO SCIENTIFIC OUTPUT"',MAC_COLUMNS.map(x=>`"${x}"`).join(','),...macTableRows().map(row=>row.map(x=>`"${x}"`).join(','))].join('\r\n')+'\r\n';}
export function byteLabel(n){if(n===null)return '—';return n<1000?`${n.toLocaleString('en-US')} B`:`${(n/1000).toLocaleString('en-US',{maximumFractionDigits:2})} KB`;}
function make(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;}
function table(headers,rows,caption){const wrap=make('div',undefined,'result-table-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption);const t=make('table',undefined,'result-data-table');t.append(make('caption',caption));const head=make('thead'),hr=make('tr');for(const h of headers){const th=make('th',h);th.scope='col';hr.append(th);}head.append(hr);t.append(head);const body=make('tbody');for(const row of rows){const tr=make('tr');for(const value of row)tr.append(make('td',value));body.append(tr);}t.append(body);wrap.append(t);return wrap;}
function stats(items){const panel=make('div',undefined,'result-stats');for(const [label,value] of items){const item=make('div',undefined,'result-stat');item.append(make('span',label),make('strong',value));panel.append(item);}return panel;}
function downloadFixture(){const blob=new Blob([fixtureCsv()],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=make('a');a.href=url;a.download='mac-amp-table-demo.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function renderMacTableDemo(target,{controls=false,compact=false}={}){
 const card=make('section',undefined,'readable-result');card.append(make('h3',compact?'MAC-AMP · 16 example rows':'MAC-AMP · results table demonstration'),make('p','UI DEMONSTRATION — no sequences, scores or model results.','result-provenance'));if(!compact)card.append(stats([['Example rows','16'],['Scientific evaluation','Not performed']]),make('p','The columns match the standalone preview. Every sequence field is a non-biological placeholder, and all scores are intentionally absent.','muted'));card.append(table(MAC_COLUMNS,macTableRows(),'Example peptide results (placeholders only)'));
 if(controls){const b=make('button','Export demo table (CSV)');b.type='button';b.onclick=downloadFixture;card.append(b);}target.append(card);
}
const MAX_PNG_BYTES=8*1024*1024;
export function validateLocalPng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<33||bytes.length>MAX_PNG_BYTES||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Select a valid PNG file no larger than 8 MiB.');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(d.getUint32(8)!==13||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR')throw Error('Invalid PNG header.');
 const width=d.getUint32(16),height=d.getUint32(20);if(!width||!height||width>8192||height>8192||width*height>16000000)throw Error('PNG dimensions exceed the preview limit.');return {width,height};
}
export function imageCandidate(file,artifact){if(!artifact||artifact.status!=='present'||file?.name!==artifact.name||file.size!==artifact.size_bytes||!Number.isSafeInteger(file.size)||file.size<33||file.size>MAX_PNG_BYTES)throw Error('Choose the existing molecules_grid.png with the same observed file size (up to 8 MiB).');}
function localImagePreview(artifact){
 const section=make('section',undefined,'result-image-section');section.append(make('h4','Existing visualization'),make('p','Choose the PNG already produced by your standalone experiment. It stays in this browser; matching name and size do not verify its identity.','muted'));
 const picker=make('input');picker.type='file';picker.accept='.png,image/png';picker.setAttribute('aria-label','Choose existing molecules_grid.png');const feedback=make('p','No image selected.','muted');feedback.setAttribute('role','status');const image=make('img');image.alt='User-selected existing experiment visualization';image.hidden=true;image.className='result-local-image';let revision=0;
 picker.onchange=async()=>{const id=++revision;image.hidden=true;image.removeAttribute('src');feedback.textContent='No image selected.';const f=picker.files?.[0];if(!f)return;try{imageCandidate(f,artifact);const bytes=new Uint8Array(await f.arrayBuffer());validateLocalPng(bytes);if(id!==revision||!section.isConnected)return;let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));image.onload=()=>{if(id===revision){image.hidden=false;feedback.textContent='User-selected local image · identity and scientific validity not verified.';}};image.onerror=()=>{if(id===revision){image.hidden=true;feedback.textContent='The browser could not decode this PNG.';}};image.src='data:image/png;base64,'+btoa(binary);feedback.textContent='Reading local image…';}catch(e){if(id===revision)feedback.textContent=e.message;}};
 section.append(picker,feedback,image);return section;
}
export function inventoryRows(record){return Object.keys(formats).map(name=>{const c=record.current?.artifacts.find(x=>x.name===name),s=record.saved?.artifacts.find(x=>x.name===name);return [name,formats[name],c?labels[c.status]:'Not observed',c?byteLabel(c.size_bytes):'—',s?`${labels[s.status]} · ${byteLabel(s.size_bytes)}`:'No saved observation'];});}
// Summarize observed file availability only. Never infer model success or sample counts.
export function observationSummary(record){
 const inv=record.current??record.saved;
 const source=record.current?'Current scan':'Saved observation only';
 const count=`${inv.artifact_count}/${inv.expected_count} non-empty files`;
 const summary=`${source} · ${count} · ${byteLabel(inv.total_bytes)}`;
 const warning=!record.current?'Current files have not been confirmed.':inv.artifact_count<inv.expected_count?'Some expected output files are empty or unavailable.':null;
 const image=record.current?.artifacts.find(a=>a.name==='molecules_grid.png');
 const imageNotice=!record.current?'Visualization cannot be checked without a current scan.':image?.status==='empty'?'The observed visualization file is empty.':image?.status!=='present'?'The visualization file was not available in the current scan.':null;
 return {summary,warning,imageNotice};
}
export function renderRlObservation(target,record,{imagePreview=false,compact=false}={}){
 const card=make('section',undefined,'readable-result');card.append(make('h3','RL-Diffusion · existing experiment'),make('p','STANDALONE OBSERVATION — not generated by this chat.','result-provenance'),make('p',record.run_id,'result-run-id'),make('p',record.availability,'muted'));
 const inv=record.current??record.saved;
 const summary=observationSummary(record);
 if(compact){card.append(make('p',summary.summary,'muted'));if(summary.warning)card.append(make('p',summary.warning));card.append(make('p','Scientific validation not assessed.','muted'));}
 else card.append(stats([['Non-empty files',`${inv.artifact_count}/${inv.expected_count}`],['Total file size',byteLabel(inv.total_bytes)],['Inventory source',record.current?'Current scan':'Saved only']]));
 const artifact=record.current?.artifacts.find(a=>a.name==='molecules_grid.png'&&a.status==='present');
 const inventory=table(['Artifact','Format','Current status','Current size','Saved observation'],inventoryRows(record),'Observed output files');
 if(compact){if(imagePreview&&artifact)card.append(localImagePreview(artifact));else if(imagePreview&&summary.imageNotice)card.append(make('p',summary.imageNotice,'muted'));const more=make('details');more.append(make('summary','Output files'),inventory,make('p','File count is not molecule count. Batch progress, RDKit validity and model metrics are not recorded by this API. File presence and size do not establish file integrity or scientific validity.','muted'));card.append(more);}
 else{card.append(make('p','File count is not molecule count. Batch progress, RDKit validity and model metrics are not recorded by this API. File presence and size do not establish file integrity or scientific validity.','muted'),inventory);if(imagePreview&&artifact)card.append(localImagePreview(artifact));card.append(make('p','Execution: external to platform · Scientific validation: not assessed.','muted'));}
 target.append(card);
}
