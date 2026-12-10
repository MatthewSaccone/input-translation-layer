import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useLocale} from './i18n';
import {Button,Icon,IconButton,Badge,Field,Table} from './App';
import {loadRDKit} from './structureRuntime';
import {depict,computeProperties} from '../science/js/toolChemistry';
import {defaultDemo,validateDemo,simulateDemo,buildDemoRequest,demoParameterSchema,parameterGroups,taskIcons,MOSA_SYSTEM} from '../science/js/modelCatalog';
import {MOSA_GOALS,MOSA_FIELDS,MOSA_GOAL_KINDS,goalById,conditionSummary,mosaRequestJSONL} from '../science/js/mosaGoals';
import {localModelDownloads} from './downloads';
import {normalizeModelResult} from '../science/js/modelResults';
import {resultView} from './modelResultViews';
import './model-demo.css';

/* The Demo tab of a model page: numbered steps on the left, one result panel on
   the right that stays in view while the steps scroll. A model whose runner takes
   parameters (RL-Diffusion) gets its steps from the manifest schema, so the form
   can only ask for what the runner accepts. Example structures are drawn locally
   with RDKit and labelled as illustrations, never as this model's output. */

const download=(data,name,type)=>{const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const svgSource=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
const titleOf=(spec,key,language)=>spec?.title?.[language]||spec?.title?.en||key;
// Drawn on a white card, so dark bonds and the usual element colours, not the
// light-on-dark palette the shared default uses.
const DRAW_LIGHT={width:300,height:210,bondLineWidth:1.7,atomColourPalette:{0:[.16,.18,.22],6:[.16,.18,.22],7:[.13,.35,.78],8:[.80,.17,.17],9:[.05,.55,.40],15:[.85,.45,.05],16:[.72,.55,.08],17:[.05,.55,.40],35:[.55,.30,.15],53:[.45,.20,.60]}};
const PROPERTY_ROWS=[['mw','MW',0],['logp','LogP',2],['tpsa','TPSA',0],['heavy',{zh:'重原子',en:'Heavy'},0]];
const round=(value,digits)=>typeof value==='number'?value.toFixed(digits):'—';
const VALIDATION_ZH={'Enter a molecule before running the demo.':'运行前请先填一个分子。','Keep the demo input under 4,000 characters.':'演示输入请控制在 4000 字符以内。','Select at least one endpoint.':'至少选择一个终点。','Provide a numeric target for each around condition.':'每个「约等于」条件都需要一个数值目标。'};

/** Molecules of a demo result, whatever shape the model's example output has. */
function resultMolecules(output){
 if(Array.isArray(output?.molecules))return output.molecules;
 if(Array.isArray(output?.candidates))return output.candidates.filter(row=>typeof row.smiles==='string'&&row.smiles).map((row,index)=>({index:index+1,smiles:row.smiles,label:row.condition_id,plan:row.plan}));
 if(typeof output?.smiles==='string')return [{index:1,smiles:output.smiles,plan:output.plan}];
 return [];
}

/** Draws each structure once RDKit is ready and reads its real descriptors. */
function useDepictions(molecules){
 const [rdkit,setRDKit]=useState(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!molecules.length||rdkit)return;
  let active=true;setFailed(false);
  loadRDKit().then(runtime=>{if(active)setRDKit(runtime);}).catch(()=>{if(active)setFailed(true);});
  return()=>{active=false;};
 },[molecules.length,attempt,rdkit]);
 const rows=useMemo(()=>molecules.map(row=>{
  if(!rdkit)return {...row,svg:null,values:null};
  let svg=null,values=null;
  try{svg=depict(rdkit,row.smiles,DRAW_LIGHT);}catch{/* keep the SMILES even when it cannot be drawn */}
  try{const [record]=computeProperties(rdkit,[{input:row.smiles,name:String(row.index)}]);values=record?.ok?record.values:null;}catch{/* descriptors are optional */}
  return {...row,svg,values};
 }),[molecules,rdkit]);
 return {rows,failed,drawing:!rdkit&&!failed,retry:()=>{setFailed(false);setAttempt(value=>value+1);}};
}

