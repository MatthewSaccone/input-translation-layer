import React,{useEffect,useRef,useState} from 'react';
import {Button,Icon,IconButton,Badge,useApp} from './App';
import {useLocale} from './i18n';
import {useAgents,blankAgent,newId,validateAgent,serialiseAgent,parseAgent,TOOL_CHOICES,toolById} from './agentStore';
import {useFlows,blankFlow} from './flowStore';
import {useLocalModels} from './localModels';
import {ResourceAvatar} from './Avatar';
import {useApiKey} from './apiKeys';
import {useRepositoryAuth} from './Repository';
import {ModelSettings} from './ModelSettings';
import {PlatformDialog} from './PlatformDialog';
import {configuredModelGroups,modelProvider} from './languageModels';
import './builder.css';

const routeId=prefix=>{const h=location.hash.slice(1);return h.startsWith(prefix+'/')?decodeURIComponent(h.slice(prefix.length+1)):null;};
export function useRouteId(prefix){
 const [id,setId]=useState(()=>routeId(prefix));
 useEffect(()=>{const f=()=>setId(routeId(prefix));window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f);},[prefix]);
 return id;
}
export function download(name,data){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const slug=s=>(s||'untitled').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'untitled';
export function since(t,ms){
 const m=Math.round((Date.now()-ms)/60000);
 if(m<1)return t('just now');if(m<60)return `${m} ${t('min ago')}`;
 const h=Math.round(m/60);if(h<24)return `${h} ${t('h ago')}`;
 return new Date(ms).toLocaleDateString();
}

// Shared title and actions for the builder lists.
export function BuilderHeader({tab,actions,showTabs=true}){
 const {t}=useLocale(),{navigate}=useApp();
 return <header className="ab-head">
  <div className="ab-head-row"><h1>{t(tab==='agents'?'Agents':tab==='chat'?'Agent Chat':'Workflows')}</h1><div className="ab-actions">{actions}</div></div>
  {showTabs&&<nav className="ab-tabs" role="tablist">{[['agents','Agents','agent-builder'],['chat','Chat','agent-chat'],['flows','Workflows','workflow-builder']].map(([id,label,to])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?'active':''} onClick={()=>navigate(to)}>{t(label)}</button>)}</nav>}
 </header>;
}

const BUILD_CHOICES = [
 {route:'agent-builder', icon:'Robot', tone:'blue', title:'Build an Agent', description:'Set instructions and choose a model and tools.'},
 {route:'workflow-builder', icon:'Hierarchy', tone:'violet', title:'Build a workflow', description:'Connect agents, tools and logic on a canvas'},
];

export function BuildPage(){
 const {t}=useLocale(),{navigate}=useApp();
 const flows=useFlows();
 function createWorkflow(){
  const flow=flows.add({...blankFlow(newId('flow')),name:t('New workflow')});
  navigate('workflow-builder/'+flow.id);
 }
 return <div className="hub-page build-page">
  <div className="ab-head-row">
   <h1>{t('Build')}</h1>
   {flows.list.length>0&&<Button icon="Folder" onClick={()=>navigate('workflow-builder')}>{t('My workflows')}</Button>}
  </div>
  <div className="build-choices">
   {BUILD_CHOICES.map(({route,icon,tone,title,description})=><button
    type="button" className="ab-card build-choice" key={route}
    onClick={route==='workflow-builder'?createWorkflow:()=>navigate('agent-builder/new')}
    aria-labelledby={route+'-title'} aria-describedby={route+'-description'}>
    <span className="ab-card-top">
     <span className={'ab-tile '+tone}><Icon name={icon} size={22}/></span>
     <Icon name="ChevronRight" size={17}/>
    </span>
    <b id={route+'-title'}>{t(title)}</b>
    <small id={route+'-description'}>{t(description)}</small>
   </button>)}
  </div>
 </div>;
}

export function AgentBuilder(){
 const id=useRouteId('agent-builder');
 const store=useAgents();
 if(!id)return <AgentList store={store}/>;
 if(id==='new')return <NewAgentEditor key="new" store={store}/>;
 const agent=store.get(id);
 return agent?<AgentEditor key={agent.id} agent={agent} store={store}/>:<Missing/>;
}

function NewAgentEditor({store}){
 const {t}=useLocale(),{routeState}=useApp();
 const [agent]=useState(()=>routeState?.agentDraft??{...blankAgent(newId()),name:t('New agent'),model:''});
 return <AgentEditor agent={agent} store={store} isNew/>;
}

function Missing(){
 const {t}=useLocale(),{navigate}=useApp();
 return <div className="hub-page ab-page"><div className="tool-empty my-empty"><Icon name="Robot" size={34}/><h3>{t('This agent is not in your list')}</h3><p>{t('Agents are kept in this browser. It may have been removed, or created in another browser.')}</p><Button icon="ChevronLeft" onClick={()=>navigate('agent-builder')}>{t('Back to agents')}</Button></div></div>;
}

