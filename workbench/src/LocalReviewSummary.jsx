import React,{useEffect,useState} from 'react';
import {useLocale} from './i18n';
import {Button} from './Button';
import {LegacyReviewHistory} from './LegacyReviewHistory';
import {ChatArchive} from './ChatArchive.jsx';

// Summary counts only; the separate history component loads original user messages on demand.
export function LocalReviewSummary(){
  const {language}=useLocale(), zh=language==='zh';
  const [summary,setSummary]=useState(null),[loading,setLoading]=useState(true);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setSummary(null);
    fetch('/api/hulab/review-summary',{signal:controller.signal,credentials:'same-origin'})
      .then(r=>{if(!r.ok)throw Error('unavailable');return r.json();})
      .then(value=>{if(!controller.signal.aborted)setSummary(value);})
      .catch(()=>{})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[revision]);
  const status=loading?(zh?'正在检查…':'Checking…'):!summary?(zh?'未连接':'Not connected'):
    summary.storage==='available'?(zh?'本地数据库可读取':'Local database available'):
    summary.storage==='not_present'?(zh?'尚无本地数据库':'No local database yet'):(zh?'数据库不可读取':'Database unavailable');
  return <><div className="platform-openai-availability" aria-live="polite">
    <strong>{zh?'本地审查系统':'Local review system'}</strong>
    <p className="muted">{zh?'本地界面预览；不会执行科研模型，也不会连接真实账户或 API 密钥。':'Local UI preview; no scientific execution, real account or provider API connection.'}</p>
    <p>{status}</p>
    {summary?.storage==='available'&&<p className="muted">{zh?'已保存的审查对话':'Saved review conversations'}: {summary.saved_conversations??'—'} · {zh?'模拟审查任务':'Mock review jobs'}: {summary.mock_review_jobs??'—'}</p>}
    <p className="muted">{zh?'旧版历史未迁移到新聊天。':'Legacy history has not been imported into the new chat.'}</p>
    <Button type="button" onClick={()=>setRevision(x=>x+1)}>{zh?'刷新':'Refresh'}</Button>
  </div><LegacyReviewHistory/><ChatArchive/></>;
}

