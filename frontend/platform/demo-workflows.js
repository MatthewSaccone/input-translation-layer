// Manual, fixed demonstration only. Refresh polls saved records, never advances them.
export const actionLabels={start:'Approve and start demo',advance:'Advance one stage',retry:'Retry failed demo stage',cancel:'Cancel demo'};
export const templateLabels={success:'Successful demonstration',recoverable_failure:'Failure and recovery demonstration'};
export function progress(record){return `${record.completed_stages}/${record.total_stages} stages completed`;}
export function elapsed(record){
 const ms=Date.parse(record.updated_at)-Date.parse(record.created_at);
 return Number.isFinite(ms)&&ms>=0?`${Math.floor(ms/1000)} s between first and latest recorded event`:'Unknown recorded duration';
}
export function renderDemoWorkflows(root,heading,client){
 root.innerHTML=heading;
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
 const controls=make('section',undefined,'detail-panel');root.append(controls);
 controls.append(make('h2','Create a demonstration'),make('p','Fixed non-scientific examples only. Each advance records a simulated stage transition; no model or background task runs.'));
 const select=make('select');select.setAttribute('aria-label','Demonstration template');
 for(const [value,label] of Object.entries(templateLabels)){const option=make('option',label);option.value=value;select.append(option);}
 const create=make('button','Create draft'),refresh=make('button','Refresh history');create.type=refresh.type='button';
 controls.append(select,create,refresh);
 const message=make('p','Loading history…');message.setAttribute('role','status');controls.append(message);
 const list=make('section');root.append(list);
 let disposed=false,busy=false,polling=false;
 const updateButtons=()=>{create.disabled=busy||polling;refresh.disabled=busy||polling;for(const button of list.querySelectorAll('button'))button.disabled=busy||polling;};
 function display(data){
  if(disposed)return;
  list.replaceChildren();
  if(!data.records.length)list.append(make('p','No demonstrations recorded yet.'));
  if(data.truncated)list.append(make('p','Showing the 50 most recently updated demonstrations.'));
  for(const record of data.records){
   const card=make('article',undefined,'detail-panel');list.append(card);
   card.append(make('h2',templateLabels[record.template]||'Demonstration'),make('p',record.workflow_id),make('p',`Status: ${record.status} · ${progress(record)}`),make('p',elapsed(record)));
   const bar=make('progress');bar.max=record.total_stages;bar.value=record.completed_stages;bar.setAttribute('aria-label','Recorded stage completion');card.append(bar);
   const stages=make('ol');for(const stage of record.stages)stages.append(make('li',`${stage.name} — ${stage.status}`));card.append(stages);
   if(record.error)card.append(make('p',`${record.error.code}: ${record.error.message}`));
   for(const action of record.allowed_actions){
    if(!Object.hasOwn(actionLabels,action))continue;
    const button=make('button',actionLabels[action]);button.type='button';button.onclick=()=>{if(action==='cancel'&&!window.confirm('Cancel this demonstration?'))return;mutate(()=>client.demoWorkflowAction(record.workflow_id,record.revision,action));};card.append(button);
   }
   const details=make('details');details.append(make('summary','Recorded event history'));
   const events=make('ol');for(const e of record.events)events.append(make('li',`${e.recorded_at} · ${e.event} · stage ${e.stage+1} · attempt ${e.attempt}`));details.append(events);card.append(details,make('p','Synthetic demonstration only — no scientific output.'));
  }
  updateButtons();
 }
 async function load(){if(disposed||busy||polling)return;polling=true;updateButtons();try{const data=await client.demoWorkflows();if(!disposed){display(data);message.textContent='History refreshed. No automatic stage advancement.';}}catch{if(!disposed)message.textContent='Unable to refresh history; existing records may be stale.';}finally{polling=false;if(!disposed)updateButtons();}}
 async function mutate(fn){if(disposed||busy||polling)return;busy=true;updateButtons();try{await fn();if(!disposed){display(await client.demoWorkflows());message.textContent='Demonstration record updated.';}}catch(e){if(!disposed)message.textContent=`Unable to update: ${e.message}. Refresh history before retrying.`;}finally{busy=false;if(!disposed)updateButtons();}}
 create.onclick=()=>mutate(()=>client.createDemoWorkflow(select.value));refresh.onclick=load;
 // Avoid periodic DOM replacement while the user is interacting with a card.
 const timer=setInterval(()=>{if(!root.contains(document.activeElement)&&!list.querySelector('details[open]'))load();},5000);
 load();return ()=>{disposed=true;clearInterval(timer);};
}