function ToolAvatar({tool,size=36}){
 return tool.kind==='model'||tool.kind==='app'
  ? <ResourceAvatar kind={tool.kind} id={tool.ref} size={size}/>
  : <Icon name={tool.icon} size={size}/>;
}

function ToolIcons({tools}){
 const {t}=useLocale();
 const shown=tools.map(toolById).filter(Boolean);
 return <span className="ab-tool-icons">{shown.slice(0,3).map(tool=><span key={tool.id} title={tool.raw?tool.name:t(tool.name)}><ToolAvatar tool={tool} size={24}/></span>)}{shown.length>3&&<small>+{shown.length-3}</small>}</span>;
}

function AgentList({store}){
 const {t}=useLocale(),{navigate,notify}=useApp();
 const file=useRef(null);
 const open=a=>navigate('agent-builder/'+a.id);
 const create=()=>navigate('agent-builder/new');
 async function importFile(file){
  if(!file)return;
  try{
   const agentDraft=parseAgent(await file.text(),newId());
   navigate('agent-builder/new',{state:{agentDraft}});
  }catch(e){notify(e.message);}
 }
 const ghosts=Math.max(0,3-store.list.length);
 return <div className="hub-page ab-page">
  <BuilderHeader tab="agents" showTabs={false} actions={<>
   <Button icon="FileImport" onClick={()=>file.current?.click()}>{t('Import')}</Button>
   <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>{importFile(e.target.files?.[0]);e.target.value='';}}/>
   <Button primary icon="Plus" onClick={create}>{t('Create')}</Button></>}/>
  <section className="ab-section">
   <h2>{t(store.list.length?'Your agents':'Get started creating an agent')}</h2>
   <div className="ab-cards">
    <button type="button" className="ab-card ab-create" onClick={create}><span className="ab-tile green"><Icon name="Plus" size={20}/></span><b>{t('Create agent')}</b><small>{t('Describe what tasks you want it to do')}</small></button>
    {store.list.map(a=><button type="button" key={a.id} className="ab-card" onClick={()=>open(a)}>
     <span className="ab-card-top"><span className="ab-tile blue"><Icon name="Robot" size={19}/></span><ToolIcons tools={a.tools}/></span>
     <b>{a.name}</b><small>{a.description||t('No description yet')}</small>
     <span className="ab-meta"><span>{a.model||t('No model')}</span><span>{a.tools.length} {t('tools')}</span><span>{since(t,a.updatedAt)}</span></span>
    </button>)}
    {Array.from({length:ghosts},(_,i)=><div key={i} className="ab-card ab-ghost" aria-hidden="true"/>)}
   </div>
  </section>
 </div>;
}

