// The four-step upload: choose a file, say what the columns mean, read the
// check, name it. The product of an upload is a dataset other pages can use,
// not a one-off text box (see the phase 1 design).
import React,{useRef,useState} from 'react';
import {Icon} from './App';
import {Button} from './Button';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {DATASET_KINDS,inspectFile,checkRows,defaultDatasetName,kindLabel,MAX_DATASET_BYTES} from './datasetImport.js';
import {makeDataset,datasetStore,datasetsAreTemporary} from './datasetStore.js';
import './dataset.css';

const STEPS=[['选择文件','Choose a file'],['列的含义','What the columns mean'],['检查','Check'],['命名并保存','Name and save']];
const say=(zh,a,b)=>zh?a:b;

function Steps({step,zh}){
 return <ol className="ds-steps">{STEPS.map(([a,b],i)=>
  <li key={b} className={i===step?'now':i<step?'done':''} aria-current={i===step?'step':undefined}>
   <span>{i<step?<Icon name="Check" size={13}/>:i+1}</span>{say(zh,a,b)}</li>)}</ol>;
}

function ColumnPicker({label,value,fields,onChange,allowNone,zh}){
 return <label className="ds-field"><span>{label}</span>
  <select value={value} onChange={e=>onChange(e.target.value)}>
   {allowNone&&<option value="">{say(zh,'（无）','(none)')}</option>}
   {fields.map(f=><option key={f} value={f}>{f}</option>)}
  </select></label>;
}

