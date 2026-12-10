// The project card: the few facts the agent would otherwise ask for at the start
// of every chat. Saved as soon as a field loses focus, so nothing needs a button.
import React,{useEffect,useState} from 'react';
import {Icon} from './App';
import {useLocale} from './i18n';
import {useDatasets} from './datasetStore.js';
import {MAX_METRICS,blankMetric,cleanMetrics,isEmptyProject,useProject} from './projectStore.js';
import './dataset.css';

const say=(zh,a,b)=>zh?a:b;

export function ProjectCard(){
 const {language}=useLocale();const zh=language==='zh';
 const [project,setProject]=useProject();
 const [draft,setDraft]=useState(project);
 const {list}=useDatasets();
 const [open,setOpen]=useState(()=>isEmptyProject(project));
 useEffect(()=>{setDraft(project);},[project.updatedAt]);

 const commit=next=>{const clean={...next,metrics:cleanMetrics(next.metrics)};setDraft(next);setProject(clean);};
 const field=(key,label,placeholder)=><label className="ds-field"><span>{label}</span>
  <input value={draft[key]||''} placeholder={placeholder} onChange={e=>setDraft({...draft,[key]:e.target.value})} onBlur={()=>commit(draft)}/></label>;
 const metrics=draft.metrics||[];
 const setMetric=(i,patch)=>setDraft({...draft,metrics:metrics.map((m,j)=>j===i?{...m,...patch}:m)});

 return <section className="ds-project">
  <header>
   <span className="ds-card-icon"><Icon name="Target" size={18}/></span>
   <div><strong>{draft.name?.trim()||say(zh,'还没有项目设置','No project set up yet')}</strong>
    <small>{isEmptyProject(project)
     ? say(zh,'填一次，之后每次聊天 agent 都知道你的靶点、目标和判断标准。','Fill this once and every chat knows your target, your goal and how you judge a result.')
     : [draft.target,draft.goal].filter(Boolean).join(' · ')||say(zh,'已保存','Saved')}</small></div>
   <button type="button" className="tool-chip-button" onClick={()=>setOpen(!open)}>
    <Icon name={open?'Minus':'Pencil'} size={14}/>{open?say(zh,'收起','Hide'):say(zh,'编辑','Edit')}</button>
  </header>

  {open&&<div className="ds-project-body">
   <div className="ds-grid">
    {field('name',say(zh,'项目名称','Project name'),say(zh,'例如：激酶抑制剂第三轮','e.g. Kinase round 3'))}
    {field('target',say(zh,'靶点','Target'),say(zh,'蛋白名称或 PDB 编号','Protein name or PDB id'))}
   </div>
   {field('goal',say(zh,'这一轮想做什么','What this round is for'),say(zh,'一句话，例如：在保住活性的前提下降低亲脂性','One line'))}

   <fieldset className="ds-values ds-metrics"><legend>{say(zh,'判断标准','How you judge a result')}</legend>
    {metrics.map((metric,i)=><div className="ds-metric-row" key={i}>
     <input value={metric.name} placeholder={say(zh,'指标名称','Metric')} onChange={e=>setMetric(i,{name:e.target.value})} onBlur={()=>commit(draft)}/>
     <select value={metric.direction} onChange={e=>{const next={...draft,metrics:metrics.map((m,j)=>j===i?{...m,direction:e.target.value}:m)};commit(next);}}>
      <option value="lower">{say(zh,'越低越好','lower is better')}</option>
      <option value="higher">{say(zh,'越高越好','higher is better')}</option>
     </select>
     <input value={metric.threshold} placeholder={say(zh,'阈值（可留空）','Limit (optional)')} onChange={e=>setMetric(i,{threshold:e.target.value})} onBlur={()=>commit(draft)}/>
     <button type="button" className="ds-close" aria-label={say(zh,'删除这一行','Remove')} onClick={()=>commit({...draft,metrics:metrics.filter((m,j)=>j!==i)})}><Icon name="X" size={15}/></button>
    </div>)}
    {metrics.length<MAX_METRICS&&<button type="button" className="tool-chip-button" onClick={()=>setDraft({...draft,metrics:[...metrics,blankMetric()]})}>
     <Icon name="Plus" size={14}/>{say(zh,'加一条','Add one')}</button>}
   </fieldset>

   <label className="ds-field"><span>{say(zh,'默认数据集','Main dataset')}</span>
    <select value={draft.defaultDatasetId||''} onChange={e=>commit({...draft,defaultDatasetId:e.target.value})}>
     <option value="">{say(zh,'（不指定）','(none)')}</option>
     {list.map(meta=><option key={meta.id} value={meta.id}>{meta.name}</option>)}
    </select></label>

   <label className="ds-field"><span>{say(zh,'其他要让 agent 记住的','Anything else the agent should remember')}</span>
    <textarea className="ds-textarea" rows={2} value={draft.notes||''} onChange={e=>setDraft({...draft,notes:e.target.value})} onBlur={()=>commit(draft)}/></label>

   <p className="ds-note">{say(zh,'这些只存在这台电脑上，每次聊天开头作为上下文给 agent。','Kept on this computer only, and given to the agent at the start of every chat.')}</p>
  </div>}
 </section>;
}
