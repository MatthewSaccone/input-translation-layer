import React,{useEffect,useState} from 'react';
import {useApp,Icon} from './App';
import {useLocale} from './i18n';
import {applications} from './applicationCatalog';
import {loadRDKit,load3DMol} from './structureRuntime';
import {ResourceAvatar} from './Avatar';
import './tools.css';

// Loads the in-browser RDKit runtime once and reports its state.
export function useRDKit(){
 const [state,setState]=useState({status:'loading',rdkit:null,version:'',error:''});
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;setState(s=>({...s,status:'loading',error:''}));
  loadRDKit().then(rdkit=>{if(active)setState({status:'ready',rdkit,version:rdkit.version(),error:''});}).catch(e=>{if(active)setState({status:'error',rdkit:null,version:'',error:e.message});});
  return()=>{active=false;};},[attempt]);
 return {...state,retry:()=>setAttempt(n=>n+1)};
}

// Shows where the tool computes: always the viewer's own browser.
export function RuntimeBadge({engine='rdkit'}){
 const {t}=useLocale();const [state,setState]=useState({status:'loading',version:''});
 useEffect(()=>{let active=true;
  const load=engine==='3dmol'?load3DMol().then(lib=>lib?.version||''):loadRDKit().then(rdkit=>rdkit.version());
  load.then(version=>{if(active)setState({status:'ready',version});}).catch(()=>{if(active)setState({status:'error',version:''});});
  return()=>{active=false;};},[engine]);
 const name=engine==='3dmol'?'3Dmol.js':'RDKit';
 const label=state.status==='ready'?`${name}${state.version?' '+state.version:''}`:state.status==='error'?t('Runtime failed to load'):t('Loading runtime…');
 return <div className={`runtime-badge ${state.status}`} title={t('Calculations run in your browser. Structures are not uploaded.')}>
   <i className="runtime-dot"/><span><b>{t('Runs locally')}</b><small>{label} · WebAssembly</small></span>
 </div>;
}

export function ToolLayout({appId,engine='rdkit',actions,children}){
 const {t}=useLocale(),{navigate}=useApp();
 const app=applications.find(a=>a.id===appId);
 return <div className="tool-page">
   <header className="tool-header">
     <button className="tool-back" onClick={()=>navigate('apps')}><Icon name="ChevronLeft" size={16}/>{t('Applications')}</button>
     <div className="tool-header-row">
       <ResourceAvatar kind="app" id={app.id} size={52}/>
       <div className="tool-title"><h1>{t(app.name)}</h1><p>{t(app.description)}</p></div>
       <div className="tool-header-side"><button className="text-button accent" onClick={()=>navigate('docs/'+appId)}><Icon name="Book2" size={15}/> {t('Documentation')}</button>{actions}<RuntimeBadge engine={engine}/></div>
     </div>
   </header>
   <div className="tool-content">{children}</div>
 </div>;
}

export function RuntimeError({runtime}){
 const {t}=useLocale();
 return <div className="tool-runtime-error" role="alert"><Icon name="InfoCircle" size={18}/><span>{t(runtime.error||'Runtime failed to load')}</span><button className="text-button accent" onClick={runtime.retry}>{t('Try again')}</button></div>;
}
