import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Button,Icon,Badge} from './App';
import {useLocale} from './i18n';
import {DatasetPickerButton,SaveAsDatasetButton} from './DatasetUse';
import {StructureCatalog} from './StructureCatalog';
import {MAX_FILE_BYTES} from '../science/js/chemistry';
import {useRDKit,RuntimeError} from './ToolLayout';
import {startRun} from './runHistory';
import {parseMoleculeList,parseMoleculeFile,depict,computeProperties,convertStructure,substructureSearch,deduplicate,toCSV} from '../science/js/toolChemistry';

// Real, well-known structures so every tool opens with something to look at.
const DRUGS=`CC(=O)Oc1ccccc1C(=O)O Aspirin
Cn1cnc2c1c(=O)n(C)c(=O)n2C Caffeine
CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen
CC(=O)Nc1ccc(O)cc1 Paracetamol
CN(C)C(=N)N=C(N)N Metformin
Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1 Celecoxib
Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1 Imatinib
CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12 Sildenafil
CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O Atorvastatin
OC(=O)c1ccccc1O Salicylic-acid`;
const DEDUP_EXAMPLE=`CC(=O)Oc1ccccc1C(=O)O Aspirin
OC(=O)c1ccccc1OC(C)=O Aspirin-reordered
CN(C)C(=N)N=C(N)N Metformin
CN(C)C(=N)N=C(N)N.Cl Metformin-HCl
C[C@H](N)C(=O)O L-Alanine
CC(N)C(=O)O Alanine
Cn1cnc2c1c(=O)n(C)c(=O)n2C Caffeine
c1cccc1 Broken-ring`;
const PRESETS=[['Carboxylic acid','C(=O)[OH]'],['Benzene ring','c1ccccc1'],['Amide','C(=O)N'],['Sulfonamide','S(=O)(=O)N'],['Halogen','[F,Cl,Br,I]']];
const HIGHLIGHT=[0.28,0.85,0.94];

