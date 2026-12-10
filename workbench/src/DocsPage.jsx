import React,{useEffect,useState} from 'react';
import {useApp,Icon,Badge,Empty} from './App';
import {useLocale} from './i18n';
import {docs,guides,docById,docGroups,text} from './docs';
import {ResourceAvatar} from './Avatar';
import {paperArtwork,paperFigureSources} from './paperArtwork';
import './docs.css';

// The documentation site: its own page outside the workbench, with a document
// tree on the left, the document in the middle and its contents on the right.
const show=(field,t,language)=>typeof field==='string'?t(field):text(field,language);
const sectionId=(s,i)=>'doc-'+(s.key||i);
const WEIGHTS={released:['success','Weights published'],partial:['warning','Weights to verify'],pending:['muted','Weights not published']};
const LICENCE={internal:'Internal to the lab',unstated:'Not stated in the repository'};
const openRoute=doc=>doc.kind==='model'?'model/'+doc.id:doc.id==='similarity'?'similarity':'tool/'+doc.id;
const nameOf=(doc,t)=>doc.kind==='app'?t(doc.name):doc.name;
const GUIDES={en:'Guides',zh:'使用指南'},GUIDE={en:'Guide',zh:'指南'};

function DocNav({docId,query,setQuery}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const q=query.trim().toLowerCase();
 const match=d=>!q||`${d.name} ${t(d.name)} ${t(d.group)} ${text(d.tagline,language)}`.toLowerCase().includes(q);
 return <aside className="docs-nav" aria-label={t('Documentation')}>
  <label className="docs-nav-search"><Icon name="Search" size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search documentation')} aria-label={t('Search documentation')}/></label>
  <button className={'docs-nav-home '+(!docId?'active':'')} onClick={()=>navigate('docs')}><Icon name="Book2" size={16}/>{t('All documentation')}</button>
  {guides.some(match)&&<div className="docs-nav-part"><div className="docs-nav-label">{text(GUIDES,language)}</div>
   <ul>{guides.filter(match).map(d=><li key={d.id}><button className={d.id===docId?'active':''} aria-current={d.id===docId?'page':undefined} onClick={()=>navigate('docs/'+d.id)}><Icon name="Code" size={15}/><span>{d.name}</span></button></li>)}</ul>
  </div>}
  {[['model','Models'],['app','Applications']].map(([kind,label])=>{
   const groups=docGroups(kind).map(g=>({...g,items:g.items.filter(match)})).filter(g=>g.items.length);
   if(!groups.length)return null;
   return <div className="docs-nav-part" key={kind}><div className="docs-nav-label">{t(label)}</div>
    {groups.map(g=><div className="docs-nav-group" key={g.name}><div className="docs-nav-group-name">{t(g.name)}</div>
     <ul>{g.items.map(d=><li key={d.id}><button className={d.id===docId?'active':''} aria-current={d.id===docId?'page':undefined} onClick={()=>navigate('docs/'+d.id)}><ResourceAvatar kind={d.kind} id={d.id} size={20}/><span>{nameOf(d,t)}</span></button></li>)}</ul>
    </div>)}
   </div>;
  })}
 </aside>;
}

function DocsHome({query}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const q=query.trim().toLowerCase();
 const match=d=>!q||`${d.name} ${t(d.name)} ${t(d.group)} ${text(d.tagline,language)}`.toLowerCase().includes(q);
 const shown=[...guides,...docs].filter(match);
 return <div className="docs-home">
  <header className="docs-hero"><span className="ex-eyebrow">HU LAB</span><h1>{t('Documentation')}</h1>
   <p>{t('One guide per model and per tool: the research behind it, the exact input and output formats, how it was evaluated, and how to run it.')}</p>
   <span className="docs-count">{shown.length} {t('documents')}</span></header>
  {guides.some(match)&&<section className="docs-home-part"><h2>{text(GUIDES,language)}</h2>
   <div className="docs-cards">{guides.filter(match).map(d=><button key={d.id} className="docs-card" onClick={()=>navigate('docs/'+d.id)}>
    <span className="docs-card-head"><span className="docs-card-icon"><Icon name="Code" size={18}/></span><span><b>{d.name}</b><small>{text(GUIDE,language)}</small></span></span>
    <span className="docs-card-text">{text(d.tagline,language)}</span>
   </button>)}</div></section>}
  {[['model','Models'],['app','Applications']].map(([kind,label])=>{
   const groups=docGroups(kind).map(g=>({...g,items:g.items.filter(match)})).filter(g=>g.items.length);
   if(!groups.length)return null;
   return <section className="docs-home-part" key={kind}><h2>{t(label)}</h2>
    {groups.map(g=><div key={g.name} className="docs-home-group"><h3>{t(g.name)}</h3>
     <div className="docs-cards">{g.items.map(d=><button key={d.id} className="docs-card" onClick={()=>navigate('docs/'+d.id)}>
      <span className="docs-card-head"><ResourceAvatar kind={d.kind} id={d.id} size={40}/><span><b>{nameOf(d,t)}</b><small>{d.kind==='model'?t(d.publication):t(d.group)}</small></span></span>
      <span className="docs-card-text">{d.tagline?text(d.tagline,language):d.kind==='model'?`${t(d.group)} · ${t(d.publication)}`:show(d.summary,t,language)}</span>
     </button>)}</div></div>)}
   </section>;
  })}
  {!shown.length&&<Empty title={t('No documentation found')}>{t('Try another search term.')}</Empty>}
 </div>;
}

