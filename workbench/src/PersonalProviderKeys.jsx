import React, {useEffect, useRef, useState} from 'react';
import {Button} from './Button';
import {useLocale} from './i18n';

function PersonalKeyField({provider,label}) {
  const {language}=useLocale();
  const L=(en,zh)=>language==='zh'?zh:en;
  const path='/api/hulab/personal-provider-keys/'+provider;
  const [configured,setConfigured]=useState(null);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(true);
  const [feedback,setFeedback]=useState('');
  const [error,setError]=useState('');
  const mounted=useRef(false);
  const active=useRef(false);
  async function request(method='GET',body,check=false){
    const res=await fetch(path+(check?'/check':''),{
      method,credentials:'same-origin',cache:'no-store',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    });
    if(!res.ok)throw Error(String(res.status));
    return res.json();
  }
  async function act(action,value){
    if(active.current)return;
    active.current=true;setBusy(true);setError('');setFeedback('');
    try{
      const result=await (action==='save'?request('PUT',{key:value}):
        action==='remove'?request('DELETE'):action==='check'?request('POST',{check:true},true):request());
      if(!mounted.current)return;
      setConfigured(result.configured===true);
      if(action==='save'||action==='remove')setDraft('');
      setFeedback(action==='check'?result.status:action==='save'?'saved':action==='remove'?'removed':'');
    }catch(e){if(mounted.current)setError(e.message);}
    finally{active.current=false;if(mounted.current)setBusy(false);}
  }
  useEffect(()=>{mounted.current=true;void act('load');return()=>{mounted.current=false;};},[provider]);
  const messages={saved:L('Key saved in OS credential vault.','密钥已保存到系统凭据库。'),removed:L('Personal key removed.','个人密钥已删除。'),
    metadata_accessible:L('Connection passed: model metadata accessible.','连接成功：可访问模型元数据。'),
    credential_rejected:L('Provider rejected this key.','提供商拒绝了此密钥。'),rate_limited:L('Provider rate limited the check.','提供商限制了检查频率。'),
    unavailable:L('Provider check unavailable.','无法检查提供商连接。'),not_configured:L('No personal key configured.','未配置个人密钥。')};
  const errors={'400':L('Invalid key format.','密钥格式无效。'),'401':L('Sign in again.','请重新登录。'),'409':L('Another credential operation is running. Retry.','凭据操作进行中，请重试。'),'503':L('OS credential vault unavailable. Check installation or OS support.','系统凭据库不可用，请检查安装或系统支持。')};
  return <form className="api-key-form" onSubmit={e=>{e.preventDefault();if(draft.trim()&&!busy)void act('save',draft.trim());}}>
    <label className="ab-field"><span>{label}</span><input type="password" autoComplete="off" spellCheck={false} autoCapitalize="none" maxLength={2048} disabled={busy||configured===null} value={draft} onChange={e=>setDraft(e.target.value)} placeholder={configured?L('Enter replacement key','输入替换密钥'):L('Enter API key','输入 API 密钥')}/></label>
    <div className="api-key-actions">
      <Button type="submit" primary disabled={busy||configured===null||!draft.trim()}>{L('Save','保存')}</Button>
      <Button type="button" disabled={busy||!configured} onClick={()=>void act('check')}>{L('Test connection','测试连接')}</Button>
      {configured&&<Button type="button" disabled={busy} onClick={()=>void act('remove')}>{L('Remove key','删除密钥')}</Button>}
      <Button type="button" disabled={busy} onClick={()=>void act('load')}>{L('Refresh','刷新')}</Button>
      <span className="muted">{configured===null?L('Status unknown','状态未知'):configured?L('Key configured · ••••','密钥已配置 · ••••'):L('Key not configured','未配置密钥')}</span>
    </div>
    {error&&<p role="alert" className="ac-error">{errors[error]||L('Credential request failed. Retry.','凭据请求失败，请重试。')}</p>}
    <p role="status" className="api-key-feedback">{busy?L('Working…','处理中…'):messages[feedback]||''}</p>
  </form>;
}

export function PersonalProviderKeys(){
  const {language}=useLocale();
  const zh=language==='zh';
  return <>
    <p className="muted">{zh?'个人密钥保存在操作系统凭据库中。连接测试仅请求模型元数据；不会发送对话内容。此设置不会更改科研运行时的凭据。':'Personal keys are stored in your operating system credential vault. Connection tests request model metadata only; no conversation content is sent. These settings do not change the research runtime credentials.'}</p>
    <PersonalKeyField provider="openai" label="OpenAI API key"/>
    <PersonalKeyField provider="anthropic" label="Claude API key"/>
  </>;
}
