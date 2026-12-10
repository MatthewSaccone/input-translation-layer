// Agent Chat tool calls — 2026-11-05. Consecutive tool calls in one reply are
// shown as one compact list of steps (as in Syntara's chat), with result
// previews (structures, a compact properties table, similarity) inline and
// the raw input/output one click away. Research-model and application
// suggestions are light cards with one action.
import React,{memo,useEffect,useMemo,useState} from 'react';
import {Button,Icon,useApp} from './App';
import {useLocale} from './i18n';
import {loadRDKit} from './structureRuntime';
import {depict} from '../science/js/toolChemistry';
import {ChatMolecules} from './ChatMolecules';
import {DecisionCard} from './ChatDecision';
import {JobCard} from './ChatJob';
import {normalizeModelResult} from '../science/js/modelResults';
import {resultView} from './modelResultViews';
import './chat-steps.css';

export const TOOL_LABELS={ask_user:'Question',run_mosa:'MOSA',run_rl_diffusion:'RL-Diffusion',run_graphban:'GraphBAN',get_model_job:'Cluster job',validate_molecule:'RDKit validation',calculate_properties:'Molecular properties',compare_similarity:'Tanimoto similarity',substructure_search:'Substructure search',deduplicate_molecules:'Molecule deduplication',convert_structure:'Structure format converter',propose_model_run:'Research model',open_application:'Open application'};
export const TOOL_ICONS={ask_user:'HelpCircle',run_mosa:'Cube',run_rl_diffusion:'Cube',run_graphban:'ChartBar',get_model_job:'Server',validate_molecule:'ShieldLock',calculate_properties:'ChartBar',compare_similarity:'LayersIntersect',substructure_search:'Search',deduplicate_molecules:'DatabaseOff',convert_structure:'FileCode',propose_model_run:'Cube',open_application:'ExternalLink'};

const svgSource=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
function useStructures(smiles){
 const key=smiles.join('\n');
 const [rdkit,setRDKit]=useState(null);
 useEffect(()=>{if(!smiles.length)return;let active=true;loadRDKit().then(r=>{if(active)setRDKit(r);}).catch(()=>{});return()=>{active=false;};},[key]);// eslint-disable-line react-hooks/exhaustive-deps
 return useMemo(()=>smiles.map(s=>{if(!rdkit||!s)return null;try{return depict(rdkit,s);}catch{return null;}}),[rdkit,key]);// eslint-disable-line react-hooks/exhaustive-deps
}
const Structure=memo(function Structure({svg,alt,className=''}){
 return <span className={'ac-structure '+className}>{svg?<img src={svgSource(svg)} alt={alt}/>:<Icon name="Atom" size={18}/>}</span>;
});

const fmt=(v,d)=>typeof v==='number'?(Number.isInteger(v)?String(v):v.toFixed(d)):'—';
const PROP_COLUMNS=[['mw','MW',1],['logp','cLogP',2],['tpsa','TPSA',1],['hbd','HBD',0],['hba','HBA',0]];
function PropertiesPreview({rows}){
 const {t}=useLocale();
 const shown=rows.slice(0,8);
 const svgs=useStructures(shown.map(r=>r.ok?r.smiles:''));
 return <div className="ac-props"><table><thead><tr><th>{t('Molecule')}</th>{PROP_COLUMNS.map(([k,l])=><th key={k} className="number">{l}</th>)}<th className="number">Ro5</th></tr></thead>
  <tbody>{shown.map((r,i)=><tr key={i}><td><span className="ac-props-name"><Structure svg={svgs[i]} alt={r.name}/><span><b>{r.name}</b>{!r.ok&&<small>{t('Could not parse')}</small>}</span></span></td>
   {PROP_COLUMNS.map(([k,,d])=><td key={k} className="number">{r.ok?fmt(r.values?.[k],d):'—'}</td>)}
   <td className="number">{r.ok?<span className={'ac-tag '+(r.ro5_violations>1?'hi':r.ro5_violations===1?'mid':'lo')}>{r.ro5_violations}</span>:'—'}</td></tr>)}</tbody></table>
  {rows.length>shown.length&&<small className="ac-props-more">+{rows.length-shown.length} {t('more')}</small>}</div>;
}
function SimilarityPreview({input,data}){
 const svgs=useStructures([input?.smiles_a||'',input?.smiles_b||'']);
 const score=Number(data.score);
 return <div className="ac-sim"><Structure svg={svgs[0]} alt="A" className="large"/><div className="ac-sim-score"><strong>{score.toFixed(3)}</strong><span>Tanimoto</span><meter min="0" max="1" value={score}/></div><Structure svg={svgs[1]} alt="B" className="large"/></div>;
}
function ValidationPreview({input}){
 const svgs=useStructures([input?.smiles||'']);
 return <div className="ac-valid"><Structure svg={svgs[0]} alt={input?.smiles||''} className="large"/><code>{input?.smiles}</code></div>;
}

