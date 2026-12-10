import React,{useState} from 'react';
import Papa from 'papaparse';
import {Button} from './App';
import {useLocale} from './i18n';
import {datasetStore,makeDataset} from './datasetStore';
import './model-result.css';

export function GraphBANSummary({result,onOpen}){
 const {language}=useLocale(),zh=language==='zh';
 const rows=result.raw.candidates;
 const scored=rows.filter(row=>Number.isFinite(row.score)).length;
 return <div className="mr-foot">
  <span className="mr-chip strong">PIN1 · {scored}/{rows.length} {zh?'已评分':'scored'}</span>
  <Button icon="ChartBar" onClick={onOpen}>{zh?'查看评分':'View scores'}</Button>
 </div>;
}

export function GraphBANPanel({result}){
 const {language}=useLocale(),zh=language==='zh';
 const [busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState('');
 const rows=[...result.raw.candidates].sort((a,b)=>(b.score??-1)-(a.score??-1)||a.row-b.row);
 const fields=['row','smiles','target','score','error'];
 function exportCSV(){
  const data=Papa.unparse(rows,{columns:fields,escapeFormulae:true});
  const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='graphban-pin1-predictions.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function save(){
  setBusy(true);setError('');
  try{
   const records=rows.map(row=>Object.fromEntries(fields.map(field=>[field,row[field]??''])));
   const dataset=makeDataset({name:'GraphBAN · PIN1',kind:'molecules',fields,rows:records,
    mapping:{structure:'smiles',name:'',values:['score']},origin:'job',
    source:{filename:result.raw.runId||'GraphBAN PIN1',bytes:0}});
   await datasetStore.save(dataset);
   setSaved(true);
  }catch(error){setError(error.message);}finally{setBusy(false);}
 }
 return <div className="mr-root">
  <div className="mr-head">
   <strong>{zh?'人类 PIN1':'Human PIN1'} · Q13526</strong>
   <span className="mr-note">{result.raw.checkpoint}</span>
   <span className="mr-note">{zh?'0–1 相互作用评分，供排序参考。':'Interaction score (0–1) for ranking.'}</span>
  </div>
  <div className="graphban-score-table"><table className="mr-checks">
   <thead><tr><th scope="col">{zh?'原始行':'Input row'}</th><th scope="col">SMILES</th><th scope="col">{zh?'评分':'Score'}</th></tr></thead>
   <tbody>{rows.map(row=><tr key={row.row}><td>{row.row}</td><td><code>{row.smiles}</code></td>
    <td>{Number.isFinite(row.score)?row.score.toFixed(4):
     <span title={row.error}>{zh?'无法评分':'Could not score'}</span>}</td></tr>)}</tbody>
  </table></div>
  <div className="mr-foot">
   <Button type="button" icon="Download" onClick={exportCSV}>{zh?'导出 CSV':'Export CSV'}</Button>
   <Button type="button" icon="Database" onClick={save} disabled={busy||saved}>{saved?(zh?'已存为数据集':'Saved as dataset'):(zh?'存为数据集':'Save as dataset')}</Button>
   {error&&<span role="alert">{error}</span>}
  </div>
 </div>;
}
