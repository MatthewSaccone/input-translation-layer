import React,{useMemo,useState} from 'react';
import {Icon,Badge,useApp} from './App';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {capabilityItems} from './capabilities';
import {researchModels,MODEL_BRIEFS} from '../science/js/modelCatalog';
import {docById,text as docText} from './docs';
import {ResourceAvatar} from './Avatar';
import {paperArtwork,paperFigureSources} from './paperArtwork';
import {ownerMode,useOwnerResourceStatus} from './useOwnerResourceStatus.js';
import {ownerCatalogLabel} from './ownerResourceStatus.js';
import './explore.css';

// One page per kind (models, applications, workflows, datasets), each laid out as
// capability sections of cards. Replaces the old mixed Overview page.
const PAGES={
 model:{title:'Models',icon:'Cube',lead:'Models from the lab’s papers, grouped by what they help you do. Every model has its own documentation page.',search:'Search models'},
 app:{title:'Applications',icon:'LayoutGrid',lead:'Chemistry and structure tools that run in your browser. Structures are not uploaded.',search:'Search applications'},
 dataset:{title:'Datasets',icon:'Database',lead:'Public datasets the lab’s papers train and benchmark on, with where to get them and which models use them.',search:'Search datasets'},
 workflow:{title:'Workflows',icon:'Sitemap',lead:'Open a ready-made drug design workflow to configure and run it.',search:'Search workflows'},
};
const CATALOG_HERO_ART={model:'models-molecular-hero-v1.jpg',app:'applications-tools-hero-v1.jpg',dataset:'datasets-records-hero-v1.jpg',workflow:'workflows-pipeline-hero-v1.jpg'};

const brief=(id,field,language)=>docText(docById(id)?.brief?.[field],language);

function CapabilityIcon({group,size=20}){
 return <Icon name={group.icon} size={size}/>;
}

function describe(item,language){
 if(item.kind==='model'){const m=item.model;return {name:m.name,raw:true,model:m,tags:[m.task],badge:m.local?['success','Local source']:m.weights==='released'?['success','Weights published']:m.weights==='partial'?['warning','Weights to verify']:['muted','Weights not published'],route:'model/'+m.id,
  io:[docText(MODEL_BRIEFS[m.id]?.inputs,language)||docText(m.inputs,language),docText(MODEL_BRIEFS[m.id]?.outputs,language)||docText(m.outputs,language)]};}
 if(item.kind==='app'){const a=item.app;return {name:a.name,description:a.description,icon:a.icon,cover:a.cover,tags:a.tags,badge:a.demo?['warning','UI demo']:['success','Runs in browser'],route:a.route,
  io:brief(a.id,'inputs',language)?[brief(a.id,'inputs',language),brief(a.id,'outputs',language)]:null};}
 if(item.kind==='workflow'){const w=item.workflow;return {name:w.name,description:w.summary,tags:[w.category]};}
 const d=item.dataset;return {name:d.name,raw:true,dataset:d,icon:'Database',tags:d.tags||[],badge:['muted','Public dataset'],url:d.url};
}

function FigureArt({item}){
 const {t}=useLocale();const [open,setOpen]=useState(false);const src=paperFigureSources[item.id];
 return <><div className="ex-art cover paper-figure"><img src={paperArtwork[item.id]} alt="" loading="lazy"/><button className="ex-figure-expand" onClick={()=>setOpen(true)} aria-label={`${t('View method figure')} · ${item.model.name}`} title={t('View method figure')}><Icon name="Maximize" size={15}/></button></div>
 {open&&<PlatformDialog title={src?.figure?`${item.model.name} · ${src.figure}`:item.model.name} size="figure" onClose={()=>setOpen(false)}
  actions={src?.url&&<a className="ex-figure-paper" href={src.url} target="_blank" rel="noopener noreferrer">{t('Original paper')}<Icon name="ExternalLink" size={13}/></a>}>
  <div className="ex-figure-full"><img src={paperArtwork[item.id]} alt={`${item.model.name} · ${t('View method figure')}`}/></div>
 </PlatformDialog>}</>;
}

