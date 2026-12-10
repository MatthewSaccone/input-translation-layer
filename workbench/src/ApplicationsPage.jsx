import React,{useEffect,useState} from 'react';
import {useApp,Icon,Badge,Empty} from './App';
import {useLocale} from './i18n';
import {applications} from './applicationCatalog';
import {ResourceAvatar} from './Avatar';

const PAGE_SIZE=6;
const categories=['All tools','Visualization','Analysis','Data tools'];
export function ApplicationsPage(){
 const {t}=useLocale();const [category,setCategory]=useState('All tools'),[query,setQuery]=useState(''),[page,setPage]=useState(1);
 const q=query.trim().toLowerCase();
 const shown=applications.filter(app=>(category==='All tools'||app.category===category)&&(!q||[app.name,t(app.name),app.description,t(app.description),...app.tags,...app.tags.map(tag=>t(tag))].join(' ').toLowerCase().includes(q)));
 useEffect(()=>setPage(1),[category,q]);
 const pages=Math.max(1,Math.ceil(shown.length/PAGE_SIZE)),current=Math.min(page,pages);
 const start=(current-1)*PAGE_SIZE,visible=shown.slice(start,start+PAGE_SIZE);
 return <div className="hub-page applications-page">
 <div className="applications-toolbar"><label className="inline-search"><Icon name="Search" size={17}/><input type="text" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search tools by name, description or tag…')} aria-label={t('Search tools')}/>{query&&<button type="button" className="search-clear" aria-label={t('Clear search')} onClick={()=>setQuery('')}><Icon name="X" size={15}/></button>}</label>
 <div className="task-chips" role="group" aria-label={t('Application category')}>{categories.map(label=><button key={label} className={category===label?'active':''} aria-pressed={category===label} onClick={()=>setCategory(label)}>{t(label)}</button>)}</div></div>
 {visible.length?<div className="application-grid">{visible.map(app=><ToolCard key={app.id} app={app}/>)}</div>:<Empty icon="Search" title={t('No tools found')}>{t('Try another name, tag or category.')}</Empty>}
 {shown.length>0&&<nav className="pagination" aria-label={t('Pagination')}><span>{start+1}–{start+visible.length} / {shown.length}</span><div><button disabled={current===1} aria-label={t('Previous page')} onClick={()=>setPage(current-1)}><Icon name="ChevronLeft" size={16}/></button>{Array.from({length:pages},(_,i)=><button key={i} className={current===i+1?'active':''} aria-current={current===i+1?'page':undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}<button disabled={current===pages} aria-label={t('Next page')} onClick={()=>setPage(current+1)}><Icon name="ChevronRight" size={16}/></button></div></nav>}
 </div>;
}
function ToolCard({app}){
 const {t}=useLocale(),{navigate}=useApp();
 const status=app.demo?'UI demo':app.route?'Available':'Planned';
 return <article className={`tool-card ${app.route?'':'planned'}`}>
   <div className="tool-cover"><img src={`${import.meta.env.BASE_URL}assets/tools/${app.cover}`} alt="" loading="lazy"/><Badge tone={app.demo?'warning':app.route?'success':'muted'}>{t(status)}</Badge></div>
   <div className="tool-body"><div className="tool-meta"><Icon name={app.icon} size={15}/><span>{t(app.category)}</span></div>
   <div className="tool-card-title"><ResourceAvatar kind="app" id={app.id} size={36}/><h2>{app.route?<button className="tool-link" onClick={()=>navigate(app.route)}>{t(app.name)}</button>:t(app.name)}</h2></div><p>{t(app.description)}</p>
   <div className="model-tags">{app.tags.map(tag=><span key={tag}>{t(tag)}</span>)}</div></div>
   <footer>{app.route?<button className="tool-open" onClick={()=>navigate(app.route)}>{t('Open tool')}<Icon name="ArrowUpRight" size={15}/></button>:<span className="utility-planned">{t('Not connected yet')}</span>}</footer>
 </article>;
}