function preview(block,view,result,onOpenResult,onJobEvent){
 if(view?.status!=='done')return null;
 // A model run sent to Compute Canada: follow the job here.
 if(view?.kind==='job')return <JobCard view={view} onOpenResult={onOpenResult} onJobEvent={onJobEvent}/>;
 // Any model run or job lookup that returned molecules (run_<model>, get_model_job).
 if((/^run_/.test(block.name)||block.name==='get_model_job')&&Array.isArray(view?.data?.candidates)){
  // A model with its own result view shows a card here and opens the full view beside the chat.
  const modelId=view.appId||view.model||view.data?.model;
  const views=resultView(modelId);
  if(views&&onOpenResult){
   const normalized=normalizeModelResult(modelId,view.data,{source:view.data?.job?'cluster':'local',runId:view.data?.job||''});
   if(normalized)return <views.Summary result={normalized} onOpen={()=>onOpenResult({model:modelId,result:normalized,callId:block.id,mosaHandoff:view.mosaHandoff})}/>;
  }
  return <ChatMolecules data={view.data} content={result?.content}/>;
 }
 if(view?.view==='properties'&&Array.isArray(view.data))return <PropertiesPreview rows={view.data}/>;
 if(view?.view==='similarity'&&view.data?.ok)return <SimilarityPreview input={block.input} data={view.data}/>;
 if(block.name==='validate_molecule')return <ValidationPreview input={block.input}/>;
 return null;
}
function pretty(content){const s=typeof content==='string'?content:JSON.stringify(content);try{return JSON.stringify(JSON.parse(s),null,2);}catch{return s;}}

// Tool summaries are written in English by the runtime and saved with the chat.
function localSummary(text,t,zh){
 if(!zh||!text)return t(text);
 let m;
 if((m=text.match(/^(\d+) \/ (\d+) molecules calculated$/)))return `已计算 ${m[1]} / ${m[2]} 个分子`;
 if((m=text.match(/^(\d+) \/ (\d+) molecules match$/)))return `${m[1]} / ${m[2]} 个分子匹配`;
 if((m=text.match(/^(\d+) unique of (\d+)$/)))return `${m[2]} 条记录中 ${m[1]} 个不重复`;
 if((m=text.match(/^Failed: (.*)$/)))return '失败：'+t(m[1]);
 if(text==='Not run')return '未运行';
 if((m=text.match(/^Compute Canada · job (.*)$/)))return `已提交到 Compute Canada · 作业 ${m[1]}`;
 return t(text);
}
function StepRow({block,view,result,desktop,onOpenResult,onJobEvent}){
 const {t,language}=useLocale();
 const [open,setOpen]=useState(false);
 const status=view?.status||(result?(result.is_error?'error':'done'):'running');
 const body=preview(block,view,result,onOpenResult,onJobEvent);
 return <li className={'ac-step '+status} id={desktop?'ac-tool-'+block.id:undefined} tabIndex={desktop?-1:undefined}>
  <button type="button" className="ac-step-head" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>
   <span className="ac-step-state" aria-hidden="true">{status==='running'?<i className="ac-spin"/>:<Icon name={status==='error'?'AlertTriangle':'Check'} size={12}/>}</span>
   <Icon name={TOOL_ICONS[block.name]||'Tool'} size={15}/>
   <b>{t(TOOL_LABELS[block.name]||block.name)}</b>
   <span className="ac-step-summary">{status==='running'?t('Running…'):localSummary(view?.summary||(status==='error'?'Failed':'Done'),t,language==='zh')}</span>
   <span className="ac-step-more">{t(open?'Hide details':'Details')}<Icon name={open?'ChevronDown':'ChevronRight'} size={12}/></span>
  </button>
  {body&&<div className="ac-step-preview">{body}</div>}
  {open&&<div className="ac-step-raw"><span>{t('Input')}</span><pre>{JSON.stringify(block.input,null,2)}</pre>{result&&<><span>{t('Result')}</span><pre>{pretty(result.content)}</pre></>}</div>}
 </li>;
}

