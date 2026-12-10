import React, {createContext, useContext, useEffect, useState} from 'react';
import {useLocale} from './i18n';
import {PlatformDialog} from './PlatformDialog';
import {previewHeaders} from './desktopPreview';
import {platformOpenAIChanged,platformOpenAIStatusURL} from './platformOpenAI';
import './repository.css';
import './admin-users.css';

const ROLE_NAMES = {admin:['管理员','Admin'], user:['普通用户','User'], tester:['测试用户','Tester']};

const enabled = import.meta.env.VITE_TEST_REPOSITORY === 'true';
const ownerMode = import.meta.env.VITE_HULAB_OWNER === 'true';
const AuthContext = createContext(null);
// Common sign-in errors from the auth server, shown in the interface language.
const AUTH_ERRORS = {
  'Invalid email or password': ['邮箱或密码不正确。', 'The email or password is incorrect.'],
  'User already exists': ['这个邮箱已经注册过，请直接登录。', 'This email is already registered. Sign in instead.'],
  'User already exists. Use another email.': ['这个邮箱已经注册过，请直接登录。', 'This email is already registered. Sign in instead.'],
  'Password too short': ['密码至少 10 位。', 'The password needs at least 10 characters.'],
  'Invalid email': ['邮箱格式不正确。', 'The email address is not valid.'],
};
export const authMessage = (message, zh) => AUTH_ERRORS[message]?.[zh ? 0 : 1] || message;
async function request(path, options = {}) {
  const res = await fetch(path, {credentials:'same-origin', ...options});
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
  return data;
}

export function RepositoryProvider({children}) {
  const [user,setUser]=useState(null),[status,setStatus]=useState(enabled?'loading':'unavailable'),[open,setOpen]=useState(false);
  const [openAIStatus,setOpenAIStatus]=useState(null);
  const userId=user?.id;
  const refresh=async()=>{try {const data=await request('/api/auth/get-session');setUser(data?.user||null);setStatus(data?.user?'authenticated':'signed-out');return data?.user||null;} catch {setUser(null);setStatus('unavailable');return null;}};
  useEffect(()=>{if(enabled) refresh();if(!ownerMode)return;const check=()=>{void refresh();};window.addEventListener('focus',check);const timer=setInterval(check,60000);return()=>{window.removeEventListener('focus',check);clearInterval(timer);};},[]);
  useEffect(()=>{
    if (!userId) {
      setOpenAIStatus(null);
      return;
    }
    let controller;
    const load=async()=>{
      controller?.abort();
      const next=new AbortController();
      controller=next;
      const data=await request(platformOpenAIStatusURL,{signal:next.signal,headers:previewHeaders()}).catch(()=>null);
      if (!next.signal.aborted) setOpenAIStatus({userId, configured:data?.configured ?? null, revision:data?.revision});
    };
    load();
    window.addEventListener('focus',load);
    window.addEventListener(platformOpenAIChanged,load);
    return ()=>{
      controller?.abort();
      window.removeEventListener('focus',load);
      window.removeEventListener(platformOpenAIChanged,load);
    };
  },[userId]);
  const platformOpenAI=openAIStatus?.userId === userId ? openAIStatus : null;
  return <AuthContext.Provider value={{user,setUser,status,setStatus,open,setOpen,refresh,
    openAIConfigured:platformOpenAI?.configured, openAIRevision:platformOpenAI?.revision}}>{children}</AuthContext.Provider>;
}
export const useRepositoryAuth=()=>useContext(AuthContext);

export function RepositoryAvatar({name}) {
  return <span className="repo-avatar" aria-hidden="true">{(name?.[0]||'?').toUpperCase()}</span>;
}

