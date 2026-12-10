import React,{useEffect,useRef,useState} from 'react';
import {useApp,Icon,Button} from './App';
import {useLocale} from './i18n';
import {researchModels,taskIcons} from '../science/js/modelCatalog';
import {applications} from './applicationCatalog';
import {loadStructureCatalog,readCatalogStructure} from '../science/js/structureCatalogData';
import {load3DMol} from './structureRuntime';
import './home.css';

// Real crystal structure for the hero: ABL kinase with imatinib (RCSB PDB 1IEP).
const HERO_ID='pdb-1IEP';
const stages=[
 ['Representations','Learn shared embeddings across molecular views.'],
 ['Virtual screening','Rank a compound library against a target.'],
 ['Property prediction','Profile activity, ADMET and physicochemical endpoints.'],
 ['Molecule design','Generate and edit candidates under explicit constraints.'],
];
const foundations=[
 ['RCSB PDB','Experimental protein and complex structures'],
 ['PubChem','Compound identities and descriptors'],
 ['ChEMBL','Bioactive molecules and drug records'],
 ['RDKit','Cheminformatics, running as WebAssembly'],
 ['3Dmol.js','Interactive molecular graphics'],
];
const featuredTools=['properties','substructure','deduplication','conversion','similarity','complex-render'];

function HeroStructure({entry}){
 const {t}=useLocale(),host=useRef(null);const [state,setState]=useState('loading');
 useEffect(()=>{
  if(!entry)return;let viewer,cancelled=false,observer;const controller=new AbortController();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  Promise.all([load3DMol(),readCatalogStructure(entry,controller.signal)]).then(([lib,raw])=>{
   if(cancelled)return;
   viewer=lib.createViewer(host.current,{backgroundColor:'white',backgroundAlpha:0,antialias:true});
   viewer.addModel(raw,'pdb');
   // Show one copy of the asymmetric unit so the bound drug stays readable.
   viewer.setStyle({},{});
   viewer.setStyle({chain:'A',hetflag:false},{cartoon:{color:'#7fa6bb'}});
   viewer.setStyle({chain:'A',resn:'STI'},{stick:{radius:.38,colorscheme:'orangeCarbon'}});
   viewer.zoomTo({chain:'A'});viewer.zoom(1.6);viewer.render();
   if(!reduced)viewer.spin('y',.35);
   observer=new ResizeObserver(()=>{viewer.resize();viewer.render();});observer.observe(host.current);
   setState('ready');
  }).catch(()=>{if(!cancelled)setState('error');});
  const element=host.current;
  return()=>{cancelled=true;controller.abort();observer?.disconnect();if(viewer){viewer.spin(false);viewer.clear();}element?.replaceChildren();};
 },[entry]);
 return <div className={`hero-structure ${state}`}>
   <div className="hero-canvas" ref={host} role="img" aria-label={t('Interactive 3D structure: drag to rotate, scroll to zoom')}/>
   {state!=='ready'&&<div className="hero-canvas-state"><Icon name={state==='error'?'InfoCircle':'Cube'} size={28}/><span>{t(state==='error'?'3D display is unavailable. Check WebGL support in your browser.':'Loading structure…')}</span></div>}
 </div>;
}