function Suggestion({view}){
 const {t}=useLocale(),{navigate}=useApp();
 if(view.kind==='model')return <div className="ac-suggest">
  <span className="ac-suggest-icon"><Icon name="Cube" size={17}/></span>
  <div><b>{t('Suggested next step')}: {view.name}</b>{view.inputs&&<code>{view.inputs}</code>}{view.reason&&<small>{view.reason}</small>}<small className="muted">{t('Runs in the HU LAB desktop app or with the hulab CLI.')}</small></div>
  <Button icon="ArrowRight" onClick={()=>navigate('model/'+view.modelId)}>{t('Open model page')}</Button>
 </div>;
 return <div className="ac-suggest">
  <span className="ac-suggest-icon"><Icon name="ExternalLink" size={17}/></span>
  <div><b>{t(view.name)}</b>{view.what&&<small>{view.what}</small>}</div>
  <Button icon="ArrowRight" onClick={()=>navigate('tool/'+view.appId)}>{t('Open application')}</Button>
 </div>;
}

/** One group of consecutive tool calls. `calls` are tool_use blocks. */
const isCard=(b,view)=>['model','open','decision','location'].includes(view?.kind)||(b.name==='ask_user'&&view?.status!=='error');
export function ToolSteps({calls,tools,results,desktop,pendingId,onAnswer,onOpenResult,onJobEvent}){
 const {t,language}=useLocale();
 const steps=calls.filter(b=>!isCard(b,tools[b.id]));
 const suggestions=calls.filter(b=>isCard(b,tools[b.id]));
 const running=steps.some(b=>(tools[b.id]?.status||(results[b.id]?'done':'running'))==='running');
 const failed=steps.filter(b=>(tools[b.id]?.status||(results[b.id]?.is_error?'error':''))==='error').length;
 return <div className="ac-steps-group">
  {steps.length>0&&<section className="ac-steps" aria-label={t('Tool steps')}>
   <header>{running?t('Working…'):language==='zh'?`已执行 ${steps.length} 步${failed?`，${failed} 步失败`:''}`:`${steps.length} ${steps.length===1?'step':'steps'} run${failed?`, ${failed} failed`:''}`}</header>
   <ol>{steps.map(b=><StepRow key={b.id} block={b} view={tools[b.id]} result={results[b.id]} desktop={desktop} onOpenResult={onOpenResult} onJobEvent={onJobEvent}/>)}</ol>
  </section>}
  {suggestions.map(b=><div key={b.id} id={desktop?'ac-tool-'+b.id:undefined} tabIndex={desktop?-1:undefined}>{['model','open'].includes(tools[b.id]?.kind)?<Suggestion view={tools[b.id]}/>:<DecisionCard call={b} view={tools[b.id]} active={pendingId===b.id} onAnswer={onAnswer}/>}</div>)}
 </div>;
}

/** Split assistant content into text blocks and runs of tool calls. */
export function assistantParts(content){
 const parts=[];
 for(const b of content||[]){
  if(b.type==='tool_use'){const last=parts[parts.length-1];if(last?.type==='tools')last.calls.push(b);else parts.push({type:'tools',calls:[b]});}
  else parts.push(b);
 }
 return parts;
}
