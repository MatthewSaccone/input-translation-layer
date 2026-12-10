import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useLocale} from './i18n';
import {useApp, Button, Icon, IconButton} from './App';
import {analyzeMolecule, readMoleculeFile, MAX_FILE_BYTES} from '../science/js/chemistry';
import {loadRDKit, load3DMol} from './structureRuntime';
import {getStructureAsset, listStructureAssets, saveStructureAsset} from './structureStore';
import {StructureScene} from './StructureScene';
import {StructureCatalog} from './StructureCatalog';
import {PlatformDialog} from './PlatformDialog';
import './structure.css';

function StructureDialog({kind, result, name, close}) {
  const {t} = useLocale();
  const validating = kind === 'validation';
  const warning = result?.checks?.some(c => c.status === 'warning');
  return <PlatformDialog title={t(validating ? 'Structure validation' : '3D conformer')}
    icon={validating ? 'ShieldLock' : 'Cube'} onClose={close} actions={<>
      {validating && <small>{t('Original input unchanged')}{result?.version ? ` · RDKit ${result.version}` : ''}</small>}
      <Button primary onClick={close}>{t('Done')}</Button>
    </>}>
    {validating ? <><p className="structure-dialog-name">{name || t('Untitled structure')}</p>
      <p className={`validation-status ${!result?.ok ? 'failed' : warning ? 'warning' : ''}`}><Icon name={result?.ok ? 'CircleCheckFilled' : 'InfoCircle'} size={23}/>{t(!result?.ok ? 'Validation failed' : warning ? 'Review warnings before use' : 'Basic checks passed')}</p>
      {result?.error && <p className="structure-error" role="alert">{t(result.error)}</p>}
      <div className="validation-rows">{result?.checks?.map((c,i) => <div key={i}><span>{t(c.label)}</span><span className={c.status}><Icon name={c.status === 'pass' ? 'CircleCheckFilled' : 'InfoCircle'} size={18}/>{t(c.detail)}{c.count ? ` · ${c.count}` : ''}</span></div>)}</div>
      <p className="validation-note"><Icon name="InfoCircle" size={17}/>{t('Passing these checks does not establish synthesizability or biological activity.')}</p>
    </> : <><p className="structure-dialog-name">{t('SMILES describes connectivity, not a measured 3D structure.')}</p><p>{t('This browser tool does not generate conformers. Upload a MOL or SDF file with 3D coordinates to inspect it here.')}</p></>}
  </PlatformDialog>;
}

function Molecular3D({data, format, protein, zoom, fit, style, onError}) {
  const draw = useCallback(viewer => {
    viewer.setStyle({}, {stick: {radius: protein ? 0.1 : 0.18, colorscheme: 'cyanCarbon'}});
    if (protein && style === 'ribbon') {
      viewer.setStyle({hetflag: false}, {cartoon: {color: '#a49bdc'}});
      viewer.setStyle({resn: ['HOH','WAT']}, {});
    }
    viewer.zoomTo();
    viewer.zoom(zoom);
  }, [protein, style, zoom, fit]);
  return <StructureScene data={data} format={format} draw={draw} onError={onError}/>;
}

async function analyzeProtein(raw, format, kind) {
  if (!raw.trim()) return {ok:false, error:'Upload a PDB or mmCIF structure first.', checks:[]};
  const lib=await load3DMol();
  try {
    const model = new lib.GLModel(0);
    model.addMolData(raw, format, {keepH:true});
    const atoms=model.selectedAtoms({});
    if(!atoms.length || atoms.some(a=>![a.x,a.y,a.z].every(Number.isFinite))) return {ok:false,error:'No valid atom coordinates were found in this file.',checks:[]};
    const polymer=atoms.filter(a=>!a.hetflag);
    if(!polymer.length) return {ok:false,error:'No protein ATOM records were found. Use the small-molecule tab for ligands.',checks:[]};
    const ligands=atoms.filter(a=>a.hetflag && !['HOH','WAT','DOD'].includes(a.resn));
    const chains=[...new Set(polymer.map(a=>a.chain || '—'))];
    return {ok:true,protein:true,raw,format,has3d:true,atomCount:atoms.length,chains,ligandCount:new Set(ligands.map(a=>`${a.chain}:${a.resi}:${a.resn}`)).size,checks:[
      {label:'Coordinate parsing',status:'pass',detail:'Passed'},
      {label:'Protein atoms',status:'pass',detail:'Atoms read',count:polymer.length},
      {label:'Non-water hetero residues',status:kind==='complex'&&!ligands.length?'warning':'pass',detail:ligands.length?'Present':'None found'},
      {label:'Protein preparation',status:'warning',detail:'Missing residues, protonation and clashes have not been assessed'},
    ]};
  } catch {return {ok:false,error:'Structure could not be parsed. Check that the file is a valid PDB or mmCIF.',checks:[]};}
}