export function HomePage(){
 const {t}=useLocale(),{navigate}=useApp();
 const [catalog,setCatalog]=useState(null);
 useEffect(()=>{let active=true;loadStructureCatalog().then(c=>{if(active)setCatalog(c);}).catch(()=>{});return()=>{active=false;};},[]);
 const hero=catalog?.entries.find(e=>e.id===HERO_ID);
 const counts=catalog?.counts;
 const facts=[[researchModels.length,'Research models'],[applications.length,'Chemistry tools'],[counts?.molecule,'Small molecules'],[counts&&counts.protein+counts.complex,'Protein structures']];
 const papers=researchModels.filter(m=>!m.local).sort((a,b)=>b.year-a.year||a.task.localeCompare(b.task));
 return <div className="landing">
   <section className="landing-hero" aria-labelledby="landing-title">
     <div className="landing-hero-copy">
       <span className="landing-eyebrow">{t('HU Lab · Molecular discovery platform')}</span>
       <h1 id="landing-title">{t('Models, structures and chemistry tools for drug discovery.')}</h1>
       <p>{t('One workspace for the lab’s research models, a curated structure library and cheminformatics tools that run in your browser.')}</p>
       <div className="landing-actions"><Button primary onClick={()=>navigate('models')}>{t('Explore models')}<Icon name="ArrowRight" size={17}/></Button><Button onClick={()=>navigate('apps')}>{t('Open tools')}</Button></div>
     </div>
     <figure className="landing-figure">
       <HeroStructure entry={hero}/>
       <figcaption>
         <span><b>{hero?t(hero.name):'ABL + imatinib'}</b>{hero?` · ${hero.method} · ${hero.resolution} Å`:''}</span>
         <a href="https://www.rcsb.org/structure/1IEP" target="_blank" rel="noreferrer">RCSB PDB 1IEP<Icon name="ExternalLink" size={12}/></a>
       </figcaption>
     </figure>
   </section>

   <section className="landing-facts" aria-label={t('Platform at a glance')}>
     {facts.map(([value,label])=><div key={label}><strong>{value==null?'—':value.toLocaleString()}</strong><span>{t(label)}</span></div>)}
   </section>

   <section className="landing-section" aria-labelledby="landing-pipeline-title">
     <header className="landing-heading"><span>{t('Platform')}</span><h2 id="landing-pipeline-title">{t('From representation to design.')}</h2><p>{t('Research models are organised along the discovery pipeline. Each opens as an interface preview with its request format.')}</p></header>
     <ol className="landing-pipeline">
       {stages.map(([task,text],i)=>{const n=researchModels.filter(m=>m.task===task).length;return <li key={task}><button onClick={()=>navigate('models')}>
         <span className="pipeline-step">{String(i+1).padStart(2,'0')}</span>
         <Icon name={taskIcons[task]} size={22}/>
         <h3>{t(task)}</h3><p>{t(text)}</p>
         <small>{n} {t(n===1?'model':'models')}</small>
       </button></li>;})}
     </ol>
     <article className="landing-mosa">
       <div><span className="landing-tag">{t('Local source')}</span><h3>MOSA</h3><p>{t('Property-conditioned de novo generation and source-conditioned molecular editing.')}</p></div>
       <Button onClick={()=>navigate('model/mosa')}>{t('Open demo')}<Icon name="ArrowUpRight" size={16}/></Button>
     </article>
   </section>

   <section className="landing-section" aria-labelledby="landing-tools-title">
     <header className="landing-heading"><span>{t('Tools')}</span><h2 id="landing-tools-title">{t('Chemistry that runs in your browser.')}</h2><p>{t('RDKit and 3Dmol.js run locally as WebAssembly and WebGL. Structures you enter are not uploaded.')}</p></header>
     <div className="landing-tools">
       {featuredTools.map(id=>applications.find(a=>a.id===id)).filter(Boolean).map(app=><button key={app.id} className="landing-tool" onClick={()=>navigate(app.route)}>
         <Icon name={app.icon} size={20}/><span><b>{t(app.name)}</b><small>{t(app.description)}</small></span><Icon name="ArrowUpRight" size={16}/>
       </button>)}
     </div>
     <button className="landing-more" onClick={()=>navigate('apps')}>{t('All tools')} · {applications.length}<Icon name="ArrowRight" size={15}/></button>
   </section>

   <section className="landing-section" aria-labelledby="landing-research-title">
     <header className="landing-heading"><span>{t('Research')}</span><h2 id="landing-research-title">{t('Research behind the platform.')}</h2><p>{t('Explore the research models and their demo interfaces. Download available files to run models on your own machine.')}</p></header>
     <div className="landing-papers" role="table" aria-label={t('Research models')}>
       <div className="paper-row head" role="row"><span role="columnheader">{t('Venue')}</span><span role="columnheader">{t('Task')}</span><span role="columnheader">{t('Author')}</span><span role="columnheader">{t('Status')}</span></div>
       {papers.map(m=><button key={m.id} className="paper-row" role="row" onClick={()=>navigate('model/'+m.id)}><span role="cell"><b>{t(m.publication)}</b></span><span role="cell">{t(m.task)}</span><span role="cell">{m.author}</span><span role="cell"><i/>{t('UI demo')}</span></button>)}
     </div>
   </section>

   <section className="landing-section landing-foundations" aria-labelledby="landing-foundations-title">
     <header className="landing-heading"><span>{t('Data & methods')}</span><h2 id="landing-foundations-title">{t('Traceable data, established tools.')}</h2></header>
     <dl>{foundations.map(([name,text])=><div key={name}><dt>{name}</dt><dd>{t(text)}</dd></div>)}</dl>
   </section>

   <footer className="landing-footer"><b>HU <span>LAB</span></b><span>{t('Research prototype. Model demos preview interfaces; research models run on your own machine.')}</span><span>© 2026</span></footer>
 </div>;
}