function Step({index,title,hint,children,aside}){
 return <section className="mdemo-step">
  <header><span className="mdemo-num" aria-hidden="true">{index}</span><div className="mdemo-step-title"><h3>{title}</h3>{hint&&<p>{hint}</p>}</div>{aside}</header>
  <div className="mdemo-step-body">{children}</div>
 </section>;
}

/** Steps built from a manifest parameter schema: sampling settings, then optional targets. */
function ParameterSteps({schema,params,onChange,language,disabled}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const {settings,targets}=parameterGroups(schema);
 const row=([key,spec])=>{
  const bounds=[spec.minimum,spec.maximum].every(value=>value!==undefined)?`${spec.minimum}–${spec.maximum}`:'';
  return <label className="mdemo-param" key={key}>
   <span className="mdemo-param-label">{titleOf(spec,key,language)}{spec['x-unit']&&<i>{spec['x-unit']}</i>}</span>
   <input type="number" inputMode="decimal" step={spec.type==='integer'?1:'any'} min={spec.minimum} max={spec.maximum}
    value={params[key]??''} placeholder={spec.default===undefined?L('不限制','No target'):String(spec.default)}
    onChange={event=>onChange({[key]:event.target.value})}/>
   <small>{bounds}{spec['x-max-of']?L(` · 不超过${titleOf(schema.properties[spec['x-max-of']],spec['x-max-of'],language)}`,` · at most ${titleOf(schema.properties[spec['x-max-of']],spec['x-max-of'],language)}`):''}</small>
  </label>;
 };
 return <fieldset className="mdemo-fieldset" disabled={disabled}>
  <Step index={1} title={L('采样设置','Sampling')} hint={L('这些就是本机运行时传给采样器的参数。','These are the parameters the sampler itself takes when it runs on your machine.')}>
   <div className="mdemo-param-grid">{settings.map(row)}</div>
  </Step>
  <Step index={2} title={L('性质目标（可选）','Property targets (optional)')} hint={L('留空表示不加条件，按实验本身的分布采样。','Leave a field empty to add no condition and sample from the experiment’s own distribution.')}
   aside={Object.keys(params).some(key=>schema.properties[key]?.default===undefined&&String(params[key]??'')!=='')?<button type="button" className="mdemo-link" onClick={()=>onChange(Object.fromEntries(targets.map(([key])=>[key,''])))}>{L('全部清空','Clear all')}</button>:null}>
   <div className="mdemo-param-grid">{targets.map(row)}</div>
  </Step>
 </fieldset>;
}

