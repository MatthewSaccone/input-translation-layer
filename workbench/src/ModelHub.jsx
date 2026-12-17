import {HomePage} from './HomePage';
import {ModelDemo} from './ModelDemo';
import {GraphBANRun} from './GraphBANRun';
import {chatModelBridge} from './desktopPreview';
import {ModelFiles} from './DownloadPages';
import {localModelDownloads} from './downloads';
import {SimilarityApp} from './SimilarityApp';
import {ToolPage} from './ToolPage';
import {MethodFigure} from './DocsPage';
import {ModelGetButton} from './Marketplace';
import './model-detail.css';
import {CatalogPage} from './ExplorePage';
import {ResourceAvatar} from './Avatar';
import {docById,text as docText} from './docs';
import React,{useState,useEffect,useRef} from 'react';
import {useApp,Button,Icon,Badge,Table,Empty} from './App';
import {useLocale} from './i18n';
import {researchModels,taskIcons,taskDescriptions,runsLocally} from '../science/js/modelCatalog';
import {ownerMode,useOwnerResourceStatus} from './useOwnerResourceStatus.js';
import {ownerCatalogLabel} from './ownerResourceStatus.js';
import {OwnerModelStatus} from './OwnerModelStatus.jsx';
import './hub.css';

export function ModelHub({view='models',modelId,toolId,docId}){
 if(view==='home')return <HomePage/>;
 if(view==='model')return <ModelPage modelId={modelId}/>;
 if(view==='apps')return <CatalogPage kind="app"/>;
 if(view==='similarity')return <SimilarityApp/>;
 if(view==='tool')return <ToolPage appId={toolId}/>;
 if(view==='models')return <CatalogPage kind="model"/>;
 return <Catalog demos={view==='demos'}/>;
}
const WEIGHTS_LABEL={released:'Weights published',partial:'Weights to verify',pending:'Weights not published'};
export const weightsLabel=model=>WEIGHTS_LABEL[model.weights]||'Weights not published';
function Catalog({demos}){
 const {t}=useLocale(),{navigate}=useApp();const [query,setQuery]=useState(''),[task,setTask]=useState('All tasks'),[author,setAuthor]=useState('All authors'),[local,setLocal]=useState(false),[sort,setSort]=useState('Featured');
 const tasks=[...new Set(researchModels.map(m=>m.task))];
 const models=researchModels.filter(m=>(task==='All tasks'||m.task===task)&&(author==='All authors'||m.author===author)&&(!local||m.local)&&`${m.title} ${m.id} ${m.task} ${t(m.task)} ${m.local?'MOSA':''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='Newest first'?b.year-a.year:sort==='Name A–Z'?a.id.localeCompare(b.id):Number(b.local)-Number(a.local));
 return <div className="hub-page">{demos&&<div className="hub-heading"><div className="eyebrow">HU LAB / RESEARCH HUB</div><h1>{t('Model demos')} <span>{researchModels.length}</span></h1><p>{t('One playground for every research model. Choose a model and try its interface.')}</p></div>}
 {demos&&<div className="hub-top-tabs"><button onClick={()=>navigate('models')}>{t('Models')}</button><button className="active" onClick={()=>navigate('demos')}>{t('Model demos')}</button><button onClick={()=>navigate('apps')}>{t('Applications')} </button></div>}
 <div className="catalog-layout"><section className="catalog-results">
 <div className="task-chips" role="group" aria-label={t('Tasks')}>{['All tasks',...tasks].map(x=><button key={x} aria-pressed={task===x} className={task===x?'active':''} onClick={()=>setTask(x)}><Icon name={taskIcons[x]||'LayoutGrid'} size={15}/><span>{t(x)}</span><small>{x==='All tasks'?researchModels.length:researchModels.filter(m=>m.task===x).length}</small></button>)}</div>
 <div className="catalog-toolbar"><label className="inline-search"><Icon name="Search" size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search models, authors, tasks…')} aria-label={t('Search research models')}/></label><select aria-label={t('Authors')} value={author} onChange={e=>setAuthor(e.target.value)}>{['All authors',...new Set(researchModels.map(m=>m.author))].map(x=><option key={x} value={x}>{t(x)}</option>)}</select><label className="hub-check"><input type="checkbox" checked={local} onChange={e=>setLocal(e.target.checked)}/>{t('Local source available')}</label><select aria-label={t('Sort models')} value={sort} onChange={e=>setSort(e.target.value)}>{['Featured','Newest first','Name A–Z'].map(x=><option value={x} key={x}>{t(x)}</option>)}</select></div>
 <div className="catalog-summary"><span>{models.length} {t('models')}</span><span>{researchModels.filter(m=>!m.local).length} {t('paper models + MOSA')}</span>{(task!=='All tasks'||author!=='All authors'||local||query)&&<button className="text-button accent" onClick={()=>{setTask('All tasks');setAuthor('All authors');setLocal(false);setQuery('')}}>{t('Clear filters')}</button>}</div>
 <div className={demos?'model-grid demo-grid':'model-list'}>{models.map(model=>!demos?<ModelListItem key={model.id} model={model}/>:<article className="model-tile" key={model.id}><div className="model-tile-top"><span className={'task-icon '+(model.local?'local':'')}><Icon name={taskIcons[model.task]} size={21}/></span><span className="model-namespace">hu-lab <span>/</span></span><Badge tone={model.local?'success':model.weights==='released'?'success':'muted'}>{t(model.local?'Local source':weightsLabel(model))}</Badge></div><a className="model-name" href={'#model/'+model.id}>{model.name}</a><p>{model.local?'Molecular Subspace Assembly':model.title}</p><div className="model-tags"><span>{t(model.task)}</span><span>{t(model.publication)}</span></div>{demos&&<p className="demo-description">{t(taskDescriptions[model.task])}</p>}<div className="model-tile-footer"><span><Icon name="Book2" size={14}/>{model.author}</span><button onClick={()=>navigate('model/'+model.id)}>{t('Open demo')} <Icon name="ArrowUpRight" size={15}/></button></div></article>)}</div>
 {!models.length&&<Empty title={t('No models found')}>{t('Try another task, author or search term.')}</Empty>}
 <div className="catalog-bottom"><span>{t(localModelDownloads?'Model names, repositories and input/output come from each paper and its code. Demos preview the interface; download available files to run research models on your own machine.':'Model names, repositories and input/output come from each paper and its code. Demos preview the interface; run models in the HU LAB desktop app or on your Alliance account.')}</span><button className="text-button accent" onClick={()=>navigate('apps')}>{t('Explore applications')} →</button></div></section></div></div>;
}
function ModelListItem({model}) {
 const {t}=useLocale(),{navigate}=useApp();
 return <article className="model-list-item">
   <ResourceAvatar kind="model" id={model.id} size={40} className="model-list-avatar"/>
   <div className="model-list-identity"><a href={'#model/'+model.id}>{model.name}</a><p>{model.local?'Molecular Subspace Assembly · HU Lab':model.author}</p></div>
   <div className="model-tags"><span>{t(model.task)}</span><span>{t(model.publication)}</span></div>
   <Badge tone={model.local?'success':model.weights==='released'?'success':'muted'}>{t(model.local?'Local source':weightsLabel(model))}</Badge>
   <div className="model-list-actions"><button className="model-list-open" onClick={()=>navigate('model/'+model.id)}>{t('Open demo')}<Icon name="ArrowUpRight" size={15}/></button></div>
 </article>;
}
// App Store-style product page, in the same layout as Resources and My repository.
const MODEL_TABS=[['Introduction','介绍','Introduction'],['Demo','演示','Demo'],['Files','文件','Files']];
function ModelPage({modelId}){
 const {t,language}=useLocale(),{navigate,routeState,openClusterPanel}=useApp();const model=researchModels.find(m=>m.id===modelId);const [tab,setTab]=useState('Introduction');
 const L=(cn,en)=>language==='zh'?cn:en;
 const ownerStatus=useOwnerResourceStatus();
 const returnRoute=routeState?.modelReturn||'marketplace';
 const scroller=useRef(null);
 useEffect(()=>setTab('Introduction'),[modelId]);
 const pick=id=>{setTab(id);scroller.current?.scrollTo({top:0});};
 const back=<button type="button" className="market-back" aria-label={L('返回','Back')} onClick={()=>navigate(returnRoute)}><Icon name="ChevronLeft" size={18}/></button>;
 if(!model)return <div className="market-page model-detail" ref={scroller}>{back}<div className="market-inner"><p className="market-empty" role="status">{t('Model not found')}</p></div></div>;
 const graphban=!ownerMode&&model.id==='graphban'&&Boolean(chatModelBridge());
 const nativeRun=!ownerMode&&!graphban&&runsLocally(model)&&window.webkit?.messageHandlers?.hulabDesktop;
 const info=[
  ...(ownerMode?[[L('本地状态','Local status'),ownerCatalogLabel(model.id,ownerStatus,language)]]:[]),
  [L('任务','Task'),t(model.task)],
  [L('开发者','Developer'),model.local?'HU Lab':model.author],
  [L('发表','Publication'),t(model.publication)],
  [L('权重','Weights'),model.local?L('本地源码已核对','Local source verified'):t(weightsLabel(model))],
  [L('许可','Licence'),t(model.license)],
  [L('代码','Code'),model.repo?<a href={model.repo} target="_blank" rel="noreferrer noopener">{model.repo.replace('https://github.com/','')}</a>:model.local?L('实验室内部','Lab internal'):t('Pending')],
 ];
 return <div className="market-page model-detail" ref={scroller}>{back}<div className="market-inner">
  <header className="model-detail-head">
   <ResourceAvatar kind="model" id={model.id} size={112} className="model-detail-art"/>
   <div className="model-detail-title"><h1>{model.name}</h1><p>{model.local?'Molecular Subspace Assembly · HU Lab':`${model.author} · ${t(model.publication)}`}</p></div>
   <div className="model-detail-actions">
    {ownerMode&&tab!=='Local'&&<button type="button" className="market-pill" onClick={()=>pick('Local')}>{L('运行与本地状态','Runtime & status')}</button>}
    {ownerMode&&model.id==='rl-diffusion'&&openClusterPanel&&<button type="button" className="market-pill" onClick={openClusterPanel}><Icon name="Server" size={14}/>Compute Canada</button>}
    {!ownerMode&&tab!=='Demo'&&<button type="button" className="market-pill" onClick={()=>pick('Demo')}>{L('试用演示','Try demo')}</button>}
    {!ownerMode&&model.local&&openClusterPanel&&<button type="button" className="market-pill" onClick={openClusterPanel}><Icon name="Server" size={14}/>{L('集群作业','Cluster jobs')}</button>}
    {model.id==='graphban'&&<button type="button" className="market-pill" onClick={()=>navigate('structures/pin1')}>{L('查看 PIN1 结合位点','Explore PIN1 binding site')}</button>}
    {!ownerMode&&model.id!=='graphban'&&<ModelGetButton modelId={model.id}/>}
    {graphban&&tab!=='Run'&&<button type="button" className="market-pill model-detail-run" onClick={()=>pick('Run')}><Icon name="PlayerPlay" size={14}/>{L('在本机运行','Run on this Mac')}</button>}
    {nativeRun&&<button type="button" className="market-pill model-detail-run" onClick={()=>window.webkit.messageHandlers.hulabDesktop.postMessage({action:'open',model:model.id})}><Icon name="PlayerPlay" size={14}/>{L('在本机运行','Run on this Mac')}</button>}
   </div>
  </header>
  <dl className="model-detail-info">{info.map(([label,value])=><div key={label}><dt>{label}</dt><dd title={typeof value==='string'?value:undefined}>{value}</dd></div>)}</dl>
  <nav className="market-filters model-detail-tabs" aria-label={L('模型页面','Model sections')}>{(ownerMode?[MODEL_TABS[0],['Local','本地状态','Local status']]:graphban?[...MODEL_TABS,['Run','运行','Run']]:MODEL_TABS).map(([id,cn,en])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>pick(id)}>{L(cn,en)}</button>)}</nav>
  {ownerMode?(tab==='Introduction'?<ModelIntro model={model}/>:<OwnerModelStatus key={model.id} modelId={model.id}/>):tab==='Run'&&graphban?<GraphBANRun key={model.id}/>:tab==='Demo'?<ModelDemo key={model.id} model={model}/>:tab==='Introduction'?<ModelIntro model={model}/>:<Integration model={model}/>}
 </div></div>;
}
// What the model is, at a glance: the full guide lives on the documentation site.
function ModelIntro({model}){
 const {t,language}=useLocale(),{navigate}=useApp();const doc=docById(model.id);
 const method=doc?.sections?.find(s=>s.key==='method');
 return <div className="model-intro">
  <div className="model-intro-main">
   {doc?.tagline&&<p className="model-intro-lead">{docText(doc.tagline,language)}</p>}
   <dl className="model-intro-io">
    <div><dt><Icon name="FileImport" size={15}/>{t('Input')}</dt><dd>{docText(model.inputs,language)}</dd></div>
    <div><dt><Icon name="FileDescription" size={15}/>{t('Output')}</dt><dd>{docText(model.outputs,language)}</dd></div>
   </dl>
   <MethodFigure id={model.id} name={model.name}/>
   {method?.paragraphs?.[0]&&<section className="model-intro-method"><h3>{t('How it works')}</h3><p>{docText(method.paragraphs[0],language)}</p></section>}
   <div className="model-intro-actions">
    <Button primary icon="Book2" onClick={()=>navigate('docs/'+model.id)}>{t('Read the full documentation')}</Button>
   </div>
  </div>
 </div>;
}

function Integration({model}){const {t,language}=useLocale();const L=(cn,en)=>language==='zh'?cn:en;
 if(model.id==='graphban')return <section className="integration-page"><h3>{L('权重与文件','Weights and files')}</h3><p>{L('首次在桌面应用运行时会下载官方 BioSNAP 和 ChemBERTa 权重。','The desktop app downloads the public BioSNAP and ChemBERTa weights on first run.')}</p><a href={model.repo} target="_blank" rel="noreferrer noopener">{L('查看作者仓库','Author repository')}</a></section>;
 return <div className="integration-page"><ModelFiles modelId={model.id}/>{model.local?<><h3>{L('参考来源','References')}</h3><p>{t('Read-only inspection of the local MOSA repository informed this demo. The research repository was not modified.')}</p><Table heads={['Local reference','Role']}>{[['MOSA/release/README.md','Method and runtime requirements'],['MOSA/release/examples/requests.jsonl','Generation and editing request examples'],['MOSA/tests/test_public_contract.py','Property and scoring contract']].map(([f,r])=><tr key={f}><td><code>{f}</code></td><td>{t(r)}</td></tr>)}</Table></>:<Empty icon="FileCode" title={t('Author integration pending')}>{t('Add the official repository, validated example, checkpoint and runtime interface here when available.')}</Empty>}{localModelDownloads&&<div className="callout"><Icon name="InfoCircle"/>{L('在页面顶部点「获取」，选择下载到这台 Mac 或部署到 Alliance。下载完成后可以在本机运行。','Use Get at the top of this page to download the model to this Mac or deploy it to Alliance. Once it is on this Mac you can run it here.')}</div>}</div>}
