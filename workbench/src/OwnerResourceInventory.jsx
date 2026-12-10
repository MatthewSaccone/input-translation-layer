import React, {useEffect,useState} from 'react';
import {useLocale} from './i18n';
import {Button} from './Button';

export function OwnerResourceInventory(){
  const {language}=useLocale(), zh=language==='zh';
  const [items,setItems]=useState(null), [error,setError]=useState(false), [busy,setBusy]=useState(false);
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
  return <><div className="platform-openai-availability">
    <strong>{zh?'本地所有者账户':'Local owner account'}</strong>
    <p className="muted">{zh?'独立的本地账户模式；不会读取预览历史。':'Separate local account mode. Preview history is not imported.'}</p>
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
