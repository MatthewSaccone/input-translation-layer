import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ReactFlow,ReactFlowProvider,Background,Handle,Position,applyNodeChanges,applyEdgeChanges,useReactFlow} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {Button,Icon,IconButton,Badge,useApp} from './App';
import {useLocale} from './i18n';
import {flowAriaLabels} from './flowAriaLabels';
import {useAgents,newId,serialiseAgent} from './agentStore';
import {useFlows,blankFlow,flowFromTemplate,parseFlow,serialiseFlow,validateFlow,executionOrder,createNode,edgeFor,outputsOf,outputLabel,nodeTitle,
 NODE_TYPES,PALETTE_GROUPS,FLOW_TEMPLATES,STEP_KINDS,historyInit,historyPush,historyUndo,historyRedo} from './flowStore';
import {STEP_LABELS} from '../science/js/workflowEngine';
import {researchModels} from '../science/js/modelCatalog';
import {applications} from './applicationCatalog';
import {BuilderHeader,useRouteId,download,slug,since} from './AgentBuilder';
import {ResourceAvatar} from './Avatar';
import './builder.css';

export function FlowBuilder(){
 const id=useRouteId('workflow-builder');
 const store=useFlows();
 if(!id)return <FlowList store={store}/>;
 const flow=store.list.find(f=>f.id===id);
 return flow?<ReactFlowProvider><FlowEditor key={flow.id} flow={flow} store={store}/></ReactFlowProvider>:<Missing/>;
}

function Missing(){
 const {t}=useLocale(),{navigate}=useApp();
 return <div className="hub-page ab-page"><div className="tool-empty my-empty"><Icon name="Sitemap" size={34}/><h3>{t('This workflow is not in your list')}</h3><p>{t('Workflows are kept in this browser. It may have been removed, or created in another browser.')}</p><Button icon="ChevronLeft" onClick={()=>navigate('workflow-builder')}>{t('Back to workflows')}</Button></div></div>;
}

function NodeChain({flow}){
 const {t}=useLocale();
 const order=executionOrder(flow).map(id=>flow.nodes.find(n=>n.id===id)).slice(0,7);
 return <ol className="fb-chain" aria-label={t('Steps')}>{order.map(n=><li key={n.id} className={'tone-'+NODE_TYPES[n.type].tone} title={t(NODE_TYPES[n.type].label)}><Icon name={NODE_TYPES[n.type].icon} size={13}/></li>)}</ol>;
}

function FlowList({store}){
 const {t}=useLocale(),{navigate,notify}=useApp();
 const file=useRef(null);
 const open=f=>navigate('workflow-builder/'+f.id);
 const create=()=>open(store.add({...blankFlow(newId('flow')),name:t('New workflow')}));
 async function importFile(f){if(!f)return;try{open(store.add(parseFlow(await f.text(),newId('flow'))));}catch(e){notify(e.message);}}
 return <div className="hub-page ab-page">
  <BuilderHeader tab="flows" actions={<>
   <Button icon="FileImport" onClick={()=>file.current?.click()}>{t('Import')}</Button>
   <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>{importFile(e.target.files?.[0]);e.target.value='';}}/>
   <Button primary icon="Plus" onClick={create}>{t('Create')}</Button></>}/>
  <section className="ab-section">
   <h2>{t(store.list.length?'Your workflows':'Get started building a workflow')}</h2>
   <div className="ab-templates">
    <button type="button" className="ab-card ab-create" onClick={create}><span className="ab-tile green"><Icon name="Plus" size={20}/></span><b>{t('Create workflow')}</b><small>{t('Connect agents, tools and logic on a canvas')}</small></button>
    {store.list.map(f=><button type="button" key={f.id} className="ab-card" onClick={()=>open(f)}>
     <span className="ab-card-top"><ResourceAvatar kind="workflow" size={40}/><span className="ab-tool-icons"><small>{f.nodes.length} {t('nodes')}</small></span></span>
     <b>{f.name}</b><NodeChain flow={f}/><span className="ab-meta"><span>{t('Edited')} {since(t,f.updatedAt)}</span></span>
    </button>)}
   </div>
  </section>
  <section className="ab-section">
   <h2>{t('Templates')}</h2>
   <div className="ab-templates">{FLOW_TEMPLATES.map(tpl=>{const sample=flowFromTemplate(tpl,'x');return <button type="button" key={tpl.id} className="ab-card" onClick={()=>open(store.add({...flowFromTemplate(tpl,newId('flow')),name:t(tpl.name)}))}>
    <span className="ab-card-top"><ResourceAvatar kind="workflow" size={40}/></span>
    <b>{t(tpl.name)}</b><small>{t(tpl.description)}</small><NodeChain flow={sample}/></button>;})}</div>
  </section>
  <small className="tool-note">{t('Workflows are saved in this browser only. The builder checks and exports a workflow; it does not run agents or models.')}</small>
 </div>;
}

