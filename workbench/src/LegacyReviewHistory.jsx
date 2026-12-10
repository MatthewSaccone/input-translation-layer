import React,{useEffect,useRef,useState} from 'react';
import {useLocale} from './i18n';
import {Button} from './Button';

// Separate, explicitly loaded local history. Never import into an active agent or replay a message.
export function LegacyReviewHistory(){
  const {language}=useLocale(), zh=language==='zh';
  const [list,setList]=useState(null),[detail,setDetail]=useState(null),[selected,setSelected]=useState(null);
  const [query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function load(id=null){
    pending.current?.abort();
    const controller=new AbortController();pending.current=controller;
    setBusy(true);setError(false);setDetail(null);setSelected(id);
    if(!id)setList(null);
    try{
      const response=await fetch('/api/hulab/history'+(id?'/'+id:''),{headers:{'X-HULAB-History':'1'},credentials:'same-origin',signal:controller.signal});
      if(!response.ok)throw Error('Unavailable');
      const value=await response.json();
      if(controller.signal.aborted)return;
      if(value.mode!=='review_only'||value.execution_enabled!==false||!['available','not_present','not_found','unavailable'].includes(value.storage))throw Error('Unexpected response');
      if(id)setDetail(value);else setList(value);
    }catch{if(!controller.signal.aborted)setError(true);}
    finally{if(!controller.signal.aborted)setBusy(false);}
  }
  function clear(){pending.current?.abort();setBusy(false);setList(null);setDetail(null);setSelected(null);setQuery('');setError(false);}
  const rows=(list?.conversations??[]).filter(x=>x.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function stateLabel(value){return value==='not_present'?(zh?'没有旧版数据库。':'No legacy database found.'):value==='not_found'?(zh?'找不到此对话。':'Conversation not found.'):(zh?'无法读取历史。':'History is unavailable.');}
  return <section className="platform-openai-availability legacy-review-history" aria-labelledby="legacy-review-heading">
    <strong id="legacy-review-heading">{zh?'旧版审查对话':'Saved review conversations'}</strong>
    <p className="muted">{zh?'只读历史。仅在您选择加载时读取本地记录，不会恢复或执行旧请求。':'Read-only local history. Loaded only when you choose; old requests are never resumed or executed.'}</p>
    <div className="legacy-history-actions"><Button type="button" onClick={()=>load()} disabled={busy}>{zh?'加载／刷新历史':'Load / refresh history'}</Button>
      {(list||busy||error)&&<Button type="button" onClick={clear}>{zh?'隐藏历史':'Hide history'}</Button>}</div>
    <div aria-live="polite">{busy&&<p>{zh?'正在加载…':'Loading…'}</p>}{error&&<p role="alert">{zh?'本地历史服务未连接。':'Local history service is not connected.'}</p>}</div>
    {list&&list.storage!=='available'&&<p>{stateLabel(list.storage)}</p>}
    {list?.storage==='available'&&<>
      <label className="ab-field"><span>{zh?'搜索已保存的对话':'Search saved conversations'}</span><input value={query} onChange={e=>setQuery(e.target.value)} /></label>
      <p className="muted">{zh?'最多显示最近 100 条对话。':'Showing up to the 100 most recent conversations.'}</p>
      {!rows.length&&<p>{zh?'没有匹配的对话。':'No matching conversations.'}</p>}
      <ul className="legacy-history-list">{rows.map(row=><li key={row.id}><button type="button" aria-pressed={selected===row.id} onClick={()=>load(row.id)}><strong>{row.title|| (zh?'未命名对话':'Untitled conversation')}</strong><small>{row.turn_count} {zh?'条消息':'saved user messages'} · {row.updated_at}</small></button></li>)}</ul>
    </>}
    {detail&&detail.storage!=='available'&&<p>{stateLabel(detail.storage)}</p>}
    {detail?.storage==='available'&&<div className="legacy-history-detail"><h3>{detail.conversation.title}</h3><p className="muted">{zh?'仅显示原始用户消息；不含助手输出、配置或执行结果。':'Original user messages only; assistant output, configurations and execution results are not included.'}</p>
      {!detail.turns.length&&<p>{zh?'没有已保存的消息。':'No saved messages.'}</p>}
      {detail.turns.map(turn=><article key={turn.revision}><small>{zh?'用户消息':'User message'} · {turn.revision}</small><p>{turn.prompt}</p>{turn.truncated&&<small>{zh?'消息已截断。':'Message truncated for display.'}</small>}</article>)}
    </div>}
  </section>;
}