function AgentEditor({agent,store,isNew=false}){
 const {t}=useLocale(),{navigate,notify,routeState}=useApp();
 const anthropic=Boolean(useApiKey('anthropic'));
 const openai=useRepositoryAuth().openAIConfigured === true;
 const modelGroups=configuredModelGroups({anthropic,openai});
 const [draft,setDraft]=useState(agent);
 const [query,setQuery]=useState('');
 const [settingsOpen,setSettingsOpen]=useState(false);
 const confirmed=useRef(false);
 useEffect(()=>{
  if(isNew||draft===agent)return;
  const timer=setTimeout(()=>store.save(draft),250);
  return()=>clearTimeout(timer);
 },[draft,isNew]);// eslint-disable-line react-hooks/exhaustive-deps
 const set=patch=>setDraft(d=>({...d,...patch}));
 const toggle=id=>set({tools:draft.tools.includes(id)?draft.tools.filter(x=>x!==id):[...draft.tools,id]});
 const selectableModel=modelGroups.some(group=>group.models.some(model=>model.id===draft.model));
 const modelIssue=!modelGroups.length?'Configure an API key in Settings to choose a model.':
  !selectableModel?'Choose a model from the configured providers.':'';
 const issues=validateAgent(draft).filter(issue=>issue!=='Choose a language model.');
 if(modelIssue)issues.push(modelIssue);
 const q=query.trim().toLowerCase();
 const localModels=useLocalModels();
 const choices=TOOL_CHOICES.filter(x=>(x.kind!=='model'||localModels.includes(x.ref))&&(!q||[x.name,t(x.name),x.group,t(x.group)].join(' ').toLowerCase().includes(q)));
 const returnRoute=routeState?.agentReturn||'build';
 const backLabel={
  'build':'Back to Build',
  'agent-builder':'Back to agents',
  'marketplace':'Back to Marketplace',
  'repository':'Back to Repository',
 }[returnRoute]||'Back to chat';
 function back(){
  if(!isNew&&draft!==agent)store.save(draft);
  navigate(returnRoute,{state:routeState?.composerDraft?{composerDraft:routeState.composerDraft}:null});
 }
 function confirmBuild(){
  if(issues.length||confirmed.current)return;
  try{
   store.add(draft);
  }catch(e){
   notify(e.message);
   return;
  }
  confirmed.current=true;
  if(routeState?.composerDraft){
   navigate('agent-chat/'+draft.id,{state:{composerDraft:routeState.composerDraft},replace:true});
   return;
  }
  navigate('agent-builder/'+draft.id,{state:{agentReturn:returnRoute},replace:true});
 }
 function remove(){store.remove(agent.id);navigate(returnRoute);}
 return <div className="ab-editor">
  <header className="ab-editor-bar">
   <IconButton name="ChevronLeft" label={backLabel} onClick={back}/>
   <input className="ab-title-input" value={draft.name} onChange={e=>set({name:e.target.value})} aria-label={t('Agent name')}/>
   <Badge tone={isNew||issues.length?'muted':'success'}>{t(isNew||issues.length?'Draft':'Ready')}</Badge>
   <span className="toolbar-spacer"/>
   {isNew
    ? <Button primary icon="Check" disabled={issues.length>0} onClick={confirmBuild}>{t('Confirm build')}</Button>
    : <IconButton name="Trash" label="Delete agent" onClick={remove}/>}
  </header>
  <div className="ab-editor-body">
   <section className="ab-form" aria-label={t('Agent definition')}>
    <label className="ab-field"><span>{t('Description')}</span><input value={draft.description} placeholder={t('What this agent is for')} onChange={e=>set({description:e.target.value})}/></label>
    <div className="ab-field">
     <label htmlFor="agent-language-model">{t('Language model')}</label>
     <select id="agent-language-model" aria-describedby="agent-model-help" value={draft.model} disabled={!modelGroups.length} onChange={e=>set({model:e.target.value})}>
      <option value="" disabled>{t(modelGroups.length?'Choose a language model.':'Configure an API key first')}</option>
      {draft.model&&!selectableModel&&<option value={draft.model} disabled>{draft.model} · {t('Unavailable')}</option>}
      {modelGroups.map(group=><optgroup key={group.provider} label={group.label}>{group.models.map(model=><option key={model.id} value={model.id}>{model.name}</option>)}</optgroup>)}
     </select>
     <small id="agent-model-help">{t(modelIssue||'Models are shown for providers with a saved API key.')}</small>
     <button type="button" className="text-button accent ab-model-settings" onClick={()=>setSettingsOpen(true)}>{t('Configure API keys')}</button>
    </div>
    <label className="ab-field"><span>{t('Instructions')}</span><textarea rows={9} value={draft.instructions} placeholder={t('Describe the task, the steps to follow and how to report results.')} onChange={e=>set({instructions:e.target.value})}/></label>
    <div className="ab-field"><span>{t('Tools')} <em>{draft.tools.length}</em></span>
     {draft.tools.length?<ul className="ab-chosen">{draft.tools.map(id=>{const x=toolById(id);return x&&<li key={id}><ToolAvatar tool={x}/><b>{x.raw?x.name:t(x.name)}</b><small>{x.kind==='mcp'?'MCP':t(x.group)}</small><IconButton name="X" label="Remove tool" onClick={()=>toggle(id)}/></li>;})}</ul>
     :<p className="ab-hint">{t('No tools yet. Add local models or available tools below.')}</p>}
    </div>
    <div className="ab-picker">
     <div className="ab-picker-bar">
      <label className="inline-search"><Icon name="Search" size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search tools')}/></label>
     </div>
     {[['model','Local models'],['app','Available tools']].map(([kind,label])=><div key={kind} className="ab-group"><h3>{t(label)}</h3>{choices.filter(x=>x.kind===kind).map(x=><label key={x.id} className={'ab-choice'+(draft.tools.includes(x.id)?' on':'')}><input type="checkbox" checked={draft.tools.includes(x.id)} onChange={()=>toggle(x.id)}/><ToolAvatar tool={x}/><span className="ab-choice-copy"><b>{x.raw?x.name:t(x.name)}</b><small>{t(x.group)}</small></span></label>)}{!choices.some(x=>x.kind===kind)&&<p className="ab-hint">{t(kind==='model'&&!q?'No local models found.':'No matching items.')}</p>}</div>)}
    </div>
   </section>
   <aside className="ab-side">
    <section className="ab-panel"><h2>{t('Checks')}</h2>{issues.length?<ul className="ab-issues">{issues.map(x=><li key={x}><Icon name="AlertTriangle" size={15}/>{t(x)}</li>)}</ul>:<p className="ab-ok"><Icon name="CircleCheck" size={16}/>{t('All checks passed.')}</p>}</section>
    <section className="ab-panel"><h2>{t('Definition')}</h2><pre className="ab-json">{JSON.stringify(serialiseAgent(draft),null,2)}</pre></section>
    <p className="ab-hint"><Icon name="InfoCircle" size={15}/>{t('Chat uses the selected model and its provider API key. Research models still run on your own machine.')}</p>
   </aside>
  </div>
  {settingsOpen&&<PlatformDialog title={t('Model API keys')} icon="ShieldLock" onClose={()=>setSettingsOpen(false)}>
   <ModelSettings embedded/>
  </PlatformDialog>}
 </div>;
}
