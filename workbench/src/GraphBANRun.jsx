import React,{useEffect,useRef,useState} from 'react';
import {Button} from './App';
import {DatasetPicker} from './DatasetUse';
import {datasetStore} from './datasetStore';
import {chatModelBridge} from './desktopPreview';
import {graphbanDatasetInput,graphbanInput} from './graphbanInput';
import {GraphBANPanel} from './GraphBANResult';
import {useLocale} from './i18n';
import './model-demo.css';

const request=(action,params={})=>chatModelBridge().postMessage({action,model:'graphban',...params});

export function GraphBANRun(){
 const {language}=useLocale(),zh=language==='zh';
 const [smiles,setSmiles]=useState(''),[setup,setSetup]=useState(null),[error,setError]=useState('');
 const [result,setResult]=useState(null),[picker,setPicker]=useState(false),[busy,setBusy]=useState(false);
 const runID=useRef(null);
 useEffect(()=>{
  let current=true;
  let timer;
  async function poll(){
   try{
    const value=await request('modelSetupStatus');
    if(current)setSetup(value);
   }catch(error){if(current)setError(error.message);}
   if(current)timer=setTimeout(poll,2000);
  }
  void poll();
  return ()=>{current=false;clearTimeout(timer);};
 },[]);
 async function prepare(){
  setError('');
  try{setSetup(await request('prepareLocalModel'));}catch(error){setError(error.message);}
 }
 async function run(event){
  event.preventDefault();
  setError('');
  let input;
  try{input=graphbanInput(smiles);}catch(error){setError(error.message);return;}
  const callID=crypto.randomUUID();
  runID.current=callID;
  setResult(null);setBusy(true);
  try{
   setResult(await request('runModel',{callID,request:JSON.stringify({location:'local',smiles:input})}));
  }catch(error){setError(error.message?.split('|').at(-1)||String(error));}
  finally{runID.current=null;setBusy(false);}
 }
 async function cancel(){
  try{await request('cancelModel',{callID:runID.current});}
  catch(error){setError(error.message);}
 }
 async function pick(meta){
  setPicker(false);setError('');
  try{setSmiles(graphbanDatasetInput(await datasetStore.load(meta.id)));}
  catch(error){setError(error.message);}
 }
 return <section className="graphban-run">
  <form onSubmit={run}>
   <div className="mr-head">
    <h2>{zh?'GraphBAN 本机筛选':'Run GraphBAN on this Mac'}</h2>
    <span>{zh?'靶点':'Target'} · {zh?'人类 PIN1':'Human PIN1'} (Q13526)</span>
   </div>
   <label htmlFor="graphban-smiles">{zh?'SMILES（每行一条，最多 100 条）':'SMILES (one per line, up to 100)'}</label>
   <textarea id="graphban-smiles" className="mdemo-smiles" value={smiles} onChange={event=>setSmiles(event.target.value)}
    spellCheck={false} placeholder={'CCO\nO=C(O)c1ccccc1'} rows={5} disabled={busy}/>
   <div className="mr-foot">
    {!setup?.ready&&<Button primary type="button" onClick={prepare} disabled={!setup?.signedIn||setup?.busy}
     icon="Download">{zh?'准备运行环境':'Prepare environment'}</Button>}
    <Button type="button" icon="Database" onClick={()=>setPicker(true)} disabled={busy}>{zh?'从我的数据选择':'From my data'}</Button>
    <Button primary type="submit" icon="PlayerPlay" disabled={busy||!setup?.ready||!smiles.trim()}>{zh?'运行 GraphBAN':'Run GraphBAN'}</Button>
    {busy&&<Button type="button" icon="Square" onClick={cancel}>{zh?'停止':'Stop'}</Button>}
   </div>
   {!setup?.signedIn&&setup&&<p role="status">{zh?'请先登录桌面应用。':'Sign in to the desktop app first.'}</p>}
   {(setup?.progress||busy)&&<p role="status">{busy?(zh?'正在运行。首次运行会下载模型权重。':'Running. The first run downloads model weights.'):setup.progress}</p>}
   {(error||setup?.error)&&<p role="alert">{error||setup.error}</p>}
  </form>
  {picker&&<DatasetPicker zh={zh} onClose={()=>setPicker(false)} onPick={pick}/>}
  {result&&<GraphBANPanel key={result.runId} result={{raw:result}}/>}
 </section>;
}