function CardArt({item,d}){
 if(item.kind==='model'&&paperArtwork[item.id])return <FigureArt item={item}/>;
 if(d.cover)return <div className="ex-art cover"><img src={`${import.meta.env.BASE_URL}assets/tools/${d.cover}`} alt="" loading="lazy"/></div>;
 return <div className={`ex-art kind-${item.kind}`} aria-hidden="true"><i/><i/><i/><span className="ex-art-icon"><Icon name={d.icon||'Cube'} size={30}/></span></div>;
}

function IO({io}){
 const {t}=useLocale();
 return <dl className="ex-io"><div><dt>{t('Input')}</dt><dd>{io[0]}</dd></div><div><dt>{t('Output')}</dt><dd>{io[1]}</dd></div></dl>;
}

function UsedBy({ids}){
 const {t}=useLocale();const models=ids.map(id=>researchModels.find(m=>m.id===id)).filter(Boolean);
 if(!models.length)return null;
 return <div className="ds-used"><span>{t('Used by')}</span><ul>{models.map(m=><li key={m.id}><a href={'#model/'+m.id} title={m.name}><ResourceAvatar kind="model" id={m.id} size={22}/><span>{m.name}</span></a></li>)}</ul></div>;
}

function CatalogCard({item,ownerStatus}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const d=describe(item,language);
 const open=()=>d.route?navigate(d.route):d.url&&window.open(d.url,'_blank','noopener');
 return <article className={`ex-card kind-${item.kind}`}>
  {item.kind!=='dataset'&&<CardArt item={item} d={d}/>}
  <div className="ex-card-body">
   {item.kind==='model'?<div className="ex-card-id">
     <ResourceAvatar kind="model" id={item.id} size={46}/>
     <div><h3><button className="ex-card-link" onClick={open}>{d.name}</button></h3><small>{d.model.author} · {t(d.model.publication)}</small></div>
     <Badge tone={d.badge[0]}>{t(d.badge[1])}</Badge>
    </div>
   :item.kind==='dataset'?<div className="ex-card-id dataset">
     <ResourceAvatar kind="dataset" id={item.id} size={42}/>
     <div><h3>{d.url?<a className="ex-card-link" href={d.url} target="_blank" rel="noopener noreferrer">{d.name}</a>:<span>{d.name}</span>}</h3>{d.dataset.size&&<small>{d.dataset.size}</small>}</div>
    </div>
   :<><div className="ex-card-meta"><span>{t('Tool')}</span><Badge tone={d.badge[0]}>{t(d.badge[1])}</Badge></div>
     <div className="ex-card-id"><ResourceAvatar kind="app" id={item.id} size={36}/><h3><button className="ex-card-link" onClick={open}>{t(d.name)}</button></h3></div></>}
   {ownerMode&&item.kind==='model'&&<small className="muted">{ownerCatalogLabel(item.id,ownerStatus,language)}</small>}
   {d.io?<IO io={d.io}/>:item.kind==='dataset'?<p className="ex-ds-desc">{docText(d.dataset.description,language)}</p>:<p>{t(d.description)}</p>}
   {item.kind==='dataset'?<UsedBy ids={d.dataset.usedBy}/>:<div className="model-tags">{d.tags.map(tag=><span key={tag}>{t(tag)}</span>)}</div>}
  </div>
  <footer className="ex-card-foot">
   {item.kind==='dataset'
    ?(d.url?<a className="tool-open" href={d.url} target="_blank" rel="noopener noreferrer">{t('Data source')}<Icon name="ExternalLink" size={15}/></a>:<span className="ex-owned muted">{t('Source not linked in the papers')}</span>)
    :<button className="tool-open" onClick={open}>{t(item.kind==='model'?'Open model':'Open tool')}<Icon name="ArrowUpRight" size={15}/></button>}
   {item.kind!=='dataset'&&<button className="ex-doc-link" onClick={()=>navigate('docs/'+item.id)} title={t('Documentation')} aria-label={`${t('Documentation')} · ${d.raw?d.name:t(d.name)}`}><Icon name="Book2" size={15}/></button>}
  </footer>
 </article>;
}

