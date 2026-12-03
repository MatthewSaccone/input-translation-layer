import {createReviewClient} from '../local-review/client.js';
import {observedResults,observedResultLines} from './observed-results.js';
import {renderMacTableDemo,renderRlObservation} from './result-cards.js';
import {readReferences,saveReference,renderSavedReferences} from './saved-observations.js';
import {databaseReferences,renderDatabaseReferences} from './database-observations.js';
import {defaultTurnAction,displayCommand,reviewPresentation,recoveryState} from './simple-flow.js';
import {informationCommand,informationReply} from './conversation-help.js';
import {readInformation,saveInformation,clearDraft,promoteDraft,informationExchanges} from './information-history.js';
import {readPreference,writePreference,historyView} from './conversation-manager.js';
const api=createReviewClient();const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;};
let busy=false,online=false,capabilities=null,epoch=0,conversation=null,recovery=null;
let conversationRows=[];
let initialModel=new URLSearchParams(location.search).get('model');
function theme(value){document.documentElement.dataset.theme=value;document.documentElement.style.colorScheme=value;try{localStorage.setItem('local-review-theme',value);}catch{}}
let initial='dark';try{initial=localStorage.getItem('local-review-theme')==='light'?'light':'dark';}catch{}theme(initial);
$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='dark'?'light':'dark');
function setBusy(value){busy=value;$('prompt').readOnly=busy;$('send').disabled=busy||!online||recovery!==null;$('send').textContent=busy?'Please wait…':'Send ↑';$('inspect-observed-results').disabled=busy||!online||recovery!==null;$('mac-table-demo').disabled=busy||recovery!==null;$('new-chat').disabled=busy||recovery!==null;$('refresh').disabled=busy;$('conversation-select').disabled=busy||!online||recovery!==null;$('turn-action').disabled=busy||!online;updateManagementControls();document.querySelectorAll('.action').forEach(b=>b.disabled=busy||!online||(recovery!==null&&b.dataset.recovery!=='true')||b.dataset.used==='true');}
function scroll(){const list=$('conversation');list.scrollTop=list.scrollHeight;}
function addMessage(role){$('welcome').hidden=true;const message=el('article',undefined,`message ${role}`);message.append(el('div',role==='user'?'You':'Research assistant','speaker'));const bubble=el('div',undefined,'bubble');message.append(bubble);$('conversation').append(message);scroll();return bubble;}
function note(text){const b=addMessage('assistant');b.append(el('p',text));scroll();}
function rememberInformation(prompt){
 try{const id=conversation?.id??null;saveInformation(id===null?sessionStorage:localStorage,id,prompt,conversation?.turns?.at(-1)?.revision??0);return true;}
 catch{return false;}
}
function loadInformation(record){
 try{const id=record?.id??null;return informationExchanges(readInformation(id===null?sessionStorage:localStorage,id),record?.turns??[]);}
 catch{return {byAnchor:new Map(),omitted:0,unavailable:true};}
}
function showInformationAt(history,anchor){for(const item of history.byAnchor.get(anchor)??[]){const b=addMessage('user');b.append(el('p',item.prompt));note(item.reply);}}
function informationNotice(history){if(history.unavailable)note('Browser-local informational history could not be loaded. Saved review history is unaffected.');else if(history.omitted)note('Some local informational messages could not be matched to saved review history.');}
function restoreDraftInformation(){const history=loadInformation(null);resetMessages();showInformationAt(history,0);informationNotice(history);}
function details(parent,label,value){if(value===null||value===undefined)return;const d=el('details');d.append(el('summary',label),el('pre',typeof value==='string'?value:JSON.stringify(value,null,2)));parent.append(d);}
function messages(parent,label,items){if(!items?.length)return;parent.append(el('h3',label));const list=el('ul');for(const v of items)list.append(el('li',v));parent.append(list);}
function action(parent,label,fn){const button=el('button',label,'action');button.type='button';button.disabled=busy||!online;button.onclick=()=>fn(button);parent.append(button);return button;}
function validJob(job){if(job?.execution_ready!==false||(job.result!==null&&job.result?.scientific_output!==false))throw Error('Unexpected non-mock job record');return job;}
// Read-only inspector of the most recent server response. Approval remains in the conversation.
let output=null, outputTab='preview';
function setOutput(value){output=value;outputTab='preview';renderOutput();}
function renderOutput(){
 const target=$('output-content');target.replaceChildren();
 for(const button of document.querySelectorAll('[data-output]'))button.setAttribute('aria-pressed',String(button.dataset.output===outputTab));
 if(output?.tableDemo){$('output-status').textContent='Table demonstration';if(outputTab!=='preview'){target.append(el('p','No request or adapter belongs to this demonstration.','output-muted'));return;}renderMacTableDemo(target);return;}
 if(output?.observation){$('output-status').textContent='Standalone observation';if(outputTab!=='preview'){target.append(el('p','No request or adapter preview belongs to this standalone record.','output-muted'));return;}renderObservation(target,output.observation);return;}
 const data=output?.data, job=output?.job;
 $('output-status').textContent=output?.pending?'Reviewing':output?.error?'Review unavailable':job?job.status:data?data.preview.status:'Waiting for input';
 if(output?.pending||output?.error||(!data&&!job)){
  const empty=el('div',undefined,'output-empty');const mark=el('div','◇','output-mark');empty.append(mark,el('h3',output?.pending?'Reviewing request…':output?.error?'Preview unavailable':'Your request preview appears here'),el('p',output?.error??(output?.pending?'Waiting for the local translation pipeline.':'Send an example or a research request to inspect its structured parameters and validation.')));target.append(empty);return;
 }
 if(outputTab!=='preview'){
  const value=outputTab==='request'?data?.request:data?.preview?.yaml??data?.preview?.argument_preview;
  if(value===null||value===undefined){target.append(el('p','No '+(outputTab==='request'?'structured request':'adapter preview')+' is available for this record.','output-muted'));return;}
  target.append(el('pre',typeof value==='string'?value:JSON.stringify(value,null,2),'output-code'));return;
 }
 const fields=el('dl',undefined,'output-fields');
 const items=job?[['Algorithm',job.algorithm_id],['Operation',job.operation],['Status',job.status],['Execution ready','false']]:[['Algorithm',data.request.algorithm_id],['Operation',data.request.operation],['Validation',data.validation_valid?'Passed':'Blocked'],['Adapter',data.preview.status],['Execution ready','false']];
 for(const [label,value] of items)fields.append(el('dt',label),el('dd',value??'Unresolved'));
 target.append(fields);
 if(data&&!job){messages(target,'Issues',data.preview.issues);messages(target,'Resource issues',data.resource_issues);messages(target,'Warnings',data.preview.warnings);target.append(el('p',data.preview_id?'Approve the mock job in the conversation.':'This review is not eligible for mock queueing.','output-muted'));}
 if(job){messages(target,'Events',job.events);messages(target,'Issues',job.issues);messages(target,'Warnings',job.warnings);if(job.result)target.append(el('p',job.result.message),el('p','Scientific output: false','output-muted'));}
}
for(const button of document.querySelectorAll('[data-output]'))button.onclick=()=>{outputTab=button.dataset.output;renderOutput();};
renderOutput();
function renderObservation(target,record,interactive=false){
 renderRlObservation(target,record,{imagePreview:interactive,compact:interactive});
 if(interactive){const summary=el('details');const link=el('a','Open Experiments workspace');link.href='/workspace.html#experiment-results';summary.append(el('summary','Technical metadata'),el('pre',observedResultLines(record).join('\n')),link);target.append(summary);}
}
async function databaseReferenceGroup(explicit=false){
 const owner=conversation?.id;if(!owner)return;
 try{const refs=databaseReferences(await api.observationReferences(owner),owner);if(conversation?.id!==owner)return;if(refs.length||explicit)renderDatabaseReferences(addMessage('assistant'),refs);}
 catch{if(conversation?.id===owner)note('Database experiment references could not be loaded. Saved review history is unaffected.');}
}
function savedReferenceGroup(explicit=false){
 if(!conversation){if(explicit)note('Open a saved conversation to view its browser-local experiment references.');return;}
 try{const refs=readReferences(localStorage,conversation.id);if(refs.length||explicit)renderSavedReferences(addMessage('assistant'),refs);}
 catch{note('Browser-local experiment references could not be loaded. Saved review history is unaffected.');}
}
async function inspectObservedResults(prompt='Show previous RL-Diffusion results'){
 if(busy||!online||recovery)return;setBusy(true);
 try{
  const result=observedResults(await api.experimentResults());
  const user=addMessage('user');user.append(el('p',typeof prompt==='string'?prompt:'Show previous RL-Diffusion results'));
  const bubble=addMessage('assistant');
  bubble.append(el('p','Previous experiment · not a new run.','muted'));
  const owner=conversation?.id??null,viewEpoch=epoch;
  const referenceStatus=el('p',owner?'Viewing an experiment saves a browser-local bookmark. A saved inventory can also be attached to the chat.':'This view is temporary. Open a saved conversation to retain references.','muted');bubble.append(referenceStatus);
  if(!result.scanAvailable)bubble.append(el('p','The current directory scan is unavailable. Saved observations, if any, are historical.'));
  if(!result.savedAvailable)bubble.append(el('p','Saved experiment history is unavailable.'));
  if(result.truncated)bubble.append(el('p','The server returned a limited inventory; more records may exist.'));
  if(!result.records.length){bubble.append(el('p','No experiment observations were returned for the selected location. Open Experiments to inspect previous locations.'));const link=el('a','Open Experiments workspace');link.href='/workspace.html#experiment-results';bubble.append(link);setOutput(null);return;}
  const select=el('select');select.setAttribute('aria-label','Choose observed experiment');
  for(const record of result.records){const inv=record.current??record.saved;const option=el('option',`${record.run_id} · ${record.current?'current scan':'saved only'} · ${inv.artifact_count}/${inv.expected_count} non-empty files`);option.value=record.run_id;select.append(option);}
  const detail=el('section',undefined,'observed-result-card');if(result.records.length>1)bubble.append(select);else select.value=result.records[0].run_id;bubble.append(detail);
  let lastViewed=null;
  const display=()=>{if(viewEpoch!==epoch||(conversation?.id??null)!==owner)return;const record=result.records.find(r=>r.run_id===select.value);if(!record)return;detail.replaceChildren();renderObservation(detail,record,true);setOutput({observation:record});
   if(owner&&record!==lastViewed){try{saveReference(localStorage,owner,record);referenceStatus.textContent='Reference saved in this browser · availability will not be assumed on reopening.';lastViewed=record;}catch{referenceStatus.textContent='Reference could not be saved in this browser. This view is temporary.';}}
   if(owner&&record.savedReferenceToken){
    const status=el('p','Save the database’s last observed inventory, not the current scan.','muted');detail.append(status);
    action(detail,'Save historical reference to chat',async button=>{
     if(busy||!online||recovery||viewEpoch!==epoch||conversation?.id!==owner||select.value!==record.run_id)return;
     setBusy(true);
     try{databaseReferences(await api.attachObservationReference(owner,record.run_id,record.savedReferenceToken),owner);button.dataset.used='true';status.textContent='Historical reference saved in the local database.';}
     catch{status.textContent='Reference not confirmed. Reopen the experiment before saving again.';}
     finally{setBusy(false);}
    });
   }else if(owner){const link=el('a','Save observed runs in the experiment inventory first');link.href='/workspace.html#standalone-runs';detail.append(link);}
   scroll();};
  select.onchange=display;display();
 }catch(e){note('Experiment inspection unavailable: '+e.message);setOutput({error:'Experiment inspection unavailable'});}finally{setBusy(false);scroll();}
}
$('inspect-observed-results').onclick=inspectObservedResults;
function showMacDemo(prompt='Show MAC-AMP preview'){if(busy||recovery)return;const user=addMessage('user');user.append(el('p',typeof prompt==='string'?prompt:'Show MAC-AMP preview'));const bubble=addMessage('assistant');renderMacTableDemo(bubble,{controls:true,compact:true});bubble.append(el('p','Fixed preview · not a saved conversation turn.','muted'));setOutput({tableDemo:true});scroll();}
$('mac-table-demo').onclick=()=>showMacDemo();
function showJob(job,reviewData=null){validJob(job);setOutput({job,data:reviewData});const b=addMessage('assistant');b.append(el('p',job.status==='completed_mock'?'Mock review completed. No model was run.':job.status==='cancelled_mock'?'Mock review cancelled.':`Mock review: ${job.status}`));const info=el('details');info.append(el('summary','Mock job details'),el('p',job.job_id,'muted'));messages(info,'Events',job.events);messages(info,'Issues',job.issues);messages(info,'Warnings',job.warnings);b.append(info);
 if(job.status==='queued_mock')action(info,'Complete mock job',async button=>{if(busy||!online)return;setBusy(true);try{const result=validJob(await api.complete(job.job_id));button.dataset.used='true';showJob(result,reviewData);await refreshJobs();}catch(e){note(e.message);}finally{setBusy(false);scroll();}});
 if(job.status==='queued_mock')action(info,'Cancel queued mock job',async button=>{if(busy||!online||!window.confirm('Cancel this queued mock job? This cannot be undone.'))return;setBusy(true);try{const result=validJob(await api.cancel(job.job_id));button.dataset.used='true';showJob(result,reviewData);await refreshJobs();}catch(e){note(e.message);}finally{setBusy(false);scroll();}});scroll();}