/** MOSA's own steps: a goal, a starting molecule when the goal needs one, its conditions, the count. */
function MosaSteps({form,update,language,disabled,showTable,setShowTable}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const goal=goalById(form.goal);
 const condition=(index,patch)=>update({goal:'custom',conditions:form.conditions.map((row,i)=>i===index?{...row,...patch}:row)});
 const kindLabel=kind=>({around:L('约等于','around'),increase:L('提高','increase'),decrease:L('降低','decrease'),preserve:L('保持','preserve')})[kind]||kind;
 return <fieldset className="mdemo-fieldset" disabled={disabled}>
  <Step index={1} title={L('生成目标','Generation goal')} hint={L('选一个目标，下面的条件会自动填好。','Pick a goal and the conditions below fill in.')}>
   <div className="mdemo-goals" role="group" aria-label={L('生成目标','Generation goal')}>{MOSA_GOALS.map(item=>
    <button key={item.id} type="button" className={'mdemo-goal'+(form.goal===item.id?' active':'')} aria-pressed={form.goal===item.id}
     onClick={()=>update({goal:item.id,mosaMode:item.needsSource?'edit':'de_novo',conditions:item.id==='custom'?form.conditions:item.conditions.map(row=>({...row})),input:item.needsSource?form.input:''})}>
     <b>{item.title[language]||item.title.en}</b>
     <small>{item.detail[language]||item.detail.en}</small>
     {item.needsSource&&<em>{L('需要起始分子','Needs a starting molecule')}</em>}
    </button>)}</div>
  </Step>
  <Step index={2} title={L('起始分子','Starting molecule')} hint={goal.needsSource?L('模型在这个分子上做编辑。','The model edits this molecule.'):L('这个目标从零开始构建。','This goal builds from nothing.')}>
   {goal.needsSource
    ?<><textarea className="mdemo-smiles" rows={3} aria-label={L('起始分子 SMILES','Starting molecule SMILES')} spellCheck={false} value={form.input} onChange={event=>update({input:event.target.value})} placeholder="SMILES"/>
      <div className="mdemo-examples"><span>{L('示例','Examples')}</span><button type="button" onClick={()=>update({input:'O=C(O)c1ccccc1'})}>O=C(O)c1ccccc1</button><button type="button" onClick={()=>update({input:'CC(=O)Oc1ccccc1C(=O)O'})}>CC(=O)Oc1ccccc1C(=O)O</button>{!!form.input&&<button type="button" onClick={()=>update({input:''})}>{L('清空','Clear')}</button>}</div></>
    :<p className="mdemo-source-empty"><code>&lt;EMPTY&gt;</code><span>{L('不需要起始分子，请求里的 source 就是这个值。','No starting molecule: this is what the request sends as its source.')}</span></p>}
  </Step>
  <Step index={3} title={L('性质条件','Property conditions')} hint={L('每个字段最多一次，最多 7 个。','Each field once, up to seven.')}
   aside={<button type="button" className="mdemo-link" aria-expanded={showTable} onClick={()=>setShowTable(!showTable)}>{showTable?L('收起','Hide'):L('调整','Adjust')}</button>}>
   <div className="mdemo-chips">{form.conditions.length?form.conditions.map((row,index)=><span key={index}>{conditionSummary(row,language)}</span>):<small>{L('还没有条件','No conditions yet')}</small>}</div>
   {showTable&&<div className="mdemo-table">{form.conditions.map((row,index)=><div className="mdemo-table-row" key={index}>
    <select aria-label={L('字段','Field')+' '+(index+1)} value={row.property} onChange={event=>condition(index,{property:event.target.value})}>{MOSA_FIELDS.map(field=><option key={field}>{field}</option>)}</select>
    <select aria-label={L('目标','Goal')+' '+(index+1)} value={row.goal} onChange={event=>condition(index,{goal:event.target.value})}>{MOSA_GOAL_KINDS.map(kind=><option value={kind} key={kind}>{kindLabel(kind)}</option>)}</select>
    <input type="number" step="any" aria-label={L('目标值','Target')+' '+(index+1)} disabled={row.goal!=='around'} placeholder={row.goal==='around'?L('目标值','Target'):L('相对起始分子','Relative')} value={row.goal==='around'?row.target:''} onChange={event=>condition(index,{target:event.target.value})}/>
    <IconButton name="X" label={L('删除条件','Remove condition')+' '+(index+1)} onClick={()=>update({goal:'custom',conditions:form.conditions.filter((unused,i)=>i!==index)})}/>
   </div>)}
   <button type="button" className="mdemo-link" disabled={form.conditions.length>=7} onClick={()=>{const used=new Set(form.conditions.map(row=>row.property));const field=MOSA_FIELDS.find(name=>!used.has(name));if(field)update({goal:'custom',conditions:[...form.conditions,{property:field,goal:goal.needsSource?'increase':'around',target:''}]});}}>+ {L('添加条件','Add condition')}</button></div>}
  </Step>
  <Step index={4} title={L('候选数量','Candidates')} hint={L('一个候选对应请求文件里的一行。','One candidate is one row of the request file.')}>
   <div className="mdemo-segments" role="group" aria-label={L('候选数量','Candidates')}>{['1','2','4','8','16'].map(value=>
    <button key={value} type="button" aria-pressed={form.mosaCount===value} className={form.mosaCount===value?'active':''} onClick={()=>update({mosaCount:value})}>{value}</button>)}</div>
  </Step>
 </fieldset>;
}