// ---- canvas ---------------------------------------------------------------

function useThemeMode(){
 const [mode,setMode]=useState(()=>document.documentElement.dataset.theme==='light'?'light':'dark');
 useEffect(()=>{const o=new MutationObserver(()=>setMode(document.documentElement.dataset.theme==='light'?'light':'dark'));o.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>o.disconnect();},[]);
 return mode;
}

const BuilderContext=React.createContext(null);

function FlowNode({id,type,data,selected}){
 const {t}=useLocale();const ctx=React.useContext(BuilderContext);
 const spec=NODE_TYPES[type];const node={id,type,data};
 const title=nodeTitle(node,ctx.agents);
 const outs=outputsOf(node);
 const order=ctx.preview?ctx.order.indexOf(id):-1;
 const problem=ctx.issueLevel[id];
 if(type==='note')return <div className={'fb-note'+(selected?' selected':'')}><Icon name="Note" size={14}/><p>{data.text||t('Double-click to write a note')}</p></div>;
 return <div className={`fb-node tone-${spec.tone}${selected?' selected':''}${outs.length>1?' multi':''}`}>
  {spec.in&&<Handle type="target" position={Position.Left} id="in"/>}
  <div className="fb-node-main"><span className="fb-node-icon"><Icon name={spec.icon} size={17}/></span>
   <span className="fb-node-text"><b>{title.raw?title.text:t(title.text)}</b>{type!=='start'&&<small>{t(spec.label)}</small>}</span>
   {order>=0&&<span className="fb-order">{order+1}</span>}
   {problem&&<span className={'fb-flag '+problem} title={t(problem==='error'?'Needs attention':'Check this node')}/>}
  </div>
  {outs.length===1&&<Handle type="source" position={Position.Right} id={outs[0]}/>}
  {outs.length>1&&<ul className="fb-outs">{outs.map(h=><li key={h}><span>{type==='classify'?outputLabel(node,h):t(outputLabel(node,h))}</span><Handle type="source" position={Position.Right} id={h}/></li>)}</ul>}
 </div>;
}
const nodeTypes=Object.fromEntries(Object.keys(NODE_TYPES).map(k=>[k,FlowNode]));
// Keep fitted graphs clear of the floating bar, palette and toolbar.
const NARROW=()=>window.matchMedia('(max-width:760px)').matches;
const fit=()=>({padding:NARROW()?{top:'130px',left:'24px',right:'24px',bottom:'110px'}:{top:'96px',left:'250px',right:'60px',bottom:'110px'},maxZoom:1.1});
const clean=list=>list.map(({selected,dragging,...rest})=>rest);

