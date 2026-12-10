// Agent Chat job card — 2026-11-27. A model run sent to Compute Canada returns only
// its job; this card follows it in the chat: the state from the app's job list
// (refreshed every 30 s while it runs), a button to fetch the results once it is
// done, and the molecules once they are on this Mac. In a browser without the
// desktop app it shows what was submitted.
import React,{useEffect,useRef,useState} from 'react';
import {Button,Icon} from './App';
import {useLocale} from './i18n';
import {ChatMolecules,candidateRecords} from './ChatMolecules';
import {makeDataset,datasetStore} from './datasetStore.js';
import {normalizeModelResult} from '../science/js/modelResults';
import {resultView} from './modelResultViews';

import {chatModelBridge as bridge} from './desktopPreview';
const POLL=30000,FAST=3000;

export function JobCard({view,onOpenResult,onJobEvent}){
 const {language}=useLocale(),zh=language==='zh';
 const id=view.job||view.data?.job;
 const [job,setJob]=useState(null);
 const [rows,setRows]=useState(null);
 const [error,setError]=useState('');
 const [fetching,setFetching]=useState(false);
 const [saved,setSaved]=useState('');
 const [cancelling,setCancelling]=useState(false);
 const pulled=useRef(false);// results are fetched once by the card itself
 const timer=useRef(null),fastUntil=useRef(0);// fastUntil: reading again every few seconds after a fetch
 const app=Boolean(bridge());

 async function read(){
  const b=bridge();if(!b||!id)return null;
  try{
   const list=await b.postMessage({action:'jobStatus',jobs:String(id)});
   const next=Array.isArray(list)?list[0]:null;
   if(next){setJob(next);setError('');}
   return next;
  }catch(e){setError(e?.message||String(e));return null;}
 }
 useEffect(()=>{
  let active=true;
  const tick=async()=>{
   const next=await read();
   if(!active)return;
   // A finished job fetches its own results once: the person should not have to
   // click to find out what came back.
   if(next?.state==='COMPLETED'&&!next.hasResult&&!pulled.current&&next.currentAccount!==false){
    pulled.current=true;void fetchResults();return;
   }
   if(!next||!next.finished)timer.current=setTimeout(tick,POLL);
  };
  tick();
  return ()=>{active=false;clearTimeout(timer.current);};
 },[id]);// eslint-disable-line react-hooks/exhaustive-deps

 async function fetchResults(){
  const b=bridge();if(!b)return;
  setFetching(true);setError('');
  try{await b.postMessage({action:'fetchJob',job:String(id)});}catch(e){setError(e?.message||String(e));setFetching(false);return;}
  // The download runs in the app; read the job again every few seconds for two minutes.
  fastUntil.current=Date.now()+120000;
  clearTimeout(timer.current);
  const poll=async()=>{
   const next=await read();
   if(next?.hasResult){setFetching(false);showMolecules();return;}
   if(Date.now()<fastUntil.current)timer.current=setTimeout(poll,FAST);else setFetching(false);
  };
  timer.current=setTimeout(poll,FAST);
 }
 async function showMolecules(){
  const b=bridge();if(!b)return;
  try{
   const data=await b.postMessage({action:'jobResult',job:String(id)});
   // A model with its own result view opens beside the chat instead of filling the card.
   const modelID=view.model||view.data?.model||job?.model;
   const views=resultView(modelID);
   const normalized=views&&onOpenResult?normalizeModelResult(modelID,data,{source:'cluster',runId:String(id)}):null;
   setRows(data);
   if(normalized)onOpenResult({model:modelID,result:normalized,mosaHandoff:view.mosaHandoff});
  }catch(e){setError(e?.message||String(e));}
 }
 async function cancel(){
  const b=bridge();if(!b)return;
  setCancelling(true);setError('');
  try{await b.postMessage({action:'cancelJob',job:String(id)});await read();}
  catch{
   // An older app build has no cancel action; take the person to the job list
   // rather than leaving them with an error they cannot act on.
   setError(zh?'这个版本的桌面应用还不能在聊天里取消，已打开作业列表。':'This app build cannot cancel from the chat; opening the job list instead.');
   open('clusterJobs');
  }
  finally{setCancelling(false);}
 }
 async function saveAsDataset(data){
  const rows=candidateRecords(data).map((row,i)=>({structure:row.smiles,name:String(row.name||`${id}-${i+1}`)}));
  if(!rows.length){setError(zh?'这次结果里没有可保存的结构。':'There are no structures in this result to save.');return;}
  const record=makeDataset({name:`${view.label||job?.model||'Job'} ${id}`,kind:'molecules',fields:['structure','name'],
   mapping:{structure:'structure',name:'name',values:[]},rows,origin:'job',source:{filename:String(id),bytes:0}});
  await datasetStore.save(record);
  setSaved(record.meta.name);
 }
 const open=action=>{const b=bridge();if(b)b.postMessage({action,job:String(id)}).catch(e=>setError(e?.message||String(e)));};

 const state=job?.state||'PENDING';
 const label=job?.stateLabel||(zh?'已提交':'Submitted');
 const tone=state==='COMPLETED'?'ok':job?.finished?'warn':'';
 const deploymentRevision=job?.deploymentRevision||view.data?.deploymentRevision;
 const facts=[
  job?.slurmID||view.data?.slurmID?`Slurm ${job?.slurmID||view.data?.slurmID}`:'',
  job?.cluster||view.data?.cluster||'',
  job?.gpu||view.data?.gpu?`GPU ${job?.gpu||view.data?.gpu}`:'',
  job?.elapsed?(zh?`已运行 ${job.elapsed}`:`Elapsed ${job.elapsed}`):'',
 ].filter(Boolean);
 return <section className="ac-job" aria-label={zh?'集群作业':'Cluster job'}>
  <header>
   <Icon name="Server" size={16}/>
   <span className="ac-job-title"><b>{view.label||view.data?.model||'Job'}</b><code>{id}</code></span>
   <em className={'ac-job-state '+tone}>{!job?.finished&&app&&<i className="ac-spin"/>}{label}</em>
  </header>
  {facts.length>0&&<small className="ac-job-facts">{facts.join(' · ')}</small>}
  {deploymentRevision&&<small className="ac-job-facts" title={deploymentRevision}>{zh?'部署版本':'Deployment version'} {deploymentRevision.slice(0,12)}</small>}
  {job?.reason&&<small className="ac-job-facts">{zh?'排队原因：':'Waiting: '}{job.reason}</small>}
  {!app&&<small className="ac-job-facts">{zh?'在 HU LAB 桌面应用的 Compute Canada → 作业 中查看进度和结果。':'Follow it in the HU LAB desktop app under Compute Canada → Jobs.'}</small>}
  {error&&<small className="ac-job-facts warn"><Icon name="AlertTriangle" size={12}/>{error}</small>}
  {app&&<div className="ac-job-actions">
   {state==='COMPLETED'&&job&&!job.hasResult&&job.currentAccount!==false&&<Button primary icon={fetching?undefined:'Download'} disabled={fetching} onClick={fetchResults}>{fetching?(zh?'正在拉回…':'Fetching…'):(zh?'拉回结果':'Fetch results')}</Button>}
   {job?.hasResult&&!rows&&<Button primary icon="Atom" onClick={showMolecules}>{zh?`查看 ${job.candidates||''} 个结果`:`Show ${job.candidates||''} results`}</Button>}
   {job?.hasResult&&<Button icon="ExternalLink" onClick={()=>open('openJobResult')}>{zh?'在模型页打开':'Open in model page'}</Button>}
   {!job?.finished&&<Button icon="Square" disabled={cancelling} onClick={cancel}>{cancelling?(zh?'正在取消…':'Cancelling…'):(zh?'取消作业':'Cancel job')}</Button>}
   {job?.finished&&job.state!=='COMPLETED'&&<>
    <Button icon="Refresh" onClick={()=>onJobEvent?.('retry',{text:zh?`刚才那次 ${view.label||''} 运行（作业 ${id}）失败了，用同样的参数再提交一次。`:`The ${view.label||''} run (job ${id}) failed. Submit it again with the same parameters.`})}>{zh?'重试':'Retry'}</Button>
    <Button icon="Pencil" onClick={()=>onJobEvent?.('edit',{text:zh?`重新运行 ${view.label||''}，这次把参数改成：`:`Run ${view.label||''} again, with these parameters changed: `})}>{zh?'改参数重试':'Change and retry'}</Button>
   </>}
   {rows&&!saved&&<Button icon="Database" onClick={()=>saveAsDataset(rows)}>{zh?'存为数据集':'Save as dataset'}</Button>}
   {saved&&<small className="ac-job-facts ok"><Icon name="Check" size={12}/>{zh?`已存为「${saved}」`:`Saved as "${saved}"`}</small>}
   {rows&&<Button icon="MessagePlus" onClick={()=>onJobEvent?.('discuss',{text:zh?`作业 ${id} 的结果已经回到这台 Mac，帮我看一下这批结果。`:`The results of job ${id} are back on this Mac. Go through them with me.`})}>{zh?'让 agent 分析':'Ask the agent'}</Button>}
   <Button icon="LayoutGrid" onClick={()=>open('clusterJobs')}>{zh?'作业列表':'Jobs'}</Button>
  </div>}
  {rows&&<ChatMolecules data={rows}/>}
 </section>;
}