function download(text,filename,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const svgSrc=svg=>`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
function ChemImage({svg,alt,className=''}){const {t}=useLocale();return svg?<img className={`chem-svg ${className}`} src={svgSrc(svg)} alt={alt||t('2D structure')} loading="lazy"/>:<span className={`chem-svg chem-missing ${className}`}><Icon name="Atom" size={26}/></span>;}

function readList(text){try{return {records:parseMoleculeList(text),error:''};}catch(e){return {records:[],error:e.message};}}

// Shared paste-or-upload box for the batch tools.
function MoleculeListInput({value,onChange,example,label='Molecules'}){
 const {t}=useLocale(),file=useRef(null);const [error,setError]=useState('');
 const records=useMemo(()=>readList(value).records,[value]);const count=records.length;
 async function upload(f){if(!f)return;setError('');try{if(f.size>MAX_FILE_BYTES)throw new Error('Use a file smaller than 10 MB.');const list=parseMoleculeFile(await f.text(),f.name);onChange(list.map(r=>`${r.input.includes('M  END')?r.input.split('\n').join(' '):r.input} ${String(r.name||'').replace(/\s+/g,'-')}`.trim()).join('\n'));}catch(e){setError(e.message);}}
 return <div className="tool-field">
   <div className="tool-field-head"><span>{t(label)} <b>{count}</b></span><div><button className="tool-chip-button" onClick={()=>onChange(example)}><Icon name="Sparkles" size={14}/>{t('Load example')}</button><button className="tool-chip-button" onClick={()=>file.current.click()}><Icon name="Upload" size={14}/>{t('Upload file')}</button><DatasetPickerButton onPick={list=>onChange(list)}/><SaveAsDatasetButton records={records}/></div></div>
   <input ref={file} type="file" hidden accept=".smi,.smiles,.txt,.csv,.sdf" onChange={e=>{upload(e.target.files?.[0]);e.target.value='';}}/>
   <textarea className="tool-textarea" value={value} spellCheck="false" autoComplete="off" onChange={e=>onChange(e.target.value)} placeholder={t('One SMILES per line, optionally followed by a name')} aria-label={t(label)}/>
   <small>{t('SMILES, SMI, CSV or SDF · up to 1,000 molecules')}</small>
   {error&&<p className="structure-error" role="alert">{t(error)}</p>}
 </div>;
}

function Pager({page,pages,setPage}){
 const {t}=useLocale();if(pages<2)return null;
 return <div className="tool-pager"><button onClick={()=>setPage(page-1)} disabled={page===0} aria-label={t('Previous page')}><Icon name="ChevronLeft" size={16}/></button><span>{page+1} / {pages}</span><button onClick={()=>setPage(page+1)} disabled={page>=pages-1} aria-label={t('Next page')}><Icon name="ChevronRight" size={16}/></button></div>;
}
function Stat({label,value,tone=''}){const {t}=useLocale();return <div className={`tool-stat ${tone}`}><span>{t(label)}</span><strong>{value}</strong></div>;}
function Empty({icon='Atom',title,text}){const {t}=useLocale();return <div className="tool-empty"><Icon name={icon} size={34}/><h3>{t(title)}</h3>{text&&<p>{t(text)}</p>}</div>;}
function RunFooter({runtime,busy,disabled,onRun,label,children}){const {t}=useLocale();return <div className="tool-run">{children}<Button primary icon="PlayerPlay" disabled={runtime.status!=='ready'||busy||disabled} onClick={onRun}>{t(runtime.status==='loading'?'Loading runtime…':busy?'Calculating…':label)}</Button></div>;}

// Runs the calculation once the runtime is ready, so pages open with a result.
// Records a run the viewer started; automatic example runs pass track=false.
const trackRun=(track,ref,name,inCount)=>track?startRun({kind:'tool',ref,name,route:'tool/'+ref,inCount}):null;
function useAutoRun(runtime,run){const done=useRef(false);useEffect(()=>{if(runtime.status==='ready'&&!done.current){done.current=true;run();}},[runtime.status]);}

const fmt=(v,d=2)=>Number.isInteger(v)?String(v):v.toFixed(d);
const PROPERTY_COLUMNS=[['mw','MW',1],['logp','cLogP',2],['tpsa','TPSA',1],['hbd','HBD',0],['hba','HBA',0],['rotb','RotB',0],['rings','Rings',0],['fsp3','Fsp3',2]];

export function PropertiesTool(){
 const {t}=useLocale(),runtime=useRDKit();
 const [text,setText]=useState(DRUGS),[rows,setRows]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[page,setPage]=useState(0);
 function run(track=false){const {records,error}=readList(text);if(error){setError(error);return;}if(!records.length){setError('Add at least one molecule.');return;}setBusy(true);setError('');
  const finish=trackRun(track,'properties','Molecular properties',records.length);
  setTimeout(()=>{try{const next=computeProperties(runtime.rdkit,records);setRows(next);setPage(0);finish?.({outCount:next.filter(r=>r.ok).length});}catch(e){setError(e.message);finish?.({error:e.message});}finally{setBusy(false);}},10);}
 useAutoRun(runtime,()=>run());
 const ok=rows?.filter(r=>r.ok)||[],size=10,pages=Math.ceil((rows?.length||0)/size);
 const visible=useMemo(()=>(rows||[]).slice(page*size,page*size+size).map(r=>({...r,svg:r.ok?depict(runtime.rdkit,r.input):null})),[rows,page,runtime.rdkit]);
 const exportCSV=()=>download(toCSV(rows.map(r=>({name:r.name,input:r.input,canonical_smiles:r.smiles||'',...Object.fromEntries(PROPERTY_COLUMNS.map(([k])=>[k,r.ok?r.values[k]:''])),ro5_violations:r.ok?r.violations:'',error:r.error||''}))),'molecular-properties.csv','text/csv');
 return <div className="tool-split">
   <section className="tool-panel tool-controls"><h2>{t('Input')}</h2><MoleculeListInput value={text} onChange={v=>{setText(v);setError('');}} example={DRUGS}/>
     {error&&<p className="structure-error" role="alert">{t(error)}</p>}
     {runtime.status==='error'&&<RuntimeError runtime={runtime}/>}
     <RunFooter runtime={runtime} busy={busy} onRun={()=>run(true)} label="Calculate properties"/></section>
   <section className="tool-panel tool-results">
     <div className="tool-results-head"><h2>{t('Results')}</h2>{rows&&<Button icon="Download" onClick={exportCSV}>{t('Export CSV')}</Button>}</div>
     {rows?<><div className="tool-stats"><Stat label="Molecules" value={rows.length}/><Stat label="Parsed" value={ok.length} tone="good"/><Stat label="Pass Rule of Five" value={ok.filter(r=>r.violations<=1).length}/><Stat label="Could not parse" value={rows.length-ok.length} tone={rows.length-ok.length?'warn':''}/></div>
       <div className="table-wrap tool-table"><table><thead><tr><th>{t('Structure')}</th><th>{t('Name')}</th>{PROPERTY_COLUMNS.map(([k,l])=><th key={k}>{l}</th>)}<th>Ro5</th></tr></thead>
         <tbody>{visible.map((r,i)=><tr key={page*size+i}><td><ChemImage svg={r.svg} className="chem-thumb" alt={r.name}/></td><td><b>{r.name}</b><span className="table-meta">{r.ok?r.smiles:t(r.error)}</span></td>{PROPERTY_COLUMNS.map(([k,,d])=><td key={k} className="number">{r.ok?fmt(r.values[k],d):'—'}</td>)}<td>{r.ok?<Badge tone={r.violations===0?'success':r.violations===1?'info':'warning'}>{r.violations===0?t('Pass'):`${r.violations} ${t('violations')}`}</Badge>:'—'}</td></tr>)}</tbody></table></div>
       <div className="tool-results-foot"><small>{t('cLogP is the Crippen estimate. Rule of Five allows one violation and is a guideline, not a filter.')}</small><Pager page={page} pages={pages} setPage={setPage}/></div></>
     :<Empty icon="ChartBar" title={busy||runtime.status==='loading'?'Calculating…':'No results yet'} text="Add molecules and calculate properties."/>}
   </section>
 </div>;
}

export function ConversionTool(){
 const {t}=useLocale(),runtime=useRDKit();
 const [input,setInput]=useState('CC(C)Cc1ccc(cc1)C(C)C(=O)O'),[name,setName]=useState('Ibuprofen'),[result,setResult]=useState(null),[error,setError]=useState(''),[picker,setPicker]=useState(false),[copied,setCopied]=useState('');
 function run(raw=input){if(!raw.trim()){setError('Paste a SMILES string or Molfile first.');return;}const next=convertStructure(runtime.rdkit,raw);if(next.ok){setResult({...next,svg:depict(runtime.rdkit,raw)});setError('');}else{setResult(null);setError(next.error);}}
 useAutoRun(runtime,()=>run());
 async function copy(label,value){try{await navigator.clipboard.writeText(value);setCopied(label);setTimeout(()=>setCopied(c=>c===label?'':c),1500);}catch{setError('Copy is not available in this browser.');}}
 const out=Object.fromEntries(result?.outputs||[]),base=(name||'structure').replace(/[^\w.-]+/g,'-');
 return <div className="tool-split">
   <section className="tool-panel tool-controls"><h2>{t('Input')}</h2>
     <div className="tool-field"><div className="tool-field-head"><span>{t('SMILES or Molfile')}</span><div><button className="tool-chip-button" onClick={()=>setPicker(true)}><Icon name="Database" size={14}/>{t('Choose from library')}</button></div></div>
       <textarea className="tool-textarea" value={input} spellCheck="false" onChange={e=>{setInput(e.target.value);setError('');}} placeholder={t('Paste a SMILES string')} aria-label={t('SMILES or Molfile')}/></div>
     <label className="field"><span>{t('Compound name')}</span><input value={name} onChange={e=>setName(e.target.value)} placeholder={t('Optional name')}/></label>
     {error&&<p className="structure-error" role="alert">{t(error)}</p>}
     {runtime.status==='error'&&<RuntimeError runtime={runtime}/>}
     <RunFooter runtime={runtime} disabled={!input.trim()} onRun={()=>run()} label="Convert"/></section>
   <section className="tool-panel tool-results">
     <div className="tool-results-head"><h2>{t('Representations')}</h2>{result&&<div className="tool-actions"><Button icon="Download" onClick={()=>download(out['Canonical SMILES']+' '+base+'\n',`${base}.smi`)}>SMI</Button><Button icon="Download" onClick={()=>download(out['Molfile V2000'],`${base}.mol`,'chemical/x-mdl-molfile')}>MOL</Button><Button icon="Download" onClick={()=>download(`${base}\n${out['Molfile V2000'].split('\n').slice(1).join('\n').replace(/\s*$/,'')}\n$$$$\n`,`${base}.sdf`,'chemical/x-mdl-sdfile')}>SDF</Button></div>}</div>
     {result?<div className="conversion-layout"><figure className="conversion-figure"><ChemImage svg={result.svg} alt={name}/><figcaption>{name||t('Untitled structure')}<small>RDKit {result.version}</small></figcaption></figure>
       <div className="conversion-outputs">{result.outputs.map(([label,value])=><div key={label} className="conversion-row"><div className="conversion-label"><span>{label}</span><button className="tool-chip-button" onClick={()=>copy(label,value)} disabled={!value}><Icon name={copied===label?'Check':'Copy'} size={14}/>{t(copied===label?'Copied':'Copy')}</button></div>{label.startsWith('Molfile')?<pre>{value}</pre>:<code>{value||'—'}</code>}</div>)}</div></div>
     :<Empty icon="FileCode" title="No structure converted yet" text="Paste a structure and choose Convert."/>}
   </section>
   {picker&&<StructureCatalog moleculesOnly onSelect={(entry,raw)=>{setInput(raw);setName(entry.name);setPicker(false);if(runtime.rdkit)run(raw);}} close={()=>setPicker(false)}/>}
 </div>;
}

export function SubstructureTool(){
 const {t}=useLocale(),runtime=useRDKit();
 const [query,setQuery]=useState('C(=O)[OH]'),[text,setText]=useState(DRUGS),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[onlyHits,setOnlyHits]=useState(false),[page,setPage]=useState(0);
 function run(q=query,track=false){const {records,error}=readList(text);if(error){setError(error);return;}if(!records.length){setError('Add at least one molecule.');return;}setBusy(true);setError('');
  const finish=trackRun(track,'substructure','Substructure search',records.length);
  setTimeout(()=>{try{const next=substructureSearch(runtime.rdkit,q,records);if(next.ok){setResult({...next,query:q});setPage(0);finish?.({outCount:next.rows.filter(r=>r.count>0).length});}else{setResult(null);setError(next.error);finish?.({error:next.error});}}finally{setBusy(false);}},10);}
 useAutoRun(runtime,()=>run());
 const rows=(result?.rows||[]).filter(r=>!onlyHits||r.count>0),size=12,pages=Math.ceil(rows.length/size);
 const visible=useMemo(()=>rows.slice(page*size,page*size+size).map(r=>({...r,svg:r.ok?depict(runtime.rdkit,r.input,r.count?{atoms:r.atoms,bonds:r.bonds,highlightColour:HIGHLIGHT}:null):null})),[result,onlyHits,page,runtime.rdkit]);
 return <div className="tool-split">
   <section className="tool-panel tool-controls"><h2>{t('Query')}</h2>
     <label className="field"><span>{t('SMARTS or SMILES pattern')}</span><input className="mono" value={query} spellCheck="false" onChange={e=>{setQuery(e.target.value);setError('');}} aria-label={t('SMARTS or SMILES pattern')}/></label>
     <div className="tool-presets">{PRESETS.map(([label,smarts])=><button key={smarts} className={query===smarts?'active':''} onClick={()=>{setQuery(smarts);if(runtime.rdkit)run(smarts);}}>{t(label)}</button>)}</div>
     <MoleculeListInput value={text} onChange={v=>{setText(v);setError('');}} example={DRUGS} label="Molecules to search"/>
     {error&&<p className="structure-error" role="alert">{t(error)}</p>}
     {runtime.status==='error'&&<RuntimeError runtime={runtime}/>}
     <RunFooter runtime={runtime} busy={busy} disabled={!query.trim()} onRun={()=>run(query,true)} label="Search"/></section>
   <section className="tool-panel tool-results">
     <div className="tool-results-head"><h2>{t('Matches')}</h2>{result&&<div className="tool-actions"><label className="hub-check"><input type="checkbox" checked={onlyHits} onChange={e=>{setOnlyHits(e.target.checked);setPage(0);}}/>{t('Show matches only')}</label><Button icon="Download" onClick={()=>download(toCSV(result.rows.map(r=>({name:r.name,input:r.input,query:result.query,matches:r.count,error:r.error||''}))),'substructure-search.csv','text/csv')}>{t('Export CSV')}</Button></div>}</div>
     {result?<><p className="tool-summary"><b>{result.matched}</b> / {result.rows.length} {t('molecules contain')} <code>{result.query}</code></p>
       <div className="match-grid">{visible.map((r,i)=><article key={page*size+i} className={`match-card ${r.count?'hit':''}`}><ChemImage svg={r.svg} alt={r.name}/><div><b>{r.name}</b>{r.ok?<Badge tone={r.count?'info':'muted'}>{r.count?`${r.count} ${t(r.count===1?'match':'matches')}`:t('No match')}</Badge>:<Badge tone="warning">{t('Could not parse')}</Badge>}</div></article>)}</div>
       {!rows.length&&<Empty icon="Search" title="No molecules match this pattern"/>}
       <div className="tool-results-foot"><small>{t('Matches are highlighted in cyan. Aromatic and aliphatic atoms are matched as written in the pattern.')}</small><Pager page={page} pages={pages} setPage={setPage}/></div></>
     :<Empty icon="Search" title={busy||runtime.status==='loading'?'Searching…':'No search yet'} text="Enter a pattern and search the molecule list."/>}
   </section>
 </div>;
}

export function DeduplicationTool(){
 const {t}=useLocale(),runtime=useRDKit();
 const [text,setText]=useState(DEDUP_EXAMPLE),[stripSalts,setStripSalts]=useState(true),[ignoreStereo,setIgnoreStereo]=useState(false),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function run(options={stripSalts,ignoreStereo},track=false){const {records,error}=readList(text);if(error){setError(error);return;}if(!records.length){setError('Add at least one molecule.');return;}setBusy(true);setError('');
  const finish=trackRun(track,'deduplication','Molecule deduplication',records.length);
  setTimeout(()=>{try{const next=deduplicate(runtime.rdkit,records,options);setResult({...next,options});finish?.({outCount:next.unique.length});}catch(e){setError(e.message);finish?.({error:e.message});}finally{setBusy(false);}},10);}
 useAutoRun(runtime,()=>run());
 const groups=useMemo(()=>(result?.duplicates||[]).map(g=>({...g,svg:depict(runtime.rdkit,g.key)})),[result,runtime.rdkit]);
 const toggle=(set,key)=>e=>{set(e.target.checked);if(result)run({stripSalts,ignoreStereo,[key]:e.target.checked});};
 return <div className="tool-split">
   <section className="tool-panel tool-controls"><h2>{t('Input')}</h2><MoleculeListInput value={text} onChange={v=>{setText(v);setError('');}} example={DEDUP_EXAMPLE}/>
     <div className="tool-options"><label><input type="checkbox" checked={stripSalts} onChange={toggle(setStripSalts,'stripSalts')}/><span><b>{t('Strip salts and solvents')}</b><small>{t('Keep the largest fragment of each record.')}</small></span></label>
       <label><input type="checkbox" checked={ignoreStereo} onChange={toggle(setIgnoreStereo,'ignoreStereo')}/><span><b>{t('Ignore stereochemistry')}</b><small>{t('Treat stereoisomers as the same structure.')}</small></span></label></div>
     {error&&<p className="structure-error" role="alert">{t(error)}</p>}
     {runtime.status==='error'&&<RuntimeError runtime={runtime}/>}
     <RunFooter runtime={runtime} busy={busy} onRun={()=>run({stripSalts,ignoreStereo},true)} label="Find duplicates"/></section>
   <section className="tool-panel tool-results">
     <div className="tool-results-head"><h2>{t('Results')}</h2>{result&&<div className="tool-actions"><Button icon="Download" onClick={()=>download(result.unique.map(g=>`${g.key} ${g.members[0].name}`).join('\n')+'\n','unique-molecules.smi')}>{t('Unique SMILES')}</Button><Button icon="Download" onClick={()=>download(toCSV([...result.unique.flatMap((g,gi)=>g.members.map((m,mi)=>({row:m.index+1,name:m.name,input:m.input,group:gi+1,key:g.key,kept:mi===0?'yes':'no'}))),...result.invalid.map(m=>({row:m.index+1,name:m.name,input:m.input,group:'',key:'',kept:'invalid'}))].sort((a,b)=>a.row-b.row)),'deduplication.csv','text/csv')}>{t('Mapping CSV')}</Button></div>}</div>
     {result?<><div className="tool-stats"><Stat label="Input records" value={result.total}/><Stat label="Unique structures" value={result.unique.length} tone="good"/><Stat label="Duplicate groups" value={result.duplicates.length}/><Stat label="Could not parse" value={result.invalid.length} tone={result.invalid.length?'warn':''}/></div>
       {groups.length?<div className="dup-list">{groups.map((g,i)=><article key={g.key} className="dup-group"><ChemImage svg={g.svg} alt={g.members[0].name}/><div><header><b>{t('Group')} {i+1}</b><Badge tone="info">{g.members.length} {t('records')}</Badge></header><code>{g.key}</code><ul>{g.members.map((m,mi)=><li key={m.index}><span>#{m.index+1}</span><b>{m.name}</b><code>{m.input}</code>{mi===0&&<Badge tone="success">{t('Kept')}</Badge>}</li>)}</ul></div></article>)}</div>:<Empty icon="CircleCheck" title="No duplicates found" text="Every parsed record is a distinct structure with the current options."/>}
       {result.invalid.length>0&&<div className="dup-invalid"><h3>{t('Could not parse')}</h3>{result.invalid.map(m=><p key={m.index}><span>#{m.index+1}</span><b>{m.name}</b><code>{m.input}</code></p>)}</div>}
       <small className="tool-note">{t('Compared by RDKit canonical SMILES. Charges are not neutralised and tautomers are not standardised.')}</small></>
     :<Empty icon="DatabaseOff" title={busy||runtime.status==='loading'?'Calculating…':'No results yet'} text="Add molecules and find duplicates."/>}
   </section>
 </div>;
}
