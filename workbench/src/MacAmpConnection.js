// Settings card for the MAC-AMP link and OpenAI key (owner mode only). Written without JSX so it
// can be syntax-checked on its own. Both fields are password inputs and are cleared after saving.
import {createElement as h,useCallback,useEffect,useState} from 'react';
import {Button} from './Button';
import {OWNER_STATUS_EVENT,clearMacAmpConnection,describeMacAmp,readMacAmpConnection,saveMacAmpConnection,startMacAmp,stopMacAmp} from './ownerMacAmp.js';

function notifyOwnerStatus(){
  try{globalThis.dispatchEvent?.(new Event(OWNER_STATUS_EVENT));}catch{/* ignore */}
}

export function MacAmpConnection(){
  const [status,setStatus]=useState(null);
  const [link,setLink]=useState('');
  const [apiKey,setApiKey]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const run=useCallback(async action=>{
    setBusy(true);setError('');
    try{const next=await action();setStatus(next);setLink('');setApiKey('');notifyOwnerStatus();}
    catch(e){setError(e instanceof Error?e.message:'The MAC-AMP connection could not be updated.');}
    finally{setBusy(false);}
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    readMacAmpConnection(globalThis.fetch,controller.signal).then(setStatus).catch(()=>{});
    return()=>controller.abort();
  },[]);
  const starting=status?.launcher?.state==='starting';
  useEffect(()=>{
    if(!starting)return undefined;
    const timer=setInterval(()=>{readMacAmpConnection().then(next=>{setStatus(next);if(next.ready||next.launcher.state!=='starting')notifyOwnerStatus();}).catch(()=>{});},3000);
    return()=>clearInterval(timer);
  },[starting]);
  if(!status||!status.enabled)return null;
  const managed=status.launcher.available;
  const field=(label,value,set,placeholder)=>h('label',{className:'ab-field'},h('span',null,label),
    h('input',{type:'password',autoComplete:'off',autoCapitalize:'none',spellCheck:false,placeholder,value,
      onChange:event=>set(event.target.value)}));
  return h('form',{className:'api-key-form','aria-label':'MAC-AMP connection',onSubmit:event=>{
      event.preventDefault();
      if(!busy&&(link.trim()||apiKey.trim()))void run(()=>saveMacAmpConnection(globalThis.fetch,{link,apiKey}));
    }},
    h('strong',null,'MAC-AMP connection'),
    h('p',{className:'muted'},'Paste the local link MAC-AMP prints when it starts, and an OpenAI key for it. '
      +'Both are kept in this app\u2019s memory only and are cleared when the app stops.'),
    !managed&&field('MAC-AMP link',link,setLink,status.linkSet?'Link set. Paste a new one to replace it':'http://127.0.0.1:\u2026/#access_token=\u2026'),
    field('OpenAI key for MAC-AMP',apiKey,setApiKey,status.keySet?'Key set. Enter a replacement key':'Enter API key'),
    h('div',{className:'api-key-actions'},
      h(Button,{type:'submit',primary:true,disabled:busy||!(link.trim()||apiKey.trim())},'Save'),
      h(Button,{type:'button',disabled:busy,onClick:()=>void run(()=>readMacAmpConnection())},'Check connection'),
      managed&&status.launcher.state!=='running'&&h(Button,{type:'button',disabled:busy||starting,onClick:()=>void run(()=>startMacAmp())},'Start MAC-AMP'),
      managed&&(status.launcher.state==='running'||starting)&&h(Button,{type:'button',disabled:busy,onClick:()=>void run(()=>stopMacAmp())},'Stop MAC-AMP'),
      (status.linkSet||status.keySet)&&h(Button,{type:'button',disabled:busy,onClick:()=>void run(()=>clearMacAmpConnection())},'Disconnect')),
    error&&h('p',{role:'alert',className:'ac-error'},error),
    h('p',{className:'api-key-feedback',role:'status'},describeMacAmp(status)));
}
