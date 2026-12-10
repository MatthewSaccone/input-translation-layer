import React,{useState} from 'react';
import {Button} from './Button';
import {useLocale} from './i18n';
import {readChats} from './chatStore';
import {textSnapshot} from './chatArchive.js';

export function ChatArchive(){
  const {language}=useLocale(),zh=language==='zh';
  const [rows,setRows]=useState(null),[local,setLocal]=useState([]),[selected,setSelected]=useState(''),[snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function api(path='',options={}){
    const response=await fetch('/api/hulab/chat-archive'+path,{...options,headers:{'X-HULAB-Archive':'1',...(options.body?{'Content-Type':'application/json'}:{})},credentials:'same-origin'});
    if(!response.ok)throw Error('Archive unavailable');
    return response.json();
  }
  async function action(fn){setBusy(true);setMessage('');try{await fn();}catch{setMessage(zh?'无法访问本地备份。请检查启动器和备份容量。':'Local archive unavailable. Check the launcher and archive capacity.');}finally{setBusy(false);}}
  function load(){return action(async()=>{const choices=readChats().map(c=>({id:c.id,snapshot:textSnapshot(c)})).filter(x=>x.snapshot);setLocal(choices);setSelected('');setSnapshot(null);setRows((await api()).archives);});}
  async function save(){const value=local.find(c=>c.id===selected)?.snapshot;if(!value)return;return action(async()=>{const receipt=await api('',{method:'POST',body:JSON.stringify(value)});setMessage(receipt.already_saved?(zh?'此备份已存在。':'This snapshot is already saved.'):(zh?'备份已保存。':'Snapshot saved.'));setRows((await api()).archives);});}
  return <section className="platform-openai-availability legacy-review-history">
    <strong>{zh?'本地文本对话备份':'Local text conversation backups'}</strong>
    <p className="muted">{zh?'仅手动保存纯文本直接聊天。备份不包含工具、附件或执行状态，不会恢复或重新执行旧聊天。':'Explicit backups of plain-text direct chats only. No tools, attachments or execution state are included; backups cannot resume or replay a chat.'}</p>
    <Button type="button" onClick={load} disabled={busy}>{zh?'加载备份':'Load backups'}</Button>
    {rows&&<><label className="ab-field"><span>{zh?'选择此浏览器中的聊天':'Select a chat from this browser'}</span><select value={selected} onChange={e=>setSelected(e.target.value)} disabled={busy}><option value="">{zh?'请选择':'Choose…'}</option>{local.map(c=><option key={c.id} value={c.id}>{c.snapshot.title}</option>)}</select></label>
      <Button type="button" disabled={busy||!selected} onClick={save}>{zh?'保存文本备份':'Save text snapshot'}</Button>
      {!local.length&&<p className="muted">{zh?'没有符合条件的纯文本直接聊天。':'No eligible plain-text direct chats in this browser.'}</p>}
      <ul className="legacy-history-list">{rows.map(row=><li key={row.id}><button type="button" disabled={busy} onClick={()=>action(async()=>setSnapshot((await api('/'+row.id)).snapshot))}><strong>{row.title}</strong><small>{row.message_count} · {row.saved_at}</small></button></li>)}</ul>
      {!rows.length&&<p>{zh?'没有备份。':'No backups saved.'}</p>}
      {snapshot&&<div className="legacy-history-detail"><h3>{snapshot.title}</h3>{snapshot.messages.map((m,i)=><article key={i}><small>{m.role==='user'?(zh?'用户':'User'):(zh?'助手':'Assistant')}</small><p>{m.text}</p></article>)}</div>}
    </>}
    <p role="status">{busy?(zh?'正在加载…':'Loading…'):message}</p>
  </section>;
}

