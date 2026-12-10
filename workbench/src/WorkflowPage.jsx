import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Button,Icon,Badge,IconButton} from './App';
import {useLocale} from './i18n';
import {useRDKit,RuntimeBadge,RuntimeError} from './ToolLayout';
import {depict,toCSV} from '../science/js/toolChemistry';
import {TEMPLATES,ALERTS,STEP_LABELS,instantiate,runWorkflow,serialiseWorkflow,profileTargets} from '../science/js/workflowEngine';
import {useApp} from './App';
import {displayName} from './workflowStore';
import {startRun} from './runHistory';
import {ResourceAvatar} from './Avatar';
import './tools.css';
import './workflow.css';

export const STEP_ICONS={substructure:'Search',input:'Atom',generate:'Sparkles',standardize:'Refresh',filter:'Filter',alerts:'AlertTriangle',similarity:'LayersIntersect',rank:'ChartBar'};
const PROPERTIES=['MW','LogP','QED','TPSA','HBD','HBA','RB'];
const PAGE=10;

function download(text,filename,type='text/plain'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const svgSrc=svg=>`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const countLines=text=>(text||'').split(/\r?\n/).filter(l=>l.trim()&&!l.trim().startsWith('#')).length;

// Engine reasons are English sentences with values; translate their fixed parts.
function reasonText(t,reason){
 const alertLabel=label=>t(label);
 let m;
 if((m=reason.match(/^Duplicate of (.+)$/)))return t('Duplicate of')+' '+m[1];
 if((m=reason.match(/^Contains: (.+)$/)))return t('Contains')+' '+m[1].split(', ').map(alertLabel).join(t(', '));
 if((m=reason.match(/^Tanimoto ([\d.]+) below ([\d.]+)$/)))return `Tanimoto ${m[1]} < ${m[2]}`;
 if((m=reason.match(/^Outside the top (\d+)$/)))return t('Outside the top')+' '+m[1];
 return reason.split(' · ').map(part=>{
  if((m=part.match(/^Rule of Five violations (\d+)$/)))return t('Rule of Five violations')+' '+m[1];
  if((m=part.match(/^Rotatable bonds (\d+)$/)))return t('Rotatable bonds')+' '+m[1];
  return t(part);
 }).join(' · ');
}

function Num({label,value,onChange,min=0,max,step=1,hint}){
 const {t}=useLocale();
 return <label className="wf-num"><span>{t(label)}</span><input type="number" min={min} max={max} step={step} value={value} onChange={e=>onChange(e.target.value===''?'':Number(e.target.value))}/>{hint&&<small>{t(hint)}</small>}</label>;
}

function StepParams({step,update,steps}){
 const {t}=useLocale();const p=step.params;const set=patch=>update({...p,...patch});
 switch(step.kind){
  case 'input':return <div className="tool-field"><div className="tool-field-head"><span>{t('Molecules')} <b>{countLines(p.text)}</b></span></div>
   <textarea className="tool-textarea wf-textarea" value={p.text} spellCheck="false" onChange={e=>set({text:e.target.value})} placeholder={t('One SMILES per line, optionally followed by a name')} aria-label={t('Input molecules')}/>
   <small>{t('One SMILES per line, optionally followed by a name')}{steps.some(x=>x.kind==='generate'||x.params.fromInput)&&<> · {t('The first molecule is the lead for editing and similarity.')}</>}</small></div>;
  case 'generate':{
   const edit=p.mode==='edit';
   return <>
    <div className="wf-notice"><Icon name="InfoCircle" size={17}/><span>{t('Import candidate molecules from your offline model run. This workflow processes them locally and labels them as manual input.')}</span></div>
    <div className="wf-row"><div className="wf-num"><span>{t('Task mode')}</span><div className="wf-static">{t(edit?'Molecular editing':'De novo generation')}</div><small>{t(edit?'Source molecule: the first workflow input.':'Source: <EMPTY>')}</small></div>
</div>
    <div className="mosa-conditions"><div className="section-title"><h3>{t('Property conditions')}</h3><button className="text-button accent" disabled={p.conditions.length>=7} onClick={()=>set({conditions:[...p.conditions,{property:'QED',goal:'around',target:'0.7'}]})}>+ {t('Add condition')}</button></div>
     {p.conditions.map((c,i)=><div className="condition-row" key={i}>
      <select aria-label={t('Property')+' '+(i+1)} value={c.property} onChange={e=>set({conditions:p.conditions.map((x,j)=>j===i?{...x,property:e.target.value}:x)})}>{PROPERTIES.map(x=><option key={x}>{x}</option>)}</select>
      <select aria-label={t('Goal')+' '+(i+1)} value={c.goal} onChange={e=>set({conditions:p.conditions.map((x,j)=>j===i?{...x,goal:e.target.value}:x)})}>{(edit?['around','increase','decrease','preserve']:['around']).map(x=><option value={x} key={x}>{t(x)}</option>)}</select>
      <input type="number" step="any" aria-label={t('Target')+' '+(i+1)} disabled={c.goal!=='around'} value={c.goal==='around'?c.target:''} onChange={e=>set({conditions:p.conditions.map((x,j)=>j===i?{...x,target:e.target.value}:x)})}/>
      <IconButton name="X" label={t('Remove condition')+' '+(i+1)} onClick={()=>set({conditions:p.conditions.filter((_,j)=>j!==i)})}/></div>)}</div>
    <div className="tool-field"><div className="tool-field-head"><span>{t('Candidate molecules · manual input')} <b>{countLines(p.candidates)}</b></span></div>
     <textarea className="tool-textarea wf-textarea short" value={p.candidates} spellCheck="false" onChange={e=>set({candidates:e.target.value})} aria-label={t('Candidate molecules · manual input')}/>
     <small>{t('Example list: published structures of approved drugs, for demonstration.')}</small></div>
   </>;}
  case 'standardize':return <div className="tool-options">
   <label><input type="checkbox" checked={p.stripSalts} onChange={e=>set({stripSalts:e.target.checked})}/><span><b>{t('Strip salts and solvents')}</b><small>{t('Keep the largest fragment of each record.')}</small></span></label>
   <label><input type="checkbox" checked={p.ignoreStereo} onChange={e=>set({ignoreStereo:e.target.checked})}/><span><b>{t('Ignore stereochemistry')}</b><small>{t('Treat stereoisomers as the same structure.')}</small></span></label>
   <small className="tool-note">{t('Compared by RDKit canonical SMILES. Charges are not neutralised and tautomers are not standardised.')}</small></div>;
  case 'filter':return <><div className="wf-row three">
   <Num label="Max Rule of Five violations" value={p.maxViolations} max={4} onChange={v=>set({maxViolations:v})}/>
   <Num label="Max TPSA (Å²)" value={p.maxTPSA} step={5} onChange={v=>set({maxTPSA:v})}/>
   <Num label="Max rotatable bonds" value={p.maxRotB} onChange={v=>set({maxRotB:v})}/></div>
   <small className="tool-note">{t('cLogP is the Crippen estimate. Rule of Five allows one violation and is a guideline, not a filter.')}</small></>;
  case 'alerts':return <><div className="wf-alerts">{ALERTS.map(([id,label,smarts])=><label key={id} className={p.alerts.includes(id)?'on':''}><input type="checkbox" checked={p.alerts.includes(id)} onChange={e=>set({alerts:e.target.checked?[...p.alerts,id]:p.alerts.filter(x=>x!==id)})}/><span><b>{t(label)}</b><code>{smarts}</code></span></label>)}</div>
   <small className="tool-note">{t('A short list of reactive or unstable groups for illustration. It is not a full PAINS or Brenk filter.')}</small></>;
  case 'substructure':return <>
   <label className="wf-num"><span>{t('SMARTS or SMILES pattern')}</span><input className="mono wf-input" value={p.smarts} spellCheck="false" onChange={e=>set({smarts:e.target.value})}/></label>
   <div className="tool-options wf-choice">
    <label><input type="radio" name={step.id+'-mode'} checked={p.mode!=='exclude'} onChange={()=>set({mode:'include'})}/><span><b>{t('Keep matches')}</b><small>{t('Keep molecules that contain the pattern.')}</small></span></label>
    <label><input type="radio" name={step.id+'-mode'} checked={p.mode==='exclude'} onChange={()=>set({mode:'exclude'})}/><span><b>{t('Remove matches')}</b><small>{t('Remove molecules that contain the pattern.')}</small></span></label></div>
   <small className="tool-note">{t('Aromatic and aliphatic atoms are matched as written in the pattern.')}</small></>;
  case 'similarity':return <>
   <div className="tool-options wf-choice">
    <label><input type="radio" name={step.id+'-ref'} checked={p.fromInput} disabled={!steps.some(s=>s.kind==='input')} onChange={()=>set({fromInput:true})}/><span><b>{t('First input molecule')}</b><small>{t('Compare every candidate with the lead.')}</small></span></label>
    <label><input type="radio" name={step.id+'-ref'} checked={!p.fromInput} onChange={()=>set({fromInput:false})}/><span><b>{t('Reference SMILES')}</b><small>{t('Compare with a molecule you enter.')}</small></span></label></div>
   {!p.fromInput&&<input className="mono wf-input" value={p.reference} spellCheck="false" onChange={e=>set({reference:e.target.value})} aria-label={t('Reference SMILES')}/>}
   <div className="wf-row"><Num label="Minimum Tanimoto" value={p.min} min={0} max={1} step={0.05} onChange={v=>set({min:v})}/></div>
   <small className="tool-note">{t('Morgan fingerprint · radius 2 · 2,048 bits · Tanimoto coefficient.')}</small></>;
  case 'rank':{const targets=profileTargets(steps);return <><div className="wf-row three">
   <label className="wf-num"><span>{t('Rank by')}</span><select value={p.by} onChange={e=>set({by:e.target.value,order:e.target.value==='similarity'?'desc':e.target.value==='profile'?'asc':p.order})}>
    {steps.some(s=>s.kind==='similarity')&&<option value="similarity">{t('Similarity')}</option>}{targets.length>0&&<option value="profile">{t('Closeness to targets')}</option>}<option value="mw">MW</option><option value="logp">cLogP</option><option value="tpsa">TPSA</option></select></label>
   <label className="wf-num"><span>{t('Order')}</span><select value={p.order} onChange={e=>set({order:e.target.value})}><option value="desc">{t('High to low')}</option><option value="asc">{t('Low to high')}</option></select></label>
   <Num label="Keep top" value={p.top} min={1} max={100} onChange={v=>set({top:v})}/></div>
   {p.by==='profile'&&<small className="tool-note">{t('Distance from the targets:')} {targets.map(x=>`${x.property} ${x.target}`).join(' · ')}. {t('Each difference is divided by a typical spread so properties weigh about equally.')}</small>}</>;}
  default:return null;
 }
}

function ResultTable({result,rdkit,tab,showDistance}){
 const {t}=useLocale();const [page,setPage]=useState(0);
 useEffect(()=>setPage(0),[result,tab]);
 const rows=tab==='kept'?result.records.map(r=>({r})):result.dropped.map(d=>({r:d.record,reason:d.reason}));
 const pages=Math.max(1,Math.ceil(rows.length/PAGE));
 const visible=useMemo(()=>rows.slice(page*PAGE,page*PAGE+PAGE).map(x=>({...x,svg:rdkit&&(x.r.smiles||x.r.input)?depict(rdkit,x.r.smiles||x.r.input):null})),[rows,page,rdkit]);
 if(!rows.length)return <div className="tool-empty wf-empty"><Icon name={tab==='kept'?'Atom':'CircleCheck'} size={30}/><h3>{t(tab==='kept'?'No molecules left after this step':'Nothing was removed in this step')}</h3></div>;
 return <><div className="wf-table">{visible.map(({r,reason,svg})=><div className="wf-mol" key={r.id+(reason||'')}>
   {svg?<img className="chem-svg" src={svgSrc(svg)} alt={r.name}/>:<span className="chem-svg chem-missing"><Icon name="Atom" size={22}/></span>}
   <div className="wf-mol-main"><div className="wf-mol-name">{r.rank&&<span className="wf-rank">#{r.rank}</span>}<b>{r.name}</b>{r.origin==='mosa'&&<Badge tone="success">{t('Model output')}</Badge>}{r.origin==='manual'&&<Badge tone="warning">{t('Manual input')}</Badge>}</div>
    <code>{r.smiles||r.input}</code>
    {reason?<p className="wf-reason"><Icon name="CircleX" size={14}/>{reasonText(t,reason)}</p>:<div className="wf-values">
     {r.similarity!==undefined&&<span><i>Tanimoto</i>{r.similarity.toFixed(2)}</span>}
     {r.values&&<><span><i>MW</i>{r.values.mw.toFixed(1)}</span><span><i>cLogP</i>{r.values.logp.toFixed(2)}</span><span><i>TPSA</i>{r.values.tpsa.toFixed(1)}</span><span><i>RotB</i>{r.values.rotb}</span></>}
     {showDistance&&Number.isFinite(r.score)&&<span><i>{t('Distance')}</i>{r.score.toFixed(2)}</span>}
     {r.mosa?.score&&<span><i>MOSA</i>{r.mosa.score.property_strict?t('All conditions met'):t('Not all conditions met')}</span>}
    </div>}
   </div></div>)}</div>
  {pages>1&&<div className="tool-pager wf-pager"><button onClick={()=>setPage(page-1)} disabled={page===0} aria-label={t('Previous page')}><Icon name="ChevronLeft" size={16}/></button><span>{page+1} / {pages}</span><button onClick={()=>setPage(page+1)} disabled={page>=pages-1} aria-label={t('Next page')}><Icon name="ChevronRight" size={16}/></button></div>}</>;
}

export function WorkflowRunner({entry,store}){
 const {t}=useLocale(),{navigate}=useApp(),runtime=useRDKit();
 const templateId=entry.templateId;
 const [steps,setSteps]=useState(entry.steps);
 const [renaming,setRenaming]=useState(false),[name,setName]=useState('');
 const [selected,setSelected]=useState(0);
 const [results,setResults]=useState([]);const [stale,setStale]=useState(false);
 const [busy,setBusy]=useState(false);
 const [tab,setTab]=useState('kept');const [error,setError]=useState('');
 const autoRan=useRef(false);
 const template=TEMPLATES.find(x=>x.id===templateId);

 async function run(list=steps,track=true){
  if(!runtime.rdkit||busy)return;
  setBusy(true);setError('');setStale(false);setResults([]);
  const finish=track?startRun({kind:'workflow',ref:entry.id,name:entry.name||template.name,route:'my-workflows/'+entry.id}):null;
  try{
   const out=await runWorkflow(runtime.rdkit,list,{onStep:(_,all)=>setResults([...all])});
   const failed=out.findIndex(r=>r.status==='error');if(failed>=0){setSelected(failed);setTab('kept');finish?.({error:out[failed].error||'A step failed'});}
   else{finish?.({inCount:out[0].outCount,outCount:out.at(-1).outCount});store.update(entry.id,{lastRun:{inCount:out[0].outCount,outCount:out.at(-1).outCount,at:Date.now()}});}
  }catch(e){setError(e.message);finish?.({error:e.message});}finally{setBusy(false);}
 }
 useEffect(()=>{if(runtime.status==='ready'&&!autoRan.current){autoRan.current=true;run(steps,false);}},[runtime.status]);

 function save(list){store.update(entry.id,{steps:list});}
 function resetDefaults(){if(busy)return;const list=instantiate(template).map((s,i)=>({...s,id:`${entry.id}-${i}`}));setSteps(list);save(list);setSelected(0);setTab('kept');setError('');run(list);}
 function updateStep(i,params){const list=steps.map((s,j)=>j===i?{...s,params}:s);setSteps(list);save(list);if(results.length)setStale(true);}
 function rename(){const v=name.trim();if(v&&v!==displayName(entry,template,t))store.update(entry.id,{name:v});setRenaming(false);}
 const final=results.length===steps.length&&results.at(-1)?.status==='done'?results.at(-1):null;
 function exportResults(){download(toCSV(final.records.map(r=>({rank:r.rank??'',name:r.name,smiles:r.smiles||r.input,origin:r.origin,tanimoto:r.similarity??'',mw:r.values?.mw??'',clogp:r.values?.logp??'',tpsa:r.values?.tpsa??'',rotb:r.values?.rotb??''}))),`${templateId}-results.csv`,'text/csv');}

 const step=steps[selected],result=results[selected];
 const generation=results.find(r=>r.kind==='generate');

 return <div className="tool-page workflow-page">
  <header className="tool-header">
   <button className="tool-back" onClick={()=>navigate('workflows')}><Icon name="ChevronLeft" size={16}/>{t('Workflows')}</button>
   <div className="tool-header-row">
    <ResourceAvatar kind="workflow" size={52}/>
    <div className="tool-title">
     {renaming?<input className="wf-rename" autoFocus value={name} maxLength={60} onChange={e=>setName(e.target.value)} onBlur={rename} onKeyDown={e=>{if(e.key==='Enter')rename();if(e.key==='Escape')setRenaming(false);}} aria-label={t('Workflow name')}/>
     :<h1 className="wf-title">{displayName(entry,template,t)}<button className="wf-rename-button" onClick={()=>{setName(displayName(entry,template,t));setRenaming(true);}} aria-label={t('Rename')} title={t('Rename')}><Icon name="Pencil" size={15}/></button></h1>}
     <p>{t(template.summary)}</p></div>
    <div className="tool-header-side">
     <RuntimeBadge/>
    </div>
   </div>
  </header>

  {runtime.status==='error'&&<RuntimeError runtime={runtime}/>}
  <div className="tool-split wf-split">
   <section className="tool-panel tool-controls wf-steps">
    <h2>{t('Pipeline')}</h2>
    <ol className="wf-list">{steps.map((s,i)=>{const r=results[i];const running=busy&&results.length===i;
     return <li key={s.id}><button className={`wf-step ${i===selected?'active':''} ${r?.status||''} ${running?'running':''}`} onClick={()=>{setSelected(i);setTab('kept');}}>
      <span className="wf-step-index">{r?.status==='done'?<Icon name="Check" size={14}/>:r?.status==='error'?<Icon name="X" size={14}/>:String(i+1)}</span>
      <span className="wf-step-icon"><Icon name={STEP_ICONS[s.kind]} size={17}/></span>
      <span className="wf-step-text"><b>{t(STEP_LABELS[s.kind])}</b><small>{running?t('Running…'):r?.status==='error'?t('Failed'):r?(s.kind==='generate'?t('Manual candidates'):s.kind==='input'?`${r.outCount} ${t('molecules')}`:`${r.dropped.length} ${t('removed')}`):t('Not run')}</small></span>
      <span className="wf-step-count">{r?.status==='done'?<>{(s.kind!=='input'&&!(s.kind==='generate'&&r.inCount===0))&&<><em>{r.inCount}</em><Icon name="ArrowRight" size={12}/></>}<strong>{r.outCount}</strong></>:''}</span>
      {r?.status==='done'&&steps[0]&&<i className="wf-bar" style={{'--w':`${Math.max(4,100*r.outCount/Math.max(1,...results.filter(x=>x.status==='done').map(x=>Math.max(x.inCount,x.outCount))))}%`}}/>}
     </button></li>;})}</ol>
    <div className="tool-run wf-run">
     {stale&&!busy&&<p className="wf-stale"><Icon name="InfoCircle" size={15}/>{t('Parameters changed. Run again to update the results.')}</p>}
     <Button primary icon="PlayerPlay" disabled={runtime.status!=='ready'||busy} onClick={()=>run()}>{t(runtime.status==='loading'?'Loading runtime…':busy?'Running workflow…':'Run workflow')}</Button>
     <div className="wf-file">
      <button className="tool-chip-button" onClick={()=>download(JSON.stringify(serialiseWorkflow(templateId,steps),null,2)+'\n',`${templateId}.workflow.json`,'application/json')}><Icon name="Download" size={14}/>{t('Export workflow file')}</button>
      <button className="tool-chip-button" disabled={busy} onClick={resetDefaults}><Icon name="Refresh" size={14}/>{t('Restore defaults')}</button>
     </div>
     {error&&<p className="structure-error" role="alert">{t(error)}</p>}
    </div>
   </section>

   <section className="tool-panel tool-results wf-detail">
    <div className="tool-results-head"><h2><span className="wf-detail-index">{String(selected+1).padStart(2,'0')}</span>{t(STEP_LABELS[step.kind])}</h2>
     <div className="tool-actions">{result?.status==='done'&&step.kind==='generate'&&<Badge tone="warning">{t('Manual input · not model output')}</Badge>}
      {final&&selected===steps.length-1&&<Button icon="Download" onClick={exportResults}>{t('Export results')}</Button>}</div></div>
    <div className="wf-params"><StepParams step={step} steps={steps} update={params=>updateStep(selected,params)}/></div>
    <div className="wf-output">
     {result?.status==='error'?<p className="structure-error" role="alert">{t(result.error)}</p>
     :result?<><div className="wf-tabs" role="tablist">
       <button role="tab" aria-selected={tab==='kept'} className={tab==='kept'?'active':''} onClick={()=>setTab('kept')}>{t('Kept')} <b>{result.outCount}</b></button>
       <button role="tab" aria-selected={tab==='dropped'} className={tab==='dropped'?'active':''} onClick={()=>setTab('dropped')}>{t('Removed')} <b>{result.dropped.length}</b></button>
       {stale&&<span className="wf-tabs-note">{t('Showing the last run')}</span>}</div>
      <ResultTable result={result} rdkit={runtime.rdkit} tab={tab} showDistance={step.kind==='rank'&&step.params.by==='profile'}/></>
     :<div className="tool-empty wf-empty"><Icon name={busy?'Progress':'PlayerPlay'} size={30}/><h3>{t(busy?'Waiting for earlier steps':results.length?'This step did not run':'Run the workflow to see this step’s output')}</h3>{results.some(r=>r.status==='error')&&!busy&&<p>{t('An earlier step failed, so the run stopped there.')}</p>}</div>}
    </div>
    {generation?.source==='manual'&&selected>0&&steps[selected].kind!=='generate'&&<small className="tool-note">{t('Candidates in this run come from the manual list in the generation step, not from MOSA.')}</small>}
   </section>
  </div>
 </div>;
}
