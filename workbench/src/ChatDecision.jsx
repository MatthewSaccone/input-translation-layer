// Agent Chat decision cards — 2026-11-26. The turn pauses on a card and goes on
// with the person's answer:
// - ask_user: a question with two to four options from the model.
// - Run location: a model run that can go to this Mac or online (Compute
//   Canada) asks where first. A place that needs a sign-in shows a login
//   button; when the model can only run online, the card leads with that.
import React,{useEffect,useState} from 'react';
import {Button,Icon} from './App';
import {useLocale} from './i18n';
import {useRepositoryAuth} from './Repository';

import {chatModelBridge as bridge} from './desktopPreview';

function Answered({view,call,zh}){
 const question=call.name==='ask_user'?call.input?.question:(zh?`在哪里运行 ${view.model||'模型'}？`:`Where to run ${view.model||'the model'}?`);
 const dismissed=view.status==='dismissed'||view.status==='awaiting';
 return <div className="ac-decision is-closed">
  <Icon name={dismissed?'InfoCircle':'Check'} size={14}/>
  <span>{question}</span>
  <b>{dismissed?(zh?'未在卡片上选择':'Not answered on the card'):view.summary}</b>
 </div>;
}

function Question({call,view,onAnswer}){
 const {language}=useLocale(),zh=language==='zh';
 return <section className="ac-decision" aria-label={zh?'需要你选择':'Your choice is needed'}>
  <header><Icon name="HelpCircle" size={16}/><h3>{view.question||call.input?.question}</h3></header>
  <div className="ac-decision-options">{view.options.map(option=><button key={option.id} type="button" className={'ac-decision-option'+(option.id===view.recommended?' is-recommended':'')} onClick={()=>onAnswer(option.id)}>
   <span><b>{option.label}</b>{option.id===view.recommended&&<em>{zh?'推荐':'Recommended'}</em>}</span>
   {option.detail&&<small>{option.detail}</small>}
  </button>)}</div>
  <p className="ac-decision-foot">{zh?'也可以直接在下面输入回复。':'You can also reply in the message box.'}</p>
 </section>;
}

/**
 * What the run will do, above the places it can run. Editable, because the model
 * guesses these and a cluster job is submitted on whatever the card shows.
 */