function Cell({value}){const {t,language}=useLocale();return <>{show(value,t,language)}</>;}

function CopyCode({code}){
 const {t}=useLocale();const [done,setDone]=useState(false);
 return <div className="doc-code"><div className="doc-code-bar"><span>{code.lang}</span><button onClick={()=>navigator.clipboard?.writeText(code.text).then(()=>{setDone(true);setTimeout(()=>setDone(false),1500);}).catch(()=>{})}><Icon name={done?'Check':'Copy'} size={13}/>{t(done?'Copied':'Copy')}</button></div><pre><code>{code.text}</code></pre></div>;
}

export function DocSection({section,index}){
 const {t,language}=useLocale();
 return <section className="doc-section" id={sectionId(section,index)}>
  <h2>{index+1}. {text(section.heading,language)}</h2>
  {section.paragraphs?.map((p,j)=><p key={j}>{show(p,t,language)}</p>)}
  {section.bullets?.length?<ul className="doc-bullets">{section.bullets.map((b,j)=><li key={j}>{show(b,t,language)}</li>)}</ul>:null}
  {section.table?<div className="doc-table-wrap"><table className="doc-table"><thead><tr>{section.table.head.map((h,j)=><th key={j}><Cell value={h}/></th>)}</tr></thead><tbody>{section.table.rows.map((row,j)=><tr key={j}>{row.map((c,k)=><td key={k}><Cell value={c}/></td>)}</tr>)}</tbody></table></div>:null}
  {section.code?<CopyCode code={section.code}/>:null}
  {section.links?.length?<p className="doc-links">{section.links.map(link=><a key={link.url} href={link.url} target="_blank" rel="noreferrer noopener">{link.label}<Icon name="ExternalLink" size={13}/></a>)}</p>:null}
 </section>;
}

export function MethodFigure({id,name}){
 const {t}=useLocale();const src=paperFigureSources[id];
 if(!paperArtwork[id])return null;
 return <figure className="doc-figure"><img src={paperArtwork[id]} alt={`${name} · ${t('Method figure')}`}/>
  <figcaption>{src?.url?<a href={src.url} target="_blank" rel="noopener noreferrer">{t('Original paper')} · {src.figure}<Icon name="ExternalLink" size={12}/></a>:<span>{t('Local manuscript')}{src?.figure?` · ${src.figure}`:''}</span>}</figcaption></figure>;
}

function DocMeta({doc}){
 const {t}=useLocale();
 if(doc.kind!=='model')return null;
 const repo=doc.repo?doc.repo.replace('https://github.com/',''):'';
 return <dl className="doc-meta">
  <div><dt>{t('Author')}</dt><dd>{doc.author}</dd></div>
  <div><dt>{t('Publication')}</dt><dd>{doc.paper?.url?<a href={doc.paper.url} target="_blank" rel="noopener noreferrer">{doc.publication}</a>:doc.publication}</dd></div>
  <div><dt>{t('Repository')}</dt><dd>{repo?<a href={doc.repo} target="_blank" rel="noopener noreferrer">{repo}</a>:t('Local research project')}</dd></div>
  <div><dt>{t('Licence')}</dt><dd>{t(LICENCE[doc.license]||doc.license)}</dd></div>
  <div><dt>{t('Checkpoint')}</dt><dd>{t((WEIGHTS[doc.weights]||WEIGHTS.pending)[1])}</dd></div>
 </dl>;
}