function showPreview(data,b,approve,latest=true){
 const presentation=reviewPresentation(data);
 setOutput({data});const {eligible,issues}=presentation;
 b.replaceChildren(el('p',presentation.message));
 if(!eligible){if(issues.length){const list=el('ul');for(const issue of issues)list.append(el('li',issue));b.append(list);}if(presentation.next)b.append(el('p',presentation.next));}
 if(latest&&eligible&&data.request.algorithm_id==='mac_amp'){b.append(el('p','Below is a fixed interface example, not output from your request.','muted'));renderMacTableDemo(b,{controls:true,compact:true});}
 if(latest&&eligible&&data.request.algorithm_id==='rl_diffusion'){action(b,'View previous RL-Diffusion results',()=>inspectObservedResults());}
 // Keep optional diagnostic and explicitly approved mock functionality out of the normal conversation.
 const advanced=el('details');advanced.append(el('summary','Technical details (optional)'));
 if(eligible)messages(advanced,'Review limitations',data.preview.issues);messages(advanced,'Warnings',data.preview.warnings);details(advanced,'Structured request (JSON)',data.request);details(advanced,'Configuration preview (YAML)',data.preview.yaml);details(advanced,'Adapter review (JSON)',data.preview.argument_preview);
 if(eligible&&data.preview_id&&approve){action(advanced,'Approve & queue mock job',async button=>{if(busy||!online)return;setBusy(true);try{await approve();button.dataset.used='true';await refreshJobs();}catch(e){note(e.message);}finally{setBusy(false);scroll();}});}
 b.append(advanced);scroll();
}
function selectedResources(){return [...$('resources').querySelectorAll('input:checked')].map(e=>e.value);}
function count(){$('resource-count').textContent=`${selectedResources().length} selected`;}
async function refreshJobs(){const list=await api.jobs();if(!Array.isArray(list))throw Error('Invalid job list');$('jobs').replaceChildren();if(!list.length)$('jobs').append(el('p','No jobs yet.','muted'));for(const job of list.map(validJob).slice().reverse().slice(0,20)){const b=el('button',undefined,'job-link');b.type='button';b.append(el('span',`${job.algorithm_id??'Review'} · ${job.status}`),el('small',job.job_id));b.onclick=async()=>{if(busy||!online)return;setBusy(true);try{showJob(await api.job(job.job_id));}catch(e){note(e.message);}finally{setBusy(false);}};$('jobs').append(b);}}
async function connect(){if(busy)return;setBusy(true);online=false;$('connection').dataset.state='connecting';$('connection').textContent='Connecting…';try{const [health,caps,resources]=await Promise.all([api.health(),api.capabilities(),api.resources()]);if(health.status!=='ok'||health.execution_ready!==false||caps.execution_ready!==false||!['offline_fixture','local_ollama','openai_api'].includes(caps.mode)||!Array.isArray(resources)||!Array.isArray(caps.examples))throw Error('Unexpected backend response');capabilities=caps;const prior=selectedResources();$('resources').replaceChildren();if(!resources.length)$('resources').append(el('p','No resource metadata registered.','muted'));for(const r of resources){const label=el('label'),input=el('input');input.type='checkbox';input.value=r.reference;input.checked=prior.includes(r.reference);input.onchange=count;label.append(input,el('span',`${r.reference} · ${r.algorithm_id} / ${r.input_field}`));$('resources').append(label);}count();$('examples').replaceChildren();$('examples').hidden=caps.mode!=='offline_fixture';for(const example of caps.examples){const b=el('button');b.type='button';b.append(el('small','Example request'),el('span',example));b.onclick=()=>{$('turn-action').value=conversation?.turns?.length?'replace':'new';updateComposer();$('prompt').value=example;$('prompt').focus();};$('examples').append(b);}if(initialModel){const example=initialModel==='rl-diffusion'?caps.examples.find(x=>x==='Generate 20 small molecules'):initialModel==='mac-amp'?caps.examples.find(x=>x.startsWith('Generate antimicrobial peptides')):null;if(example&&!$('prompt').value)$('prompt').value=example;initialModel=null;}await refreshJobs();await refreshConversations();if(conversation){await openConversation(conversation.id);}else{let saved;try{saved=sessionStorage.getItem('hu-active-conversation');}catch{}if(saved&&conversationRows.some(row=>row.id===saved))await openConversation(saved);else restoreDraftInformation();}online=true;updateModes();$('connection').dataset.state='connected';$('connection').textContent='UI preview · Inference not connected';$('refresh').hidden=true;$('mode').textContent=caps.mode==='offline_fixture'?'Offline examples':caps.mode==='openai_api'?'OpenAI API':'Local Ollama';$('mode-description').textContent=caps.mode==='offline_fixture'?'Offline mode · exact examples only.': '';updateComposer();}catch(e){$('connection').dataset.state='disconnected';$('connection').textContent='Local runtime · Disconnected';$('refresh').hidden=false;$('mode').textContent='Unavailable';$('mode-description').textContent=e.message;$('jobs').replaceChildren(el('p','Backend unavailable.','muted'));$('resources').replaceChildren(el('p','Backend unavailable.','muted'));count();$('examples').replaceChildren();}finally{setBusy(false);}}
$('refresh').onclick=connect;function rememberConversation(){try{if(conversation)sessionStorage.setItem('hu-active-conversation',conversation.id);else sessionStorage.removeItem('hu-active-conversation');}catch{}}
function resetMessages(){epoch++;for(const m of $('conversation').querySelectorAll('.message'))m.remove();$('welcome').hidden=false;setOutput(null);}
function chooseResources(refs){$('resources').querySelectorAll('input').forEach(i=>i.checked=refs.includes(i.value));count();}
function updateModes(){const has=!!conversation?.turns?.length;const select=$('turn-action');for(const option of select.options){option.disabled=option.value!=='new'&&(!has||(option.value==='followup'&&!['local_ollama','openai_api'].includes(capabilities?.mode)));}select.value=defaultTurnAction(conversation?.turns,capabilities?.mode);updateComposer();}
function updateComposer(){const retry=$('turn-action').value==='retry';$('prompt').required=!retry;$('prompt').disabled=retry;$('prompt').placeholder=retry?'Retry the previous request…':$('turn-action').value==='followup'?'Reply with a clarification…':'Describe your research request…';$('composer-hint').textContent=retry?'Retry the last review with selected resources.':$('turn-action').value==='followup'?'Your reply refers to the previous request.':'';}
$('turn-action').onchange=updateComposer;
function updateManagementControls(){
 const disabled=busy||!online||recovery!==null;
 for(const id of ['chat-search','show-archived'])$(id).disabled=disabled;
 for(const id of ['chat-title','save-chat-title','archive-chat'])$(id).disabled=disabled||!conversation;
}
function renderChatSelector(){
 const rows=conversationRows.slice();
 // The current conversation may not yet be in the latest server listing.
 if(conversation){const i=rows.findIndex(row=>row.id===conversation.id);const current={id:conversation.id,title:conversation.title};if(i>=0)rows[i]=current;else rows.unshift(current);}
 const view=historyView(rows,id=>readPreference(localStorage,id),{query:$('chat-search').value,showArchived:$('show-archived').checked,active:conversation?.id??null});
 const select=$('conversation-select');select.replaceChildren(el('option','New conversation'));select.firstChild.value='';
 for(const row of view.entries){const option=el('option',row.title+(row.archived?' (archived)':''));option.value=row.id;select.append(option);}
 select.value=conversation?.id??'';
 $('chat-management-status').textContent=`${view.entries.length} shown · ${view.archivedCount} archived in recent history`+(view.unavailable?' · Some local preferences unavailable.':'');
}
function syncManagement(){
 let pref={title:'',archived:false};
 try{if(conversation)pref=readPreference(localStorage,conversation.id);}catch{/* Selector reports unreadable local preferences. */}
 $('chat-title').value=pref.title;$('archive-chat').textContent=pref.archived?'Restore chat':'Archive chat';renderChatSelector();updateManagementControls();
}
async function refreshConversations(){const rows=await api.conversations();if(!Array.isArray(rows))throw Error('Invalid conversation list');conversationRows=rows;syncManagement();}
$('chat-search').oninput=renderChatSelector;$('show-archived').onchange=renderChatSelector;
$('save-chat-title').onclick=()=>{
 if(busy||!online||recovery||!conversation)return;
 try{writePreference(localStorage,conversation.id,{title:$('chat-title').value});syncManagement();$('chat-management-status').textContent='Chat name saved in this browser.';}
 catch{$('chat-management-status').textContent='Could not save the name. Use up to 80 characters on one line and check browser storage.';}
};
$('archive-chat').onclick=()=>{
 if(busy||!online||recovery||!conversation)return;
 try{const {archived}=readPreference(localStorage,conversation.id);
 if(!archived&&!window.confirm('Archive this chat in this browser? It will stay open until you switch chats. Saved history and jobs are not deleted.'))return;
 writePreference(localStorage,conversation.id,{archived:!archived});syncManagement();$('chat-management-status').textContent=archived?'Chat restored to the normal list.':'Chat archived. Enable Include archived chats to find it again.';
 }catch{$('chat-management-status').textContent='Could not change archive status. Saved history is unaffected.';}
};
async function renderConversation(record){conversation=record;rememberConversation();resetMessages();syncManagement();const informationHistory=loadInformation(record);showInformationAt(informationHistory,0);for(const turn of record.turns){const b=addMessage('user');b.append(el('p',turn.prompt));const response=addMessage('assistant');const data={...turn.review,preview_id:turn.can_approve?String(turn.revision):null,message:turn.job_id?'Approved for mock review. Linked job appears below.':turn.review.eligible&&!turn.can_approve?'Superseded review. Only the latest eligible turn can be approved.':turn.review.message};showPreview(data,response,turn.can_approve?async()=>{await renderConversation(await api.approve(record.id,record.revision));await refreshConversations();}:null,turn===record.turns.at(-1));if(turn.job_id){try{showJob(await api.job(turn.job_id),data);}catch(e){note('Could not load linked job: '+e.message);}}showInformationAt(informationHistory,turn.revision);}informationNotice(informationHistory);await databaseReferenceGroup();savedReferenceGroup();updateModes();chooseResources(record.turns.at(-1)?.review?.eligible?[]:record.turns.at(-1)?.resource_refs??[]);if(record.turns.at(-1)?.review?.resource_issues?.length){$('advanced').open=true;$('resource-picker').open=true;}else if(record.turns.at(-1)?.review?.eligible){$('advanced').open=false;$('resource-picker').open=false;}scroll();}
async function openConversation(id){await renderConversation(await api.conversation(id));}
$('conversation-select').onchange=async()=>{if(busy||!online||recovery)return;const id=$('conversation-select').value;if(!id){clearChat();return;}setBusy(true);try{await openConversation(id);}catch(e){renderChatSelector();note(e.message);}finally{setBusy(false);}};
function clearChat(){conversation=null;rememberConversation();resetMessages();try{clearDraft(sessionStorage);}catch{note('Could not clear browser-local draft history.');}syncManagement();$('prompt').value='';chooseResources([]);updateModes();$('prompt').focus();}
$('new-chat').onclick=()=>{if(!busy&&!recovery)clearChat();};
function showRecovery(bubble){
 bubble.replaceChildren(el('p','The review response was interrupted. No new scientific results are available. Reload the saved conversation before sending another message.'));
 const button=action(bubble,'Reload conversation',async()=>{
  if(busy||!online||!recovery)return;
  const pending=recovery;setBusy(true);
  try{
   const saved=await api.conversation(pending.id);
   if(saved.id!==pending.id)throw Error('Unexpected conversation history');
   const state=recoveryState(saved,pending.revision);
   await renderConversation(saved);recovery=null;
   try{await refreshConversations();}catch{/* History itself was reloaded. */}
   note(state==='unchanged'?'Saved history has not changed. Check your request and send it again if needed.':'Saved history was reloaded. Check the conversation before sending another request.');
  }catch(error){
   const retry=addMessage('assistant');showRecovery(retry);
  }finally{setBusy(false);scroll();}
 });
 button.dataset.recovery='true';
}
$('composer').onsubmit=async e=>{
 e.preventDefault();if(!online||busy||recovery)return;
 const mode=$('turn-action').value;const prompt=mode==='retry'?'Retry with selected resources':$('prompt').value.trim();if(!prompt)return;
 const display=mode==='retry'?null:displayCommand(prompt);if(display){$('prompt').value='';if(display==='mac_preview')showMacDemo(prompt);else if(display==='saved_references'){const b=addMessage('user');b.append(el('p',prompt));setBusy(true);try{await databaseReferenceGroup(true);savedReferenceGroup(true);}finally{setBusy(false);}}else await inspectObservedResults(prompt);return;}
 // Local informational replies do not consume a clarification or mutate saved review state.
 const information=mode==='retry'?null:informationCommand(prompt);
 if(information){const reply=informationReply(information,conversation?.turns);if(reply){const b=addMessage('user');b.append(el('p',prompt));note(reply);if(!rememberInformation(prompt))note('This informational exchange could not be saved in this browser.');$('prompt').value='';scroll();return;}}
 const refs=selectedResources();$('resource-picker').open=false;setBusy(true);setOutput({pending:true});
 const pendingUser=addMessage('user');pendingUser.append(el('p',prompt));const pendingAssistant=addMessage('assistant');pendingAssistant.append(el('p','Reviewing your request…'));
 let submitted=null,draftTransferFailed=false;
 try{
  if(!conversation){conversation=await api.createConversation();try{promoteDraft(sessionStorage,localStorage,conversation.id);}catch{draftTransferFailed=true;}}rememberConversation();
  submitted={id:conversation.id,revision:conversation.revision};
  const data=await api.turn(conversation.id,conversation.revision,prompt,refs,mode);
  if(data.id!==submitted.id||recoveryState(data,submitted.revision)!=='changed'||data.revision!==submitted.revision+1||data.turns.at(-1)?.revision!==data.revision||data.turns.at(-1)?.prompt!==prompt||data.turns.at(-1)?.action!==mode)throw Error('Unexpected conversation response');
  await renderConversation(data);if(draftTransferFailed)note('Draft informational history could not be fully attached to the saved conversation.');$('prompt').value='';
  // A failed history-list refresh must not turn a committed review into a failure.
  try{await refreshConversations();}catch{note('Your review is saved. The conversation list could not be refreshed.');}
 }catch(error){
  if(draftTransferFailed)note('Draft informational history could not be fully attached to the saved conversation.');
  setOutput({error:'Review unavailable'});
  if(submitted){recovery=submitted;const target=pendingAssistant.isConnected?pendingAssistant:addMessage('assistant');showRecovery(target);}
  else{pendingAssistant.replaceChildren(el('p','Could not start a conversation. Check the local application connection and try again.'));}
 }finally{setBusy(false);scroll();}
};
// Key native additions for frontend/chat/page.js
let nativeRuntime = { enabled: false, adapters: {} };

