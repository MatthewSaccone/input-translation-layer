// RL-Diffusion's result view. One run is a batch of samples with no starting
// molecule, so the view is a sortable grid of the batch, and one molecule at a time
// can be opened larger in 2D or, when the run (or the demo's stored conformers)
// has coordinates, in 3D. Used by the model page's Demo tab and by Agent Chat's
// result panel.
import React,{useEffect,useMemo,useState} from 'react';
import {Button,Icon} from './App';
import {useLocale} from './i18n';
import {useMolecules,StructureImage,Molecule3D,saveFile,round} from './moleculeViews';
import {chatModelBridge} from './desktopPreview';
import {readNativeRunSDF} from './ownerRuns.js';
import {diffusionConformers} from '../science/js/modelResults';
import './model-result.css';

const SORTS=[['index',{zh:'序号',en:'Order'}],['mw',{zh:'分子量',en:'MW'}],['logp',{zh:'LogP',en:'LogP'}],['heavy',{zh:'重原子数',en:'Heavy atoms'}]];
const CARD_VALUES=[['mw','MW',0],['logp','LogP',2],['tpsa','TPSA',0],['heavy',{zh:'重原子',en:'Heavy'},0]];
const PARAM_LABELS={count:{zh:'分子数量',en:'Molecules'},batch_size:{zh:'每批数量',en:'Batch size'},seed:{zh:'随机种子',en:'Seed'},
 num_atoms:{zh:'重原子数',en:'Heavy atoms'},qed:{zh:'QED',en:'QED'},sas:{zh:'SAS',en:'SAS'},affinity:{zh:'Affinity',en:'Affinity'}};
const label=(value,zh)=>typeof value==='string'?value:value?.[zh?'zh':'en']||value?.en||'';

export function RLDiffusionSummary({result,onOpen}){
 const {language}=useLocale(),zh=language==='zh';
 const {rows}=useMolecules(result.molecules.slice(0,3));
 const targets=Object.entries(result.targets||{});
 return <button type="button" className="mr-summary" onClick={onOpen}>
  <span className="mr-summary-art">{rows.map((row,index)=><StructureImage key={index} svg={row.svg} alt={row.smiles} state="…"/>)}</span>
  <span className="mr-summary-text">
   <b>RL-Diffusion · {zh?`${result.molecules.length} 个分子`:`${result.molecules.length} molecules`}</b>
   <small>{targets.length?targets.map(([key,value])=>`${label(PARAM_LABELS[key]||key,zh)} ${value}`).join('、'):(zh?'无性质条件':'No property target')}</small>
  </span>
  <span className="mr-summary-open"><Icon name="ArrowRight" size={15}/>{zh?'查看全部':'View all'}</span>
 </button>;
}