function FlowEditor({flow,store}){
 const {t}=useLocale(),{navigate,routeState}=useApp();
 const agentStore=useAgents();const agents=agentStore.list;
 const rf=useReactFlow();const wrap=useRef(null);
 const colorMode=useThemeMode();
 const [name,setName]=useState(flow.name);
 const [hist,setHist]=useState(()=>historyInit({nodes:flow.nodes.map(n=>n.type==='start'?{...n,deletable:false}:n),edges:flow.edges}));
 const [tool,setTool]=useState('pan'),[preview,setPreview]=useState(false);
 const [palette,setPalette]=useState(()=>!NARROW());
 const lastEdit=useRef(null);
 const {nodes,edges}=hist.present;
 const returnRoute=['workflow-builder','repository'].includes(routeState?.workflowReturn)?routeState.workflowReturn:'build';
 const backLabel={'build':'Back to Build','repository':'Back to Repository','workflow-builder':'Back to workflows'}[returnRoute];
 const save=()=>store.save({...flow,name,nodes:clean(nodes),edges:clean(edges)});

 useEffect(()=>{const h=setTimeout(save,300);return()=>clearTimeout(h);},[nodes,edges,name]);// eslint-disable-line react-hooks/exhaustive-deps

 const update=useCallback((fn,record)=>setHist(h=>{const next=fn(h.present);return next===h.present?h:record?historyPush(h,next):{...h,present:next};}),[]);
 const onNodesChange=useCallback(changes=>update(p=>({...p,nodes:applyNodeChanges(changes,p.nodes),edges:changes.some(c=>c.type==='remove')?p.edges.filter(e=>!changes.some(c=>c.type==='remove'&&(c.id===e.source||c.id===e.target))):p.edges}),changes.some(c=>c.type==='remove')),[update]);
 const onEdgesChange=useCallback(changes=>update(p=>({...p,edges:applyEdgeChanges(changes,p.edges)}),changes.some(c=>c.type==='remove')),[update]);
 const onConnect=useCallback(c=>update(p=>{
  if(c.source===c.target)return p;
  const e=edgeFor(c.source,c.target,c.sourceHandle||'out');
  return {...p,edges:[...p.edges.filter(x=>!(x.source===c.source&&(x.sourceHandle||'out')===e.sourceHandle)),e]};
 },true),[update]);
 const onDragStart=useCallback(()=>setHist(h=>historyPush(h,h.present)),[]);
 const undo=()=>setHist(historyUndo),redo=()=>setHist(historyRedo);

 function add(type,position){
  if(!position){const b=wrap.current.getBoundingClientRect();position=rf.screenToFlowPosition({x:b.left+b.width/2,y:b.top+b.height/2});position={x:position.x-90,y:position.y-30};}
  const busy=p=>nodes.some(n=>Math.abs(n.position.x-p.x)<200&&Math.abs(n.position.y-p.y)<90);
  for(let i=0;i<12&&busy(position);i++)position={...position,y:position.y+100};
  const node={...createNode(type,position),selected:true};
  update(p=>({...p,nodes:[...p.nodes.map(n=>n.selected?{...n,selected:false}:n),node]}),true);
 }
 function updateData(id,patch){
  const key=id+Object.keys(patch).join(),now=Date.now();
  const record=!lastEdit.current||lastEdit.current.key!==key||now-lastEdit.current.at>1000;lastEdit.current={key,at:now};
  update(p=>{
   const nodes=p.nodes.map(n=>n.id===id?{...n,data:{...n.data,...patch}}:n);
   const node=nodes.find(n=>n.id===id);const outs=outputsOf(node);
   return {nodes,edges:p.edges.filter(e=>e.source!==id||outs.includes(e.sourceHandle||'out'))};
  },record);
 }
 const removeNode=id=>update(p=>({nodes:p.nodes.filter(n=>n.id!==id),edges:p.edges.filter(e=>e.source!==id&&e.target!==id)}),true);
 const select=id=>{update(p=>({...p,nodes:p.nodes.map(n=>({...n,selected:n.id===id}))}),false);const n=nodes.find(x=>x.id===id);if(n)rf.setCenter(n.position.x+100,n.position.y+30,{zoom:rf.getZoom(),duration:300});};

 useEffect(()=>{
  const key=e=>{
   if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
   const mod=e.metaKey||e.ctrlKey;
   if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
   else if(mod&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
   else if(!mod&&e.key==='h')setTool('pan');else if(!mod&&e.key==='v')setTool('select');
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[]);

 const current={...flow,nodes,edges};
 const issues=useMemo(()=>validateFlow(current,agents),[nodes,edges,agents]);// eslint-disable-line react-hooks/exhaustive-deps
 const order=useMemo(()=>executionOrder(current),[nodes,edges]);// eslint-disable-line react-hooks/exhaustive-deps
 const issueLevel=useMemo(()=>{const m={};for(const i of issues)if(i.node&&m[i.node]!=='error')m[i.node]=i.level;return m;},[issues]);
 const ctx=useMemo(()=>({agents,preview,order,issueLevel}),[agents,preview,order,issueLevel]);
 const selected=nodes.filter(n=>n.selected);
 const errors=issues.filter(i=>i.level==='error').length;

 return <BuilderContext.Provider value={ctx}><div className="fb-editor">
  <header className="fb-bar">
   <div className="fb-bar-left"><IconButton name="ChevronLeft" label={backLabel} onClick={()=>{save();navigate(returnRoute);}}/>
    <input className="fb-title" value={name} onChange={e=>setName(e.target.value)} aria-label={t('Workflow name')} style={{width:`calc(${[...name].reduce((w,c)=>w+(/[\u3000-\u9fff\uff00-\uffef]/.test(c)?2:1.05),0)}ch + 20px)`}}/>
    <Badge tone={errors?'muted':'success'}>{t(errors?'Draft':'Ready')}</Badge></div>
   <div className="fb-mode" role="group" aria-label={t('Mode')}>
    <button type="button" aria-pressed={!preview} title={t('Edit')} onClick={()=>setPreview(false)}><Icon name="Pencil" size={17}/></button>
    <button type="button" aria-pressed={preview} title={t('Preview run order')} onClick={()=>setPreview(true)}><Icon name="PlayerPlay" size={17}/></button>
   </div>
   <div className="fb-bar-right">
    <button type="button" className="fb-check" onClick={()=>setPreview(true)}><Icon name={errors?'AlertTriangle':'CircleCheck'} size={16}/>{errors?`${errors} ${t(errors===1?'issue':'issues')}`:t('No issues')}</button>
    <IconButton name="Trash" label="Delete workflow" onClick={()=>{store.remove(flow.id);navigate(returnRoute);}}/>
    <Button primary icon="Code" onClick={()=>download(slug(name)+'.flow.json',serialiseFlow({...current,name},agents,serialiseAgent))}>{t('Export')}</Button>
   </div>
  </header>

  <div className="fb-canvas" ref={wrap} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='move';}} onDrop={e=>{e.preventDefault();const type=e.dataTransfer.getData('application/hu-node');if(NODE_TYPES[type])add(type,rf.screenToFlowPosition({x:e.clientX-90,y:e.clientY-28}));}}>
   <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeDragStart={onDragStart} onSelectionDragStart={onDragStart}
    onNodeDoubleClick={(_,n)=>select(n.id)} colorMode={colorMode} ariaLabelConfig={flowAriaLabels(t)} fitView fitViewOptions={fit()} minZoom={.25} maxZoom={2}
    nodesDraggable={!preview} nodesConnectable={!preview} panOnDrag={tool==='pan'?true:[1,2]} selectionOnDrag={tool==='select'} panOnScroll={tool==='select'} deleteKeyCode={preview?null:['Backspace','Delete']}
    defaultEdgeOptions={{type:'default'}} proOptions={{hideAttribution:true}} className={tool==='pan'?'tool-pan':'tool-select'}>
    <Background gap={22} size={1.2}/>
   </ReactFlow>
  </div>

  {!preview&&<>
   <button type="button" className={'fb-palette-toggle'+(palette?' open':'')} onClick={()=>setPalette(x=>!x)} aria-expanded={palette}><Icon name={palette?'X':'Plus'} size={16}/>{t(palette?'Close':'Add node')}</button>
   {palette&&<nav className="fb-palette" aria-label={t('Nodes')}>{PALETTE_GROUPS.map(g=><div key={g}><h3>{t(g)}</h3>{Object.entries(NODE_TYPES).filter(([,s])=>s.group===g).map(([type,s])=><button key={type} type="button" draggable onDragStart={e=>{e.dataTransfer.setData('application/hu-node',type);e.dataTransfer.effectAllowed='move';}} onClick={()=>add(type)} className={'tone-'+s.tone}><span className="fb-node-icon"><Icon name={s.icon} size={15}/></span>{t(s.label)}</button>)}</div>)}</nav>}
  </>}

  {preview?<RunPanel order={order} nodes={nodes} issues={issues} agents={agents} select={select} close={()=>setPreview(false)}/>
   :selected.length===1&&<Inspector node={selected[0]} agents={agents} updateData={updateData} removeNode={removeNode} navigate={navigate}/>}

  <div className="fb-tools" role="toolbar" aria-label={t('Canvas tools')}>
   <button type="button" aria-pressed={tool==='pan'} title={t('Pan (H)')} onClick={()=>setTool('pan')}><Icon name="HandStop" size={18}/></button>
   <button type="button" aria-pressed={tool==='select'} title={t('Select (V)')} onClick={()=>setTool('select')}><Icon name="Pointer" size={18}/></button>
   <span className="fb-tools-sep"/>
   <button type="button" title={t('Undo')} disabled={!hist.past.length} onClick={undo}><Icon name="ArrowBackUp" size={18}/></button>
   <button type="button" title={t('Redo')} disabled={!hist.future.length} onClick={redo}><Icon name="ArrowForwardUp" size={18}/></button>
   <span className="fb-tools-sep"/>
   <button type="button" title={t('Fit to screen')} onClick={()=>rf.fitView({...fit(),duration:300})}><Icon name="FocusCentered" size={18}/></button>
  </div>
 </div></BuilderContext.Provider>;
}

function Text({label,value,onChange,placeholder,area,hint}){
 const {t}=useLocale();
 return <label className="ab-field"><span>{t(label)}</span>{area?<textarea rows={area} value={value||''} placeholder={t(placeholder)} onChange={e=>onChange(e.target.value)}/>:<input value={value||''} placeholder={t(placeholder)} onChange={e=>onChange(e.target.value)}/>}{hint&&<small>{t(hint)}</small>}</label>;
}

function Inspector({node,agents,updateData,removeNode,navigate}){
 const {t}=useLocale();const d=node.data;const set=patch=>updateData(node.id,patch);
 const spec=NODE_TYPES[node.type];
 let body=null;
 switch(node.type){
  case 'start':body=<p className="ab-hint">{t('The workflow begins here with the user’s input. Connect it to the first node.')}</p>;break;
  case 'agent':body=<>
   <label className="ab-field"><span>{t('Agent')}</span><select value={d.agentId} onChange={e=>set({agentId:e.target.value})}><option value="">{t('Choose an agent')}</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
    <small>{agents.length?t('Agents come from Agent Builder.'):t('You have no agents yet.')} <button type="button" className="text-button accent" onClick={()=>navigate(d.agentId?'agent-builder/'+d.agentId:'agent-builder')}>{t(d.agentId?'Edit this agent':'Open Agent Builder')}</button></small></label>
   <Text label="Node label" value={d.label} onChange={v=>set({label:v})}/></>;break;
  case 'classify':body=<><Text label="Node label" value={d.label} onChange={v=>set({label:v})}/>
   <div className="ab-field"><span>{t('Categories')}</span>{d.categories.map((c,i)=><div key={i} className="fb-row"><input value={c} onChange={e=>set({categories:d.categories.map((x,j)=>j===i?e.target.value:x)})}/><IconButton name="X" label="Remove category" onClick={()=>set({categories:d.categories.filter((_,j)=>j!==i)})}/></div>)}
    <Button icon="Plus" onClick={()=>set({categories:[...d.categories,'Category '+(d.categories.length+1)]})}>{t('Add category')}</Button></div></>;break;
  case 'end':body=<Text label="Output" area={3} value={d.output} placeholder="What the workflow returns" onChange={v=>set({output:v})}/>;break;
  case 'note':body=<Text label="Note" area={5} value={d.text} onChange={v=>set({text:v})}/>;break;
  case 'model':body=<label className="ab-field"><span>{t('Research model')}</span><select value={d.ref} onChange={e=>set({ref:e.target.value})}><option value="">{t('Choose a model')}</option>{researchModels.map(m=><option key={m.id} value={m.id}>{m.name} · {t(m.task)}</option>)}</select><small>{t('Research models run on your own machine with the downloaded weights.')}</small></label>;break;
  case 'app':body=<label className="ab-field"><span>{t('Application')}</span><select value={d.ref} onChange={e=>set({ref:e.target.value})}><option value="">{t('Choose an application')}</option>{applications.map(a=><option key={a.id} value={a.id}>{t(a.name)}</option>)}</select><small>{t('Applications run in the browser with RDKit and 3Dmol.js.')}</small></label>;break;
  case 'step':body=<label className="ab-field"><span>{t('Step')}</span><select value={d.kind} onChange={e=>set({kind:e.target.value})}>{STEP_KINDS.map(k=><option key={k} value={k}>{t(STEP_LABELS[k])}</option>)}</select><small>{t('The same RDKit steps as the ready-made workflows.')}</small></label>;break;
  case 'mcp':body=<><Text label="Server URL" value={d.url} placeholder="https://example.org/mcp" onChange={v=>set({url:v})}/><Text label="Tool name" value={d.tool} placeholder="Optional" onChange={v=>set({tool:v})}/></>;break;
  case 'ifelse':body=<Text label="Condition" value={d.condition} placeholder="state.count > 0" hint="Written as an expression over the workflow state. True goes to the first branch." onChange={v=>set({condition:v})}/>;break;
  case 'while':body=<><Text label="Condition" value={d.condition} placeholder="state.round < 3" onChange={v=>set({condition:v})}/><label className="ab-field"><span>{t('Maximum rounds')}</span><input type="number" min={1} max={50} value={d.max} onChange={e=>set({max:Math.max(1,+e.target.value||1)})}/></label></>;break;
  case 'approval':body=<Text label="Message to the reviewer" area={3} value={d.message} onChange={v=>set({message:v})}/>;break;
  case 'transform':body=<Text label="Expression" area={3} value={d.expression} placeholder="{ smiles: input.smiles }" onChange={v=>set({expression:v})}/>;break;
  case 'setstate':body=<><Text label="Key" value={d.key} placeholder="count" onChange={v=>set({key:v})}/><Text label="Value" value={d.value} placeholder="output.length" onChange={v=>set({value:v})}/></>;break;
 }
 return <aside className="fb-inspector" aria-label={t('Node settings')}>
  <header><span className={'fb-node-icon tone-'+spec.tone}><Icon name={spec.icon} size={16}/></span><h2>{t(spec.label)}</h2>{node.type!=='start'&&<IconButton name="Trash" label="Delete node" onClick={()=>removeNode(node.id)}/>}</header>
  {body}
 </aside>;
}

function RunPanel({order,nodes,issues,agents,select,close}){
 const {t}=useLocale();
 const byId=Object.fromEntries(nodes.map(n=>[n.id,n]));
 return <aside className="fb-inspector fb-run" aria-label={t('Run order')}>
  <header><span className="fb-node-icon tone-green"><Icon name="PlayerPlay" size={16}/></span><h2>{t('Run order')}</h2><IconButton name="X" label="Back to editing" onClick={close}/></header>
  <ol className="fb-order-list">{order.map((id,i)=>{const n=byId[id],title=nodeTitle(n,agents);return <li key={id}><button type="button" onClick={()=>select(id)}><span>{i+1}</span><Icon name={NODE_TYPES[n.type].icon} size={15}/><b>{title.raw?title.text:t(title.text)}</b></button></li>;})}</ol>
  <h3>{t('Checks')}</h3>
  {issues.length?<ul className="ab-issues">{issues.map((x,i)=><li key={i} className={x.level}><Icon name={x.level==='error'?'AlertTriangle':'InfoCircle'} size={15}/><span>{x.node&&byId[x.node]&&<button type="button" className="text-button" onClick={()=>select(x.node)}>{(t2=>t2.raw?t2.text:t(t2.text))(nodeTitle(byId[x.node],agents))}: </button>}{t(x.message)}</span></li>)}</ul>
  :<p className="ab-ok"><Icon name="CircleCheck" size={16}/>{t('Every node is connected and configured.')}</p>}
  <p className="ab-hint"><Icon name="InfoCircle" size={15}/>{t('This preview shows the order a runtime would visit the nodes. Nothing is executed in the browser.')}</p>
 </aside>;
}
