import React,{useEffect,useRef,useState} from 'react';
import {Button,Icon,Badge,IconButton,useApp} from './App';
import {useLocale} from './i18n';
import {TEMPLATES,STEP_LABELS,parseWorkflow} from '../science/js/workflowEngine';
import {useMyWorkflows,displayName} from './workflowStore';
import {WorkflowRunner,STEP_ICONS} from './WorkflowPage';
import {CatalogPage} from './ExplorePage';
import {ResourceAvatar} from './Avatar';
import './tools.css';
import './workflow.css';
import './explore.css';

const hashId=()=>{
 const match=location.hash.match(/^#(?:my-workflows|agent-workflow)\/(.+)$/);
 try{return match?decodeURIComponent(match[1]):null;}catch{return null;}
};

export function WorkflowExplore(){
 const store=useMyWorkflows(),{navigate}=useApp(),{t}=useLocale();
 const [error,setError]=useState('');
 const file=useRef(null);
 const open=id=>navigate('my-workflows/'+encodeURIComponent(id));

 async function importFile(file){
  if(!file)return;
  setError('');
  try{
   const {template,steps}=parseWorkflow(await file.text());
   open(store.add(template,steps).id);
  }catch(error){setError(error.message);}
 }

 return <CatalogPage kind="workflow"
  toolbarAction={<>
   <button type="button" className="tool-chip-button" onClick={()=>file.current.click()}><Icon name="FileImport" size={14}/>{t('Import workflow file')}</button>
   <input ref={file} type="file" hidden accept=".json,application/json" onChange={e=>{importFile(e.target.files?.[0]);e.target.value='';}}/>
   {error&&<p className="structure-error" role="alert">{t(error)}</p>}
  </>}
  renderCard={item=><WorkflowCatalogCard template={item.workflow} onOpen={()=>{
   const entry=store.list.find(e=>e.templateId===item.id)??store.add(item.workflow);
   open(entry.id);
  }}/>}>
  {store.list.length>0&&<ConfiguredWorkflows store={store} open={open}/>}
 </CatalogPage>;
}

function WorkflowCatalogCard({template,onOpen}){
 const {t}=useLocale();
 return <article className="ex-card kind-workflow">
  <div className="ex-workflow-preview"><StepChain template={template}/></div>
  <div className="ex-card-body">
   <div className="ex-card-meta"><span>{t('Workflows')}</span><Badge tone={template.mosa?'warning':'success'}>{t(template.mosa?'Manual candidates':'Runs in browser')}</Badge></div>
   <div className="ex-card-id"><ResourceAvatar kind="workflow" size={36}/><h3>{t(template.name)}</h3></div><p>{t(template.summary)}</p>
   <div className="model-tags"><span>{template.steps.length} {t('steps')}</span></div>
  </div>
  <footer className="ex-card-foot">
   <button type="button" className="tool-open" onClick={onOpen}>{t('Open')}<Icon name="ArrowUpRight" size={15}/></button>
  </footer>
 </article>;
}

// Existing workflow links open the configured instance directly.
export function WorkflowRunPage(){
 const [id,setId]=useState(hashId);
 useEffect(()=>{const f=()=>setId(hashId());window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f);},[]);
 const store=useMyWorkflows();
 const entry=store.list.find(e=>e.id===id);
 return entry?<WorkflowRunner key={entry.id} entry={entry} store={store}/>:<MissingWorkflow/>;
}

function MissingWorkflow(){
 const {t}=useLocale(),{navigate}=useApp();
 return <div className="tool-page workflow-page"><div className="tool-empty wf-missing"><Icon name="Sitemap" size={34}/><h3>{t('Workflow not found')}</h3><p>{t('Open a workflow from the catalog to get started.')}</p><Button icon="ChevronLeft" onClick={()=>navigate('workflows')}>{t('Workflows')}</Button></div></div>;
}

function StepChain({template}){
 const {t}=useLocale();
 return <ol className="wf-chain" aria-label={t('Steps')}>{template.steps.map((s,i)=><li key={i} title={t(STEP_LABELS[s.kind])}><Icon name={STEP_ICONS[s.kind]} size={14}/></li>)}</ol>;
}

function since(t,ms){
 const m=Math.round((Date.now()-ms)/60000);
 if(m<1)return t('just now');if(m<60)return `${m} ${t('min ago')}`;
 const h=Math.round(m/60);if(h<24)return `${h} ${t('h ago')}`;
 return new Date(ms).toLocaleDateString();
}

function ConfiguredWorkflows({store,open}){
 const {t}=useLocale();
 const [confirm,setConfirm]=useState(null);

 return <section className="ex-section">
  <div className="ex-section-head"><div><h2>{t('Configured workflows')}</h2></div></div>
  <div className="wf-mine">{store.list.map(e=>{const tpl=TEMPLATES.find(x=>x.id===e.templateId);return <div key={e.id} className="wf-mine-row" role="link" tabIndex={0} onClick={()=>open(e.id)} onKeyDown={k=>{if(k.key==='Enter')open(e.id);}}>
    <ResourceAvatar kind="workflow" size={36}/>
    <div className="wf-mine-main"><b>{displayName(e,tpl,t)}</b><small>{t(tpl.name)} · {t(tpl.category)} · {e.steps.length} {t('steps')}</small></div>
    <StepChain template={tpl}/>
    <div className="wf-mine-run">{e.lastRun?<><span><em>{e.lastRun.inCount}</em><Icon name="ArrowRight" size={12}/><strong>{e.lastRun.outCount}</strong></span><small>{t('Last run')} {since(t,e.lastRun.at)}</small></>:<small>{t('Not run yet')}</small>}</div>
    <div className="wf-mine-actions" onClick={k=>k.stopPropagation()} onKeyDown={k=>k.stopPropagation()}>
     {confirm===e.id?<><span>{t('Remove this configuration?')}</span><button className="tool-chip-button danger" onClick={()=>{store.remove(e.id);setConfirm(null);}}>{t('Remove')}</button><button className="tool-chip-button" onClick={()=>setConfirm(null)}>{t('Cancel')}</button></>
     :<><Button icon="PlayerPlay" onClick={()=>open(e.id)}>{t('Open')}</Button><IconButton name="X" label={t('Remove workflow configuration')} onClick={()=>setConfirm(e.id)}/></>}
    </div>
   </div>;})}</div>
 </section>;
}
