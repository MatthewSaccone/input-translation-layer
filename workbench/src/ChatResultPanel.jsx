// Agent Chat result panel — 2026-11-27. A model run's molecules are shown beside the
// conversation, in that model's own result view (MosaResult / RLDiffusionResult).
// While it is open it takes the place of the Agent details column; on a narrow
// window it slides over the conversation instead.
import React from 'react';
import {Icon,IconButton} from './App';
import {useLocale} from './i18n';
import {resultView} from './modelResultViews';
import './model-result.css';

export function ChatResultPanel({panel,onClose,onEditCandidate,editDisabled}){
 const {language}=useLocale(),zh=language==='zh';
 const view=panel&&resultView(panel.model);
 if(!view)return null;
 const title=view.title[zh?'zh':'en'];
 const place={demo:zh?'界面演示':'UI demo',local:zh?'本机运行':'This Mac',cluster:zh?'Compute Canada':'Compute Canada'}[panel.result.source]||'';
 return <aside className="ac-result-panel" aria-label={title}>
  <header className="ac-result-head">
   <span className="ac-result-title"><Icon name="Atom" size={16}/><b>{title}</b>{place&&<em>{place}</em>}</span>
   <IconButton name="X" label={zh?'关闭结果':'Close result'} onClick={onClose}/>
  </header>
  <div className="ac-result-body"><view.Panel result={panel.result} mosaHandoff={panel.mosaHandoff}
   onEditCandidate={panel.model==='rl-diffusion'&&panel.result.source!=='demo'?onEditCandidate:undefined} editDisabled={editDisabled}/></div>
 </aside>;
}
