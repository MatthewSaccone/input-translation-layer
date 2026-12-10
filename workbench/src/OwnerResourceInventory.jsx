import React, {useEffect,useState} from 'react';
import {useLocale} from './i18n';
import {Button} from './Button';

export function OwnerResourceInventory(){
  const {language}=useLocale(), zh=language==='zh';
  const [items,setItems]=useState(null), [error,setError]=useState(false), [busy,setBusy]=useState(false);
  const [provider,setProvider]=useState(null), [checking,setChecking]=useState(false);
  const message=zh?'本地服务不可用，请重新登录或重试。':'Local service unavailable. Sign in again or retry.';
  async function request(path,options={}){
    const res=await fetch(path,{credentials:'same-origin',...options});
    if(!res.ok)throw Error('unavailable');
    return res.json();
  }
  async function refresh(){
    setBusy(true);setError(false);
    try{setItems((await request('/api/hulab/owner-resources')).resources);}
    catch{setError(true);}finally{setBusy(false);}
  }
  useEffect(()=>{void refresh();},[]);
  async function toggle(item){
    setBusy(true);setError(false);
    try{setItems((await request('/api/hulab/owner-resources/'+encodeURIComponent(item.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({saved:!item.saved})})).resources);}
    catch{setError(true);}finally{setBusy(false);}
  }
  async function check(){
    setChecking(true);setProvider(null);
    try{setProvider((await request('/api/hulab/owner-provider-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({check:true})})).status);}
    catch{setProvider('unavailable');}finally{setChecking(false);}
  }
  const statuses={metadata_accessible:zh?'凭据可访问模型元数据；这不验证生成。':'Credentials can access model metadata; this does not verify generation.',not_configured:zh?'未配置密钥。':'No server-side key configured.',credential_rejected:zh?'凭据被拒绝。':'Credentials rejected.',model_not_accessible:zh?'无法访问模型。':'Model not accessible.',rate_limited:zh?'请求受限。':'Rate limited.',busy:zh?'正在检查。':'Check already running.',unavailable:message};
  return <><div className="platform-openai-availability">
    <strong>{zh?'本地所有者账户':'Local owner account'}</strong>
    <p className="muted">{zh?'独立的本地账户模式；不会读取预览历史，也不会运行科研模型。':'Separate local account mode. Preview history is not imported and scientific execution is unavailable.'}</p>
    <p>{zh?'提供商连接诊断（仅元数据）':'Provider connectivity diagnostic (metadata only)'}</p>
    <p className="muted">{zh?'检查会向 OpenAI 发送认证请求，不发送聊天内容。':'Checking sends an authenticated metadata request to OpenAI; no conversation content is sent.'}</p>
    <Button type="button" disabled={checking} onClick={check}>{checking?(zh?'检查中…':'Checking…'):(zh?'检查 OpenAI 访问权限':'Check OpenAI access')}</Button>
    {provider&&<p role="status">{statuses[provider]||message}</p>}
  </div><div className="platform-openai-availability">
    <strong>{zh?'本地资源清单':'Local resource inventory'}</strong>
    <p className="muted">{zh?'目录存在不代表模型可运行。收藏仅保存资源偏好。':'Directory presence is not runtime readiness. Saving a resource stores a preference only.'}</p>
    <Button type="button" disabled={busy} onClick={refresh}>{zh?'刷新':'Refresh'}</Button>
    {error&&<p role="alert">{message}</p>}
    {items?.map(item=><div key={item.id} style={{marginTop:12,paddingTop:12,borderTop:'1px solid currentColor'}}>
      <strong>{item.name}</strong>
      <p className="muted">{zh?'参考版本：':'Reference: '}{item.reference}</p>
      <p>{item.directory_present?(zh?'检测到目录':'Directory detected'):(zh?'未检测到目录':'Directory not detected')} · {zh?'兼容性未验证':'Compatibility unverified'}</p>
      <Button type="button" disabled={busy} onClick={()=>toggle(item)}>{item.saved?(zh?'取消收藏':'Remove saved resource'):(zh?'收藏资源':'Save resource')}</Button>
    </div>)}
  </div></>;
}
