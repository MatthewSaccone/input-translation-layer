import React,{useEffect,useRef,useState} from 'react';
import {useLocale} from './i18n';
import {readRunInventory} from './ownerRunInventory.js';

// Historical directory observations only. No file downloads or execution controls.
export function OwnerRunInventory(){
  const {language}=useLocale(), L=(cn,en)=>language==='zh'?cn:en;
  const [state,setState]=useState({phase:'idle'});
  const pending=useRef(null);
  async function refresh(){
    if(pending.current)return;
    const controller=new AbortController();pending.current=controller;
    setState({phase:'loading'});
    try{
      const data=await readRunInventory(globalThis.fetch,controller.signal);
      if(pending.current===controller)setState({phase:'ready',data});
    }catch{
      if(pending.current===controller)setState({phase:'error'});
    }finally{if(pending.current===controller)pending.current=null;}
  }
  useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
  const labels={present:L('存在','Present'),empty:L('空文件','Empty'),unavailable:L('不可用','Unavailable')};
  return <section aria-label={L('历史文件清单','Historical artifact inventory')}>
    <h3>{L('历史文件清单','Historical artifact inventory')}</h3>
    <p>{L('仅查看已有文件的名称和大小。不读取文件内容，不运行模型，也不验证科研结果。','Names and sizes of existing files only. No file contents, model execution or scientific validation.')}</p>
    <p>{L('来源：同级 a_undergraduate 文件夹。','Source: sibling a_undergraduate directory.')}</p>
    <button type="button" className="market-pill" onClick={()=>void refresh()} disabled={state.phase==='loading'}>{L('读取清单','Read inventory')}</button>
    {state.phase==='loading'&&<p role="status">{L('正在读取…','Reading…')}</p>}
    {state.phase==='error'&&<p role="alert">{L('无法读取清单。请重新登录或重试。','Inventory unavailable. Sign in again or retry.')}</p>}
    {state.phase==='ready'&&<>
      {state.data.status!=='ok'?<p role="status">{L('未能确认历史目录。','Historical directory could not be confirmed.')} ({state.data.status})</p>:<>
        {!state.data.runs.length&&<p>{L('未找到历史记录。','No historical records found.')}</p>}
        {state.data.truncated&&<p>{L('清单已截断。','Inventory is truncated.')}</p>}
        {state.data.runs.map(run=><details key={run.run_id}>
          <summary>{run.run_id} · {run.artifact_count}/{run.expected_count} {L('非空文件','non-empty files')}</summary>
          <p>{L('目录时间（UTC）','Directory timestamp (UTC)')}: {run.directory_timestamp_utc}</p>
          <ul>{run.artifacts.map(a=><li key={a.name}>{a.name} — {labels[a.status]}{a.size_bytes!==null?` · ${a.size_bytes.toLocaleString()} B`:''}</li>)}</ul>
        </details>)}
      </>}
    </>}
  </section>;
}
