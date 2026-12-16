// Authenticated research turns. Same-origin only; the server decides what may run.
export async function readOwnerStatus(fetcher=globalThis.fetch,signal){
  const response=await fetcher('/api/hulab/owner-status',{method:'GET',credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)throw new Error('status unavailable');
  const data=await response.json();
  const cc=data&&typeof data.compute_canada==='object'&&data.compute_canada?data.compute_canada:{};
  return {chatAvailable:data?.chat_available===true,nativeExecution:data?.native_execution===true,
    algorithms:data&&typeof data.algorithms==='object'&&data.algorithms?data.algorithms:{},
    computeCanada:{available:cc.available===true,ready:cc.ready===true,reason:typeof cc.reason==='string'?cc.reason:''}};
}

export function newRequestId(random=globalThis.crypto){
  if(random?.randomUUID)return random.randomUUID();
  return Array.from({length:32},()=>Math.floor(Math.random()*16).toString(16)).join('');
}

// Throws an Error carrying the server's message and code, never a raw response body.
async function post(fetcher,path,method,body,fallback){
  const response=await fetcher(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let data=null;
  try{data=await response.json();}catch{data=null;}
  if(!response.ok){
    const error=new Error(typeof data?.error==='string'?data.error:fallback);
    error.status=response.status;error.code=typeof data?.code==='string'?data.code:'';
    throw error;
  }
  return data;
}

// Where this chat's runs happen: 'local' or 'compute_canada'. The server decides whether that is allowed.
export function setOwnerExecution(fetcher,chat,execution){
  return post(fetcher,'/api/hulab/owner-chats/'+encodeURIComponent(chat.id)+'/execution','PUT',{execution},'The run location could not be changed.');
}

// Confirm (or cancel) the Compute Canada plan the person was shown. The digest ties the click to that exact plan.
export function confirmOwnerPlan(fetcher,chat,language){
  const plan=chat.pendingPlan;
  return post(fetcher,'/api/hulab/owner-chats/'+encodeURIComponent(chat.id)+'/turns/'+encodeURIComponent(plan.turnId)+'/confirm','POST',
    {digest:plan.digest,language:language==='zh'?'zh':'en'},'The plan could not be submitted.');
}
export function declineOwnerPlan(fetcher,chat,language){
  const plan=chat.pendingPlan;
  return post(fetcher,'/api/hulab/owner-chats/'+encodeURIComponent(chat.id)+'/turns/'+encodeURIComponent(plan.turnId)+'/decline','POST',
    {language:language==='zh'?'zh':'en'},'The plan could not be cancelled.');
}

export async function sendOwnerTurn(fetcher,chat,text,language,requestId=newRequestId()){
  const response=await fetcher('/api/hulab/owner-chats/'+encodeURIComponent(chat.id)+'/turn',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({text,language:language==='zh'?'zh':'en',revision:chat.revision??0,request_id:requestId})
  });
  let data=null;
  try{data=await response.json();}catch{data=null;}
  if(!response.ok){
    const error=new Error(typeof data?.error==='string'?data.error:'The research request could not be submitted.');
    error.status=response.status;error.code=typeof data?.code==='string'?data.code:'';
    throw error;
  }
  return data;
}
