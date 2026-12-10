// MOSA's result view. One run is a set of candidates, each built or edited under the
// same conditions, so the view is a list: the structure, and the conditions checked
// against the values RDKit reads from that structure (and against the starting
// molecule when the run edited one). Used by the model page's Demo tab and, in Agent
// Chat, by the result panel beside the conversation.
import React,{useState} from 'react';
import {Button,Icon} from './App';
import {useLocale} from './i18n';
import {useMolecules,useProperties,StructureImage,saveFile,round} from './moleculeViews';
import './model-result.css';

// MOSA's fields and the RDKit descriptor each one can be checked against.
const FIELD_VALUES={MW:'mw',LogP:'logp',TPSA:'tpsa',HBD:'hbd',HBA:'hba',RB:'rotb'};
const TOLERANCE={MW:0.1,LogP:0.25,TPSA:0.15,HBD:0.5,HBA:0.5,RB:0.5,QED:0.1};
const DIGITS={MW:0,LogP:2,TPSA:0,HBD:0,HBA:0,RB:0,QED:2};
const EDIT_PROPERTIES=[['MW (Da)','mw',1],['LogP','logp',2],['TPSA (Å²)','tpsa',1]];

/** Does this candidate meet one condition? `null` when it cannot be checked here. */
function check(condition,values,sourceValues){
 const key=FIELD_VALUES[condition.property];
 const measured=key&&values?values[key]:undefined;
 if(typeof measured!=='number')return {measured:undefined,met:null};
 const goal=condition.goal;
 if(goal&&typeof goal==='object'&&Number.isFinite(goal.around)){
  const target=goal.around,margin=Math.max(Math.abs(target)*(TOLERANCE[condition.property]??0.1),0.5);
  return {measured,met:Math.abs(measured-target)<=margin,want:`≈ ${round(target,DIGITS[condition.property])}`};
 }
 const before=sourceValues?sourceValues[key]:undefined;
 const labels={increase:'↑',decrease:'↓',preserve:'='};
 if(typeof before!=='number')return {measured,met:null,want:labels[goal]||String(goal)};
 const delta=measured-before;
 const met=goal==='increase'?delta>0:goal==='decrease'?delta<0:Math.abs(delta)<=Math.max(Math.abs(before)*0.05,0.5);
 return {measured,met,want:`${labels[goal]||goal} ${round(before,DIGITS[condition.property])}`,before};
}
const conditionName=condition=>condition.property;
const goalText=(condition,zh)=>{
 const goal=condition.goal;
 if(goal&&typeof goal==='object'&&Number.isFinite(goal.around))return `${condition.property} ≈ ${goal.around}`;
 const labels={increase:zh?'提高':'higher',decrease:zh?'降低':'lower',preserve:zh?'保持':'unchanged'};
 return `${condition.property} ${labels[goal]||goal}`;
};

export function MosaSummary({result,onOpen}){
 const {language}=useLocale(),zh=language==='zh';
 const {rows}=useMolecules(result.molecules.slice(0,3));
 return <button type="button" className="mr-summary" onClick={onOpen}>
  <span className="mr-summary-art">{rows.map((row,index)=><StructureImage key={index} svg={row.svg} alt={row.smiles} state="…"/>)}</span>
  <span className="mr-summary-text">
   <b>MOSA · {zh?`${result.molecules.length} 个候选`:`${result.molecules.length} candidates`}</b>
   <small>{result.sourceMolecule?(zh?'在给定分子上编辑':'Edited from your molecule'):(zh?'从零构建':'Built from nothing')}
    {result.conditions.length?' · '+result.conditions.map(condition=>goalText(condition,zh)).join('、'):''}</small>
  </span>
  <span className="mr-summary-open"><Icon name="ArrowRight" size={15}/>{zh?'查看全部':'View all'}</span>
 </button>;
}

