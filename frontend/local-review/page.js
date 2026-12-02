import {icon} from '../platform/shell.js';
import {createReviewClient} from './client.js';
const api = createReviewClient();
const $ = id => document.getElementById(id);
const words = {
 en:{kicker:'LOCAL WORKSPACE / REVIEW',title:'Local job review',subtitle:'Persistent records from the local review API.',refresh:'Refresh',notice:'Mock review only. No scientific model is invoked; results are synthetic and execution readiness is false.',jobs:'Job history',empty:'No jobs yet. Use the existing offline demo to create a queued mock record.',id:'Job ID',algorithm:'Algorithm',status:'Status',details:'Job details',select:'Select a job to inspect its review record.',resources:'Registered resource metadata',noResources:'No resource registrations.',reference:'Reference',field:'Input field',loading:'Connecting to local review API…',connected:'Connected · local mock review',disconnected:'Not connected',operation:'Operation',ready:'Execution ready',events:'Event history',warnings:'Warnings',issues:'Issues',result:'Synthetic result',none:'None',noResult:'No result recorded.',kind:'Kind',scientific:'Scientific output',message:'Message',complete:'Complete mock job',cancel:'Cancel queued mock job',cancelConfirm:'Cancel this queued mock job? This cannot be undone.',timeline:'Recorded lifecycle',origin:'Originating conversation',revision:'Request revision',noOrigin:'No linked conversation',unknownTime:'Timestamp not recorded',created:'Created',updated:'Last updated',completed:'Mock job completed.',failed:'Request failed',theme:'Light / dark',lang:'中文',false:'False'},
 zh:{kicker:'本地工作区 / 审查',title:'本地任务审查',subtitle:'来自本地审查 API 的持久化记录。',refresh:'刷新',notice:'仅模拟审查。不会调用科学模型；结果为模拟数据，不具备执行就绪状态。',jobs:'任务历史',empty:'暂无任务。请使用现有离线演示创建排队模拟记录。',id:'任务 ID',algorithm:'算法',status:'状态',details:'任务详情',select:'选择任务查看审查记录。',resources:'已注册资源元数据',noResources:'暂无资源注册。',reference:'引用',field:'输入字段',loading:'正在连接本地审查 API…',connected:'已连接 · 本地模拟审查',disconnected:'未连接',operation:'操作',ready:'执行就绪',events:'事件历史',warnings:'警告',issues:'问题',result:'模拟结果',none:'无',noResult:'暂无结果。',kind:'类型',scientific:'科学输出',message:'消息',complete:'完成模拟任务',cancel:'取消排队的模拟任务',cancelConfirm:'取消此排队的模拟任务？此操作无法撤销。',timeline:'任务状态记录',origin:'来源对话',revision:'请求版本',noOrigin:'无关联对话',unknownTime:'未记录时间',created:'创建时间',updated:'更新时间',completed:'模拟任务已完成。',failed:'请求失败',theme:'浅色 / 深色',lang:'EN',false:'否'}
};
function read(key, fallback){try{return localStorage.getItem(key)||fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,value);}catch{}}
let language=read('local-review-language','en')==='zh'?'zh':'en';
let theme=read('local-review-theme','dark')==='light'?'light':'dark';
let jobs=[], resources=[], selected=null, details=null, busy=false, online=false, error='', connection='loading';
const t=key=>words[language][key]||key;
const element=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);return el;};
const cell=(row,text)=>row.append(element('td',text??'—'));
function applyTheme(){document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;save('local-review-theme',theme);}
function render(){
 document.documentElement.lang=language==='zh'?'zh-CN':'en';document.title=`HU LAB · ${t('title')}`;
 document.querySelectorAll('[data-text]').forEach(el=>el.textContent=t(el.dataset.text));
 $('theme').innerHTML=icon('sun');$('theme').setAttribute('aria-label',t('theme'));$('language').textContent=t('lang');$('connection').textContent=t(connection);$('connection').dataset.state=connection;$('error').hidden=!error;$('error').textContent=error?`${t('failed')}: ${error}`:'';$('refresh').disabled=busy;
 $('job-rows').replaceChildren();$('resource-rows').replaceChildren();
 $('job-table').hidden=!jobs.length;$('empty').hidden=!online||jobs.length>0;
 for(const job of jobs){const row=element('tr');const td=element('td');const button=element('button',job.job_id);button.type='button';button.className='review-job-link';button.setAttribute('aria-pressed',String(job.job_id===selected));button.disabled=busy;button.addEventListener('click',()=>inspect(job.job_id));td.append(button);row.append(td);cell(row,job.algorithm_id);cell(row,job.status);$('job-rows').append(row);}
 $('resource-table').hidden=!resources.length;$('resource-empty').hidden=!online||resources.length>0;
 for(const resource of resources){const row=element('tr');cell(row,resource.reference);cell(row,resource.algorithm_id);cell(row,resource.input_field);$('resource-rows').append(row);}
 const panel=$('job-details');panel.replaceChildren();panel.hidden=!details;$('selection').hidden=!!details;
 if(!details)return;
 const {job,events,result,timeline}=details;
 function fields(items){const dl=element('dl');for(const [label,value] of items)dl.append(element('dt',t(label)),element('dd',value??'—'));panel.append(dl);}
 function list(label,values,ordered=false){panel.append(element('h3',t(label)));if(!values.length){panel.append(element('p',t('none')));return;}const ul=element(ordered?'ol':'ul');values.forEach(value=>ul.append(element('li',value)));panel.append(ul);}
 fields([['id',job.job_id],['algorithm',job.algorithm_id],['operation',job.operation],['status',job.status],['ready',t('false')]]);
 fields([['created',timeline.created_at],['updated',timeline.updated_at],['origin',timeline.origin?.conversation_id??t('noOrigin')],['revision',timeline.origin?.revision]]);
 list('timeline',timeline.events.map(event=>`${event.status} · ${event.recorded_at??t('unknownTime')}`),true);list('issues',job.issues||[]);list('warnings',job.warnings||[]);
 panel.append(element('h3',t('result')));if(result)fields([['kind',result.kind],['scientific',t('false')],['message',result.message]]);else panel.append(element('p',t('noResult')));
 if(job.status==='queued_mock'){const button=element('button',t('complete'));button.id='complete';button.type='button';button.className='review-button';button.disabled=busy||!online;button.addEventListener('click',complete);panel.append(button);const cancelButton=element('button',t('cancel'));cancelButton.type='button';cancelButton.id='cancel';cancelButton.className='review-button';cancelButton.disabled=busy||!online;cancelButton.addEventListener('click',cancel);panel.append(cancelButton);}
}
function checkJob(job){if(job?.execution_ready!==false||(job.result!==null&&job.result?.scientific_output!==false))throw new Error('Unexpected non-mock review record');return job;}
async function loadDetails(id){const [job,events,result,timeline]=await Promise.all([api.job(id),api.events(id),api.results(id),api.timeline(id)]);checkJob(job);if(job.job_id!==id||events.job_id!==id||result.job_id!==id||result.execution_ready!==false||(result.result!==null&&result.result?.scientific_output!==false)||!Array.isArray(events.events))throw new Error('Unexpected review response');if(timeline.job_id!==id||timeline.execution_ready!==false||timeline.scientific_output!==false||timeline.status!==job.status||!Array.isArray(timeline.events)||JSON.stringify(timeline.events.map(e=>e.status))!==JSON.stringify(job.events)||JSON.stringify(events.events)!==JSON.stringify(job.events)||JSON.stringify(result.result)!==JSON.stringify(job.result))throw new Error('Job changed while loading. Refresh and inspect again.');return {job,events:events.events,result:result.result,timeline};}
async function refresh(preferred=selected){
 if(busy)return;busy=true;error='';online=false;connection='loading';details=null;jobs=[];resources=[];render();
 try{const [health,jobList,resourceList]=await Promise.all([api.health(),api.jobs(),api.resources()]);if(health.status!=='ok'||health.mode!=='mock_review'||health.execution_ready!==false||!Array.isArray(jobList)||!Array.isArray(resourceList))throw new Error('Unexpected review API response');jobs=jobList.map(checkJob);resources=resourceList;selected=jobs.some(job=>job.job_id===preferred)?preferred:null;online=true;connection='connected';if(selected)details=await loadDetails(selected);}
 catch(e){error=e.message;connection='disconnected';online=false;jobs=[];resources=[];details=null;selected=null;}finally{busy=false;render();}
}
async function inspect(id){if(busy||!online)return;busy=true;error='';selected=id;details=null;render();try{details=await loadDetails(id);}catch(e){error=e.message;}finally{busy=false;render();}}
async function complete(){if(busy||!online||details?.job.status!=='queued_mock')return;const id=selected;busy=true;error='';render();try{checkJob(await api.complete(id));busy=false;await refresh(id);}catch(e){error=e.message;details=null;busy=false;render();}}
async function cancel(){if(busy||!online||details?.job.status!=='queued_mock'||!window.confirm(t('cancelConfirm')))return;const id=selected;busy=true;error='';render();try{checkJob(await api.cancel(id));busy=false;await refresh(id);}catch(e){error=e.message;details=null;busy=false;render();}}
$('theme').addEventListener('click',()=>{theme=theme==='dark'?'light':'dark';applyTheme();});$('language').addEventListener('click',()=>{language=language==='en'?'zh':'en';save('local-review-language',language);render();});$('refresh').addEventListener('click',()=>refresh());
applyTheme();render();refresh();