/** The steps of the other catalog models, whose demo only shows the request shape. */
function GenericSteps({model,form,update,language,disabled}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const screening=model.task==='Virtual screening';
 return <fieldset className="mdemo-fieldset" disabled={disabled}>
  <Step index={1} title={screening?L('化合物输入','Compound input'):L('分子输入','Molecule input')} hint={screening?L('每行一个 SMILES。','One SMILES per line.'):L('一个 SMILES。','One SMILES.')}>
   <textarea className="mdemo-smiles" rows={screening?5:3} aria-label={L('分子输入','Molecule input')} spellCheck={false} value={form.input} onChange={event=>update({input:event.target.value})} placeholder="SMILES"/>
   <div className="mdemo-examples"><span>{L('示例','Examples')}</span><button type="button" onClick={()=>update(defaultDemo(model))}>{L('载入示例','Load example')}</button><button type="button" onClick={()=>update({input:'CCO'})}>CCO</button></div>
  </Step>
  <Step index={2} title={L('接口参数','Interface parameters')} hint={L('按这个模型发布代码读取的输入字段。','The input fields the published code reads.')}>
   {model.task==='Representations'&&<Field label={L('输入形式','Input modality')} options={['SMILES','2D graph','3D conformer']} value={form.view} onChange={event=>update({view:event.target.value})}/>}
   {screening&&<Field label={L('靶点结构','Target structure')} value={form.target} onChange={event=>update({target:event.target.value})}/>}
   {model.task==='Property prediction'&&<div className="mdemo-checks">{['Activity','Solubility','Permeability'].map(item=><label key={item}><input type="checkbox" checked={form.endpoints.includes(item)} onChange={()=>update({endpoints:form.endpoints.includes(item)?form.endpoints.filter(value=>value!==item):[...form.endpoints,item]})}/>{item}</label>)}</div>}
   {model.task==='Molecule design'&&<Field label={L('候选数量','Candidates')} options={['8','16','24']} value={form.count} onChange={event=>update({count:event.target.value})}/>}
  </Step>
 </fieldset>;
}

/** The recap above the structures: what the run was actually asked for. */
function RequestRecap({model,schema,result,language}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const output=result.output;
 if(schema){
  const values=result.request.parameters||{};
  const {settings,targets}=parameterGroups(schema);
  const chips=[...settings,...targets].filter(([key])=>values[key]!==undefined).map(([key,spec])=>`${titleOf(spec,key,language)} ${values[key]}${spec['x-unit']?' '+spec['x-unit']:''}`);
  return <div className="mdemo-recap">{chips.map(text=><span key={text}>{text}</span>)}{!Object.keys(output.targets||{}).length&&<span className="muted">{L('无性质条件','No property target')}</span>}</div>;
 }
 if(model.local)return <div className="mdemo-recap">
  <span>{output.source==='<EMPTY>'?L('从零构建','Built from nothing'):L('编辑给定分子','Edits your molecule')}</span>
  {(output.conditions||[]).map((row,index)=><span key={index}>{row.property} {typeof row.goal==='object'?`≈ ${row.goal.around}`:({increase:L('提高','higher'),decrease:L('降低','lower'),preserve:L('保持','unchanged')})[row.goal]||row.goal}</span>)}
 </div>;
 return null;
}

/** Example outputs that are not structures (the other catalog models). */
function PlainOutput({result,language}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const output=result.output;
 if(output.embedding)return <><h4>{L('向量预览 · 8 个示意维度','Embedding preview · 8 illustrative dimensions')}</h4><div className="mdemo-vector">{output.embedding.map((value,index)=><div key={index}><small>d{index+1}</small><strong>{value}</strong></div>)}</div></>;
 if(output.candidates)return <Table heads={[L('化合物','Compound'),L('示例分值','Example score')]}>{output.candidates.map(row=><tr key={row.id}><td>{row.id}</td><td>{row.score}</td></tr>)}</Table>;
 if(output.profiles)return <Table heads={[L('终点','Endpoint'),L('示例分值','Example score')]}>{output.profiles.map(row=><tr key={row.endpoint}><td>{row.endpoint}</td><td>{row.normalized_score}</td></tr>)}</Table>;
 return <pre className="mdemo-json">{JSON.stringify(output,null,2)}</pre>;
}