export function DatasetImport({onClose,onSaved}){
 const {language}=useLocale();const zh=language==='zh';
 const fileInput=useRef(null);
 const [step,setStep]=useState(0);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [file,setFile]=useState(null);
 const [found,setFound]=useState(null);   // inspectFile result
 const [kind,setKind]=useState('');
 const [mapping,setMapping]=useState({structure:'',name:'',values:[]});
 const [name,setName]=useState('');

 async function read(chosen){
  if(!chosen)return;
  setError('');setBusy(true);
  try{
   if(chosen.size>MAX_DATASET_BYTES)throw new Error(say(zh,'请用小于 10 MB 的文件，更大的文件在 HU LAB 桌面应用里处理。','Use a file smaller than 10 MB. Larger files belong in the HU LAB desktop app.'));
   const text=await chosen.text();
   const result=inspectFile(text,chosen.name,chosen.size);
   setFile(chosen);setFound(result);setKind(result.kind);setMapping(result.mapping);
   setName(defaultDatasetName(chosen.name));
   setStep(result.rows.length?1:2);
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 }

 const rows=found?.rows||[];
 const check=rows.length?checkRows(rows,mapping):null;

 async function save(){
  setBusy(true);setError('');
  try{
   const record=makeDataset({name,kind,fields:found.fields,mapping,rows,text:found.text,
    source:{filename:file.name,bytes:file.size}});
   await datasetStore.save(record);
   onSaved?.(record.meta);
   onClose?.();
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 }

 const toggleValue=column=>setMapping(m=>({...m,values:m.values.includes(column)?m.values.filter(c=>c!==column):[...m.values,column]}));

 return <PlatformDialog title={say(zh,'导入数据集','Import a dataset')} icon="CloudUpload" size="large"
  className="ds-dialog" onClose={onClose} dismissOnBackdrop={false} actions={<>
   {step>0&&<Button onClick={()=>setStep(found?.rows.length?step-1:0)}>{say(zh,'上一步','Back')}</Button>}
   <div className="ds-spacer"/>
   <Button onClick={onClose}>{say(zh,'取消','Cancel')}</Button>
   {step>0&&step<3&&<Button primary onClick={()=>setStep(step+1)}>{say(zh,'下一步','Next')}</Button>}
   {step===3&&<Button primary icon="Check" disabled={busy||!name.trim()} onClick={save}>{busy?say(zh,'保存中…','Saving…'):say(zh,'保存数据集','Save dataset')}</Button>}
  </>}>
   <Steps step={step} zh={zh}/>

   {step===0&&<div className="ds-body">
    <label className="ds-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();read(e.dataTransfer.files?.[0]);}}>
     <Icon name="CloudUpload" size={34}/>
     <strong>{busy?say(zh,'正在读取…','Reading…'):say(zh,'把文件拖到这里，或点击选择','Drop a file here, or click to choose')}</strong>
     <span>{say(zh,'SMILES、SMI、SDF、MOL、CSV、TSV、PDB、mmCIF · 最大 10 MB','SMILES, SMI, SDF, MOL, CSV, TSV, PDB, mmCIF · up to 10 MB')}</span>
     <input ref={fileInput} type="file" accept=".smi,.smiles,.txt,.sdf,.mol,.csv,.tsv,.pdb,.cif,.mmcif,.ent,.json"
      onChange={e=>{read(e.target.files?.[0]);e.target.value='';}}/>
    </label>
    <p className="ds-note">{say(zh,'数据只存在这台电脑的浏览器里，不会上传到服务器。','The data stays in this browser on this computer; nothing is uploaded to a server.')}</p>
   </div>}

   {step===1&&found&&<div className="ds-body">
    <label className="ds-field"><span>{say(zh,'这是什么数据','What kind of data this is')}</span>
     <select value={kind} onChange={e=>setKind(e.target.value)}>
      {Object.values(DATASET_KINDS).map(k=><option key={k.id} value={k.id}>{kindLabel(k.id,zh)}</option>)}
     </select></label>
    <div className="ds-grid">
     <ColumnPicker label={say(zh,'结构所在列','Structure column')} value={mapping.structure} fields={found.fields} allowNone zh={zh}
      onChange={v=>setMapping(m=>({...m,structure:v,values:m.values.filter(c=>c!==v)}))}/>
     <ColumnPicker label={say(zh,'名称所在列','Name column')} value={mapping.name} fields={found.fields} allowNone zh={zh}
      onChange={v=>setMapping(m=>({...m,name:v,values:m.values.filter(c=>c!==v)}))}/>
    </div>
    <fieldset className="ds-values"><legend>{say(zh,'测量值列','Measured columns')}</legend>
     {found.fields.filter(f=>f!==mapping.structure&&f!==mapping.name).map(f=>
      <label key={f}><input type="checkbox" checked={mapping.values.includes(f)} onChange={()=>toggleValue(f)}/>{f}</label>)}
     {found.fields.length<=2&&<p className="ds-note">{say(zh,'这个文件只有结构和名称。','This file has only a structure and a name.')}</p>}
    </fieldset>
    <Preview rows={rows} fields={found.fields} zh={zh}/>
   </div>}

   {step===2&&found&&<div className="ds-body">
    {check?<CheckReport check={check} mapping={mapping} zh={zh}/>
     :<div className="ds-check ok"><Icon name="Check" size={18}/><div><strong>{say(zh,'读到一个结构文件','A structure file was read')}</strong>
      <p>{found.lineCount?say(zh,`${found.lineCount} 行坐标文本。`,`${found.lineCount} lines of coordinate text.`):say(zh,'模型输出已解析。','Model output parsed.')}</p></div></div>}
    {found.preview&&<pre className="ds-preview-text">{found.preview}</pre>}
   </div>}

   {step===3&&<div className="ds-body">
    <label className="ds-field"><span>{say(zh,'数据集名称','Dataset name')}</span>
     <input value={name} onChange={e=>setName(e.target.value)} autoFocus/></label>
    <ul className="ds-summary">
     <li>{say(zh,'类型','Kind')}<b>{kindLabel(kind,zh)}</b></li>
     <li>{say(zh,'行数','Rows')}<b>{rows.length||'—'}</b></li>
     <li>{say(zh,'来源文件','Source file')}<b>{file?.name}</b></li>
     <li>{say(zh,'存放位置','Kept in')}<b>{datasetsAreTemporary()?say(zh,'仅本次访问','This visit only'):say(zh,'本机浏览器','This browser')}</b></li>
    </ul>
    {datasetsAreTemporary()&&<p className="ds-note warn">{say(zh,'这个浏览器不允许本地数据库，数据集只在本次访问里保留。','This browser blocks local storage, so the dataset is kept only for this visit.')}</p>}
   </div>}

   {error&&<p className="ds-error" role="alert">{error}</p>}

 </PlatformDialog>;
}

function Preview({rows,fields,zh}){
 if(!rows.length)return null;
 return <div className="ds-preview"><table><thead><tr>{fields.map(f=><th key={f}>{f}</th>)}</tr></thead>
  <tbody>{rows.slice(0,5).map((row,i)=><tr key={i}>{fields.map(f=><td key={f}>{String(row[f]??'')}</td>)}</tr>)}</tbody></table>
  <small>{say(zh,`前 5 行，共 ${rows.length} 行`,`First 5 of ${rows.length} rows`)}</small></div>;
}

export function CheckReport({check,mapping,zh}){
 const lines=[];
 if(check.missing.length)lines.push(say(zh,`${check.missing.length} 行缺少「${mapping.structure}」，已标记但不会删除。`,`${check.missing.length} rows have no "${mapping.structure}" cell. They are marked, not dropped.`));
 if(check.duplicateNames.length)lines.push(say(zh,`${check.duplicateNames.length} 个名称出现多次。`,`${check.duplicateNames.length} names appear more than once.`));
 for(const [column,indexes] of Object.entries(check.nonNumeric))lines.push(say(zh,`「${column}」里有 ${indexes.length} 个格子不是数字。`,`"${column}" has ${indexes.length} cells that are not numbers.`));
 return <div className={`ds-check ${check.ok?'ok':'warn'}`}>
  <Icon name={check.ok?'Check':'AlertTriangle'} size={18}/>
  <div><strong>{say(zh,`识别到 ${check.total} 行，${check.usable} 行可用`,`${check.total} rows read, ${check.usable} usable`)}</strong>
   {lines.length?<ul>{lines.map(line=><li key={line}>{line}</li>)}</ul>
    :<p>{say(zh,'没有发现结构性问题。化学有效性由校验应用和 agent 检查。','No structural problems. Chemical validity is checked by the validation application and the agent.')}</p>}
  </div></div>;
}
