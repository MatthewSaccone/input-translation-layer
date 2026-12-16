import React, {useEffect, useRef, useState} from 'react';
import {useLocale} from './i18n';
import {OwnerRunInventory} from './OwnerRunInventory.jsx';
import {MacAmpConnection} from './MacAmpConnection.js';
import {ownerResourceId,readModelPreference,saveModelPreference} from './ownerModelPreferences.js';

// Mounted by model ID, so an old request can never update another model page.
export function OwnerModelStatus({modelId}) {
  const {language}=useLocale();
  const L=(cn,en)=>language==='zh'?cn:en;
  const [state,setState]=useState({phase:'loading'});
  const request=useRef(null);
  const supported=Boolean(ownerResourceId(modelId));
  async function update(saved) {
    if (!supported || request.current) return;
    const controller=new AbortController();
    request.current=controller;
    setState({phase:'loading'});
    try {
      const preference = saved===undefined
        ? await readModelPreference(modelId,globalThis.fetch,controller.signal)
        : await saveModelPreference(modelId,saved,globalThis.fetch,controller.signal);
      if (request.current===controller) setState({phase:'ready',preference});
    } catch {
      if (request.current===controller) setState({phase:'error'});
    } finally {
      if (request.current===controller) request.current=null;
    }
  }
  useEffect(()=>{
    if(supported) void update();
    return ()=>{request.current?.abort();request.current=null;};
  },[modelId]);
  return <section className="integration-page" aria-label={L('本地状态','Local status')}>
    <h3>{L('本地状态','Local status')}</h3>
    <p role="status">{L('科研模型运行尚未连接。','Research model execution is not connected.')}</p>
    <p>{L('目录存在不代表安装完成、兼容性或运行就绪。收藏只保存资源偏好。','Directory presence does not establish installation, compatibility or runtime readiness. Saving stores a resource preference only.')}</p>
    {!supported?<p>{L('此模型仅提供目录资料。','This model is available as a catalog reference only.')}</p>:<>
      {state.phase==='loading'&&<p role="status">{L('正在读取本地状态…','Reading local status…')}</p>}
      {state.phase==='error'&&<p role="alert">{L('无法确认本地状态。请重新登录或刷新。','Local status could not be confirmed. Sign in again or refresh.')}</p>}
      {state.phase==='ready'&&<>
        <p>{state.preference.directoryPresent?L('检测到本地目录','Local directory detected'):L('未检测到已知目录','Known directory not detected')}</p>
        <p>{state.preference.saved?L('已收藏','Saved resource'):L('未收藏','Resource not saved')}</p>
        <button type="button" className="market-pill" onClick={()=>void update(!state.preference.saved)}>{state.preference.saved?L('取消收藏','Remove saved resource'):L('收藏资源','Save resource')}</button>{' '}
      </>}
      <button type="button" className="market-pill" disabled={state.phase==='loading'} onClick={()=>void update()}>{L('刷新','Refresh')}</button>
    </>}
    {modelId==='rl-diffusion'&&<OwnerRunInventory/>}
    {modelId==='mac-amp'&&<MacAmpConnection/>}
  </section>;
}