export function StructurePage({entry:entryProp, lockKind=false, exitTo='compounds'}={}) {
  const {t} = useLocale();
  const {navigate, notify} = useApp();
  const entry=entryProp??location.hash.slice(12);
  const initialKind=['protein','complex'].includes(entry)?entry:'molecule';
  const [kind,setKind]=useState(initialKind), [method,setMethod]=useState(initialKind==='molecule'?'smiles':'file');
  const [input,setInput]=useState(initialKind==='molecule'?'CC(=O)Oc1ccccc1C(=O)O':''), [name,setName]=useState(initialKind==='molecule'?'Aspirin':'');
  const [source,setSource]=useState(''), [format,setFormat]=useState('pdb'), [records,setRecords]=useState([]), [record,setRecord]=useState(0);
  const [result,setResult]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState(''), [dialog,setDialog]=useState(null);
  const [view,setView]=useState(initialKind==='molecule'?'2d':'3d'), [zoom,setZoom]=useState(1), [fit,setFit]=useState(0), [style,setStyle]=useState('ribbon');
  const [savedId,setSavedId]=useState(null), [saved,setSaved]=useState(false), [saving,setSaving]=useState(false);
  const [catalogOpen,setCatalogOpen]=useState(entry==='catalog'), [provenance,setProvenance]=useState(null);
  const sequence=useRef(0), edits=useRef(0), fileInput=useRef(null);
  const setDisplayError=useCallback(message=>setError(message),[]);
  const invalidate=()=>{edits.current++;sequence.current++; setResult(null);setError('');setSaved(false);setBusy(false);setZoom(1);setProvenance(null);};
  async function parse(raw=input, type=kind, fileFormat=format, open=false) {
    const request=++sequence.current;
    setBusy(true);setError('');
    try {
      const next=type==='molecule'?analyzeMolecule(await loadRDKit(),raw):await analyzeProtein(raw,fileFormat,type);
      if(request!==sequence.current)return;
      setResult(next);setSaved(false);setZoom(1);
      if(!next.ok)setError(next.error);
      if(open)setDialog('validation');
    }catch(e){if(request===sequence.current){const next={ok:false,error:e.message,checks:[]};setResult(next);setError(e.message);if(open)setDialog('validation');}}
    finally{if(request===sequence.current)setBusy(false);}
  }
  useEffect(()=>{
    let active=true;
    const restore=async()=>{
      const id=location.hash.startsWith('#structures/')&&!['catalog','molecule','protein','complex','validate'].includes(entry)?decodeURIComponent(location.hash.slice(12)):null;
      if(!id){if(initialKind==='molecule')parse();return;}
      try{const asset=await getStructureAsset(id);if(!active)return;if(!asset){setError('Saved structure was not found in this browser.');return;}
        setKind(asset.kind);setMethod(asset.source?'file':'smiles');setInput(asset.input);setName(asset.name);setSource(asset.source);setFormat(asset.format);setSavedId(asset.id);setView(asset.kind==='molecule'?'2d':'3d');setProvenance(asset.provenance||null);
        await parse(asset.input,asset.kind,asset.format);
      }catch(e){if(active)setError(e.message);}
    };
    restore();
    return()=>{active=false;sequence.current++;};
  },[]);
  function switchKind(next) {invalidate();setKind(next);setInput('');setName('');setSource('');setRecords([]);setRecord(0);setSavedId(null);setMethod(next==='molecule'?'smiles':'file');setView(next==='molecule'?'2d':'3d');}
  function selectBuiltin(entry,raw) {
    invalidate();setKind(entry.kind);setInput(raw);setName(entry.name);setSource(entry.asset?entry.asset.split('/').pop():'');setFormat(entry.format||'smiles');setMethod(entry.kind==='molecule'?'smiles':'file');setView(entry.kind==='molecule'?'2d':'3d');setRecords([]);setRecord(0);setSavedId(null);
    setProvenance({id:entry.id,sources:entry.sources,title:entry.title||entry.name,method:entry.method,resolution:entry.resolution});setCatalogOpen(false);parse(raw,entry.kind,entry.format||'smiles');
  }
  async function upload(file) {
    if(!file)return;
    invalidate();const request=sequence.current;
    setSource(file.name);setSavedId(null);setRecords([]);setInput('');setBusy(true);
    try {
      if(file.size>MAX_FILE_BYTES)throw new Error('Use a file smaller than 10 MB.');
      const text=await file.text();if(request!==sequence.current)return;
      if(kind==='molecule'){
        const list=readMoleculeFile(text,file.name);setRecords(list);setRecord(0);setInput(list[0].input);setName(list[0].name);await parse(list[0].input);
      }else{
        const ext=file.name.split('.').pop().toLowerCase();
        if(!['pdb','cif','mmcif'].includes(ext))throw new Error('Use a PDB or mmCIF file.');
        const fmt=ext==='pdb'?'pdb':'cif';setFormat(fmt);setInput(text);setName(file.name.replace(/\.[^.]+$/,''));await parse(text,kind,fmt);
      }
    }catch(e){if(request===sequence.current){setError(e.message);setBusy(false);}}
  }
  async function save() {
    if(!result?.ok||busy||saving)return;
    setSaving(true);
    const revision=edits.current;
    try{
      const id=savedId||crypto.randomUUID();
      await saveStructureAsset({id,name:name.trim()||result.canonical||source||'Structure',kind,input,source,format,provenance,canonical:result.canonical,formula:result.formula,weight:result.descriptors?.amw,svg:result.svg,has3d:result.has3d,atomCount:result.atomCount,checks:result.checks,rdkitVersion:result.version,updatedAt:new Date().toISOString()});
      if(revision===edits.current){setSavedId(id);setSaved(true);}notify('Structure saved in this browser.');
    }catch(e){setError(e.message);}finally{setSaving(false);}
  }
  const molecule=kind==='molecule';
  return <section className={`structure-page ${lockKind?'kind-locked':''}`}>
    <div className="structure-catalog-bar"><div><Icon name="Database" size={19}/><span>{t('Explore built-in molecules, proteins and complexes')}</span></div><Button icon="Search" onClick={()=>setCatalogOpen(true)}>{t('Built-in structure library')}</Button></div>
 {!lockKind&&<div className="structure-type-tabs" role="tablist" aria-label={t('Structure type')}>{[['molecule','Small molecule'],['protein','Protein'],['complex','Complex']].map(([key,label])=><button key={key} role="tab" aria-selected={kind===key} className={kind===key?'active':''} onClick={()=>switchKind(key)}>{t(label)}</button>)}</div>}
    <div className="structure-workspace">
      <section className="structure-input"><h2>{t('Input method')}</h2>
        {(kind==='protein'||kind==='complex')&&<p><a href="#structures/pin1">{t({en:'Explore the PIN1 binding site',zh:'查看 PIN1 结合位点'})}</a></p>}
        {provenance&&<div className="structure-provenance"><span>{t('Built-in structure')}</span>{provenance.sources.map(s=><a key={s.id} href={s.url} target="_blank" rel="noreferrer">{s.database} · {s.id}<Icon name="ExternalLink" size={12}/></a>)}{provenance.method&&<small>{provenance.method}{provenance.resolution?` · ${provenance.resolution} Å`:''}</small>}</div>}
        {molecule&&<div className="structure-method" role="group" aria-label={t('Input method')}>{[['smiles','SMILES'],['file','Upload file']].map(([key,label])=><button key={key} aria-pressed={method===key} onClick={()=>{if(key!==method){invalidate();setMethod(key);setInput('');setSource('');setRecords([]);setSavedId(null);}}}>{t(label)}</button>)}</div>}
        {method==='smiles'?<label className="field structure-smiles"><span>SMILES <span className="required">*</span></span><textarea value={input} spellCheck="false" autoComplete="off" onChange={e=>{invalidate();setInput(e.target.value);setSource('');setSavedId(null);}} placeholder={t('Paste a SMILES string')} aria-label="SMILES"/><small>{t('One molecule or connected-component set per input.')}</small></label>:<>
          <input ref={fileInput} className="structure-file-input" type="file" aria-label={t('Upload structure file')} accept={molecule?'.mol,.sdf,.csv,.smi,.smiles,.txt':'.pdb,.cif,.mmcif'} onChange={e=>{upload(e.target.files?.[0]);e.target.value='';}}/>
          <button className="structure-upload" onClick={()=>fileInput.current.click()}><Icon name="CloudUpload" size={32}/><strong>{source||t('Choose a structure file')}</strong><span>{t('Click to browse · up to 10 MB')}</span></button>
          {records.length>1&&<label className="field"><span>{t('Record to inspect')} · {records.length}</span><select value={record} onChange={e=>{const i=Number(e.target.value);invalidate();setRecord(i);setInput(records[i].input);setName(records[i].name);setSavedId(null);parse(records[i].input);}}>{records.map((r,i)=><option key={i} value={i}>{i+1} · {r.name}</option>)}</select><small>{t('Save the selected record. Other records remain in this file.')}</small></label>}
        </>}
        <label className="field structure-name"><span>{t(molecule?'Compound name':'Structure name')}</span><input value={name} onChange={e=>{edits.current++;setName(e.target.value);setSaved(false);}} placeholder={t('Optional name')}/><small>{t('Used to identify this structure in your library.')}</small></label>
        <div className="structure-formats"><span>{t('Supported file formats')}</span><div>{(molecule?['SDF','MOL','CSV','SMI']:['PDB','mmCIF']).map(f=><span key={f}>{f}</span>)}</div><small>{t(molecule?'Single or multiple records · up to 10 MB':'First model · original coordinates preserved')}</small></div>
        <Button primary className="structure-parse" icon="Atom" disabled={busy||!input.trim()} onClick={()=>parse()}>{t(busy?'Parsing structure…':'Parse structure')}</Button>
      </section>
      <section className="structure-preview" aria-busy={busy}>
        <div className="structure-toolbar"><div className="structure-view-tabs" role="tablist" aria-label={t('Structure view')}>{(molecule?[['2d','2D structure'],['3d','3D conformer']]:[['3d','3D structure']]).map(([key,label])=><button key={key} role="tab" aria-selected={view===key} className={view===key?'active':''} onClick={()=>{setView(key);setZoom(1);setError('');}}>{t(label)}</button>)}</div>
          <div className="structure-view-actions"><IconButton name="Maximize" label="Fit structure to view" onClick={()=>{setZoom(1);setFit(n=>n+1);}}/><IconButton name="ZoomOut" label="Zoom out" onClick={()=>setZoom(z=>Math.max(.5,z-.2))}/><IconButton name="ZoomIn" label="Zoom in" onClick={()=>setZoom(z=>Math.min(2.5,z+.2))}/><Button icon="ShieldLock" primary={entry==='validate'} className="validate-button" disabled={busy||!input.trim()} onClick={()=>parse(input,kind,format,true)}>{t('Validate')}</Button></div>
        </div>
        <div className="structure-canvas">
          {busy?<div className="structure-empty" role="status"><Icon name="Atom" size={38}/><p>{t('Parsing structure…')}</p></div>:result?.ok?(view==='2d'?<img className="molecule-svg" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`} style={{transform:`scale(${zoom})`}} alt={t('2D molecular structure generated from the current input')}/>:result.has3d?<><Molecular3D data={molecule?result.molblock:input} format={molecule?'sdf':format} protein={!molecule} style={style} zoom={zoom} fit={fit} onError={setDisplayError}/>{!molecule&&<select className="protein-style" aria-label={t('Molecular representation')} value={style} onChange={e=>setStyle(e.target.value)}><option value="ribbon">{t('Ribbon + ligand')}</option><option value="sticks">{t('Sticks')}</option></select>}<small className="structure-coordinate-source">{t(provenance?'Coordinates from RCSB PDB':'Coordinates from uploaded file')}</small></>:<div className="structure-empty"><Icon name="Cube" size={38}/><h3>{t('No 3D coordinates')}</h3><p>{t('Upload a MOL or SDF file with 3D coordinates.')}</p><Button onClick={()=>setDialog('conformer')}>{t('About conformer generation')}</Button></div>):<div className="structure-empty"><Icon name={error?'InfoCircle':'Atom'} size={38}/><h3>{t(error?'Structure unavailable':'Your structure appears here')}</h3><p>{t(error||'Enter SMILES or choose a file, then parse the structure.')}</p></div>}
        </div>
        {error&&result?.ok&&<p className="structure-error" role="alert">{t(error)}</p>}
        <div className="structure-properties">{molecule?<><div><span>{t('Molecular formula')}</span><strong>{result?.ok?result.formula:'—'}</strong></div><div><span>{t('Molecular weight')}</span><strong>{result?.ok?`${result.descriptors.amw.toFixed(2)} g/mol`:'—'}</strong></div><div><span>{t('Heavy atoms')}</span><strong>{result?.ok?result.descriptors.NumHeavyAtoms:'—'}</strong></div><div><span>{t('3D conformer')}</span><strong>{t(result?.has3d?'Imported coordinates':'Not generated')}</strong></div><Button icon="Cube" disabled={!result?.ok} onClick={()=>result.has3d?setView('3d'):setDialog('conformer')}>{t(result?.has3d?'View 3D':'Generate conformer')}</Button></>:<><div><span>{t('Atoms')}</span><strong>{result?.atomCount??'—'}</strong></div><div><span>{t('Chains')}</span><strong>{result?.chains?.join(', ')||'—'}</strong></div><div><span>{t('Non-water hetero residues')}</span><strong>{result?.ligandCount??'—'}</strong></div></>}</div>
      </section>
    </div>
    <footer className="structure-actions"><span className="structure-save-state" role="status">{saved&&<><Icon name="CircleCheck"/>{t('Saved in this browser')}<button onClick={()=>navigate('compounds')}>{t('Open library')} <Icon name="ArrowRight" size={15}/></button></>}</span>{exitTo!=='apps'&&<Button onClick={()=>navigate(exitTo)}>{t('Cancel')}</Button>}<Button primary icon="Database" disabled={!result?.ok||busy||saving||saved} onClick={save}>{t(saving?'Saving…':molecule?'Save to compound library':'Save structure asset')}</Button></footer>
    {dialog&&<StructureDialog kind={dialog} result={result} name={name} close={()=>setDialog(null)}/>}
    {catalogOpen&&<StructureCatalog onlyKind={lockKind?kind:null} onSelect={selectBuiltin} close={()=>setCatalogOpen(false)}/>}
  </section>;
}

export function StructureLibrary() {
  const {t}=useLocale(), {navigate}=useApp();
  const [assets,setAssets]=useState(null),[error,setError]=useState('');
  useEffect(()=>{let active=true;listStructureAssets().then(a=>{if(active)setAssets(a.sort((x,y)=>y.updatedAt.localeCompare(x.updatedAt)));}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  if(error)return <p className="structure-error" role="alert">{t(error)}</p>;
  if(!assets)return <p className="muted">{t('Loading structures…')}</p>;
  if(!assets.length)return <><div className="structure-library-discover"><Button icon="Search" onClick={()=>navigate('structures/catalog')}>{t('Built-in structure library')}</Button></div><div className="structure-library-empty"><Icon name="Atom" size={44}/><h2>{t('Your structure library is empty')}</h2><p>{t('Import molecules or protein structures to inspect and save them locally.')}</p><Button primary icon="Upload" onClick={()=>navigate('structures')}>{t('Import structure')}</Button></div></>;
  return <><div className="structure-library-discover"><Button icon="Search" onClick={()=>navigate('structures/catalog')}>{t('Built-in structure library')}</Button></div><p className="structure-library-note">{t('Structures saved locally in this browser.')} · {assets.length}</p><div className="structure-library-list">{assets.map(a=><button className="structure-library-row" key={a.id} onClick={()=>navigate(`structures/${a.id}`)}>{a.svg?<img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(a.svg)}`} alt={t('Molecular structure')}/>:<Icon name="Cube" size={42}/>}<div><h3>{a.name}</h3><p>{a.canonical||a.source}</p></div><span>{t(a.kind==='molecule'?'Small molecule':a.kind==='protein'?'Protein':'Complex')}</span><span>{a.formula||`${a.atomCount} ${t('Atoms')}`}</span><Icon name="ChevronRight"/></button>)}</div></>;
}
