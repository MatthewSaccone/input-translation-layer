import React,{useState} from 'react';
import {Icon} from './App';
import {useLocale} from './i18n';
import {formatBytes,fileUrl,localModelDownloads} from './downloads';
import {desktopPreview} from './ComputeCanadaPanel';
import {manifestStatusMessage,retryManifest,useManifest} from './useRepositoryManifest';
import {CatalogPage} from './ExplorePage';
import {ResourceAvatar} from './Avatar';

const baseName=path=>path.split('/').pop();

function CopyHash({hash}){
 const {t}=useLocale();const [done,setDone]=useState(false);
 return <button type="button" className="dl-hash" title={hash} onClick={()=>{navigator.clipboard?.writeText(hash).then(()=>{setDone(true);setTimeout(()=>setDone(false),1500);}).catch(()=>{});}} aria-label={t('Copy SHA-256')}>
  <code>{hash.slice(0,12)}…</code><Icon name={done?'Check':'Copy'} size={13}/></button>;
}

export function FileTable({files,download=!desktopPreview}){
 const {t}=useLocale();
 return <div className="dl-files" role="table" aria-label={t('Files')}>
  <div className="dl-row head" role="row"><span role="columnheader">{t('File')}</span><span role="columnheader">{t('Size')}</span><span role="columnheader">SHA-256</span>{download&&<span role="columnheader"/>}</div>
  {files.map(f=><div className="dl-row" role="row" key={f.path}>
   <span role="cell" className="dl-name" title={f.path}><Icon name="File" size={15}/>{baseName(f.path)}</span>
   <span role="cell" className="dl-size">{formatBytes(f.size)}</span>
   <span role="cell"><CopyHash hash={f.sha256}/></span>
   {download&&<span role="cell"><a className="add-mine" href={fileUrl(f.path)} download><Icon name="Download" size={14}/>{t('Download')}</a></span>}
  </div>)}
 </div>;
}

// What to show when the manifest is not available. Never lists placeholder files.
export function ServerState({state}){
 const {t,language}=useLocale();
 if(state.status==='loading')return <div className="tool-empty dl-state"><Icon name="Progress" size={30}/><h3>{t('Reading the file list from the server…')}</h3></div>;
 const message=manifestStatusMessage(state.status,language==='zh');
 if(message)return <div className="tool-empty dl-state"><Icon name="CloudUpload" size={30}/><h3>{message}</h3>
  {state.status==='error'&&<>{!desktopPreview&&state.error&&<p>{t(state.error)}</p>}<button type="button" className="add-mine" onClick={retryManifest}>{language==='zh'?'重试':'Retry'}</button></>}
 </div>;
 return <div className="tool-empty dl-state"><Icon name="Server" size={30}/><h3>{t('Download server not connected')}</h3>
  <p>{t('Files are served from the lab server. Run scripts/build-manifest.mjs in the served folder, then build the site with VITE_DOWNLOAD_BASE set to that folder’s address.')}</p></div>;
}

function ItemCard({item,download}){
 const {t}=useLocale();const [open,setOpen]=useState(false);
 return <article className={`dl-item ${open?'open':''}`}>
  <div className="dl-item-head">
   <ResourceAvatar kind={item.kind} id={item.kind==='model' ? item.model || item.id : item.id} size={36}/>
   <div className="dl-item-main"><h3>{item.name}{item.version&&<span className="dl-version">{item.version}</span>}</h3>{item.description&&<p>{item.description}</p>}
    <small>{item.files.length} {t('files')} · {formatBytes(item.size)}{item.license?` · ${item.license}`:''}</small></div>
   <div className="dl-item-actions"><button type="button" className="add-mine" aria-expanded={open} onClick={()=>setOpen(o=>!o)}><Icon name={open?'ChevronDown':'ChevronRight'} size={14}/>{t(open?'Hide files':'Show files')}</button></div>
  </div>
  {open&&<FileTable files={item.files} download={download}/>}
 </article>;
}

// Model folders have many files and a layout the desktop app and CLI rely on,
// so the recommended route keeps that layout instead of saving files one by one.
export function DownloadRoute({kind,id,desktop=false}){
 const {t}=useLocale();const [copied,setCopied]=useState(false);
 const command=`hulab download ${kind} ${id}`;
 return <div className="dl-route">
  {desktop&&<p><Icon name="DeviceDesktop" size={15}/>{t('Recommended: open this model in the HU LAB desktop app and choose Download model files. The files are checked and the run paths fill in automatically.')}</p>}
  <p><Icon name="Code" size={15}/>{t(desktop?'Or download with the command line. It keeps the folder layout, checks every file and saves models where the desktop app finds them:':'Download with the command line. It keeps the folder layout and checks every file:')}</p>
  <button type="button" className="dl-command" onClick={()=>{navigator.clipboard?.writeText(command).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),1500);}).catch(()=>{});}} aria-label={t('Copy command')}><code>{command}</code><Icon name={copied?'Check':'Copy'} size={13}/></button>
  {!desktopPreview&&<small>{t('Files saved one by one from the list below go to your Downloads folder without their folders.')}</small>}
 </div>;
}

const NOTE='Files download straight from the lab server. Check each file against its SHA-256 after downloading.';

// Public datasets from the papers as capability cards, then whatever the lab
// server publishes for download.
export function DatasetsPage(){
 const {t}=useLocale();const state=useManifest();
 const datasets=state.items.filter(i=>i.kind==='dataset');
 return <CatalogPage kind="dataset">
  <section className="ex-section dl-server">
   <div className="ex-section-head"><span className="ex-section-icon"><Icon name="Server" size={20}/></span><div><h2>{t('Files on the lab server')}{state.status==='ready'&&<small>{datasets.length}</small>}</h2><p>{t('Download datasets published on the lab server.')}</p></div></div>
   {state.status!=='ready'?<ServerState state={state}/>:datasets.length?<div className="dl-list">{datasets.map(d=><ItemCard key={d.id} item={d}/>)}</div>
   :<div className="tool-empty dl-state"><Icon name="Database" size={30}/><h3>{t('No datasets on the server yet')}</h3></div>}
   <small className="tool-note">{t(NOTE)}</small>
  </section>
 </CatalogPage>;
}

// Model packages and supporting code, shown on the model's Files tab.
export function ModelFiles({modelId}){
 const {t}=useLocale();const state=useManifest();
 const items=state.items.filter(i=>i.kind==='model'&&(i.model===modelId||i.id===modelId||(modelId==='mosa'&&i.id==='mosa-release')))
  .map(item=>item.id==='mosa-release'?{...item,name:t('MOSA release code')}:item);
 return <section className="dl-model"><h3>{t('Weights and files')}</h3>
  {state.status!=='ready'?<ServerState state={state}/>
  :items.length?<>{localModelDownloads?<DownloadRoute kind="model" id={modelId} desktop={modelId==='mosa'}/>:<p className="demo-help">{t('The website does not download models to this computer. Get the model in the HU LAB desktop app to run it on your Mac, or deploy it to your Alliance account.')}</p>}<div className="dl-list">{items.map(i=><ItemCard key={i.id} item={i} download={localModelDownloads&&!desktopPreview}/>)}</div></>
  :<p className="demo-help">{t('No files for this model on the server yet.')}</p>}
  {localModelDownloads&&<small className="tool-note">{t(NOTE)}</small>}
 </section>;
}
