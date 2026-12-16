import {Marketplace,ResourceRepository} from './Marketplace';
import {ModelHub} from './ModelHub';
import {AgentBuilder,BuildPage} from './AgentBuilder';
import {AgentChat} from './AgentChat';
import {FlowBuilder} from './FlowBuilder';
import {WorkflowExplore,WorkflowRunPage} from './WorkflowLibrary';
import {DatasetsPage} from './DownloadPages';
import {MyDatasets} from './MyDatasets';
import {CatalogPage} from './ExplorePage';
import {DocsSite} from './DocsPage';
import {ThemeSwitcher} from './theme';
import {RepositoryAvatar,RepositoryControl,useRepositoryAuth} from './Repository';
import {GuestHome} from './GuestHome';
import { useLocale, LanguageSwitcher } from "./i18n";
import React, { useState, useEffect, createContext, useContext, useSyncExternalStore } from 'react';
import {PlatformIcon} from './PlatformIcon';
import {Button} from './Button';
import {PlatformDialog} from './PlatformDialog';
import mark from './assets/hulab-mark.png';
import { compounds, modelRows } from '../science/js/data';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import { PipelineEditor } from './Workspace';
import { PageContent } from './Pages';
import { SettingsPage } from './ModelSettings';
import { computeCanadaRoute, desktopPreview, isComputeCanadaRoute, nativeCluster } from './ComputeCanadaPanel';
import './workspace-rail.css';
const Context = createContext(null);
export const useApp = () => useContext(Context);
export const Icon = PlatformIcon;
export {Button};
export function IconButton({
  name,
  label,
  ...props
}) {
  const {
    t
  } = useLocale();
  return <button className="icon-button" title={t(label)} aria-label={t(label)} {...props}><Icon name={name} /></button>;
}
export function Badge({
  children,
  tone = 'muted'
}) {
  const {
    t
  } = useLocale();
  return <span className={'badge ' + tone}>{t(children)}</span>;
}
export function Field({
  label,
  options,
  value,
  onChange,
  type = 'text',
  placeholder
}) {
  const {
    t
  } = useLocale();
  return <label className="field"><span>{t(label)}</span>{t(options ? <select value={value} onChange={onChange}>{t(options.map(o => <option key={o} value={o}>{t(o)}</option>))}</select> : <input type={type} value={value} onChange={onChange} placeholder={t(placeholder)} />)}</label>;
}
export function Tabs({
  items,
  active,
  onChange
}) {
  const {
    t
  } = useLocale();
  return <div className="tabs" role="tablist">{t(items.map(item => <button key={item} role="tab" aria-selected={active === item} className={active === item ? 'active' : ''} onClick={() => onChange(item)}>{t(item)}</button>))}</div>;
}
export function Empty({
  icon = 'DatabaseOff',
  title,
  children,
  action
}) {
  const {
    t
  } = useLocale();
  return <div className="empty"><Icon name={icon} size={42} /><h2>{t(title)}</h2><p>{t(children)}</p>{t(action)}</div>;
}
export function Table({
  heads,
  children
}) {
  const {
    t
  } = useLocale();
  return <div className="table-wrap"><table><thead><tr>{t(heads.map((h, i) => <th key={i}>{t(h)}</th>))}</tr></thead><tbody>{t(children)}</tbody></table></div>;
}
export const navigation = [
 {label:'MAIN',title:'Workspace',items:[
  ['marketplace','NavResources','Resources'],
  ['repository','NavRepository','Resource Repository'],
  ['build','NavBuild','Build'],
  ['my-data','Database','My data'],
 ]},
];
const DEFAULT_PAGE = 'agent-chat';
const wideChat = '(min-width: 861px)';
const hasWideChat = () => window.matchMedia(wideChat).matches;
function subscribeToChatWidth(onChange) {
  const media = window.matchMedia(wideChat);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
const BUILDER_PAGES = ['agent-builder', 'workflow-builder'];
const retiredRoutes = new Map([
 ['dashboard', DEFAULT_PAGE],
 ['workspace', DEFAULT_PAGE],
 ['my-models', 'models'],
 ['my-apps', 'apps'],
 ['my-datasets', 'datasets'],
 ['my-workflows', 'workflows'],
]);
function routePage(hash){return !hash||hash==='home'?DEFAULT_PAGE:hash==='explore'?'models':hash==='docs'?'docs':hash.startsWith('docs/')?'doc':hash==='agent-workflow'?'workflows':hash.startsWith('agent-builder/')?'agent-builder':hash.startsWith('agent-chat/')?'agent-chat':hash.startsWith('workflow-builder/')?'workflow-builder':/^(my-workflows|agent-workflow)\//.test(hash)?'my-workflows':hash.startsWith('tool/')||hash==='similarity'?'tool':hash.startsWith('structures/')?'structures':hash.startsWith('model/')?'model':hash==='mosa'?'model':isComputeCanadaRoute(hash)||hash==='admin/users'||hash==='admin/openai'?'settings':titles[hash]?hash:'models'}

const toolFromHash=h=>h==='similarity'?'similarity':h.startsWith('tool/')?h.slice(5):null;
const titles = {
  marketplace: ['Resources',''],
  repository: ['Resource Repository',''],
  build: ['Build',''],
  'agent-builder': ['Agent Builder',''],
  'agent-chat': ['Agent Chat',''],
  'workflow-builder': ['Workflow Builder',''],
  workflows: ['Workflows',''],
  datasets: ['Datasets',''],
  'my-data': ['My data',''],
  explore: ['Overview',''],
  'my-workflows': ['Workflows',''],
  similarity: ['Tanimoto similarity',''],
  tool: ['Applications',''],
  docs: ['Documentation',''],
  doc: ['Documentation',''],
  structures: ['Molecules & structures', 'Enter a structure, inspect it and save it to your library.'],
  model:['Model demo',''],demos:['Model demos',''],apps:['Applications',''],
  experiments: ['Experiment runs', 'Monitor, compare and reproduce your discovery experiments.'],
  compounds: ['Compound library', 'One collection for every stage of discovery.'],
  models: ['Model registry', 'Research methods, adapter versions and execution readiness.'],
  representations: ['Multimodal representations', 'Connect molecular views in a shared representation space.'],
  screening: ['Virtual screening', 'From compound library to a ranked shortlist.'],
  prediction: ['Property prediction', 'Compare predicted profiles and make trade-offs visible.'],
  design: ['Molecule design', 'Explore the next generation of candidates.'],
  mosa: ['MOSA workspace', 'An independent module within HU Lab Discovery.'],
  settings: ['Settings',''],
  help: ['Help & support', 'A guide to the discovery workflow.']
};
export function App() {
  const {status,user} = useRepositoryAuth();
  const {
    t,language
  } = useLocale();
  const [page, setPage] = useState(() => routePage(retiredRoutes.get(location.hash.slice(1)) ?? location.hash.slice(1)));
  const [routeContext, setRouteContext] = useState(() => ({path:location.hash.slice(1), state:history.state}));
  const nativeDesktop = window.webkit?.messageHandlers?.hulabDesktop;
  const wideChatLayout = useSyncExternalStore(subscribeToChatWidth, hasWideChat);
  const desktopChat = wideChatLayout && page === 'agent-chat';
  const clusterAvailable = nativeCluster || desktopPreview || import.meta.env.VITE_HULAB_OWNER === 'true';
  useEffect(()=>{
    if (!desktopPreview || nativeDesktop || status !== 'authenticated') return;
    const shortcut = event=>{
      if (!event.metaKey || !event.shiftKey || event.altKey || event.ctrlKey || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      location.hash = computeCanadaRoute;
    };
    window.addEventListener('keydown', shortcut);
    return ()=>window.removeEventListener('keydown', shortcut);
  }, [nativeDesktop, status]);
  const [marketReturn, setMarketReturn] = useState(DEFAULT_PAGE);
  const [modelId,setModelId]=useState(()=>location.hash.startsWith('#model/')?location.hash.slice(7):'mosa');
  const [toolId,setToolId]=useState(()=>toolFromHash(location.hash.slice(1)));
  const [docId,setDocId]=useState(()=>location.hash.startsWith('#docs/')?location.hash.slice(6):'');

  const hubPage=['marketplace','explore','datasets','agent-builder','agent-chat','workflow-builder','workflows','my-workflows','models','demos','apps','model','similarity','tool','docs','doc'].includes(page);
  const compactNav={marketplace:['资源','Resources'],repository:['仓库','Repo'],'my-data':['我的数据','My data'],models:['模型','Models'],apps:['应用','Apps'],workflows:['工作流','Flows'],datasets:['数据','Data'],'workflow-builder':['流程','Workflow'],experiments:['实验','Runs'],compounds:['化合物','Library'],settings:['设置','Settings'],help:['帮助','Help']};
  const navLabel=(id,label)=>compactNav[id]?.[language==='zh'?0:1]??t(label);
  const [projectName] = useState(() => localStorage.getItem('hu-project-name') || 'Kinase discovery');
  const [notifications] = useState(() => localStorage.getItem('hu-notifications') !== 'false');
  const
    [selected, setSelected] = useState(compounds[0]),
    [toast, setToast] = useState(''),
    [modal, setModal] = useState(null),
    [runName, setRunName] = useState('Discovery pipeline'),
    [customRunName,setCustomRunName]=useState(false),
    [running, setRunning] = useState(false),
    [draftSaved, setDraftSaved] = useState(true);
  const [runs, setRuns] = useState([{
    id: 'EXP-024',
    module: 'Discovery pipeline',
    status: 'Running',
    progress: 64,
    started: 'Oct 8, 2026 14:22',
    duration: '12 min',
    owner: 'BC',
    compute: 'Local CPU'
  }, {
    id: 'EXP-023',
    module: 'Property prediction',
    status: 'Completed',
    progress: 100,
    started: 'Oct 7, 2026 09:14',
    duration: '36 min',
    owner: 'JL',
    compute: 'Local CPU'
  }, {
    id: 'EXP-022',
    module: 'Virtual screening',
    status: 'Completed',
    progress: 100,
    started: 'Oct 7, 2026 13:03',
    duration: '28 min',
    owner: 'MK',
    compute: 'Local CPU'
  }]);
  useEffect(() => { document.querySelector('.main')?.scrollTo(0, 0); }, [page, modelId, toolId]);
  function navigate(p, {state, replace=false}={}) {
    p = retiredRoutes.get(p) ?? p;
    const previousRoute = location.hash.slice(1);
    if (p === previousRoute) return;
    if (p === 'marketplace' && page !== 'marketplace') setMarketReturn(previousRoute || DEFAULT_PAGE);
    let nextState = state ?? null;
    if (p.startsWith('workflow-builder/')) {
      const workflowReturn = ['build', 'repository'].includes(previousRoute) ? previousRoute : 'workflow-builder';
      nextState = {...state, workflowReturn};
    } else if (p.startsWith('agent-builder/')) {
      nextState = {agentReturn:previousRoute||DEFAULT_PAGE, ...state};
    } else if (p.startsWith('model/')) {
      nextState = {modelReturn:previousRoute||'marketplace', ...state};
    }
    const oldURL = location.href;
    history[replace ? 'replaceState' : 'pushState'](nextState, '', '#' + p);
    setRouteContext({path:p, state:nextState});
    setPage(routePage(p));if(p.startsWith('model/'))setModelId(p.slice(6));if(p.startsWith('docs/'))setDocId(p.slice(5));setToolId(toolFromHash(p));
    window.dispatchEvent(new HashChangeEvent('hashchange', {oldURL, newURL:location.href}));
  }
  function notify(text) {
    setToast(text);
  }
  function openRun(name = titles[page][0]) {
    setRunName(name);setCustomRunName(false);
    setModal('run');
  }
  function startRun() {
    const id = 'EXP-' + String(25 + runs.filter(x => x.demo).length).padStart(3, '0');
    setRuns(r => [{
      id,
      module: runName,
      customName:customRunName,
      status: 'Running',
      progress: 0,
      started: 'Just now',
      duration: '0 min',
      owner: 'BC',
      compute: 'Local CPU',
      demo: true
    }, ...r]);
    setRunning(true);
    setModal(null);
    if (notifications) notify('Demo run started. No research model is being executed.');
  }
  function exportData() {
    const blob = new Blob(['compound,model_score,confidence,data_type\n' + compounds.map(c => `${c.id},${c.score},${c.confidence},illustrative`).join('\n')], {
      type: 'text/csv'
    });
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = 'hu-lab-demo-candidates.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Illustrative candidate data exported.');
  }
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setRuns(r => r.map(x => x.demo && x.progress < 100 ? {
      ...x,
      progress: Math.min(100, x.progress + 10),
      status: x.progress >= 90 ? 'Completed' : 'Running'
    } : x)), 650);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => {
    const f = () => {
      const hash = location.hash.slice(1);
      const p = retiredRoutes.get(hash) ?? hash;
      if (p !== hash) history.replaceState(history.state, '', '#' + p);
      setRouteContext(previous => previous.path === p ? previous : {path:p, state:history.state});
      setPage(routePage(p));setToolId(toolFromHash(p));if(p.startsWith('docs/'))setDocId(p.slice(5));if(p.startsWith('model/'))setModelId(p.slice(6));else if(p==='mosa')setModelId('mosa');
    };
    f();
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  if (status !== 'authenticated') return <GuestHome/>;
  const ctx = {
    projectName,
    page,
    openClusterPanel: clusterAvailable ? ()=>navigate(computeCanadaRoute) : undefined,
    navigate,
    routeState: routeContext.state,
    selected,
    setSelected,
    notify,
    modal,
    setModal,
    openRun,
    runs,
    exportData,
    draftSaved,
    setDraftSaved
  };
  const inMarketplace=['models','model','apps','tool','datasets'].includes(page);
  const isActive=id=>page===id||(id==='build'&&BUILDER_PAGES.includes(page))||(id==='marketplace'&&inMarketplace)||(id==='docs'&&page==='doc')||(id==='compounds'&&page==='structures')||(id==='models'&&page==='model')||(id==='apps'&&(page==='similarity'||page==='tool'));
  const docsPage=page==='docs'||page==='doc';
  const resourceBrowserPage=page==='marketplace'||page==='repository'||page==='model';
  const siteTopbar=<header className="home-topbar"><button className="brand-home" aria-label={`HU LAB · ${t('Agent Chat')}`} onClick={()=>navigate(DEFAULT_PAGE)}><b>HU <span>LAB</span></b></button><nav className="home-nav" aria-label={t('Main navigation')}>{[['models','Models'],['apps','Applications'],['datasets','Datasets'],['docs','Documentation'],['agent-builder','Agent Builder'],['workflow-builder','Workflow Builder']].map(([id,label])=><button key={id} className={id==='docs'&&docsPage?'active':''} aria-current={id==='docs'&&docsPage?'page':undefined} onClick={()=>navigate(id)}>{t(label)}</button>)}</nav><div className="header-controls"><RepositoryControl/><ThemeSwitcher/><LanguageSwitcher/><Button primary onClick={()=>navigate(DEFAULT_PAGE)}>{t('Agent Chat')}</Button></div></header>;
  return <Context.Provider value={ctx}><div className={'app ' + (docsPage ? 'home-mode docs-mode' : 'workspace-shell is-collapsed') + (page==='agent-chat'?' chat-mode':'') + (desktopChat?' desktop-chat':'') + (resourceBrowserPage?' marketplace-mode':'')}>
{docsPage?<div className="home-shell docs-shell">{siteTopbar}<main className="home-main"><DocsSite docId={page==='doc'?docId:''}/></main></div>:<><aside className="sidebar workspace-rail" aria-label={t('Main navigation')}>
  <div className="workspace-rail-logo"><img src={mark} alt="HU LAB"/></div>
  <div className="sidebar-brand">
    <button type="button" className="brand-home" title={t('Agent Chat')} aria-current={page===DEFAULT_PAGE?'page':undefined} onClick={()=>navigate(DEFAULT_PAGE)}>
      <Icon name="NavHome" size={20}/><span>{t('Home')}</span>
    </button>
  </div>
  <nav className="sidebar-nav">
    {navigation.map(group => <div className="nav-group" key={group.label}>
      {group.items.map(([id,icon,label]) => {
        const name=navLabel(id,label);
        return <button type="button" key={id} className={isActive(id)?'nav-item active':'nav-item'} onClick={()=>navigate(id)}
          title={name} aria-label={name} aria-current={isActive(id)?'page':undefined}>
          <Icon name={icon} size={20}/><span>{name}</span>
        </button>;
      })}
    </div>)}
  </nav>
  <div className="sidebar-bottom">
    <div className="workspace-rail-appearance"><ThemeSwitcher/><LanguageSwitcher compact/></div>
    <div className="workspace-rail-account">
      <button type="button" className="button repo-open" aria-label={t('Settings')} title={t('Settings')}
        aria-current={page==='settings'?'page':undefined} onClick={()=>navigate('settings')}>
        <RepositoryAvatar name={user?.name||user?.email}/>
      </button>
    </div>
  </div>
</aside>
<main className="main">{page==='marketplace'?<Marketplace onBack={()=>navigate(marketReturn)}/>:page==='repository'?<ResourceRepository/>:page==='my-data'?<MyDatasets navigate={navigate} initialId={routeContext.state?.datasetId}/>:page==='explore'?<CatalogPage kind="model"/>:page==='datasets'?<DatasetsPage/>:page==='workflows'?<WorkflowExplore/>:page==='my-workflows'?<WorkflowRunPage/>:page==='build'?<BuildPage/>:page==='agent-builder'?<AgentBuilder/>:page==='agent-chat'?<AgentChat desktop={desktopChat}/>:page==='workflow-builder'?<FlowBuilder/>:page==='settings'?<SettingsPage path={routeContext.path} clusterAvailable={clusterAvailable}/>:hubPage?<ModelHub view={page} modelId={modelId} toolId={toolId} docId={docId}/>:<><div className="page-heading"><div className="breadcrumb">{t("Projects ")}<span>{t("/")}</span> {projectName==='Kinase discovery'?t(projectName):projectName} <span>{t("/")}</span>{t(titles[page][0])}</div><div className="heading-row"><div><h1>{t(titles[page][0])}</h1><p>{t(titles[page][1])} {page!=='structures'&&<span className="demo-mark">{t("Demo workspace")}</span>}</p></div><div className="heading-actions">{t(['experiments', 'screening', 'prediction', 'representations', 'design'].includes(page) && <Button primary icon="PlayerPlay" onClick={() => openRun()}>{t(page === 'design' ? 'Generate candidates' : 'Run experiment')}</Button>)}{t(page === 'compounds' && <Button primary icon="Upload" onClick={() => navigate('structures')}>{t("Import compounds")}</Button>)}{t(page === 'models' && <Button icon="Plus" onClick={() => setModal('model')}>{t("Register model")}</Button>)}</div></div></div><PageContent /></>}</main></>}

{t(toast && <div className="toast" role="status"><Icon name="CircleCheck" />{t(toast)}<IconButton name="X" label="Dismiss notification" onClick={() => setToast('')} /></div>)}
{modal && <PlatformDialog key={modal}
  title={t({
    run: 'Run experiment',
    pipeline: 'Pipeline editor',
    import: 'Import compounds',
    model: 'Register a research model',
    project: 'Project workspace',
    team: 'Research team',
    logs: 'Run logs',
    candidate: 'Candidate details'
  }[modal] || 'Workspace details')}
  size={modal === 'pipeline' ? 'wide' : 'medium'} onClose={() => setModal(null)}>
{t(modal === 'pipeline' ? <PipelineEditor /> : modal === 'run' ? <><p className="muted">{t("Review the configuration for this demonstration run.")}</p><Field label="Experiment name" value={runName} onChange={e => {setRunName(e.target.value);setCustomRunName(true)}} /><div className="callout"><Icon name="InfoCircle" /><span>{t("This prototype simulates progress. No research code or external compute is executed.")}</span></div><div className="modal-actions"><Button onClick={() => setModal(null)}>{t("Cancel")}</Button><Button primary icon="PlayerPlay" disabled={!runName.trim()} onClick={startRun}>{t("Start demo run")}</Button></div></> : modal === 'import' ? <ImportPanel /> : modal === 'model' ? <RegisterModel /> : modal === 'team' ? <div className="team-list">{t([['BC', 'Bochen Chen', 'Co-supervisor'], ['PH', 'Pingzhao Hu', 'Principal investigator'], ['CS', 'Undergraduate team', '4 student seats']].map(([a, n, r]) => <div key={a}><span className="avatar">{t(a)}</span><div><strong>{t(n)}</strong><p>{t(r)}</p></div><Badge>{t("Project member")}</Badge></div>))}</div> : modal === 'project' ? <><div className="project-card"><Icon name="Folder" /><div><h3>{projectName==='Kinase discovery'?t(projectName):projectName}</h3><p>{t("Demo project · 4 modules + MOSA")}</p></div><Badge tone="success">{t("Active")}</Badge></div><p className="muted">{t("Shared experiments, compounds and model artifacts.")}</p></> : modal === 'logs' ? <pre className="log">{t("[demo] Initializing experiment configuration\n[demo] Validating input collection: 12,480 compounds\n[demo] Selected compute: ")}{t("Local machine")}{t("\n[demo] Adapter metadata validated\n[demo] UI simulation; no model was loaded.\n[demo] Ready for research integration")}</pre> : <><img className="compound-detail" src="/assets/compound-structure.png" alt={t("Illustrative molecular scaffold")} /><h3>{t(selected.id)}</h3><p>{t("Model score ")}{t(selected.score)}{t(" · Confidence ")}{t(selected.confidence)}</p><p className="muted">{t("Illustrative candidate from VS-024. Scientific values are mock data.")}</p><Button primary onClick={() => {
              setModal(null);
              navigate('prediction');
            }}>{t("Evaluate properties")}</Button></>)}</PlatformDialog>}
</div></Context.Provider>;
}
function ImportPanel() {
  const {
    t
  } = useLocale();
  const {
    notify,
    setModal
  } = useApp();
  const [file, setFile] = useState(null);
  return <><p className="muted">{t("Choose a CSV, SDF or SMILES file to preview an import.")}</p><label className="upload-zone"><Icon name="CloudUpload" size={34} /><strong>{file ? file.name : t('Choose a compound file')}</strong><span>{t("CSV, SDF, SMI · Local preview only")}</span><input type="file" accept=".csv,.sdf,.smi,.smiles" onChange={e => setFile(e.target.files?.[0] || null)} /></label><div className="modal-actions"><Button primary disabled={!file} onClick={() => {
        notify(`Import preview prepared for ${file.name}. File contents were not uploaded.`);
        setModal(null);
      }}>{t("Preview import")}</Button></div></>;
}
function RegisterModel() {
  const {
    t
  } = useLocale();
  const {
    notify,
    setModal
  } = useApp();
  const [name, setName] = useState('');
  return <><Field label="Model name" value={name} onChange={e => setName(e.target.value)} placeholder={t("Research model name")} /><Field label="Module" options={['Representations', 'Virtual screening', 'Property prediction', 'Molecule design', 'MOSA']} /><Field label="Source repository" placeholder={t("https://github.com/…")} /><p className="muted">{t("Adapters must be validated with the paper authors.")}</p><div className="modal-actions"><Button primary disabled={!name.trim()} onClick={() => {
        notify(`Registration draft created for ${name}.`);
        setModal(null);
      }}>{t("Save registration draft")}</Button></div></>;
}