function renderNativeRun(target, run) {
  target.replaceChildren();
  const fields = el('dl', undefined, 'output-fields');
  for (const [label, value] of [
    ['Run ID', run.run_id ?? run.id],
    ['Algorithm', run.algorithm_id],
    ['Status', run.status],
    ['Output dir', run.output_dir ?? run.run_dir],
  ]) {
    if (value !== undefined && value !== null) {
      fields.append(el('dt', label), el('dd', String(value)));
    }
  }
  target.append(fields);
  if (Array.isArray(run.artifacts) && run.artifacts.length) {
    messages(target, 'Artifacts', run.artifacts.map(a => typeof a === 'string' ? a : `${a.name} (${a.size_bytes ?? 'n/a'} bytes)`));
  }
  if (run.summary || run.message) {
    target.append(el('p', run.summary ?? run.message));
  }
}

async function runNativeForTurn(conversationId, revision, reviewData, triggerButton) {
  if (busy || !online || recovery || !nativeRuntime.enabled) return;
  setBusy(true);
  setOutput({ pending: true });
  try {
    const result = await api.executeNative({
      conversation_id: conversationId,
      revision,
      algorithm_id: reviewData.request?.algorithm_id,
      operation: reviewData.request?.operation,
      request: reviewData.request,
      resource_refs: selectedResources(),
    });
    if (triggerButton) triggerButton.dataset.used = 'true';
    const bubble = addMessage('assistant');
    bubble.append(el('p', `Native execution (${result.algorithm_id ?? reviewData.request?.algorithm_id}): ${result.status ?? 'completed'}.`));
    const panel = el('div', undefined, 'readable-result');
    renderNativeRun(panel, result);
    bubble.append(panel);
    setOutput({ nativeRun: result, data: reviewData });
    await refreshConversations();
  } catch (err) {
    note(`Native execution failed: ${err.message}`);
    setOutput({ error: err.message });
  } finally {
    setBusy(false);
    scroll();
  }
}
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});connect();
