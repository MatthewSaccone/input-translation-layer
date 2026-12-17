// MAC-AMP connection for the signed-in owner. The link (which carries an access token) and the
// OpenAI key are sent to this app's own server and kept in its memory only. Nothing here stores
// them in the browser, and the server never sends either back.
const ENDPOINT='/api/hulab/macamp-connection';
export const OWNER_STATUS_EVENT='hulab-owner-status-change';

const LAUNCHER_STATES=['stopped','starting','running','failed'];
export function normalizeMacAmp(data){
  const d=data&&typeof data==='object'?data:{};
  const l=d.launcher&&typeof d.launcher==='object'?d.launcher:{};
  return {enabled:d.enabled===true,linkSet:d.link_set===true,keySet:d.key_set===true,ready:d.ready===true,
    reason:typeof d.reason==='string'&&d.reason?d.reason:'',
    launcher:{available:l.available===true,state:LAUNCHER_STATES.includes(l.state)?l.state:'stopped',
      detail:typeof l.detail==='string'?l.detail:''}};
}

async function call(fetcher,method,body,signal,path=''){
  const response=await fetcher(ENDPOINT+path,{method,credentials:'same-origin',cache:'no-store',signal,
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  let data=null;
  try{data=await response.json();}catch{data=null;}
  if(!response.ok){
    const error=new Error(typeof data?.error==='string'?data.error:'The MAC-AMP connection could not be updated.');
    error.status=response.status;throw error;
  }
  return normalizeMacAmp(data);
}

export const readMacAmpConnection=(fetcher=globalThis.fetch,signal)=>call(fetcher,'GET',null,signal);
export const clearMacAmpConnection=(fetcher=globalThis.fetch)=>call(fetcher,'DELETE',null);
export const startMacAmp=(fetcher=globalThis.fetch)=>call(fetcher,'POST',null,undefined,'/start');
export const stopMacAmp=(fetcher=globalThis.fetch)=>call(fetcher,'POST',null,undefined,'/stop');

// Only non-empty fields are sent, so saving one field never clears the other.
export function saveMacAmpConnection(fetcher=globalThis.fetch,{link='',apiKey=''}={}){
  const body={};
  if(link.trim())body.link=link.trim();
  if(apiKey.trim())body.api_key=apiKey.trim();
  if(!Object.keys(body).length)return Promise.reject(new Error('Enter the MAC-AMP link, the OpenAI key, or both.'));
  return call(fetcher,'PUT',body);
}

export function describeMacAmp(status){
  if(!status||!status.enabled)return '';
  const l=status.launcher||{};
  if(l.available){
    if(l.state==='starting')return 'Starting MAC-AMP. This can take a few minutes while its models load.';
    if(l.state==='failed')return 'MAC-AMP could not start'+(l.detail?': '+l.detail:'.');
    if(l.state==='stopped'&&!status.linkSet)return 'MAC-AMP is stopped. Press Start MAC-AMP.';
  }
  if(status.ready)return 'Connected: MAC-AMP is reachable and reports it is ready.';
  if(!status.linkSet&&!status.keySet)return 'Not connected. Enter the link MAC-AMP prints and an OpenAI key.';
  return status.reason||'Not ready.';
}