export function RLDiffusionPanel({result,onEditCandidate,editDisabled}){
 const {language}=useLocale(),zh=language==='zh';
 const {rows:drawn,failed,drawing,retry}=useMolecules(result.molecules);
 const ownerRunId=result.raw?.ownerRunId||'';
 const run=ownerRunId||(result.source==='local'?result.raw?.outputPath?.split('/').filter(Boolean).pop():result.source==='cluster'?result.runId:'');
 const canLoadOwnerSdf=Boolean(ownerRunId&&result.raw?.hasSdf!==false);
 const needsFile=Boolean(run&&result.molecules.some(row=>!row.molblock)&&(!ownerRunId||canLoadOwnerSdf));
 const [attempt,setAttempt]=useState(0),[file,setFile]=useState(null);
 useEffect(()=>{
  if(!needsFile)return;
  let active=true;
  const controller=new AbortController();
  async function load(){
   try{
    let sdf='';
    if(ownerRunId){
     sdf=await readNativeRunSDF(ownerRunId,globalThis.fetch,controller.signal);
    }else{
     const bridge=chatModelBridge();
     if(!bridge)throw new Error('Desktop unavailable');
     sdf=await bridge.postMessage({action:'resultSDF',model:'rl-diffusion',run});
    }
    const conformers=diffusionConformers(sdf);
    if(active)setFile({run,conformers});
   }catch{if(active)setFile({run,error:true});}
  }
  setFile(null);
  load();
  return ()=>{active=false;controller.abort();};
 },[needsFile,ownerRunId,run,attempt]);
 const rows=useMemo(()=>drawn.map(row=>{
  const entry=file?.run===run?file?.conformers?.get(row.sampleIndex):null;
  return !row.molblock&&entry?.smiles===row.smiles?{...row,molblock:entry.molblock}:row;
 }),[drawn,file,run]);
 const [sort,setSort]=useState('index');
 const [openIndex,setOpenIndex]=useState(null);
 const [view,setView]=useState('2d');
 const sorted=useMemo(()=>{
  const list=[...rows];
  if(sort!=='index')list.sort((a,b)=>(b.values?.[sort]??-Infinity)-(a.values?.[sort]??-Infinity));
  return list;
 },[rows,sort]);
 const current=openIndex===null?null:rows.find(row=>row.index===openIndex)||null;
 const chips=[...Object.entries(result.params||{}),...Object.entries(result.targets||{}).filter(([key])=>result.params?.[key]===undefined)];
 const smi=()=>saveFile(rows.map(row=>`${row.smiles}\tsample-${row.index}`).join('\n')+'\n','rl-diffusion-molecules.smi','chemical/x-daylight-smiles');
 const sdf=()=>saveFile(rows.filter(row=>row.molblock).map(row=>row.molblock.trimEnd()+'\n$$$$\n').join(''),'rl-diffusion-molecules.sdf','chemical/x-mdl-sdfile');
 const withCoordinates=rows.filter(row=>row.molblock).length;
 if(current)return <div className="mr-panel mr-rl">
  <div className="mr-detail-head">
   <button type="button" className="mr-link" onClick={()=>setOpenIndex(null)}><Icon name="ChevronLeft" size={14}/>{zh?'返回全部':'All molecules'}</button>
   <div className="mr-toggle" role="group" aria-label={zh?'视图':'View'}>
    {[['2d','2D'],['3d','3D']].map(([id,text])=><button key={id} type="button" aria-pressed={view===id} className={view===id?'active':''} disabled={id==='3d'&&!current.molblock} onClick={()=>setView(id)}>{text}</button>)}
   </div>
  </div>
  <div className="mr-detail">
   {view==='3d'&&current.molblock
    ?<Molecule3D molblock={current.molblock} label={zh?`分子 ${current.index} 的三维结构`:`3D structure of molecule ${current.index}`}/>
    :<StructureImage svg={current.svg} alt={zh?`分子 ${current.index} 的二维结构`:`2D structure of molecule ${current.index}`} state={zh?'正在绘制…':'Drawing…'}/>}
   <h4>{zh?`分子 ${current.index}`:`Molecule ${current.index}`}</h4>
   <code className="mr-smiles">{current.smiles}</code>
   {onEditCandidate&&<div><Button icon="ArrowRight" disabled={editDisabled||!current.values} onClick={()=>onEditCandidate(current)}>
    {zh?'用 MOSA 编辑':'Edit with MOSA'}
   </Button></div>}
   {!current.molblock&&<p className="mr-note">{needsFile&&file?.run!==run?(zh?'正在读取本次采样的三维坐标…':'Loading coordinates from this run…')
    :needsFile&&file?.error?<>{ownerRunId?(zh?'暂时无法读取本次运行的三维坐标。':'Could not load 3D coordinates for this run.'):(zh?'暂时无法从桌面版读取三维坐标。':'Could not read coordinates from the desktop app.')} <button type="button" className="mr-link" onClick={()=>setAttempt(n=>n+1)}>{zh?'重试':'Retry'}</button></>
    :(zh?'这份结果没有该分子的三维坐标，只能查看 2D 结构。':'This result has no 3D coordinates for this molecule. Only its 2D structure is available.')}</p>}
   {current.values&&<dl className="mr-values">{Object.entries(current.values).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{round(value,2)}</dd></div>)}</dl>}
   {Object.keys(current.metrics||{}).length>0&&<dl className="mr-values runner">{Object.entries(current.metrics).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{round(value,2)}</dd></div>)}</dl>}
  </div>
 </div>;
 return <div className="mr-panel mr-rl">
  <div className="mr-head">
   <div className="mr-chips">
    {chips.map(([key,value])=><span className={'mr-chip'+(result.targets?.[key]!==undefined?' strong':'')} key={key}>{label(PARAM_LABELS[key]||key,zh)} {value}</span>)}
    {!Object.keys(result.targets||{}).length&&<span className="mr-chip muted">{zh?'无性质条件':'No property target'}</span>}
    {result.runId&&<span className="mr-chip muted">{result.runId}</span>}
   </div>
   <div className="mr-toolbar">
    <label>{zh?'排序':'Sort'}<select value={sort} onChange={event=>setSort(event.target.value)}>{SORTS.map(([id,text])=><option key={id} value={id}>{label(text,zh)}</option>)}</select></label>
    <span className="mr-count">{zh?`${rows.length} 个分子`:`${rows.length} molecules`}{result.requested>rows.length?zh?`（共请求 ${result.requested} 个）`:` (of ${result.requested} requested)`:''}</span>
   </div>
  </div>
  <div className="mr-grid">{sorted.map(row=>
   <button type="button" className="mr-card" key={row.index+'-'+row.smiles} onClick={()=>{setOpenIndex(row.index);setView(row.molblock?'3d':'2d');}}>
    <StructureImage svg={row.svg} alt={zh?`分子 ${row.index} 的二维结构`:`2D structure of molecule ${row.index}`}
     state={failed?(zh?'加载失败':'Failed'):drawing?(zh?'绘制中…':'Drawing…'):(zh?'无法绘制':'Cannot draw')}/>
    <span className="mr-card-head"><b>{zh?`分子 ${row.index}`:`#${row.index}`}</b>{row.molblock&&<i title="3D"><Icon name="Cube" size={12}/></i>}</span>
    <code>{row.smiles}</code>
    {row.values&&<dl className="mr-props">{CARD_VALUES.map(([key,text,digits])=><div key={key}><dt>{label(text,zh)}</dt><dd>{round(row.values[key],digits)}</dd></div>)}</dl>}
   </button>)}
  </div>
  {failed&&<button type="button" className="mr-link" onClick={retry}>{zh?'重新加载结构图':'Retry structure preview'}</button>}
  <div className="mr-foot">
   <Button icon="Download" onClick={smi}>{zh?'导出 SMILES':'Export SMILES'}</Button>
   {withCoordinates>0&&<Button icon="Download" onClick={sdf}>{zh?`导出 SDF（${withCoordinates}）`:`Export SDF (${withCoordinates})`}</Button>}
  </div>
  <p className="mr-note">{result.source==='demo'
   ?(zh?'演示里的分子是示意用的例子，不是 RL-Diffusion 的采样结果；坐标为离线用 RDKit 生成，数值由本机 RDKit 算出。':'These molecules are illustrative examples, not RL-Diffusion samples. The coordinates were generated offline with RDKit and the values are computed locally with RDKit.')
   :(zh?'分子来自这次采样；MW / LogP / TPSA 等由本机 RDKit 从结构算出。':'The molecules come from this run. MW / LogP / TPSA are computed locally with RDKit.')}</p>
 </div>;
}