function DocArticle({doc}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const sections=doc.sections.filter(s=>s.paragraphs?.length||s.bullets?.length||s.table||s.code);
 const list=[...guides,...docs].filter(d=>d.kind===doc.kind),i=list.indexOf(doc),prev=list[i-1],next=list[i+1];
 const guide=doc.kind==='guide';
 const badge=doc.kind==='model'?(doc.id==='mosa'?['success','Local source']:WEIGHTS[doc.weights]||WEIGHTS.pending):['success','Runs in browser'];
 return <div className="doc-layout">
  <article className="doc-body">
   <header className="doc-head">
    {guide?<span className="doc-tool-icon"><Icon name="Code" size={30}/></span>:<ResourceAvatar kind={doc.kind} id={doc.id} size={76} className="doc-avatar"/>}
    <div className="doc-head-text">
     <div className="doc-head-kicker">{guide?text(GUIDE,language):<>{t(doc.kind==='model'?'Model':'Tool')} · {t(doc.group)}</>}</div>
     <h1>{nameOf(doc,t)}</h1>
     <p>{doc.tagline?text(doc.tagline,language):doc.kind==='model'?`${t(doc.group)} · ${t(doc.publication)}`:show(doc.summary,t,language)}</p>
     {!guide&&<div className="doc-head-actions">
      <Badge tone={badge[0]}>{t(badge[1])}</Badge>
      <button className="tool-open" onClick={()=>navigate(openRoute(doc))}>{t(doc.kind==='model'?'Open model':'Open tool')}<Icon name="ArrowUpRight" size={15}/></button>
      {doc.paper?.url&&<a className="doc-head-link" href={doc.paper.url} target="_blank" rel="noopener noreferrer"><Icon name="FileDescription" size={15}/>{t('Paper')}</a>}
      {doc.repo&&<a className="doc-head-link" href={doc.repo} target="_blank" rel="noopener noreferrer"><Icon name="GitBranch" size={15}/>GitHub</a>}
     </div>}
    </div>
   </header>
   {doc.brief&&<dl className="doc-brief"><div><dt>{t('Input')}</dt><dd>{text(doc.brief.inputs,language)}</dd></div><div><dt>{t('Output')}</dt><dd>{text(doc.brief.outputs,language)}</dd></div></dl>}
   {doc.kind==='model'&&<MethodFigure id={doc.id} name={doc.name}/>}
   {sections.map((s,j)=><DocSection key={j} section={s} index={j}/>)}
   {doc.sources?.length?<p className="doc-sources"><Icon name="InfoCircle" size={14}/><span>{t('Written from')}: {doc.sources.join(' · ')}</span></p>:null}
   <nav className="doc-pager" aria-label={t('More documentation')}>
    {prev?<button onClick={()=>navigate('docs/'+prev.id)}><small>{t('Previous')}</small><span><Icon name="ChevronLeft" size={15}/>{nameOf(prev,t)}</span></button>:<span/>}
    {next?<button className="next" onClick={()=>navigate('docs/'+next.id)}><small>{t('Next')}</small><span>{nameOf(next,t)}<Icon name="ChevronRight" size={15}/></span></button>:<span/>}
   </nav>
  </article>
  <div className="doc-rail">
   <DocMeta doc={doc}/>
   <nav className="doc-toc" aria-label={t('On this page')}>
    <div className="doc-toc-label">{t('On this page')}</div>
    <ol>{sections.map((s,j)=><li key={j}><a href={'#'+sectionId(s,j)} onClick={e=>{e.preventDefault();document.getElementById(sectionId(s,j))?.scrollIntoView({behavior:'smooth',block:'start'});}}>{j+1}. {text(s.heading,language)}</a></li>)}</ol>
   </nav>
  </div>
 </div>;
}

export function DocsSite({docId}){
 const {t}=useLocale();
 const [query,setQuery]=useState('');
 const doc=docId?docById(docId):null;
 useEffect(()=>{document.querySelector('.app')?.scrollTo({top:0});},[docId]);
 return <div className="docs-site">
  <DocNav docId={docId} query={query} setQuery={setQuery}/>
  <div className="docs-content">
   {!docId?<DocsHome query={query}/>:doc?<DocArticle doc={doc}/>:<Empty title={t('Documentation not found')}/>}
  </div>
 </div>;
}