/** The structure cards: the 2D depiction and the descriptors RDKit reads from it. */
function StructureGrid({molecules,language}){
 const L=(cn,en)=>language==='zh'?cn:en;
 const {rows,failed,drawing,retry}=useDepictions(molecules);
 return <><div className="mdemo-grid">{rows.map((row,index)=>
  <figure className="mdemo-card" key={index+'-'+row.smiles}>
   <div className="mdemo-art">{row.svg?<img src={svgSource(row.svg)} alt={L(`示例结构 ${row.index||index+1} 的二维结构图`,`2D structure of example ${row.index||index+1}`)}/>
    :<span role="status">{failed?L('结构图加载失败','Structure preview could not load'):drawing?L('正在绘制…','Drawing…'):L('无法绘制','Cannot be drawn')}</span>}</div>
   <figcaption>
    <div className="mdemo-card-head"><strong>{row.label||L(`示例 ${row.index||index+1}`,`Example ${row.index||index+1}`)}</strong>{row.plan&&<span className="mdemo-plan">{row.plan}</span>}</div>
    <code>{row.smiles}</code>
    {row.values&&<dl className="mdemo-props">{PROPERTY_ROWS.map(([key,label,digits])=><div key={key}><dt>{typeof label==='string'?label:label[language]||label.en}</dt><dd>{round(row.values[key],digits)}</dd></div>)}</dl>}
   </figcaption>
  </figure>)}</div>
  {failed&&<button type="button" className="mdemo-link" onClick={retry}>{L('重新加载结构图','Retry structure preview')}</button>}
  <p className="mdemo-fine">{L('结构图与 MW / LogP / TPSA / 重原子数由本机 RDKit 从示例结构算出。这些只是示意结构，不是模型输出，也没有按你的条件优化。','The depiction and the MW / LogP / TPSA / heavy-atom values are computed locally with RDKit from the example structure. These are illustrations, not this model’s output, and they are not optimized for your conditions.')}</p></>;
}

