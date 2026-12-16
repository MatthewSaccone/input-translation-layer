'use strict';
const $=id=>document.getElementById(id);
let entries=[],clusters={},active='',busy=false;
function status(message){$('status').textContent=message;}
async function call(method,...args){const r=await window.alliance[method](...args);if(!r.ok)throw new Error(r.error);return r.value;}
function host(){ $('host').textContent=clusters[$('cluster').value]||''; }
function options(){const select=$('profiles');select.replaceChildren(new Option('New profile',''),...entries.map(p=>new Option(p.name,p.id)));select.value=active;}
function edit(id){active=id;const p=entries.find(e=>e.id===id);$('name').value=p?.name||'';$('username').value=p?.username||'';$('cluster').value=p?.cluster||Object.keys(clusters)[0]||'';$('key').value=p?.keyPath||'';$('account').value=p?.account||'';options();host();$('remove').disabled=!p;status('Not checked.');}
function action(fn){return async event=>{event?.preventDefault();if(busy)return;busy=true;for(const el of document.querySelectorAll('#form button,#form input,#form select,#profiles,#new'))el.disabled=true;try{await fn();}catch(e){status(e.message||'Operation failed.');}finally{busy=false;for(const el of document.querySelectorAll('#form button,#form input,#form select,#profiles,#new'))el.disabled=false;$('remove').disabled=!active;}};}
$('profiles').addEventListener('change',()=>edit($('profiles').value));$('new').addEventListener('click',()=>edit(''));$('cluster').addEventListener('change',()=>{host();status('Not checked.');});
$('pick').addEventListener('click',action(async()=>{const selected=await call('pick');if(selected)$('key').value=selected;}));
$('form').addEventListener('submit',action(async()=>{const name=$('name').value.trim();const before=new Set(entries.map(p=>p.id));entries=await call('save',{id:active,name,username:$('username').value.trim(),cluster:$('cluster').value,keyPath:$('key').value,account:$('account').value.trim()});edit(active||entries.find(p=>!before.has(p.id))?.id||'');status('Profile saved locally. Authentication not tested.');}));
$('remove').addEventListener('click',action(async()=>{if(!active)return;entries=await call('remove',active);edit('');status('Profile removed. SSH key file unchanged.');}));
$('check').addEventListener('click',action(async()=>{status('Checking TCP reachability…');const result=await call('check',$('cluster').value);status(`${result.host}:${result.port} — ${result.reason}.`);}));
action(async()=>{const data=await call('list');entries=data.entries;clusters=data.clusters;$('cluster').replaceChildren(...Object.keys(clusters).map(name=>new Option(name,name)));edit(entries[0]?.id||'');})().catch(()=>{});

let sessionState={phase:'disconnected',jobs:[]}, promptKey='', jobKey='', refreshing=false, lastRefresh=0, nextJob=0;
const finalStates=new Set(['COMPLETED','FAILED','CANCELLED','TIMEOUT','OUT_OF_MEMORY','NODE_FAIL','PREEMPTED','BOOT_FAIL','DEADLINE','REVOKED']);
function button(label,handler,disabled){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.addEventListener('click',handler);return b;}
function renderHpc(s){
  sessionState=s;const connected=s.phase==='connected', locked=s.phase!=='disconnected';
  $('hpc-status').textContent=`${s.phase.toUpperCase()} — ${s.message||''}${s.identity&&locked?' ('+s.identity.replace(/\n/g,' · ')+')':''}`;
  $('connect').disabled=locked||busy||!active||!entries.some(p=>p.id===active&&p.cluster==='Nibi'&&p.account);
  $('disconnect').disabled=!locked;
  for(const el of document.querySelectorAll('#form button,#form input,#form select,#profiles,#new'))el.disabled=locked||busy;
  $('remove').disabled=locked||busy||!active;
  $('submit-job').disabled=!connected;$('refresh-jobs').disabled=!connected;
  const auth=$('auth');auth.hidden=s.phase!=='authenticating';
  const key=auth.hidden?'':JSON.stringify(s.prompt);
  if(key!==promptKey){promptKey=key;$('auth-fields').replaceChildren();if(key){$('auth-title').textContent=s.prompt.title||'SSH authentication';$('auth-instructions').textContent=s.prompt.instructions||'';s.prompt.questions.forEach((q,i)=>{const label=document.createElement('label');label.textContent=q.text;const input=document.createElement('input');input.type=q.echo?'text':'password';input.autocomplete='off';input.maxLength=4096;input.id='challenge-'+i;label.htmlFor=input.id;$('auth-fields').append(label,input);});$('auth-fields').querySelector('input')?.focus();}}
  const jobs=$('jobs');const newJobKey=JSON.stringify([s.phase,active,s.profileId,s.jobs]);if(newJobKey===jobKey)return;jobKey=newJobKey;jobs.replaceChildren();
  for(const j of (s.profileId===active?s.jobs:[])){
    const row=document.createElement('article');row.className='job';const title=document.createElement('strong');title.textContent=`Job ${j.job} · ${j.state}`;const detail=document.createElement('p');detail.textContent=j.detail+' · '+new Date(j.submitted).toLocaleString();const actions=document.createElement('div');actions.className='actions';
    actions.append(button('Refresh',()=>hpcAction('status',j.job),!connected),button('Cancel',()=>hpcAction('cancel',j.job),!connected||finalStates.has(j.state)||j.state==='CANCELLING'),button('Download log',()=>hpcAction('download',j.job),!connected||!finalStates.has(j.state)));row.append(title,detail,actions);jobs.append(row);
  }
  if(!jobs.children.length){const p=document.createElement('p');p.textContent='No diagnostic jobs for this connection.';jobs.append(p);}
}
async function hpcCall(method,...args){$('hpc-error').textContent='';try{await call(method,...args);renderHpc(await call('hpcState'));}catch(e){$('hpc-error').textContent=e.message;}}
async function hpcAction(op,job){await hpcCall('hpcAction',op,job);}
$('connect').addEventListener('click',()=>hpcCall('hpcConnect',active));
$('disconnect').addEventListener('click',()=>hpcCall('hpcDisconnect'));
$('submit-job').addEventListener('click',()=>hpcAction('submit'));
$('refresh-jobs').addEventListener('click',async()=>{const jobs=sessionState.jobs;if(jobs.length)await hpcAction('status',jobs[nextJob++%jobs.length].job);else await hpcAction('list');});
$('auth').addEventListener('submit',async e=>{e.preventDefault();const inputs=[...$('auth-fields').querySelectorAll('input')];const answers=inputs.map(i=>i.value);inputs.forEach(i=>i.value='');await hpcCall('hpcAnswer',answers);answers.fill('');});
setInterval(async()=>{if(refreshing)return;refreshing=true;try{const s=await call('hpcState');renderHpc(s);if(s.phase==='connected'&&Date.now()-lastRefresh>=30000){lastRefresh=Date.now();const live=s.jobs.filter(j=>!finalStates.has(j.state));if(live.length)await hpcAction('status',live[nextJob++%live.length].job);else await hpcAction('list');}}catch(e){$('hpc-status').textContent=e.message;}finally{refreshing=false;}},1000);
