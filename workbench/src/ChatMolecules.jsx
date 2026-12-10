import React,{memo,useEffect,useMemo,useState} from 'react';
import {useLocale} from './i18n';
import {loadRDKit} from './structureRuntime';
import {depict} from '../science/js/toolChemistry';
import './chat-molecules.css';

// Read the saved tool result as well as the live view, so previous conversations
// get the same local preview without running the model again.
export function candidateRecords(data,content){
 if(!Array.isArray(data?.candidates)){
  try{data=JSON.parse(content);}catch{return [];}
 }
 return Array.isArray(data?.candidates)?data.candidates.filter(row=>typeof row?.smiles==='string'&&row.smiles.trim()):[];
}
const svgSource=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);

export const ChatMolecules=memo(function ChatMolecules({data,content}){
 const {language}=useLocale(),zh=language==='zh';
 const candidates=useMemo(()=>candidateRecords(data,content),[data,content]);
 const [rdkit,setRDKit]=useState(null),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!candidates.length)return;
  let active=true;
  setError(false);
  loadRDKit().then(runtime=>{if(active)setRDKit(runtime);}).catch(()=>{if(active)setError(true);});
  return()=>{active=false;};
 },[candidates.length,attempt]);
 const structures=useMemo(()=>candidates.map(row=>{
  if(!rdkit)return null;
  try{return depict(rdkit,row.smiles);}catch{return null;}
 }),[candidates,rdkit]);
 if(!candidates.length)return null;
 return <section className="ac-molecules" aria-label={zh?'生成的分子结构':'Generated molecular structures'}>
  <div className="ac-molecules-grid">{candidates.map((row,index)=>{
   const svg=structures[index],label=zh?`候选分子 ${index+1}`:`Candidate ${index+1}`;
   return <figure className="ac-molecule" key={index+'-'+row.smiles}>
    <div className="ac-molecule-image">
     {svg?<img src={svgSource(svg)} alt={zh?`${label}的二维结构图`:`2D structure of ${label}`}/>
      :<span role="status">{error?(zh?'结构图加载失败':'Structure preview could not load'):rdkit?(zh?'无法显示此分子的结构图':'Structure preview unavailable'):(zh?'正在绘制结构图…':'Drawing structure…')}</span>}
    </div>
    <figcaption><div className="ac-molecule-title"><strong>{label}</strong>{svg&&<a href={svgSource(svg)} download={`mosa-candidate-${index+1}.svg`}>{zh?'下载结构图':'Download SVG'}</a>}</div><code>{row.smiles}</code></figcaption>
   </figure>;
  })}</div>
  {error&&<button type="button" className="ac-molecules-retry" onClick={()=>setAttempt(value=>value+1)}>{zh?'重新加载结构图':'Retry structure preview'}</button>}
 </section>;
});