export function ModelDemo({model}){
 const {language}=useLocale();const L=(cn,en)=>language==='zh'?cn:en;
 const schema=demoParameterSchema(model);
 const [form,setForm]=useState(()=>{const blank=defaultDemo(model);try{const saved=JSON.parse(localStorage.getItem('hu-demo-'+model.id)||'{}');return {...blank,...saved,params:{...blank.params,...saved.params},result:saved.result?.execution==='ui-simulation'?saved.result:null};}catch{return blank;}});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[showTable,setShowTable]=useState(false),[showJSON,setShowJSON]=useState(false);
 const timer=useRef(null);
 const update=patch=>{setForm(current=>({...current,...patch,result:null}));setError('');};
 const setParams=patch=>{setForm(current=>({...current,params:{...current.params,...patch},result:null}));setError('');};
 useEffect(()=>{try{localStorage.setItem('hu-demo-'+model.id,JSON.stringify(form));}catch{/* a full or private store only loses the draft */}},[form,model.id]);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 function problem(){
  if(!schema){const found=validateDemo(model,form);return found?L(VALIDATION_ZH[found]||found,found):'';}
  for(const [key,spec] of Object.entries(schema.properties)){
   const raw=String(form.params[key]??'').trim();if(!raw)continue;
   const value=Number(raw),name=titleOf(spec,key,language);
   if(!Number.isFinite(value)||(spec.type==='integer'&&!Number.isInteger(value)))return L(`${name} 需要填一个${spec.type==='integer'?'整数':'数字'}`,`${name} must be ${spec.type==='integer'?'a whole number':'a number'}.`);
   if((spec.minimum!==undefined&&value<spec.minimum)||(spec.maximum!==undefined&&value>spec.maximum))return L(`${name} 需在 ${spec.minimum} 到 ${spec.maximum} 之间`,`${name} must be between ${spec.minimum} and ${spec.maximum}.`);
  }
  return '';
 }
 function run(){
  const found=problem();if(found){setError(found);return;}
  setBusy(true);setError('');setShowJSON(false);
  timer.current=setTimeout(()=>{setForm(current=>({...current,result:simulateDemo(model,current)}));setBusy(false);},700);
 }
 const request=buildDemoRequest(model,form);
 const molecules=form.result?resultMolecules(form.result.output):[];
 const view=resultView(model.id);
 const normalized=view&&form.result?normalizeModelResult(model.id,form.result,{source:'demo'}):null;
 const state=busy?'running':form.result?'ready':'empty';
 return <div className="mdemo">
  <p className="mdemo-notice"><Icon name="InfoCircle" size={16}/><span className="mdemo-notice-text">{L('这是界面演示：表单就是真实的运行参数，结果里的结构是示意用的例子，不是本模型的推理结果。','This is an interface demo. The form carries the real run parameters; the structures in the result are illustrative examples, not this model’s inference output.')}</span><Badge tone="muted">{L('界面演示','UI demo')}</Badge></p>
  <div className="mdemo-cols">
   <div className="mdemo-steps">
    {schema?<ParameterSteps schema={schema} params={form.params} onChange={setParams} language={language} disabled={busy}/>
     :model.local?<MosaSteps form={form} update={update} language={language} disabled={busy} showTable={showTable} setShowTable={setShowTable}/>
     :<GenericSteps model={model} form={form} update={update} language={language} disabled={busy}/>}
    <div className="mdemo-foot">
     <Button disabled={busy} onClick={()=>{setForm(defaultDemo(model));setShowTable(false);setError('');}}>{L('重置','Reset')}</Button>
     {model.local&&<Button icon="Download" onClick={()=>download(mosaRequestJSONL(form,MOSA_SYSTEM),model.id+'-requests.jsonl','application/x-ndjson')}>{L('导出请求文件','Export request file')}</Button>}
     <Button icon="Download" onClick={()=>download(JSON.stringify(request,null,2),model.id+'-request.json','application/json')}>{L('导出请求 JSON','Export request JSON')}</Button>
    </div>
    <p className="mdemo-fine">{localModelDownloads?L('要真的跑这个模型，用页面顶部的「获取」下载到这台 Mac，然后点「在本机运行」。','To actually run the model, use Get at the top of this page to download it to this Mac, then run it here.'):L('网页版不运行模型。在 HU LAB 桌面端或你自己的 Alliance 账号上运行。','The website does not run models. Run it in the HU LAB desktop app or on your own Alliance account.')}</p>
   </div>
   <aside className="mdemo-panel" aria-live="polite">
    <header className="mdemo-panel-head">
     <div><h3>{L('结果','Result')}</h3><small>{state==='running'?L('正在生成…','Generating…'):state==='ready'?L('示例已就绪','Example ready'):L('等待运行','Waiting to run')}</small></div>
     <Button primary icon="PlayerPlay" disabled={busy} onClick={run}>{busy?L('生成中…','Generating…'):L('运行演示','Run demo')}</Button>
    </header>
    {error&&<p role="alert" className="mdemo-error">{error}</p>}
    <div className="mdemo-panel-body">
     {state==='empty'&&<div className="mdemo-blank"><Icon name={taskIcons[model.task]||'Flask'} size={26}/><strong>{L('结果会出现在这里','Your result appears here')}</strong><span>{schema?L('调整左边的采样设置，然后点「运行演示」。','Set the sampling parameters on the left, then run the demo.'):L('填好左边的步骤，然后点「运行演示」。','Fill in the steps on the left, then run the demo.')}</span></div>}
     {state==='running'&&<div className="mdemo-loading"><div className="mdemo-bar"><i/></div><div className="mdemo-grid">{[0,1,2,3].map(index=><div className="mdemo-skeleton" key={index}/>)}</div></div>}
     {state==='ready'&&<>
      {normalized?<view.Panel result={normalized}/>:<><RequestRecap model={model} schema={schema} result={form.result} language={language}/>
      {molecules.length?<StructureGrid molecules={molecules} language={language}/>:<PlainOutput result={form.result} language={language}/>}</>}
      {form.result.output.requested>form.result.output.shown&&<p className="mdemo-fine">{L(`请求 ${form.result.output.requested} 个分子，这里显示前 ${form.result.output.shown} 个。`,`${form.result.output.requested} molecules requested; the first ${form.result.output.shown} are shown.`)}</p>}
      <div className="mdemo-panel-foot">
       <button type="button" className="mdemo-link" aria-expanded={showJSON} onClick={()=>setShowJSON(!showJSON)}>{showJSON?L('收起 JSON','Hide JSON'):L('查看请求与结果 JSON','Show request and result JSON')}</button>
       <button type="button" className="mdemo-link" onClick={()=>download(JSON.stringify(form.result,null,2),model.id+'-demo.json','application/json')}>{L('导出结果 JSON','Export result JSON')}</button>
      </div>
      {showJSON&&<pre className="mdemo-json">{JSON.stringify(form.result,null,2)}</pre>}
     </>}
    </div>
   </aside>
  </div>
 </div>;
}
export default ModelDemo;
