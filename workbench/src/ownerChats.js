import {useEffect,useState,useCallback,useRef} from 'react';
import {readOwnerStatus,sendOwnerTurn,setOwnerExecution,confirmOwnerPlan,declineOwnerPlan} from './ownerTurns.js';
import {OWNER_STATUS_EVENT} from './ownerMacAmp.js';
export const ownerMode=import.meta.env.VITE_HULAB_OWNER==='true';
async function request(path,options={}){
  const response=await fetch(path,{credentials:'same-origin',...options});
  if(!response.ok){const e=Error('Local conversation service could not complete the request. Reload the conversation list.');e.status=response.status;throw e;}
  return response.json();
}
export function useOwnerChats(){
  const [list,setList]=useState([]),[loading,setLoading]=useState(ownerMode),[failed,setFailed]=useState(false);
  const sequence=useRef(0);
  const [status,setStatus]=useState(null);
  const reload=useCallback(async(quiet=false)=>{
    if(!ownerMode)return;
    const id=++sequence.current;if(!quiet){setLoading(true);setFailed(false);}
    try{const data=await request('/api/hulab/owner-chats');if(id===sequence.current)setList(data.chats);}
    catch{if(id===sequence.current&&!quiet)setFailed(true);}finally{if(id===sequence.current&&!quiet)setLoading(false);}
  },[]);
  useEffect(()=>{void reload();return()=>{sequence.current++;};},[reload]);
  const refreshStatus=useCallback(()=>readOwnerStatus().then(setStatus).catch(()=>setStatus({chatAvailable:false,nativeExecution:false,algorithms:{}})),[]);
  useEffect(()=>{
    if(!ownerMode)return;
    void refreshStatus();
    const onRefresh=()=>{void refreshStatus();};
    window.addEventListener('focus',onRefresh);
    window.addEventListener(OWNER_STATUS_EVENT,onRefresh);
    return()=>{
      window.removeEventListener('focus',onRefresh);
      window.removeEventListener(OWNER_STATUS_EVENT,onRefresh);
    };
  },[refreshStatus]);
  // While a native run is active, refresh quietly until the server records its outcome.
  useEffect(()=>{
    if(!ownerMode||!list.some(item=>item.runActive))return;
    const timer=setTimeout(()=>{void reload(true);},2000);
    return()=>clearTimeout(timer);
  },[list,reload]);
  const sendTurn=async(chat,text,language)=>{
    const updated=await sendOwnerTurn(globalThis.fetch,chat,text,language);
    setList(old=>[updated,...old.filter(item=>item.id!==updated.id)]);return updated;
  };
  const keep=updated=>{setList(old=>[updated,...old.filter(item=>item.id!==updated.id)]);return updated;};
  const setExecution=async(chat,execution)=>keep(await setOwnerExecution(globalThis.fetch,chat,execution));
  const confirmPlan=async(chat,language)=>keep(await confirmOwnerPlan(globalThis.fetch,chat,language));
  const declinePlan=async(chat,language)=>keep(await declineOwnerPlan(globalThis.fetch,chat,language));
  const selectAgent=async(chat,agent)=>{
    const updated=await request('/api/hulab/owner-chats/'+encodeURIComponent(chat.id)+'/agent',{
      method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({agent_id:agent.id,agent_name:agent.name,revision:chat.revision??0})
    });
    setList(old=>[updated,...old.filter(item=>item.id!==updated.id)]);return updated;
  };
  const remove=async(chat)=>{
    await request('/api/hulab/owner-chats/'+encodeURIComponent(chat.id),{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:chat.revision})});
    setList(old=>old.filter(item=>item.id!==chat.id));
  };
  return {list,loading,failed,reload,status,refreshStatus,sendTurn,setExecution,confirmPlan,declinePlan,get:id=>list.find(item=>item.id===id),selectAgent,remove,save:()=>false,saveFailed:false};
}
