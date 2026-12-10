// "My data": every dataset this browser holds, and what can be done with one.
// The list and the detail view are the home of an upload once it is saved.
import React,{useEffect,useState} from 'react';
import {Icon} from './App';
import {Button} from './Button';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {kindLabel} from './datasetImport.js';
import {datasetLine,datasetStore,useDatasets} from './datasetStore.js';
import {DatasetImport,CheckReport} from './DatasetImport.jsx';
import {readBuiltin} from './builtinDatasets';
import {saveFile} from './moleculeViews';
import {ProjectCard} from './ProjectCard';
import './dataset.css';

const say=(zh,a,b)=>zh?a:b;
const when=(ms,zh)=>new Date(ms).toLocaleDateString(zh?'zh-CN':'en-CA',{year:'numeric',month:'short',day:'numeric'});

export function MyDatasets({navigate,initialId}){
 const {language}=useLocale();const zh=language==='zh';
 const {status,list}=useDatasets();
 const [openId,setOpenId]=useState(initialId||null);
 const [importing,setImporting]=useState(false);

 return <div className="ds-page">
  <header className="ds-page-head">
   <div><h1>{say(zh,'我的数据','My data')}</h1>
    <p>{say(zh,'上传一次，工具、模型页和 Agent 聊天都能引用。数据保存在这台电脑的浏览器里。','Upload once; tools, model pages and Agent Chat can all reference it. The data stays in this browser.')}</p></div>
   <Button primary icon="Upload" onClick={()=>setImporting(true)}>{say(zh,'导入数据集','Import a dataset')}</Button>
  </header>

  <ProjectCard/>

  {status==='loading'?<p className="ds-note">{say(zh,'正在读取…','Loading…')}</p>
  :!list.length?<div className="ds-empty"><Icon name="Database" size={40}/>
    <h2>{say(zh,'还没有数据集','No datasets yet')}</h2>
    <p>{say(zh,'导入一个分子列表、靶点结构或实验数据表开始。','Import a molecule list, a target structure or a table of experimental data to start.')}</p>
    <Button primary icon="Upload" onClick={()=>setImporting(true)}>{say(zh,'导入数据集','Import a dataset')}</Button></div>
  :<div className="ds-list">{list.map(meta=>
    <button key={meta.id} className={`ds-card ${openId===meta.id?'open':''}`} onClick={()=>setOpenId(meta.id)}>
     <span className="ds-card-icon"><Icon name="Database" size={20}/></span>
     <span className="ds-card-main"><strong>{meta.name}</strong>
      <small>{kindLabel(meta.kind,zh)} · {datasetLine(meta,zh)}</small></span>
     {meta.check&&!meta.check.ok&&<span className="ds-flag" title={say(zh,'有需要留意的行','Some rows need attention')}><Icon name="AlertTriangle" size={15}/></span>}
     <span className="ds-card-date">{when(meta.updatedAt,zh)}</span>
    </button>)}</div>}

  {openId&&<DatasetDetail id={openId} onClose={()=>setOpenId(null)} navigate={navigate} zh={zh}/>}
  {importing&&<DatasetImport onClose={()=>setImporting(false)} onSaved={meta=>setOpenId(meta.id)}/>}
 </div>;
}

function DatasetDetail({id,onClose,navigate,zh}){
 const [record,setRecord]=useState(null);
 const [name,setName]=useState(''),[exportError,setExportError]=useState('');
 useEffect(()=>{let live=true;datasetStore.load(id).then(found=>{if(live&&found){setRecord(found);setName(found.meta.name);}});return()=>{live=false;};},[id]);
 if(!record)return null;
 const {meta,content}=record;
 const fields=meta.fields||[];
 const rows=content.rows||[];
 return <PlatformDialog title={name.trim()||meta.name} icon="Database" size="large" className="ds-dialog" onClose={onClose}
  actions={<>
   <Button icon="Trash" onClick={()=>{datasetStore.remove(meta.id);onClose();}}>{say(zh,'删除','Delete')}</Button>
   {meta.origin==='builtin'&&<Button icon="Download" onClick={async()=>{
     try{const csv=await readBuiltin(meta.source.packageId);saveFile(csv,meta.source.filename,'text/csv;charset=utf-8');setExportError('');}
     catch(error){setExportError(error.message);}
   }}>{say(zh,'导出 CSV','Export CSV')}</Button>}
   <div className="ds-spacer"/>
   <Button icon="Tool" onClick={()=>navigate?.('apps')}>{say(zh,'用工具打开','Open in a tool')}</Button>
   <Button icon="Cube" onClick={()=>navigate?.('models')}>{say(zh,'送进模型','Send to a model')}</Button>
   <Button primary icon="MessagePlus" onClick={()=>navigate?.('agent-chat')}>{say(zh,'在聊天里问','Ask in chat')}</Button>
  </>}>
   <div className="ds-body">
   {exportError&&<p role="alert">{exportError}</p>}
    <label className="ds-field"><span>{say(zh,'数据集名称','Dataset name')}</span>
     <input value={name} onChange={e=>setName(e.target.value)}
      onBlur={()=>name.trim()&&name!==meta.name&&datasetStore.rename(meta.id,name)}/></label>
    <ul className="ds-summary">
     <li>{say(zh,'类型','Kind')}<b>{kindLabel(meta.kind,zh)}</b></li>
     <li>{say(zh,'行数','Rows')}<b>{meta.rowCount||'—'}</b></li>
     <li>{say(zh,'来源文件','Source file')}<b>{meta.source?.filename||'—'}</b></li>
     <li>{say(zh,'导入时间','Imported')}<b>{when(meta.createdAt,zh)}</b></li>
    </ul>
    {meta.check&&<CheckReport check={{...meta.check,missing:Array(meta.check.missing).fill(0),
      duplicateNames:Array(meta.check.duplicateNames).fill({}),nonNumeric:{}}} mapping={meta.mapping||{}} zh={zh}/>}
    {rows.length>0&&<div className="ds-preview ds-preview-tall"><table>
      <thead><tr><th>#</th>{fields.map(f=><th key={f}>{f}{f===meta.mapping?.structure?' ●':''}</th>)}</tr></thead>
      <tbody>{rows.slice(0,50).map((row,i)=><tr key={i}><td className="ds-row-no">{i+1}</td>
       {fields.map(f=><td key={f}>{String(row[f]??'')}</td>)}</tr>)}</tbody></table>
      <small>{rows.length>50?say(zh,`前 50 行，共 ${rows.length} 行`,`First 50 of ${rows.length} rows`):say(zh,`共 ${rows.length} 行`,`${rows.length} rows`)}</small></div>}
    {!rows.length&&content.text&&<pre className="ds-preview-text">{content.text.split(/\r?\n/).slice(0,20).join('\n')}</pre>}
   </div>
 </PlatformDialog>;
}