export function MosaPanel({result,mosaHandoff}){
 const {language}=useLocale(),zh=language==='zh';
 const {rows,rdkit,failed,drawing,retry}=useMolecules(result.molecules);
 const sourceMolecule=result.sourceMolecule||mosaHandoff?.smiles;
 const sourceValues=useProperties(sourceMolecule,rdkit);
 const [open,setOpen]=useState(null);
 const conditions=result.conditions||[];
 const csv=()=>saveFile(['smiles,label,plan,'+Object.values(FIELD_VALUES).join(','),
  ...rows.map(row=>[row.smiles,row.label,row.plan,...Object.values(FIELD_VALUES).map(key=>row.values?.[key]??'')].join(','))].join('\n'),
  'mosa-candidates.csv','text/csv');
 return <div className="mr-panel mr-mosa">
  <div className="mr-head">
   <div className="mr-chips">
    <span className="mr-chip strong">{sourceMolecule?(zh?'编辑':'Edit'):(zh?'从零构建':'De novo')}</span>
    {conditions.map((condition,index)=><span className="mr-chip" key={index}>{goalText(condition,zh)}</span>)}
    {result.runId&&<span className="mr-chip muted">{result.runId}</span>}
   </div>
   {sourceMolecule&&<p className="mr-source"><span>{zh?'起始分子':'Starting molecule'}
    {mosaHandoff&&` · RL-Diffusion #${mosaHandoff.index}${mosaHandoff.runId?' · '+mosaHandoff.runId.slice(-8):''}`}
   </span><code>{sourceMolecule}</code></p>}
  </div>
  <ol className="mr-list">{rows.map((row,index)=>{
   const checks=conditions.map(condition=>({condition,...check(condition,row.values,sourceValues)}));
   const met=checks.filter(item=>item.met===true).length,checkable=checks.filter(item=>item.met!==null).length;
   const changes=EDIT_PROPERTIES.filter(([,key])=>Number.isFinite(sourceValues?.[key])&&Number.isFinite(row.values?.[key]));
   return <li className="mr-item" key={index+'-'+row.smiles}>
    <StructureImage svg={row.svg} alt={zh?`候选 ${row.index} 的二维结构`:`2D structure of candidate ${row.index}`}
     state={failed?(zh?'结构图加载失败':'Could not load'):drawing?(zh?'正在绘制…':'Drawing…'):(zh?'无法绘制':'Cannot draw')}/>
    <div className="mr-item-body">
     <div className="mr-item-head">
      <b>{row.label||(zh?`候选 ${row.index}`:`Candidate ${row.index}`)}</b>
      {row.plan&&<span className="mr-plan">{row.plan}</span>}
      {checkable>0&&<span className={'mr-score '+(met===checkable?'ok':met?'part':'no')}>{zh?`${met}/${checkable} 条件达成`:`${met}/${checkable} conditions met`}</span>}
     </div>
     <code className="mr-smiles">{row.smiles}</code>
     {changes.length>0&&<table className="mr-checks">
      <thead><tr><th>RDKit</th><th>{zh?'编辑前':'Before'}</th><th>{zh?'编辑后':'After'}</th><th>{zh?'变化':'Change'}</th></tr></thead>
      <tbody>{changes.map(([label,key,digits])=>{
       const delta=Number((row.values[key]-sourceValues[key]).toFixed(digits));
       return <tr key={key}><td>{label}</td><td>{round(sourceValues[key],digits)}</td>
        <td>{round(row.values[key],digits)}</td><td>{delta>0?'+':''}{round(delta||0,digits)}</td></tr>;
      })}</tbody>
     </table>}
     {checks.length>0&&<table className="mr-checks"><thead><tr><th>{zh?'条件':'Condition'}</th><th>{zh?'要求':'Wanted'}</th><th>{zh?'实测':'Measured'}</th></tr></thead>
      <tbody>{checks.map((item,i)=><tr key={i} className={item.met===true?'ok':item.met===false?'no':''}>
       <td>{conditionName(item.condition)}</td><td>{item.want||'—'}</td>
       <td>{item.measured===undefined?<span title={zh?'浏览器端 RDKit 不计算这个值':'The browser RDKit build does not compute this'}>—</span>:round(item.measured,DIGITS[item.condition.property]??2)}
        {item.met===true&&<Icon name="Check" size={12}/>}{item.met===false&&<Icon name="X" size={12}/>}</td></tr>)}</tbody></table>}
     <button type="button" className="mr-link" onClick={()=>setOpen(open===index?null:index)}>{open===index?(zh?'收起数值':'Hide values'):(zh?'全部 RDKit 数值':'All RDKit values')}</button>
     {open===index&&row.values&&<dl className="mr-values">{Object.entries(row.values).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{round(value,2)}</dd></div>)}</dl>}
    </div>
   </li>;})}
  </ol>
  {failed&&<button type="button" className="mr-link" onClick={retry}>{zh?'重新加载结构图':'Retry structure preview'}</button>}
  <div className="mr-foot">
   <Button icon="Download" onClick={csv}>{zh?'导出 CSV':'Export CSV'}</Button>
   <Button icon="Copy" onClick={()=>navigator.clipboard?.writeText(rows.map(row=>row.smiles).join('\n'))}>{zh?'复制 SMILES':'Copy SMILES'}</Button>
  </div>
  <p className="mr-note">{result.source==='demo'
   ?(zh?'演示里的结构是示意用的例子，不是 MOSA 的推理结果；下方数值由本机 RDKit 从该结构算出。':'The structures here are illustrative examples, not MOSA output. The values are computed locally with RDKit from those structures.')
   :(zh?'结构来自这次运行；MW / LogP / TPSA 等由本机 RDKit 从结构算出，QED 不在浏览器端计算。':'The structures come from this run. MW / LogP / TPSA are computed locally with RDKit; QED is not computed in the browser.')}</p>
 </div>;
}