export function CatalogPage({kind,children,renderCard,toolbarAction}){
 const {t,language}=useLocale();
 const ownerStatus=useOwnerResourceStatus(kind==='model');
 const page=PAGES[kind];
 const groups=useMemo(()=>capabilityItems().map(g=>({...g,items:g.items.filter(i=>i.kind===kind)})).filter(g=>g.items.length),[kind]);
 const [query,setQuery]=useState('');
 const q=query.trim().toLowerCase();
 const match=item=>{if(!q)return true;const d=describe(item,language);return [d.name,t(d.name),d.description&&t(d.description),...(d.io||[]),...d.tags.map(x=>`${x} ${t(x)}`),d.model?.author,d.model?.publication,d.dataset&&docText(d.dataset.description,language)].filter(Boolean).join(' ').toLowerCase().includes(q);};
 const shown=groups.map(g=>({...g,items:g.items.filter(match)}));
 const total=groups.reduce((n,g)=>n+g.items.length,0);
 const jump=id=>document.getElementById('cap-'+id)?.scrollIntoView({behavior:'smooth',block:'start'});
 const stats=kind==='model'
  ?[['Cube',total,'Models'],['Download',groups.flatMap(g=>g.items).filter(i=>i.model.weights==='released').length,'Weights published'],['LayoutGrid',groups.length,'Capability groups']]
  :[[page.icon,total,page.title],['LayoutGrid',groups.length,'Capability groups']];
 return <div className="hub-page ex-page">
  <header className={`ex-hero ex-hero-illustrated ex-hero-${kind}`}>
   <img className="ex-hero-background" src={`${import.meta.env.BASE_URL}assets/backgrounds/${CATALOG_HERO_ART[kind]}`} alt="" aria-hidden="true"/>
   {kind==='app'&&<img className="ex-hero-background ex-hero-background-dark" src={`${import.meta.env.BASE_URL}assets/backgrounds/applications-tools-hero-dark-v2.jpg`} alt="" aria-hidden="true"/>}
   <div><span className="ex-eyebrow">HU LAB</span><h1>{t(page.title)}</h1><p>{t(page.lead)}</p></div>
   <div className="ex-hero-stats">{stats.map(([icon,n,label])=><div key={label}><Icon name={icon} size={16}/><b>{n}</b><span>{t(label)}</span></div>)}</div>
  </header>
  {kind!=='model'&&<nav className="ex-caps" aria-label={t('Capabilities')}>{groups.map(g=>{const n=shown.find(s=>s.id===g.id).items.length;return <button key={g.id} onClick={()=>jump(g.id)} disabled={!n}><Icon name={g.icon} size={16}/><span>{t(g.name)}</span><small>{n}</small></button>;})}</nav>}
  <div className="ex-toolbar">
   <label className="wf-search"><Icon name="Search" size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t(page.search)} aria-label={t(page.search)}/></label>
   {toolbarAction}
  </div>
  {shown.some(g=>g.items.length)?shown.filter(g=>g.items.length).map(g=><section key={g.id} id={'cap-'+g.id} className="ex-section">
   <div className="ex-section-head"><span className={`ex-section-icon${kind==='model'?' ex-section-icon-illustrated':''}`}><CapabilityIcon group={g} illustrated={kind==='model'} size={kind==='model'?48:20}/></span><div><h2>{t(g.name)}<small>{g.items.length}</small></h2><p>{t(g.summary)}</p></div></div>
   <div className={`ex-grid kind-${kind}`}>{g.items.map(item=><React.Fragment key={item.kind+':'+item.id}>{renderCard?renderCard(item):<CatalogCard item={item} ownerStatus={ownerStatus}/>}</React.Fragment>)}</div>
  </section>)
  :<div className="tool-empty"><Icon name="Search" size={30}/><h3>{t('Nothing matches')}</h3></div>}
  {children}
 </div>;
}

// Kept for any old link to #explore: it now opens the models page.
export const ExplorePage=()=> <CatalogPage kind="model"/>;
