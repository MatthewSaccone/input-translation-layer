// Using a saved dataset from somewhere else in the app, and saving what is on
// screen back as one. Both halves of "upload once, reference everywhere".
import React,{useEffect,useState} from 'react';
import {Icon} from './App';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {kindLabel,rowsToList} from './datasetImport.js';
import {attachmentPrefix,splitAttachment} from './datasetTools.js';
import {datasetLine,datasetStore,makeDataset,useDatasets} from './datasetStore.js';
import {mergeAvailable,serverDatasetMetas} from './chatDatasets.js';
import './dataset.css';

const say=(zh,a,b)=>zh?a:b;

/** Picks a molecule dataset and hands its rows back as "structure name" lines. */
export function DatasetPickerButton({onPick,label}){
 const {language}=useLocale();const zh=language==='zh';
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className="tool-chip-button" onClick={()=>setOpen(true)}>
   <Icon name="Database" size={14}/>{label||say(zh,'从我的数据选择','From my data')}</button>
  {open&&<DatasetPicker zh={zh} onClose={()=>setOpen(false)} onPick={async meta=>{
   const found=await datasetStore.load(meta.id);
   setOpen(false);
   if(found)onPick(rowsToList(found.content.rows||[],meta.mapping||{}),meta);
  }}/>}
 </>;
}

export function DatasetPicker({onPick,onClose,zh,all=false}){
 const {list,status}=useDatasets();
 const [remote,setRemote]=useState([]);
 useEffect(()=>{
  if(!all)return;
  let active=true;
  serverDatasetMetas(zh).then(rows=>{if(active)setRemote(rows);});
  return ()=>{active=false;};
 },[all,zh]);
 const installed=mergeAvailable(list,remote);
 const usable=all?installed:list.filter(meta=>meta.rowCount>0&&meta.mapping?.structure);
 return <PlatformDialog title={say(zh,'选择数据集','Choose a dataset')} icon="Database" className="ds-dialog ds-picker" onClose={onClose}>
    {status==='loading'?<p className="ds-note">{say(zh,'正在读取…','Loading…')}</p>
    :!usable.length?<div className="ds-picker-empty">
      <h3>{all?say(zh,'暂无可用数据集','No datasets available'):say(zh,'暂无带结构列的数据集','No datasets with a structure column')}</h3>
      <p>{all?say(zh,'在「资源」获取数据集，或在「我的数据」导入文件。','Get a dataset in Resources or import a file in My data.'):say(zh,'在「我的数据」导入一个数据集。','Import a dataset in My data.')}</p>
     </div>
    :<div className="ds-list">{usable.map(meta=>
      <button key={meta.id} type="button" className="ds-card" onClick={()=>onPick(meta)}>
       <span className="ds-card-icon"><Icon name="Database" size={18}/></span>
       <span className="ds-card-main"><strong>{meta.name}</strong>
        <small>{kindLabel(meta.kind,zh)+' · '+datasetLine(meta,zh)}</small></span>
       <Icon name="ChevronRight" size={16}/>
      </button>)}</div>}
 </PlatformDialog>;
}

/** Saves what is in a molecule list box as a dataset, so the next tool can reuse it. */
export function SaveAsDatasetButton({records,source='pasted list'}){
 const {language}=useLocale();const zh=language==='zh';
 const [saved,setSaved]=useState('');
 const [busy,setBusy]=useState(false);
 if(!records.length)return null;
 async function save(){
  setBusy(true);
  try{
   const now=new Date();
   const name=`${say(zh,'分子列表','Molecule list')} ${now.toLocaleDateString(zh?'zh-CN':'en-CA')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
   const rows=records.map(r=>({structure:r.input,name:r.name}));
   const record=makeDataset({name,kind:'molecules',fields:['structure','name'],
    mapping:{structure:'structure',name:'name',values:[]},rows,source:{filename:source,bytes:0},origin:'tool'});
   await datasetStore.save(record);
   setSaved(record.meta.name);
  }finally{setBusy(false);}
 }
 return saved
  ? <span className="ds-saved"><Icon name="Check" size={14}/>{say(zh,`已存为「${saved}」`,`Saved as "${saved}"`)}</span>
  : <button type="button" className="tool-chip-button" disabled={busy} onClick={save}>
     <Icon name="Database" size={14}/>{say(zh,'保存为数据集','Save as dataset')}</button>;
}

function UploadThumbnail({blob}){
 const [src,setSrc]=useState('');
 useEffect(()=>{
  const url=URL.createObjectURL(blob);
  setSrc(url);
  return ()=>URL.revokeObjectURL(url);
 },[blob]);
 return src?<img className="ds-attachment-preview" src={src} alt=""/>:null;
}

export function ChatAttachments({datasets=[],uploads=[],onRemoveDataset,onRemoveUpload}){
 const {language}=useLocale();const zh=language==='zh';
 if(!datasets.length&&!uploads.length)return null;
 const items=[...datasets.map(meta=>({meta,icon:'Database',remove:onRemoveDataset})),
  ...uploads.map(({meta,blob})=>({meta,blob,icon:meta.kind==='image'?'Focus2':'File',remove:onRemoveUpload}))];
 return <ul className="ds-attachments" aria-label={say(zh,'附件','Attachments')}>
  {items.map(({meta,blob,icon,remove})=><li key={meta.id} className="ds-attachment">
   {meta.kind==='image'&&blob?<UploadThumbnail blob={blob}/>:<span className="ds-attachment-icon"><Icon name={icon} size={18}/></span>}
   <span className="ds-attachment-name" title={meta.name}>{meta.name}</span>
   {remove&&<button type="button" onClick={()=>remove(meta.id)} aria-label={say(zh,`移除 ${meta.name}`,`Remove ${meta.name}`)}><Icon name="X" size={15}/></button>}
  </li>)}
 </ul>;
}

/** The "used my data" line above a message the person attached datasets to. */
export function AttachedNote({text}){
 const {language}=useLocale();const zh=language==='zh';
 const {note}=splitAttachment(text);
 if(!note)return null;
 return <small className="ds-attached-note"><Icon name="Database" size={12}/>{say(zh,`引用了 ${note}`,`Using ${note}`)}</small>;
}
export {attachmentPrefix,splitAttachment};
