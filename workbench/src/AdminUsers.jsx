import React, {useEffect, useMemo, useState} from 'react';
import {useLocale} from './i18n';
import {useRepositoryAuth} from './Repository';
import './admin-users.css';

// Admin page: every account and its role. The server enforces who may call it.
export const ROLE_LABELS = {admin:['管理员','Admin'], user:['普通用户','User'], tester:['测试用户','Tester']};
export const roleLabel = (role, zh) => (ROLE_LABELS[role] || ROLE_LABELS.user)[zh ? 0 : 1];
const ERRORS = {
  'You cannot change your own role': ['不能修改自己的角色。', 'You cannot change your own role.'],
  'This admin is set by ADMIN_EMAILS': ['这个管理员由服务器配置 ADMIN_EMAILS 指定，不能在这里降级。', 'This admin is set by the server (ADMIN_EMAILS) and cannot be demoted here.'],
  'Not found': ['只有管理员可以打开这个页面。', 'Only admins can open this page.'],
};

async function call(path, options = {}) {
  const res = await fetch(path, {credentials:'same-origin', ...options});
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
  return data;
}

export function AdminUsers() {
  const {language} = useLocale(); const zh = language === 'zh';
  const {user} = useRepositoryAuth();
  const [users,setUsers] = useState(null), [error,setError] = useState(''), [query,setQuery] = useState(''), [saving,setSaving] = useState(''), [notice,setNotice] = useState('');
  const say = message => (ERRORS[message]?.[zh ? 0 : 1]) || message;
  const load = () => call('/api/admin/users').then(data=>{setUsers(data.users);setError('');}).catch(err=>{setUsers([]);setError(err.message);});
  useEffect(()=>{load();},[]);
  const shown = useMemo(()=>{const q=query.trim().toLowerCase();return (users||[]).filter(u=>!q||`${u.name||''} ${u.email||''}`.toLowerCase().includes(q));},[users,query]);
  const counts = useMemo(()=>Object.fromEntries(Object.keys(ROLE_LABELS).map(r=>[r,(users||[]).filter(u=>u.role===r).length])),[users]);
  async function change(target, role) {
    setSaving(target.id); setError(''); setNotice('');
    try {
      await call('/api/admin/users/role',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:target.id,role})});
      setUsers(list=>list.map(u=>u.id===target.id?{...u,role}:u));
      setNotice(zh?`已将 ${target.email} 设为${roleLabel(role,true)}。`:`${target.email} is now ${roleLabel(role,false)}.`);
    } catch(err) { setError(say(err.message)); } finally { setSaving(''); }
  }
  if (user && user.role !== 'admin') return <section className="admin-users"><h1>{zh?'用户角色':'User roles'}</h1><p role="alert">{say('Not found')}</p></section>;
  return <section className="admin-users">
    <header className="admin-users-head">
      <div><h1>{zh?'用户角色':'User roles'}</h1>
        <p>{zh?'管理员可以管理用户角色；普通用户可以正常使用平台；测试用户在此基础上还能提前使用测试中的模型和功能。':'Admins manage roles; users use the platform as usual; testers also get models and features that are still in testing.'}</p></div>
      <div className="admin-users-counts">{Object.keys(ROLE_LABELS).map(r=><span key={r} className={`role-badge role-${r}`}>{roleLabel(r,zh)} · {counts[r]}</span>)}</div>
    </header>
    <div className="admin-users-tools"><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={zh?'按名称或邮箱搜索':'Search by name or email'} aria-label={zh?'搜索用户':'Search users'}/><button type="button" className="button" onClick={load}>{zh?'刷新':'Refresh'}</button></div>
    {error&&<p className="repo-error" role="alert">{error}</p>}{notice&&<p className="repo-message" role="status">{notice}</p>}
    {users===null?<p role="status">{zh?'正在加载…':'Loading…'}</p>:<div className="admin-users-table-wrap"><table className="admin-users-table">
      <thead><tr><th>{zh?'用户':'User'}</th><th>{zh?'注册时间':'Joined'}</th><th>{zh?'角色':'Role'}</th></tr></thead>
      <tbody>{shown.map(u=><tr key={u.id}>
        <td><strong>{u.name||'—'}</strong><small>{u.email}</small></td>
        <td>{u.created_at?new Date(u.created_at).toLocaleDateString(zh?'zh-CN':'en-CA'):'—'}</td>
        <td><select value={u.role} disabled={u.self||u.locked||saving===u.id} onChange={e=>change(u,e.target.value)} aria-label={zh?`${u.email} 的角色`:`Role for ${u.email}`}>
          {Object.keys(ROLE_LABELS).map(r=><option key={r} value={r}>{roleLabel(r,zh)}</option>)}</select>
          {(u.self||u.locked)&&<small>{u.self?(zh?'你自己':'You'):(zh?'由服务器指定':'Set by server')}</small>}</td>
      </tr>)}</tbody></table>
      {!shown.length&&<p>{zh?'没有匹配的用户。':'No matching users.'}</p>}</div>}
  </section>;
}