function RunParams({params,edits,onEdit,zh,pinnedSource}){
 const [open,setOpen]=useState(false);
 const rows=(params||[]).filter(row=>row.set||open);
 if(!params?.length)return null;
 const value=row=>edits[row.key]!==undefined?edits[row.key]:row.value;
 const changed=Object.keys(edits).length;
 return <div className="ac-run-params">
  <div className="ac-run-params-head">
   <span>{zh?'这次运行的参数':'What will run'}{changed>0&&<em>{zh?`已改 ${changed} 项`:`${changed} changed`}</em>}</span>
   <button type="button" className="tool-chip-button" onClick={()=>setOpen(!open)}>
    <Icon name={open?'Minus':'Pencil'} size={13}/>{open?(zh?'收起':'Hide'):(zh?'查看并修改':'Review')}</button>
  </div>
  {rows.length>0&&<ul>{rows.map(row=><li key={row.key}>
   <span>{row.label}</span>
   {open?(row.type==='choice'&&row.options?.length
    ?<select value={value(row)} onChange={e=>onEdit(row.key,e.target.value)}>
      {!(pinnedSource&&row.key==='preset_id')&&<option value="">{zh?'（默认）':'(default)'}</option>}
      {row.options.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
     </select>
    :<input type={row.type==='number'?'number':'text'} value={value(row)} min={row.min} max={row.max}
      onChange={e=>onEdit(row.key,e.target.value)}/>)
   :<b>{String(value(row))}{row.unit?` ${row.unit}`:''}</b>}
  </li>)}</ul>}
  {open&&<small>{zh?'留空表示用模型的默认值；超出范围的数字会被拉回允许区间。':'Leave a field empty for the model default; a number outside the allowed range is pulled back into it.'}</small>}
 </div>;
}

function Location({view,onAnswer}){
 const {language}=useLocale(),zh=language==='zh';
 const auth=useRepositoryAuth();
 const [edits,setEdits]=useState({});
 const [places,setPlaces]=useState(view.locations||[]);
 const [selected,setSelected]=useState(()=>{
  const list=view.locations||[];
  return (list.find(p=>p.id===view.recommended)||list.find(p=>p.available)||list[0])?.id;
 });
 const [waiting,setWaiting]=useState('');
 const [refreshError,setRefreshError]=useState(false);
 useEffect(()=>{
  const b=bridge();
  let active=true,reading=false,timer;
  async function refresh(){
   if(!active||reading)return;
   clearTimeout(timer);
   reading=true;
   try {
    const next=await b?.postMessage({action:'runLocations',model:view.modelId||'mosa'});
    if(!active)return;
    if(!Array.isArray(next)||!next.length)throw new Error('No run locations');
    setPlaces(next);
    setRefreshError(false);
    setSelected(current=>next.some(place=>place.id===current)?current:(next.find(place=>place.available)||next[0]).id);
    setWaiting(current=>next.some(place=>place.id===current&&!place.available)?current:'');
    // A pending card may have been saved while the desktop was starting up or signed out.
    if(next.some(place=>place.checking||place.id===selected&&!place.available))timer=setTimeout(refresh,3000);
   }catch{
    if(active){setRefreshError(true);setWaiting('');timer=setTimeout(refresh,3000);}
   }finally{reading=false;}
  }
  refresh();
  window.addEventListener('focus',refresh);
  return ()=>{active=false;clearTimeout(timer);window.removeEventListener('focus',refresh);};
 },[view.modelId,selected]);
 // A place that is signed in but not ready: open where it is fixed (the model page for a
 // download or environment setup, Compute Canada settings for a deployment).
 function fix(place){
  setSelected(place.id);
  if(place.action==='open-model'){
   if(view.modelId==='graphban')bridge()?.postMessage({action:'prepareLocalModel',model:'graphban'}).catch(()=>setRefreshError(true));
   else if(bridge()?.pairedPreview)bridge().postMessage({action:'open',model:view.modelId||'mosa'}).catch(()=>{});
   else globalThis.window?.webkit?.messageHandlers?.hulabDesktop?.postMessage({action:'open',model:view.modelId||'mosa'});
  }else{
   const b=bridge();if(!b)return;
   b.postMessage({action:'clusterLogin'}).catch(()=>{});
  }
  setWaiting(place.id);
 }
 function login(place){
  setSelected(place.id);
  if(place.login==='hulab'){
   if(bridge()?.pairedPreview)bridge().postMessage({action:'open',model:view.modelId||'mosa'}).catch(()=>{});
   else auth?.setOpen?.(true);
   setWaiting(place.id);return;
  }
  const b=bridge();if(!b)return;
  b.postMessage({action:'clusterLogin'}).catch(()=>{});
  setWaiting(place.id);
 }
 const choice=places.find(p=>p.id===selected);
 useEffect(()=>{
  if(!waiting)return;
  const t=setTimeout(()=>setWaiting(''),5000);
  return ()=>clearTimeout(t);
 },[waiting]);
 const onlineOnly=places.length>0&&places.every(p=>p.online);
 const needsLogin=places.filter(p=>p.requiresLogin&&!p.signedIn);
 const title=onlineOnly&&needsLogin.length===places.length
  ?(zh?`${view.model||'这个模型'} 只能在线上运行，请先登录`:`${view.model||'This model'} runs online only. Sign in first`)
  :(zh?`在哪里运行 ${view.model||'模型'}？`:`Where should ${view.model||'the model'} run?`);
 return <section className="ac-decision" aria-label={title}>
  <header><Icon name={onlineOnly?'CloudUpload':'Direction'} size={16}/><h3>{title}</h3>{view.summary&&<code>{view.summary}</code>}</header>
  {view.mosaHandoff&&<p className="mr-source">
   <span>{zh?'起始分子':'Starting molecule'} · RL-Diffusion #{view.mosaHandoff.index}</span>
   <code>{view.mosaHandoff.smiles}</code>
  </p>}
  <RunParams params={view.params} edits={edits} onEdit={(key,value)=>setEdits(current=>({...current,[key]:value}))} zh={zh} pinnedSource={Boolean(view.mosaHandoff)}/>
  <div className="ac-decision-options" role="radiogroup" aria-label={title}>{places.map(place=>{
   const locked=place.requiresLogin&&!place.signedIn;
   return <div key={place.id} className={'ac-place'+(place.id===selected?' is-selected':'')+(place.available?'':' is-blocked')}>
    <button type="button" role="radio" aria-checked={place.id===selected} className="ac-place-pick" onClick={()=>setSelected(place.id)}>
     <span className="ac-place-radio" aria-hidden="true"/>
     <Icon name={place.online?'Server':'DeviceDesktop'} size={17}/>
     <span className="ac-place-text">
      <span><b>{place.name}</b><em className={place.online?'online':'local'}>{place.online?(zh?'线上':'Online'):(zh?'本地':'Local')}</em>{place.id===view.recommended&&<em>{zh?'推荐':'Recommended'}</em>}</span>
      {place.detail&&<small>{place.detail}</small>}
      {place.adapter&&<small>Adapter: <code>{place.adapter}</code></small>}
      {locked?<small className="ac-place-state warn"><Icon name="ShieldLock" size={12}/>{zh?`需要登录：${place.loginLabel||place.name}`:`Sign-in needed: ${place.loginLabel||place.name}`}</small>
       :place.problem?<small className="ac-place-state warn"><Icon name="AlertTriangle" size={12}/>{place.problem}</small>
       :place.checking?<small className="ac-place-state"><Icon name="Refresh" size={12}/>{zh?'正在检查部署…':'Checking the deployment…'}</small>
       :<small className="ac-place-state ok"><Icon name="Check" size={12}/>{place.requiresLogin?(zh?'已登录，可以运行':'Signed in and ready'):(zh?'可以运行':'Ready')}</small>}
     </span>
    </button>
    {!locked&&place.problem&&place.action&&<Button className="ac-place-login" icon={waiting===place.id?undefined:place.action==='open-model'?'Download':'Settings'} disabled={waiting===place.id} onClick={()=>fix(place)}>
     {waiting===place.id?(zh?'等待完成…':'Waiting…'):place.action==='open-model'?(zh?'去准备':'Set up'):place.action==='cluster-deploy'?(zh?'去部署':'Deploy'):(zh?'去设置':'Settings')}
    </Button>}
    {locked&&<Button className="ac-place-login" icon={waiting===place.id?undefined:'UserCheck'} disabled={waiting===place.id} onClick={()=>login(place)}>
     {waiting===place.id?(zh?'等待登录…':'Waiting for sign-in…'):place.login==='cluster-settings'?(zh?'设置账号':'Set up account'):(zh?'登录':'Sign in')}
    </Button>}
   </div>;
  })}</div>
  <div className="ac-decision-actions">
   <Button primary icon="PlayerPlay" disabled={refreshError||!choice?.available} onClick={()=>onAnswer(choice.id,edits)}>{choice?(zh?(/^[\x00-\x7f]+$/.test(choice.name)?`在 ${choice.name} 上运行`:`在${choice.name}运行`):`Run on ${choice.name}`):(zh?'运行':'Run')}</Button>
   <Button onClick={()=>onAnswer('cancel')}>{zh?'先不运行':'Not now'}</Button>
   {refreshError?<small role="status">{zh?'无法读取运行状态，正在重试。请确认 HU LAB 桌面版已打开。':'Could not read run status. Retrying. Check that HU LAB desktop is open.'}</small>:choice&&!choice.available&&<small>{choice.requiresLogin&&!choice.signedIn?(zh?'登录后即可运行。':'Sign in to run here.'):choice.problem}</small>}
  </div>
 </section>;
}

/** A card that waits for the person; once answered it shows the choice in one line. */
export function DecisionCard({call,view,active,onAnswer}){
 const {language}=useLocale(),zh=language==='zh';
 if(!view)return null;
 if(view.status!=='awaiting'||!active)return <Answered view={view} call={call} zh={zh}/>;
 const answer=(choice,edits)=>onAnswer?.(call.id,choice,edits);
 return view.kind==='location'?<Location view={view} onAnswer={answer}/>:<Question call={call} view={view} onAnswer={answer}/>;
}