export function RepositoryControl() {
  const {language} = useLocale(); const zh=language==='zh';
  const {user,setUser,status,setStatus,open,setOpen,refresh}=useRepositoryAuth();
  const [register,setRegister]=useState(false);
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState('');
  const [kind,setKind]=useState('model'),[itemId,setItemId]=useState(''),[file,setFile]=useState(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [items,setItems]=useState([]);
  const [googleAvailable,setGoogleAvailable]=useState(false);
  useEffect(()=>{const failed=()=>{setBusy(false);setError(zh?'Google 登录未完成，请重试。':'Google sign-in was not completed. Please try again.');};window.addEventListener('hulab-google-error',failed);return()=>window.removeEventListener('hulab-google-error',failed);},[zh]);
  useEffect(()=>{if(open && !user) request('/api/auth/providers').then(data=>setGoogleAvailable(data.google===true)).catch(()=>setGoogleAvailable(false));},[open,user]);
  useEffect(()=>{if(user) request('/manifest.json').then(data=>setItems(data.items||[])).catch(err=>setError(err.message)); else setItems([]);},[user]);
  async function signin(e) {
    e.preventDefault(); setBusy(true);setError('');
    try {await request(`/api/auth/${register?'sign-up':'sign-in'}/email`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,...(register?{name}: {})})});setPassword('');const current=await refresh();if(!current) throw new Error(zh?'无法读取登录会话。':'Could not verify the session.');setOpen(false);window.dispatchEvent(new Event('hulab-repository-change'));setMessage('');}
    catch(err){setError(authMessage(err.message,zh));} finally{setBusy(false);}
  }
  async function googleSignin() {
    setError('');
    if (window.webkit?.messageHandlers?.hulabDesktop) {
      setBusy(true);
      window.webkit.messageHandlers.hulabDesktop.postMessage({action:'googleLogin'});
      return;
    }
    setBusy(true);
    try {
      const data=await request('/api/auth/sign-in/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'google',callbackURL:window.location.href,disableRedirect:true})});
      const target=new URL(data.url);
      if (target.protocol!=='https:' || target.hostname!=='accounts.google.com') throw new Error('Invalid Google authorization URL');
      window.location.assign(target.href);
    } catch(err) {setError(err.message);setBusy(false);}
  }
  async function signout() {setBusy(true);try{await request('/api/auth/sign-out',{method:'POST'});setUser(null);setStatus('signed-out');setOpen(false);window.location.hash='';window.dispatchEvent(new Event('hulab-repository-change'));setMessage('');if(ownerMode)window.location.reload();}catch(err){setError(err.message);}finally{setBusy(false);}}
  async function upload(e) {
    e.preventDefault();if(!file)return;setBusy(true);setError('');setMessage('');
    try {const res=await request(`/${kind}s/${encodeURIComponent(itemId)}/${encodeURIComponent(file.name)}`,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:file});setMessage(`${zh?'上传完成':'Uploaded'}: ${res.filename} · SHA-256 ${res.sha256}`);setFile(null);e.target.reset();setItems((await request('/manifest.json')).items||[]);window.dispatchEvent(new Event('hulab-repository-change'));}
    catch(err){setError(err.message);}finally{setBusy(false);}
  }
  const who=user?(user.name||user.email||''):'';
  return <><button className="button repo-open" type="button" title={user?.email||undefined} aria-label={user?(zh?`账号：${who}`:`Account: ${who}`):undefined} onClick={()=>{setOpen(true);setError('');}}>{user?<><RepositoryAvatar name={who}/><span className="repo-who">{who}</span></>:(zh?'登录':'Sign in')}</button>
    {open&&<PlatformDialog title={user?(zh?'账号':'Account'):(zh?'登录 HU LAB':'Sign in to HU LAB')} icon="ShieldLock" onClose={()=>setOpen(false)}>
      {status==='unavailable'?<><p role="alert">{zh?'暂时连不上登录服务，请检查网络后重试。':'The sign-in service cannot be reached. Check your connection and try again.'}</p><button type="button" className="button" onClick={()=>{setStatus('loading');refresh();}}>{zh?'重试':'Try again'}</button></>:!user?<form onSubmit={signin} className="repo-form">
        <button type="button" className="button repo-google" disabled={busy || !googleAvailable} onClick={googleSignin}>{zh?'使用 Google 登录':'Continue with Google'}</button>
        {!googleAvailable&&<small>{zh?'Google 登录尚未配置。':'Google sign-in is not configured yet.'}</small>}
        {register&&<label>{zh?'名称':'Name'}<input required value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>}
        <label>{zh?'邮箱':'Email'}<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label>
        <label>{zh?'密码（至少 10 位）':'Password (at least 10 characters)'}<input type="password" minLength={10} required value={password} onChange={e=>setPassword(e.target.value)} autoComplete={register?'new-password':'current-password'}/></label>
        <button className="button primary" disabled={busy}>{register?(zh?'注册':'Create account'):(zh?'登录':'Sign in')}</button>
        {!ownerMode&&<button type="button" className="repo-link" onClick={()=>{setRegister(!register);setError('');}}>{register?(zh?'已有账号？登录':'Already have an account? Sign in'):(zh?'创建测试账号':'Create a test account')}</button>}{ownerMode&&<small>{zh?'请先在终端创建本地所有者账户。':'Create the local owner in Terminal before signing in.'}</small>}
      </form>:<><div className="repo-account"><p>{zh?'已登录':'Signed in as'} <strong>{user.email}</strong> <span className={`role-badge role-${ROLE_NAMES[user.role]?user.role:'user'}`}>{(ROLE_NAMES[user.role]||ROLE_NAMES.user)[zh?0:1]}</span></p><button className="button" type="button" disabled={busy} onClick={signout}>{zh?'退出登录':'Sign out'}</button></div>
      {user.role==='admin'&&<button type="button" className="button repo-admin" onClick={()=>{setOpen(false);window.location.hash='admin/users';}}>{zh?'管理用户角色':'Manage user roles'}</button>}
      {!ownerMode&&<><h3>{zh?'共享文件（测试环境）':'Shared files (test environment)'}</h3><p className="repo-note">{zh?'登录用户都可以上传和下载这里的模型与数据集文件。':'Every signed-in user can upload and download these model and dataset files.'}</p><form onSubmit={upload} className="repo-form">
        <label>{zh?'类型':'Type'}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="model">{zh?'模型':'Model'}</option><option value="dataset">{zh?'数据集':'Dataset'}</option></select></label>
        <label>{zh?'条目 ID（字母、数字、点、下划线或连字符）':'Item ID (letters, numbers, dots, underscores or hyphens)'}<input required pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,127}" value={itemId} onChange={e=>setItemId(e.target.value)}/></label>
        <label>{zh?'文件':'File'}<input type="file" required onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
        <button className="button primary" disabled={busy || !file}>{busy?(zh?'正在上传…':'Uploading…'):(zh?'上传文件':'Upload file')}</button>
      </form><h3>{zh?'共享文件':'Shared files'}</h3>{items.length?<ul className="repo-files">{items.map(item=><li key={`${item.kind}/${item.id}`}><strong>{item.kind==='model'?(zh?'模型':'Model'):(zh?'数据集':'Dataset')} · {item.id}</strong><ul>{item.files.map(f=><li key={f.path}><a href={'/'+f.path.split('/').map(encodeURIComponent).join('/')} download>{f.path.split('/').pop()}</a> <small title={f.sha256}>SHA-256 {f.sha256.slice(0,12)}…</small></li>)}</ul></li>)}</ul>:<p>{zh?'尚无共享文件。':'No shared files yet.'}</p>}</>}</>}
      {error&&<p className="repo-error" role="alert">{error}</p>}{message&&<p className="repo-message" role="status">{message}</p>}
    </PlatformDialog>}
  </>;
}
