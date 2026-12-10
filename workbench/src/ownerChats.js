import {useEffect,useState,useCallback,useRef} from 'react';
export const ownerMode=import.meta.env.VITE_HULAB_OWNER==='true';
async function request(path,options={}){
  const response=await fetch(path,{credentials:'same-origin',...options});
  if(!response.ok){const e=Error('Local conversation service could not complete the request. Reload the conversation list.');e.status=response.status;throw e;}
  return response.json();
}
export function useOwnerChats(){
  const [list,setList]=useState([]),[loading,setLoading]=useState(ownerMode),[failed,setFailed]=useState(false);
  const sequence=useRef(0);
  const reload=useCallback(async()=>{
    if(!ownerMode)return;
    const id=++sequence.current;setLoading(true);setFailed(false);
    try{const data=await request('/api/hulab/owner-chats');if(id===sequence.current)setList(data.chats);}
    catch{if(id===sequence.current)setFailed(true);}finally{if(id===sequence.current)setLoading(false);}
  },[]);
  useEffect(()=>{void reload();return()=>{sequence.current++;};},[reload]);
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
  return {list,loading,failed,reload,get:id=>list.find(item=>item.id===id),selectAgent,remove,save:()=>false,saveFailed:false};
}
