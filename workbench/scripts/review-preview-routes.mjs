import {archivePath,archiveBody,cleanArchive} from './chat-archive-contract.mjs';
import {historyPath,cleanHistory} from './review-history-contract.mjs';
const host = '127.0.0.1:4173';
const allowedHosts = new Set([host,'localhost:4173']);
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://127.0.0.1:4173 ws://localhost:4173; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
const unavailable={error:'Unavailable in local review preview. No provider or native execution connection is configured.'};
export async function readOnlyRoute(req,res,next,fetcher=fetch){
  if(!allowedHosts.has(req.headers.host))return reply(res,403,{error:'Use the local preview address.'});
  if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)return reply(res,403,{error:'Foreign origin rejected.'});
  if(req.headers['sec-fetch-site']==='cross-site')return reply(res,403,{error:'Cross-site request rejected.'});
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',CSP);
  const route=(req.url||'').split('?')[0];
  if(route==='/api/auth/get-session' && req.method==='GET')return reply(res,200,{user:{id:'local-preview',name:'本地预览',email:'preview@example.invalid'}});
  if(route==='/api/auth/providers' && req.method==='GET')return reply(res,200,{google:false});
  if(route==='/manifest.json' && req.method==='GET')return reply(res,200,{format:'hu-lab.downloads',version:1,items:[]});
  if(route==='/api/platform/openai' && req.method==='GET')return reply(res,200,{configured:false});
  if(route==='/api/hulab/review-summary' && req.method==='GET' && req.url===route){
    try{
      const response=await fetcher('http://127.0.0.1:8765/summary',{method:'GET',redirect:'error',signal:AbortSignal.timeout(3000)});
      if(!response.ok)throw Error('unavailable');
      const data=await response.json();
      const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
      if(data.mode!=='review_only'||data.execution_enabled!==false||!['available','unavailable','not_present'].includes(data.storage))throw Error('unexpected response');
      return reply(res,200,{mode:'review_only',execution_enabled:false,storage:data.storage,saved_conversations:count(data.saved_conversations),mock_review_jobs:count(data.mock_review_jobs)});
    }catch{return reply(res,503,{error:'Local review summary unavailable.'});}
  }
  const history=historyPath(route);
  if(history && req.method==='GET' && req.url===route){
    if(req.headers['x-hulab-history']!=='1')return reply(res,403,{error:'Explicit local history request required.'});
    try{
      const response=await fetcher('http://127.0.0.1:8765'+history,{method:'GET',headers:{'X-HULAB-History':'1'},redirect:'error',signal:AbortSignal.timeout(3000)});
      if(!response.ok)throw Error('unavailable');
      return reply(res,200,cleanHistory(await response.json(),history));
    }catch{return reply(res,503,{error:'Local review history unavailable.'});}
  }
  const archive=archivePath(route);
  if(archive && req.url===route && (req.method==='GET'||(req.method==='POST'&&archive==='/chat-archive'))){
    if(req.headers['x-hulab-archive']!=='1')return reply(res,403,{error:'Explicit local archive request required.'});
    const token=process.env.HULAB_ARCHIVE_TOKEN;
    if(!token)return reply(res,503,{error:'Start the workbench with its local backend.'});
    let body;
    if(req.method==='POST'){
      try{body=await archiveBody(req);}catch{return reply(res,400,{error:'Invalid or oversized text snapshot.'});}
    }
    try{
      const response=await fetcher('http://127.0.0.1:8765'+archive,{method:req.method,headers:{'X-HULAB-Archive-Token':token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body}:{}),redirect:'error',signal:AbortSignal.timeout(5000)});
      if(response.status===409)return reply(res,409,{error:'Archive limit reached.'});
      if(!response.ok)throw Error('unavailable');
      return reply(res,200,cleanArchive(await response.json(),archive,req.method));
    }catch{return reply(res,503,{error:'Local chat archive unavailable.'});}
  }
  if(route.startsWith('/api/') || route.startsWith('/native/') || route==='/manifest.json')return reply(res,503,unavailable);
  if(!['GET','HEAD'].includes(req.method))return reply(res,405,{error:'Read-only preview.'});
  return next();
}
