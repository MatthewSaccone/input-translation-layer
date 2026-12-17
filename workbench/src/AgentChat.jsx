// Agent Chat — 2026-11-04. Pick an agent from Agent Builder and chat with it;
// it carries out the task with its tools. Modelled on Syntara's chat: one
// streamed answer per turn, tool calls shown inline, research-model steps shown
// as cards the person confirms. OpenAI uses the platform's shared service.
import React,{useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Button,Icon,IconButton,Badge,useApp} from './App';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {AttachedNote,ChatAttachments,DatasetPicker,attachmentPrefix,splitAttachment} from './DatasetUse';
import {isDatasetFile} from './datasetImport.js';
import {datasetFromFile} from './datasetStore.js';
import {CHAT_FILE_ACCEPT,CHAT_IMAGE_ACCEPT,CHAT_UPLOAD_LIMIT,prepareChatUpload,removeChatUploads,saveChatUploads,uploadBytes} from './chatUploads.js';
import {AGENT_TEMPLATES,MOLECULE_DESIGN_TEMPLATE_ID,activateAgentTemplate,agentFromTemplate,useAgents,newId,toolById} from './agentStore';
import {resourceKey,useAcquiredResources} from './resourceInventory';
import {useDownloadedResources} from './useDownloadedResources';
import {useChats,blankChat,chatTitle,chatDisplayMessages,DIRECT_CHAT_ID,directChatAgent} from './chatStore';
import {useApiKey} from './apiKeys';
import {ownerMode,useOwnerChats} from './ownerChats.js';
import {researchDraftQuestions} from './researchDraftQuestions.js';
import {ApiKeyField,PlatformOpenAIAvailability} from './ModelSettings';
import {useRepositoryAuth} from './Repository';
import {platformOpenAINotConfigured} from './platformOpenAI';
import {configuredModelGroups} from './languageModels';
import {runAgentTurn,answerDecision,chatModel,errorText} from './agentRuntime';
import {useRouteId,download} from './AgentBuilder';
import {agentPortrait} from './agentPortrait';
import {ToolSteps,assistantParts,TOOL_LABELS,TOOL_ICONS} from './ChatSteps';
import {chatModelBridge} from './desktopPreview';
import {ChatOcean} from './ChatOcean';
import {ChatResultPanel} from './ChatResultPanel';
import {canEditDiffusionCandidate,saveMosaHandoff} from './moleculeDesign.js';
import './desktop-chat.css';

const STARTERS=['What can you do, and which tools will you use?','Check this molecule and calculate its properties: CC(=O)Oc1ccccc1C(=O)O','Compare aspirin and salicylic acid by Tanimoto similarity.'];
const MOSA_STARTERS=['Use MOSA to generate one drug-like candidate and show its structure and SMILES.','Use MOSA to generate three candidates and show their structures side by side.','Briefly introduce MOSA, then generate one candidate and explain the result with its structure.'];
const MOLECULE_DESIGN_STARTERS=['Sample 8 diverse molecules with RL-Diffusion, then validate and shortlist them.','Sample a batch of molecules and help me choose a starting candidate for MOSA.','Help me edit a molecule from my dataset with MOSA.'];
const OWNER_CHAT_AGENTS=new Set(['rl-diffusion-sampling','mac-amp-peptides']);
const OWNER_AGENT_ALGORITHMS={
 'rl-diffusion-sampling':'rl_diffusion',
 'resource-rl-diffusion-sampling':'rl_diffusion',
 'mac-amp-peptides':'mac_amp',
 'resource-mac-amp-peptides':'mac_amp',
};
const BUILTIN_CHAT_AGENTS=AGENT_TEMPLATES.filter(template=>template.startInChat||(ownerMode&&OWNER_CHAT_AGENTS.has(template.id)));
function readDirectModel(){try{return localStorage.getItem('hu-direct-chat-model')||'';}catch{return '';}}
function AgentPortrait({agent}){return <img className="ac-agent-avatar" src={agentPortrait(agent.id)} alt=""/>;}

// Tool results the model never answered (stopped turn) get a closing result so the history stays valid.
// A card still waiting for the person (`pending`) keeps the results of the calls that already ran.
function closeOpenCalls(messages,pending){
 const last=messages[messages.length-1];
 if(last?.role!=='assistant'||!Array.isArray(last.content))return messages;
 const calls=last.content.filter(b=>b.type==='tool_use');
 if(!calls.length)return messages;
 const done=Object.fromEntries((pending?.results||[]).map(r=>[r.tool_use_id,r]));
 return [...messages,{role:'user',content:calls.map(c=>done[c.id]||(c.id===pending?.id
  ?{type:'tool_result',tool_use_id:c.id,content:'The person did not answer the card and wrote a new message instead. Follow their message.',is_error:true}
  :{type:'tool_result',tool_use_id:c.id,content:'Stopped by the person before this tool ran.',is_error:true}))}];
}

function DesktopChatToolbar({sideOpen,toggleSide,newChat,title,subtitle}){
 return <header className="ac-desktop-header">
  <IconButton name="LayoutSidebarLeft" label="Conversations" className="icon-button ac-history-toggle" aria-controls="ac-conversations" aria-expanded={sideOpen} onClick={toggleSide}/>
  <div className="ac-desktop-title"><strong>{title}</strong><small>{subtitle}</small></div>
  <Button className="ac-desktop-new" icon="MessagePlus" onClick={newChat}>New chat</Button>
 </header>;
}

function ChatHistoryRow({chat,active,onOpen,onDelete,onExportAll}){
 const {t,language}=useLocale();
 const [menu,setMenu]=useState(false);
 const trigger=useRef(null);
 return <li className={'ac-chat-row'+(active?' active':'')} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false);}} onKeyDown={e=>{if(e.key==='Escape'){setMenu(false);trigger.current?.focus();}}}>
  <button type="button" className="ac-chat-open" aria-current={active?'page':undefined} onClick={onOpen}>{chatTitle(chat)||t('Untitled chat')}</button>
  <button ref={trigger} type="button" className="icon-button ac-chat-more" aria-label={t('Chat actions')+': '+(chatTitle(chat)||t('Untitled chat'))} aria-expanded={menu} aria-haspopup="menu" onClick={e=>{e.currentTarget.focus();setMenu(v=>!v);}}><Icon name="Dots" size={15}/></button>
  {menu&&<div className="ac-chat-actions" role="menu" aria-label={t('Chat actions')}>
   <button type="button" role="menuitem" onClick={()=>{download('hulab-chat.json',{format:'hu-lab.chats',version:1,chats:[chat]});setMenu(false);}}><Icon name="Download" size={14}/>{t('Export chat')}</button>
   <button type="button" role="menuitem" onClick={()=>{onExportAll();setMenu(false);}}><Icon name="Download" size={14}/>{t('Export all chats')}</button>
   <button type="button" role="menuitem" onClick={()=>{setMenu(false);onDelete();}}><Icon name="Trash" size={14}/>{t('Delete chat')}</button>
  </div>}
 </li>;
}

export function AgentChat({desktop=false}){
 const {t,language}=useLocale(),{navigate,routeState,notify}=useApp();
 const route=useRouteId('agent-chat')||'';
 const [routeAgent,routeChat]=route.split('/');
 const agents=useAgents(),browserChats=useChats(),ownerChats=useOwnerChats();
 const chats=ownerMode?ownerChats:browserChats;
 const direct=!routeAgent||routeAgent===DIRECT_CHAT_ID;
 const savedAgentChat=ownerMode&&routeChat?chats.get(routeChat):null;
 const draftIdentity=savedAgentChat?.isDraft&&savedAgentChat.agentId===routeAgent?savedAgentChat:null;
 const agent=direct?null:ownerMode&&draftIdentity?{id:draftIdentity.agentId,name:draftIdentity.agentName,description:'',model:'',instructions:'',tools:[]}:agents.get(routeAgent);
 const identity=direct?DIRECT_CHAT_ID:agent?.id;
 const [sideOpen,setSideOpen]=useState(()=>{
  if(!desktop)return false;
  try{return localStorage.getItem('hu-desktop-chat-history')!=='closed';}catch{return true;}
 });
 useEffect(()=>{if(desktop){try{localStorage.setItem('hu-desktop-chat-history',sideOpen?'open':'closed');}catch{/* Keep the layout in memory. */}}},[desktop,sideOpen]);
 const [searching,setSearching]=useState(false),[query,setQuery]=useState('');
 const [agentsExpanded,setAgentsExpanded]=useState(true),[recentExpanded,setRecentExpanded]=useState(!ownerMode);
 const [expandedAgents,setExpandedAgents]=useState(()=>new Set(routeAgent&&routeAgent!==DIRECT_CHAT_ID?[routeAgent]:[]));
 const [moreAgents,setMoreAgents]=useState(false),[recentLimit,setRecentLimit]=useState(20);
 const savedChat=routeChat?chats.get(routeChat):null;
 const chat=savedChat?.agentId===identity?savedChat:null;
 const q=query.trim().toLocaleLowerCase();
 const matches=c=>!q||chatTitle(c).toLocaleLowerCase().includes(q);
 const recent=chats.list.filter(c=>(c.agentId===DIRECT_CHAT_ID||agents.get(c.agentId)||(ownerMode&&c.isDraft))&&matches(c));
 const builtinAgents=BUILTIN_CHAT_AGENTS.map(template=>{
  const id='resource-'+template.id;
  return agents.get(id)||{id,name:t(template.name),template};
 });
 const allAgents=[...builtinAgents,...agents.list.filter(agent=>!builtinAgents.some(builtin=>builtin.id===agent.id))];
 const matchingAgents=allAgents.filter(a=>!q||a.name.toLocaleLowerCase().includes(q)||chats.list.some(c=>c.agentId===a.id&&matches(c)));
 const visibleAgents=q||moreAgents?matchingAgents:matchingAgents.slice(0,5);
 // Keep an in-flight new conversation mounted when it receives its saved id.
 const [token,setToken]=useState(0),created=useRef(null),pendingDraft=useRef(routeState?.composerDraft);
 const selectionEpoch=useRef(0),selectionPending=useRef(false);
 const [selecting,setSelecting]=useState(false);
 useEffect(()=>()=>{selectionEpoch.current++;},[]);
 const consumeDraft=useCallback(()=>{pendingDraft.current=null;},[]);
 const open=(a,c,draft=null)=>{
  selectionEpoch.current++;
  if(!desktop)setSideOpen(false);
  const id=a?.id||DIRECT_CHAT_ID;
  if(c&&c===routeChat&&id===identity)return;
  if(a&&c)setExpandedAgents(old=>new Set([...old,a.id]));
  pendingDraft.current=draft;created.current=null;
  if(!c)setToken(x=>x+1);
  navigate('agent-chat/'+id+(c?'/'+c:''));
 };
 const newChat=()=>open(null);
 async function selectAgent(id,draft,template,existing=null){
  if(ownerMode&&selectionPending.current)return;
  try{
   const selected=template?activateAgentTemplate(template,agents,t):agents.get(id);
   if(!selected)return;
   if(!ownerMode){open(selected,null,draft);return;}
   const target=existing||{id:newId('chat'),revision:0};
   if(existing&&(!existing.isDraft||existing.messages.length))return;
   selectionPending.current=true;setSelecting(true);
   const epoch=++selectionEpoch.current;
   const updated=await chats.selectAgent(target,selected);
   if(epoch===selectionEpoch.current)open(selected,updated.id,draft);
  }catch(error){notify(ownerMode?(language==='zh'?'无法保存 Agent 选择，请重新加载对话。':'Could not save agent selection. Reload conversations and try again.'):t(error.message));}
  finally{if(ownerMode){selectionPending.current=false;setSelecting(false);}}
 }
 const toggleSide=()=>setSideOpen(x=>!x);
 const removeChat=async c=>{
  if(ownerMode){
   if(!window.confirm(language==='zh'?'删除此本地对话？':'Delete this local conversation?'))return;
   try{await chats.remove(c);if(c.id===routeChat)newChat();}catch{notify(language==='zh'?'删除失败，请重新加载。':'Could not delete. Reload conversation history.');void chats.reload();}
   return;
  }
  if(chats.remove(c.id))void removeChatUploads(c.messages.flatMap(message=>message.uploads||[]));
  if(c.id===routeChat)newChat();
 };
 const renderChat=c=><ChatHistoryRow key={c.id} chat={c} active={c.id===routeChat} onOpen={()=>open(ownerMode&&c.isDraft?{id:c.agentId}:agents.get(c.agentId),c.id)} onDelete={()=>removeChat(c)} onExportAll={()=>download('hulab-chats.json',{format:'hu-lab.chats',version:1,chats:chats.list})}/>;
 const viewKey=routeChat&&routeChat!==created.current?routeChat:'new'+token;
 const toolbar=desktop&&<DesktopChatToolbar sideOpen={sideOpen} toggleSide={toggleSide} newChat={newChat} title={direct?'HU LAB':agent?.name} subtitle={chat&&!chat.isDraft?chatTitle(chat):t('New chat')}/>;
 if(ownerMode&&(chats.loading||chats.failed))return <div className="hub-page ab-page"><p role="status">{chats.failed?(language==='zh'?'无法加载本地对话。':'Could not load local conversations.'):(language==='zh'?'正在加载对话…':'Loading conversations…')}</p>{chats.failed&&<Button onClick={()=>chats.reload()}>{language==='zh'?'重试':'Retry'}</Button>}</div>;
 if(ownerMode&&routeChat&&!chat)return <div className="hub-page ab-page"><p>{language==='zh'?'找不到本地对话。':'Local conversation not found.'}</p><Button onClick={newChat}>{t('New chat')}</Button></div>;
 if(!direct&&!agent){
  const content=<div className="hub-page ab-page"><div className="tool-empty my-empty"><Icon name="Robot" size={34}/><h3>{t('This agent is not in your list')}</h3><p>{t('Agents are kept in this browser. It may have been removed, or created in another browser.')}</p><Button icon="ChevronLeft" onClick={()=>navigate('agent-chat')}>{t('Choose another agent')}</Button></div></div>;
  return desktop?<div className="ac-shell ac-no-agent">{toolbar}{content}</div>:content;
 }
 return <div className={'ac-shell'+(sideOpen?' has-history':'')+(direct?' ac-direct':'')}>
  {toolbar}
  {sideOpen&&<aside className="ac-side is-open" id="ac-conversations" aria-label={t('Agents and conversations')}>
   <div className="ac-side-brand"><b>HU LAB</b><IconButton name="Search" label="Search chats" onClick={()=>{setSearching(x=>!x);setQuery('');}}/></div>
   <Button className={'ac-new-chat'+(direct&&!routeChat?' active':'')} icon="MessagePlus" onClick={newChat}>{t('New chat')}</Button>
   {!ownerMode&&import.meta.env.VITE_LOCAL_REVIEW==='true'&&<Button className="ac-new-chat" onClick={()=>navigate('settings')}>{ownerMode?(language==='zh'?'本地资源与设置':'Local resources and settings'):(language==='zh'?'旧版对话':'Saved review history')}</Button>}
   {searching&&<label className="ac-side-search"><Icon name="Search" size={15}/><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setQuery('');setSearching(false);}}} placeholder={t('Search chats')} aria-label={t('Search chats')}/></label>}
   {/* Workspace reload is grouped with the other workspace options below. */}
   {chats.saveFailed&&<p className="ac-error" role="alert">{language==='zh'?'最新对话未能保存，请从对话菜单导出备份。':'The latest chats could not be saved. Export a backup from the chat menu.'}</p>}
   <div className="ac-side-heading"><button type="button" className="ac-section-toggle" aria-expanded={agentsExpanded} onClick={()=>setAgentsExpanded(x=>!x)}><h2>{t('Agents')}</h2><Icon name={agentsExpanded?'ChevronDown':'ChevronRight'} size={13}/></button><button type="button" className="ac-add-agent" onClick={()=>navigate('agent-builder/new')}><Icon name="Plus" size={13}/>{language==='zh'?'新 Agent':'New agent'}</button></div>
   {agentsExpanded&&<ul className="ac-agents">{visibleAgents.map(a=>{
    if(a.template)return <li key={a.id} className="ac-agent-row">
     <button type="button" className="ac-agent-toggle" onClick={()=>selectAgent(a.id,null,a.template)}>
      <AgentPortrait agent={a}/><span>{a.name}</span>
     </button>
    </li>;
    const expanded=expandedAgents.has(a.id)||Boolean(q),rows=chats.list.filter(c=>c.agentId===a.id&&matches(c));
    return <li key={a.id}>
     <div className="ac-agent-row">
      <button type="button" className={'ac-agent-toggle'+(a.id===identity?' active':'')} aria-expanded={expanded} aria-controls={'ac-agent-chats-'+a.id} onClick={()=>setExpandedAgents(old=>{const next=new Set(old);next.has(a.id)?next.delete(a.id):next.add(a.id);return next;})}><AgentPortrait agent={a}/><span>{a.name}</span></button>
      <IconButton className="icon-button ac-agent-new" name="Pencil" label={a.name+': '+t('New chat')} onClick={()=>ownerMode?selectAgent(a.id,null):open(a)}/>
     </div>
     {expanded&&<ul className="ac-agent-history" id={'ac-agent-chats-'+a.id}>{rows.map(renderChat)}</ul>}
    </li>;
   })}
   {!q&&matchingAgents.length>5&&<li><button type="button" className="ac-show-more" onClick={()=>setMoreAgents(x=>!x)}>{t(moreAgents?'Show fewer':'More agents')} {!moreAgents&&<span>({matchingAgents.length-5})</span>}<Icon name={moreAgents?'ChevronDown':'ChevronRight'} size={13}/></button></li>}
   </ul>}
   <div className="ac-side-heading ac-recent-heading"><button type="button" className="ac-section-toggle" aria-expanded={recentExpanded} onClick={()=>setRecentExpanded(x=>!x)}><h2>{t('Recent')}</h2><Icon name={recentExpanded?'ChevronDown':'ChevronRight'} size={13}/></button></div>
   {recentExpanded&&<ul className="ac-history">{recent.slice(0,q?recent.length:recentLimit).map(renderChat)}{!q&&recent.length>recentLimit&&<li><button type="button" className="ac-show-more" onClick={()=>setRecentLimit(x=>x+20)}>{t('Show more')}</button></li>}</ul>}
    {ownerMode&&<details className="ac-workspace-options">
     <summary>{language==='zh'?'工作区选项':'Workspace options'}</summary>
     {import.meta.env.VITE_LOCAL_REVIEW==='true'&&<Button className="ac-new-chat" onClick={()=>navigate('settings')}>{language==='zh'?'本地资源与设置':'Local resources and settings'}</Button>}
     <Button className="ac-new-chat" disabled={selecting} onClick={()=>chats.reload()}>{language==='zh'?'重新加载对话':'Reload conversations'}</Button>
    </details>}
  </aside>}
  {sideOpen&&!desktop&&<button type="button" className="ac-side-scrim" aria-label={language==='zh'?'关闭对话列表':'Close conversations'} onClick={()=>setSideOpen(false)}/>}
  <ChatView key={identity+'/'+viewKey} direct={direct} desktop={desktop} agent={agent} agents={agents.list} initialDraft={pendingDraft.current} onDraftConsumed={consumeDraft} onSelectAgent={selectAgent} selecting={selecting} chat={chat} chats={chats}
   sideOpen={sideOpen} toggleSide={toggleSide} newChat={newChat} onCreated={id=>{created.current=id;navigate('agent-chat/'+identity+'/'+id);}}/>
 </div>;
}

function MessageTime({value}){
 const {language}=useLocale();
 const date=new Date(value);
 if(!Number.isFinite(value)||!Number.isFinite(date.getTime()))return null;
 const locale=language==='zh'?'zh-CN':'en';
 const elapsed=Math.max(0,Date.now()-value);
 const [size,unit]=elapsed<3600000?[60000,'minute']:elapsed<86400000?[3600000,'hour']:[86400000,'day'];
 return <time className="ac-message-time" dateTime={date.toISOString()} title={date.toLocaleString(locale)}>{new Intl.RelativeTimeFormat(locale,{numeric:'auto'}).format(-Math.floor(elapsed/size),unit)}</time>;
}

function ChatView({direct,desktop,agent:savedAgent,agents,initialDraft,onDraftConsumed,onSelectAgent,selecting,chat,chats,sideOpen,toggleSide,newChat,onCreated}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const [chosenModel,setChosenModel]=useState(()=>chat?.model||(direct?readDirectModel():null));
 const agent=ownerMode?{id:direct?DIRECT_CHAT_ID:savedAgent.id,name:direct?'HU LAB':savedAgent.name,description:'',model:'',instructions:'',tools:[]}:direct?directChatAgent(chosenModel, chatModelBridge()?.localOnly):{...savedAgent,model:chosenModel??savedAgent.model};
 const [current,setCurrent]=useState(()=>chat||blankChat(newId('chat'),agent.id));
 const [settings,setSettings]=useState(false);
 // A model run's molecules, opened beside the conversation; it replaces the Agent details column.
 const [resultPanel,setResultPanel]=useState(null);
 const openSettings=()=>setSettings(true);
 const anthropicKey=useApiKey('anthropic');
 const {openAIConfigured,openAIRevision}=useRepositoryAuth();
 const modelGroups=configuredModelGroups({anthropic:Boolean(anthropicKey),openai:openAIConfigured===true});
 const modelSelect=useRef(null);
 const [draft,setDraft]=useState(initialDraft?.text||''),[busy,setBusy]=useState(false),[live,setLive]=useState(''),[stopped,setStopped]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [attached,setAttached]=useState(initialDraft?.attached||[]);
 const [mosaHandoff,setMosaHandoff]=useState(null);
 const [uploads,setUploads]=useState(initialDraft?.uploads||[]);
 const [uploadBusy,setUploadBusy]=useState(false),[uploadError,setUploadError]=useState(''),[ownerSending,setOwnerSending]=useState(false);
 const empty=!current.messages.length&&!busy;
 const canChooseModel=direct||!current.messages.length;
 const needsFirstKey=canChooseModel&&!modelGroups.length;
 const abort=useRef(null),log=useRef(null),input=useRef(null),ref=useRef(current);
 const followLatest=useRef(true);
 const mounted=useRef(false);
 useEffect(()=>{onDraftConsumed();},[onDraftConsumed]);
 // Owner mode: the server owns the conversation. Follow it so finished runs appear without a reload.
 useEffect(()=>{if(ownerMode&&chat){ref.current=chat;setCurrent(chat);}},[chat]);
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;abort.current?.abort();};},[]);
 useLayoutEffect(()=>{
  const field=input.current;
  if(!desktop||!field)return;
  field.style.height='auto';
  field.style.height=field.scrollHeight+'px';
 },[desktop,draft]);
 useLayoutEffect(()=>{
  const el=log.current;
  if(el&&followLatest.current)el.scrollTop=el.scrollHeight;
 },[current.messages.length,live,busy,stopped,notice,error]);
 const {model,provider}=chatModel(agent);
 const providerReady=provider==='openai'?openAIConfigured===true:Boolean(anthropicKey);
 const openAIStatusMessage=openAIConfigured===undefined?'Checking platform OpenAI status…':
  openAIConfigured===null?'Could not check platform OpenAI status.':platformOpenAINotConfigured;
 const modelChoice=modelGroups.flatMap(group=>group.models).find(item=>item.id===model);
 const savedUploadBytes=uploadBytes(current.messages.flatMap(message=>message.uploads||[]));
 const canEditDraft=ownerMode&&(!chat||chat.isDraft)&&!current.messages.length;
 const researchAvailable=ownerMode&&chats.status?.chatAvailable===true;
 const researchActive=ownerMode&&Boolean(chat?.runActive||current.runActive);
 const ownerAlgorithm=ownerMode&&!direct?OWNER_AGENT_ALGORITHMS[agent.id]||null:null;
 const ownerAlgorithmStatus=ownerAlgorithm?chats.status?.algorithms?.[ownerAlgorithm]||null:null;
 const pendingPlan=ownerMode?chat?.pendingPlan||null:null;
 const cc=chats.status?.computeCanada;
 // RL-Diffusion runs only on Compute Canada; the server enforces the same rule.
 const remote=ownerMode&&cc?.available===true&&['rl-diffusion-sampling','resource-rl-diffusion-sampling'].includes(chat?.agentId||agent?.id);
 const canResearch=researchAvailable&&Boolean(chat?.isDraft)&&!researchActive&&!ownerSending&&!pendingPlan;
 // The connection can change in Settings while a chat is open, so re-read readiness when this chat targets the cluster.
 useEffect(()=>{if(remote)void chats.refreshStatus?.();},[remote,pendingPlan?.turnId]);
 const canSend=ownerMode?canResearch&&Boolean(draft.trim())&&!selecting:Boolean(draft.trim()||attached.length||uploads.length)&&!uploadBusy;
 const providerLabel=provider==='openai'?'OpenAI':'Anthropic';
 const update=fn=>{const next=fn(ref.current);ref.current=next;setCurrent(next);return next;};
 const append=(c,message,previous=c.messages)=>({...c,messages:[...previous,message],messageTimes:{...c.messageTimes,[previous.length]:Date.now()}});

 function chooseModel(value){
  setChosenModel(value);setError('');
  if(direct){
   try{localStorage.setItem('hu-direct-chat-model',value);}catch{/* Keep the selection for this session. */}
   if(ref.current.messages.length)chats.save(update(c=>({...c,model:value})));
  }
 }
 function buildFromTemplate(template){
  const agentDraft={...agentFromTemplate(template,newId()),name:t(template.name),description:t(template.description),
   model:modelChoice?model:''};
  navigate('agent-builder/new',{state:{agentDraft,composerDraft:{text:draft,attached,uploads}}});
 }
 async function addUploads(files,type){
  setUploadError('');
  setUploadBusy(true);
  try{
   // A file with rows (a compound list, an assay table, a structure) becomes a
   // dataset the agent can query, not text it has to read line by line.
   const tables=type==='image'?[]:files.filter(file=>isDatasetFile(file.name));
   const rest=files.filter(file=>!tables.includes(file));
   if(savedUploadBytes+uploadBytes(uploads.map(item=>item.meta))+uploadBytes(rest)>CHAT_UPLOAD_LIMIT){
    throw new Error('Files and images in a conversation can total up to 1 MB.');
   }
   const [additions,imported]=await Promise.all([
    Promise.all(rest.map(file=>prepareChatUpload(file,type))),
    Promise.all(tables.map(file=>datasetFromFile(file))),
   ]);
   if(additions.length)setUploads(items=>[...items,...additions]);
   if(imported.length)setAttached(items=>[...items,...imported.filter(meta=>!items.some(item=>item.id===meta.id))]);
  }catch(e){setUploadError(t(e.message));}
  finally{setUploadBusy(false);}
 }
 async function useDiffusionCandidate(row){
  if(!resultPanel||busy||uploadBusy)return;
  setUploadBusy(true);setUploadError('');
  try{
   const {meta,handoff}=await saveMosaHandoff(resultPanel,row);
   if(!mounted.current)return;
   setAttached(items=>[...items.filter(item=>item.id!==mosaHandoff?.datasetId&&item.id!==meta.id),meta]);
   setMosaHandoff(handoff);
   setDraft(text=>text.trim()?text:t('Use MOSA to edit the selected RL-Diffusion candidate. Help me choose an editing goal.'));
   setResultPanel(null);
   input.current?.focus();
  }catch(error){setUploadError(t(errorText(error)));}
  finally{setUploadBusy(false);}
 }
 async function resolvePlan(kind){
  if(!pendingPlan||ownerSending)return;
  setError('');setOwnerSending(true);
  try{await (kind==='confirm'?chats.confirmPlan:chats.declinePlan)(chat,language);}
  catch(err){setError(err?.message||(language==='zh'?'无法处理该计划。':'The plan could not be processed.'));void chats.reload?.(true);}
  finally{setOwnerSending(false);}
 }
 async function send(text){
  const value=text.trim();if(busy||uploadBusy||(!value&&!uploads.length&&!attached.length))return;
  if(ownerMode){
   if(!canResearch){setError(researchAvailable?(language==='zh'?'请先保存 Agent 选择，并等待当前运行结束。':'Save the agent selection first and wait for any active run to finish.'):(language==='zh'?'当前工作台尚未连接算法执行服务。':'Algorithm execution is not connected to this workbench.'));return;}
   setError('');setOwnerSending(true);
   try{await chats.sendTurn(chat,value,language);setDraft('');}
   catch(err){setError(err?.message||(language==='zh'?'研究请求提交失败。':'The research request could not be submitted.'));}
   finally{if(mounted.current)setOwnerSending(false);}
   return;
  }
  if(!provider){
   if(canChooseModel){if(needsFirstKey)openSettings();else{setError(t('Choose a language model.'));modelSelect.current?.focus();}}
   else setError(t('Choose an OpenAI or Claude model in the Agent Builder.'));
   return;
  }
  if(!providerReady){openSettings();return;}
  let savedUploads=[];
  if(uploads.length){
   setUploadError('');setUploadBusy(true);
   try{savedUploads=await saveChatUploads(uploads);}
   catch(e){setUploadError(t(e.message));return;}
   finally{setUploadBusy(false);}
   if(!mounted.current){void removeChatUploads(savedUploads);return;}
  }
  followLatest.current=true;
  setDraft('');setError('');setStopped('');setNotice('');setLive('');
  // An attached dataset is named in the message itself, so the agent reads it
  // instead of asking the person to paste rows.
  const message=attachmentPrefix(attached)+value;
  const selectedSource=attached.some(item=>item.id===mosaHandoff?.datasetId)?mosaHandoff:null;
  setAttached([]);setUploads([]);setMosaHandoff(null);setUploadError('');
  const isNew=!ref.current.messages.length;
  const start=update(c=>{
   const waiting=c.pending?.id;
   const tools=waiting&&c.tools[waiting]?{...c.tools,[waiting]:{...c.tools[waiting],status:'dismissed'}}:c.tools;
   const user={role:'user',content:message,...(savedUploads.length?{uploads:savedUploads}:{}),...(selectedSource?{mosaHandoff:selectedSource}:{})};
   return append({...c,model,tools,pending:null},user,closeOpenCalls(c.messages,c.pending));
  });
  chats.save(start);if(isNew)onCreated(start.id);
  await runTurn();
 }
 // Runs the model from the saved history until it answers, stops or waits on a card.
 async function runTurn(before){
  const controller=new AbortController();abort.current=controller;setBusy(true);
  let partial='',waiting=false;
  try{
   if(before)await before(controller.signal);
   const result=await runAgentTurn({apiKey:provider==='anthropic'?anthropicKey:undefined,openAIRevision,agent,history:ref.current.messages,signal:controller.signal,
    onText:d=>{partial+=d;setLive(partial);},
    onMessage:m=>{partial='';setLive('');chats.save(update(c=>append(c,m)));},
    onTool:(id,view)=>{const next=update(c=>({...c,tools:{...c.tools,[id]:view}}));if(view.status!=='running')chats.save(next);}});
   if(result.stop==='awaiting_user'){waiting=true;chats.save(update(c=>({...c,pending:result.pending})));}
   else if(result.stop==='refusal')setNotice(t('The model declined this request.')+(result.detail?' '+result.detail:''));
   else if(result.stop==='max_tokens')setNotice(t('The reply reached its length limit.'));
   else if(result.stop==='max_steps')setNotice(t('The agent stopped after 10 steps. Send a message to let it continue.'));
  }catch(e){
   const message=errorText(e);
   if(message)setError(message);else if(partial)setStopped(partial);
  }finally{
   setBusy(false);setLive('');abort.current=null;
   if(!waiting)chats.save(update(c=>({...c,messages:closeOpenCalls(c.messages,c.pending),pending:null,tools:Object.fromEntries(Object.entries(c.tools).map(([k,v])=>[k,v.status==='running'||v.status==='awaiting'?{...v,status:v.status==='awaiting'?'dismissed':'error',summary:v.status==='awaiting'?v.summary:'Stopped'}:v]))})));
  }
 }
 // The person answered a card: its result joins the results that were waiting, then the turn goes on.
 // What a job card asks the chat to do. Retrying or discussing a result costs an
 // API call, so it always starts from the person's click, never on its own.
 function jobEvent(kind,payload){
  const text=String(payload?.text||'');
  if(!text)return;
  if(kind==='edit'){setDraft(text);input.current?.focus();return;}
  void send(text);
 }
 async function answer(callId,choice,edits){
  const pending=ref.current.pending;
  if(ownerMode||busy||pending?.id!==callId)return;
  const last=ref.current.messages[ref.current.messages.length-1];
  const call=Array.isArray(last?.content)&&last.content.find(b=>b.type==='tool_use'&&b.id===callId);
  if(!call||!provider)return;
  if(!providerReady){openSettings();return;}
  setError('');setStopped('');setNotice('');
  await runTurn(async signal=>{
   const result=await answerDecision({agent,call,choice,edits,mosaHandoff:pending.mosaHandoff,signal,
    onTool:(id,view)=>{const next=update(c=>({...c,tools:{...c.tools,[id]:view}}));if(view.status!=='running')chats.save(next);}});
   chats.save(update(c=>({...append(c,{role:'user',content:[...(pending.results||[]),result]}),pending:null})));
  });
 }
 const displayMessages=useMemo(()=>chatDisplayMessages(current.messages,current.tools),[current.messages,current.tools]);
 const results=useMemo(()=>{const m={};for(const msg of current.messages)if(msg.role==='user'&&Array.isArray(msg.content))for(const b of msg.content)if(b.type==='tool_result')m[b.tool_use_id]=b;return m;},[current.messages]);
 const tools=agent.tools.map(toolById).filter(Boolean);
 const starters=agent.templateId===MOLECULE_DESIGN_TEMPLATE_ID&&canEditDiffusionCandidate(agent)?MOLECULE_DESIGN_STARTERS
  :tools.some(tool=>tool.id==='model:mosa')?MOSA_STARTERS:STARTERS;
 return <><section className="ac-main" aria-label={t('Chat')}>
  {empty&&<ChatOcean/>}
  <header className="ac-bar">
   {!desktop&&<IconButton name="LayoutSidebarLeft" label="Conversations" aria-controls="ac-conversations" aria-expanded={sideOpen} onClick={toggleSide}/>}
   <span className="ab-tile blue"><Icon name="Robot" size={18}/></span>
   <div className="ac-bar-title"><h1>{direct?t('Direct chat'):agent.name}</h1><small>{ownerMode?(researchAvailable?(remote?(cc?.ready?(language==='zh'?'确认计划后在 Compute Canada（Nibi）上运行，结果附带来源信息。':'Runs on Compute Canada (Nibi) after you confirm the plan; results include provenance.'):(language==='zh'?'Compute Canada 尚未就绪：':'Compute Canada is not ready: ')+(cc?.reason||'')):(language==='zh'?'请求由本地算法执行，结果附带来源信息。':'Requests run locally; results include provenance.')):(language==='zh'?'算法执行尚未连接。':'Algorithm execution not connected.')):direct?t('Chat with the selected model.'):agent.description||t('No description yet')}</small></div>
   <span className="toolbar-spacer"/>
   {!ownerMode&&<span className="ac-model-label">{model}</span>}
   {!desktop&&<IconButton name="MessagePlus" label="New chat" onClick={newChat}/>}
   {!direct&&(!ownerMode||!chat?.isDraft||agents.some(a=>a.id===agent.id))&&<IconButton className="icon-button ac-bar-edit" name="Pencil" label="Edit agent" onClick={()=>navigate('agent-builder/'+agent.id)}/>}
   <IconButton name="Settings" label="Chat settings" onClick={openSettings}/>
  </header>
  <div className={'ac-conversation'+(empty?' is-empty':'')}>
  <div className="ac-log" ref={log} role="log" aria-label={language==='zh'?'对话消息':'Chat messages'}
   tabIndex={empty?undefined:0} onScroll={e=>{
    const el=e.currentTarget;
    followLatest.current=el.scrollHeight-el.clientHeight-el.scrollTop<24;
   }}>
   {tools.some(x=>x.kind==='mcp')&&<p className="ac-notice"><Icon name="InfoCircle" size={15}/>{language==='zh'?'此智能体配置了外部 MCP 服务。为避免未经确认的外部操作，聊天暂不连接这些服务。':'This agent has external MCP servers. Chat does not connect them until individual tool permissions are supported.'}</p>}
   {empty&&<div className="ac-welcome">
    <h2>{ownerMode?t('What would you like to talk about today?'):direct?t('What would you like to talk about today?'):desktop?(language==='zh'?'今天想从哪里开始？':'Where would you like to start?'):(language==='zh'?'今天想探索什么？':'What would you like to explore?')}</h2>
   </div>}
   {displayMessages.map(m=>m.role==='user'?<div key={m.index} className="ac-msg user"><div className="ac-bubble"><ChatAttachments uploads={m.uploads?.map(meta=>({meta}))}/><AttachedNote text={m.content}/>{splitAttachment(m.content).body&&<div>{splitAttachment(m.content).body}</div>}{desktop&&<MessageTime value={current.messageTimes?.[m.index]}/>}</div></div>
    :<div key={m.index} className="ac-msg agent">{assistantParts(m.content).map((b,j)=>b.type==='text'?<Markdown key={j} text={b.text}/>
     :b.type==='tools'?<ToolSteps key={j} calls={b.calls} tools={current.tools} results={results} desktop={desktop} pendingId={!busy&&current.pending?.id} onAnswer={answer} onOpenResult={setResultPanel} onJobEvent={jobEvent}/>
     :b.type==='mcp_tool_use'?<McpCard key={j} block={b} result={m.content.find(x=>x.type==='mcp_tool_result'&&x.tool_use_id===b.id)}/>:null)}{desktop&&<MessageTime value={current.messageTimes?.[m.index]}/>}</div>)}
   {(live||stopped)&&<div className="ac-msg agent"><Markdown text={live||stopped}/>{stopped&&<small className="ac-stopped">{t('Stopped')}</small>}</div>}
   {pendingPlan&&<div className="ac-msg agent ac-plan-confirm" role="group" aria-label={language==='zh'?'确认运行计划':'Confirm the run plan'} style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8}}>
    <Button icon="ArrowUpRight" disabled={ownerSending||cc?.ready!==true} onClick={()=>resolvePlan('confirm')}>{language==='zh'?'提交到 Compute Canada':'Submit to Compute Canada'}</Button>
    <Button disabled={ownerSending} onClick={()=>resolvePlan('decline')}>{language==='zh'?'取消':'Cancel'}</Button>
    {cc?.ready!==true&&<small>{cc?.reason||(language==='zh'?'Compute Canada 尚未就绪。':'Compute Canada is not ready.')}</small>}
   </div>}
   {(busy||researchActive||ownerSending)&&!live&&<div className="ac-msg agent"><span className="ac-typing" aria-label={t('Working…')}><i/><i/><i/></span></div>}
   {notice&&<p className="ac-notice"><Icon name="InfoCircle" size={15}/>{notice}</p>}
   {error&&<p className="ac-error" role="alert"><Icon name="AlertTriangle" size={15}/>{t(error)}</p>}
  </div>
  <footer className="ac-composer">
   <div className="ac-input">
    <ChatAttachments datasets={attached} uploads={uploads}
     onRemoveDataset={uploadBusy?undefined:id=>{
      setAttached(items=>items.filter(item=>item.id!==id));
      if(id===mosaHandoff?.datasetId)setMosaHandoff(null);
     }}
     onRemoveUpload={uploadBusy?undefined:id=>setUploads(items=>items.filter(item=>item.meta.id!==id))}/>
    <textarea ref={input} value={draft} rows={1} readOnly={selecting||(ownerMode&&!canEditDraft&&!canResearch)||uploadBusy} placeholder={ownerMode?(canResearch?(t('Send a message…')):pendingPlan?(language==='zh'?'请先确认或取消上方的计划':'Confirm or cancel the plan above'):researchActive?(language==='zh'?'研究运行进行中…':'Research run in progress…'):canEditDraft?(researchAvailable?(language==='zh'?'先保存 Agent 选择，再提交研究请求':'Save the agent selection, then submit a research request'):(language==='zh'?'编写研究请求草稿（不会提交）':'Draft a research request (not submitted)')):(language==='zh'?'历史对话':'Historical conversation')):direct?t('Send a message…'):language==='zh'?`问 ${agent.name} 一个问题`:`Ask ${agent.name} a question`} aria-label={t('Message')} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!ownerMode||canSend)send(draft);}}}/>
    {!ownerMode&&provider&&!providerReady&&!needsFirstKey&&<p className="ac-key-hint"><Icon name="ShieldLock" size={15}/>{t(provider==='openai'?openAIStatusMessage:'Add your Anthropic API key to start chatting.')} <button type="button" className="text-button accent" onClick={openSettings}>{t(provider==='openai'?'Chat settings':'Add API key')}</button></p>}
    {ownerMode&&!direct&&ownerAlgorithm==='mac_amp'&&ownerAlgorithmStatus&&!ownerAlgorithmStatus.ready&&<p className="ac-key-hint"><Icon name="ShieldLock" size={15}/>{ownerAlgorithmStatus.reason||(language==='zh'?'MAC-AMP 本地服务尚未连接。':'MAC-AMP local service is not connected.')} <button type="button" className="text-button accent" onClick={()=>navigate('settings')}>{language==='zh'?'前往设置连接 MAC-AMP':'Connect MAC-AMP in Settings'}</button></p>}
    {ownerMode&&!direct&&!ownerAlgorithm&&<p className="ac-key-hint"><Icon name="InfoCircle" size={15}/>{language==='zh'?'此 Agent 尚未连接本地运行时。请选择 RL-Diffusion Agent 或 MAC-AMP Agent。':'This agent is not connected to a local runtime. Choose RL-Diffusion Agent or MAC-AMP Agent.'}</p>}
    {uploadError&&<p className="ac-error ac-upload-error" role="alert">{uploadError}</p>}
    <div className="ac-input-toolbar">
<<<<<<< HEAD
     <ChatAddMenu onFiles={addUploads} onDataset={meta=>setAttached(items=>items.some(item=>item.id===meta.id)?items:[...items,meta])}
       attachments={!ownerMode} busy={busy||uploadBusy} direct={direct} agent={agent} agents={agents}
       agentsLocked={(ownerMode&&!canEditDraft)||selecting||busy||uploadBusy||current.messages.length>0}
       onSelectAgent={(id,template)=>onSelectAgent(id,{text:draft,attached,uploads},template,ownerMode?chat:null)} onBuild={buildFromTemplate}/>
      <div className="ac-chat-selectors">
      {ownerMode&&canEditDraft&&!direct&&!chat&&<Button disabled={selecting} onClick={()=>onSelectAgent(agent.id,{text:draft},null)}>{language==='zh'?'保存 Agent 选择':'Save agent selection'}</Button>}
      {ownerMode?<span className="ac-selected-model">{researchAvailable?(remote?'Compute Canada (Nibi)':(language==='zh'?'本地原生执行':'Local native execution')):(language==='zh'?'算法执行不可用':'Execution unavailable')}</span>:needsFirstKey?<button type="button" className="ac-key-setup" onClick={openSettings}><Icon name="ShieldLock" size={15}/>{t('Configure API keys')}</button>:canChooseModel?<ComposerPicker
=======
     <ChatAttachmentMenu onFiles={addUploads} onDataset={meta=>setAttached(items=>items.some(item=>item.id===meta.id)?items:[...items,meta])} disabled={ownerMode||busy||uploadBusy}/>
     <div className="ac-chat-selectors">
      <ChatContextPicker direct={direct} agent={agent} agents={agents} disabled={(ownerMode&&!canEditDraft)||selecting||busy||uploadBusy||current.messages.length>0}
       onSelect={(id,template)=>onSelectAgent(id,{text:draft,attached,uploads},template,ownerMode?chat:null)} onBuild={buildFromTemplate}/>
      {ownerMode&&canEditDraft&&!direct&&!chat&&<Button primary disabled={selecting} onClick={()=>onSelectAgent(agent.id,{text:draft},null)}>{language==='zh'?'保存 Agent 选择':'Save agent selection'}</Button>}
      {ownerMode?<span className="ac-selected-model">{remote?(researchAvailable?'Compute Canada (Nibi)':(language==='zh'?'算法执行不可用':'Execution unavailable')):!direct&&ownerAlgorithm&&ownerAlgorithmStatus?(ownerAlgorithmStatus.ready?(language==='zh'?'本地原生执行':'Local native execution'):ownerAlgorithm==='mac_amp'?(language==='zh'?'MAC-AMP 未连接':'MAC-AMP not connected'):(language==='zh'?'运行时未就绪':'Runtime not ready')):!direct&&!ownerAlgorithm?(language==='zh'?'未连接运行时':'Agent not connected'):researchAvailable?(language==='zh'?'本地原生执行':'Local native execution'):(language==='zh'?'算法执行不可用':'Execution unavailable')}</span>:needsFirstKey?<button type="button" className="ac-key-setup" onClick={openSettings}><Icon name="ShieldLock" size={15}/>{t('Configure API keys')}</button>:canChooseModel?<ComposerPicker
>>>>>>> 6a98e8f32c76c9cdf466d557dc4e328a8f29bfc9
       buttonRef={modelSelect} label={t('Language model')} value={modelChoice?.name||(model?`${model} · ${t('Unavailable')}`:t('Choose model'))}
       groups={modelGroups.map(group=>({label:group.label,items:group.models}))} selected={model} disabled={busy||uploadBusy} onSelect={item=>chooseModel(item.id)}/>:<span className="ac-selected-model">{model}</span>}
     </div>
     {!needsFirstKey&&(direct||!desktop)&&<IconButton className="icon-button ac-input-settings" name="Settings" label="Chat settings" onClick={openSettings}/>}
     {busy?(desktop?<IconButton className="icon-button ac-input-send" name="Square" label="Stop" onClick={()=>abort.current?.abort()}/>:<Button icon="Square" onClick={()=>abort.current?.abort()}>{t('Stop')}</Button>):<IconButton className="icon-button ac-input-send" name={desktop?'ArrowRight':'ArrowUpRight'} label="Send" disabled={!canSend} onClick={()=>send(draft)}/>}
    </div>
   </div>
   {!ownerMode&&!desktop&&provider&&<small>{language==='zh'?`消息和调用结果会发送给 ${providerLabel}。`:`Messages and tool results are sent to ${providerLabel}.`}</small>}
  </footer>
  {empty&&<div className="ac-welcome-actions">
   {direct&&<><p>{ownerMode?(language==='zh'?'请点击 + 按钮选择 Agent，以建立研究草稿。':'Choose an agent from the + button to create a research draft.'):t('Start chatting, or choose an agent in the composer.')}</p><small>{ownerMode?(language==='zh'?'旧对话仍保存在本地账户数据库中。':'Existing conversations remain saved in the local account database.'):t('These chats are not filed under an agent.')}</small></>}
   {!ownerMode&&!desktop&&!direct&&<p>{language==='zh'?`和 ${agent.name} 一起开始研究。`:`Start your research with ${agent.name}.`}</p>}
   {!desktop&&agent.instructions&&<p>{agent.instructions.split('\n')[0]}</p>}
   {!desktop&&tools.length>0&&<ul className="ac-tool-chips">{tools.map(x=><li key={x.id}><Icon name={x.icon} size={14}/>{x.raw?x.name:t(x.name)}</li>)}</ul>}
   {ownerMode&&canEditDraft&&!direct&&<details className="ac-suggestion-options"><summary>{language==='zh'?'推荐问题':'Suggested questions'}</summary><small>{researchAvailable?(language==='zh'?'推荐问题只会填入输入框，不会自动提交。':'Suggested questions only fill the composer; nothing is submitted until you send.'):(language==='zh'?'推荐问题仅填写草稿；算法执行尚未连接。':'Suggested questions fill the draft only; algorithm execution is not connected.')}</small><div className="ac-starters">{researchDraftQuestions(language, agent.name).map((question,i)=><button key={question} type="button" disabled={selecting} onClick={()=>{setDraft(question);input.current?.focus();}}><Icon name={['Sparkles','ShieldLock','LayersIntersect'][i]} size={16}/><span>{question}</span></button>)}</div></details>}
   {!ownerMode&&!direct&&<div className="ac-starters">{starters.map((s,i)=><button key={s} type="button" onClick={()=>send(t(s))}>{desktop&&<Icon name={['Sparkles','Atom','LayersIntersect'][i]} size={16}/>}<span>{t(s)}</span></button>)}</div>}
  </div>}
  </div>
 </section>{resultPanel?<ChatResultPanel panel={resultPanel} onClose={()=>setResultPanel(null)}
  onEditCandidate={canEditDiffusionCandidate(agent)?useDiffusionCandidate:undefined} editDisabled={busy||uploadBusy}/>:direct||current.messages.length===0?null:desktop?<DesktopChatContext direct={direct} agent={agent} messages={current.messages} tools={tools}/>:<aside className="ac-context" aria-label={t('Agent details')}>
   <section className="ac-context-card"><div className="ac-context-heading"><h2>{t('Agent details')}</h2><IconButton name="Pencil" label="Edit agent" onClick={()=>navigate(agent.id?'agent-builder/'+agent.id:'agent-builder/new')}/></div>
    <div className="ac-context-agent"><AgentPortrait agent={agent}/><div><b>{agent.name}</b><small>{agent.description||t('No description yet')}</small></div></div>
    <div className="ac-context-row"><span>{t('Language model')}</span><b>{model}</b></div>
   </section>
   <section className="ac-context-card"><div className="ac-context-heading"><h2>{t('Tools')}</h2><span>{tools.length}</span></div>
    {tools.length?<ul className="ac-context-tools">{tools.map(x=><li key={x.id}><Icon name={x.icon} size={16}/><span>{x.raw?x.name:t(x.name)}</span></li>)}</ul>:<p>{language==='zh'?'还没有添加工具。':'No tools added yet.'}</p>}
    <button type="button" className="text-button accent ac-context-edit" onClick={()=>navigate(agent.id?'agent-builder/'+agent.id:'agent-builder/new')}>{t('Edit agent')}</button>
   </section>
  </aside>}{settings&&<SettingsDialog provider={provider} close={()=>setSettings(false)}/>}</>;
}

function ComposerPicker({label,value,groups,selected,disabled,buttonRef,onSelect,onOpenChange,emptyText,actions=false}){
 const [open,setOpen]=useState(false),[activeId,setActiveId]=useState(selected);
 const localTrigger=useRef(null),options=useRef(null);
 const trigger=buttonRef??localTrigger;
 const listId=useId();
 const choices=groups.flatMap(group=>group.items);
 const active=choices.find(item=>item.id===activeId)??choices[0];
 const optionId=item=>`${listId}-${item.id}`;
 const show=(next)=>{setOpen(next);onOpenChange?.(next);};
 const close=()=>{show(false);trigger.current?.focus();};
 const openPicker=()=>{setActiveId(selected);show(true);};
 const choose=item=>{
  if(!item)return;
  close();
  if(item.id!==selected)onSelect(item);
 };
 useEffect(()=>{if(open)options.current?.focus();},[open]);
 useEffect(()=>{if(open)options.current?.querySelector('.is-focused')?.scrollIntoView({block:'nearest'});},[open,active?.id]);
 function handleKeys(e){
  switch(e.key){
   case 'Escape':e.preventDefault();close();break;
   case 'ArrowDown':case 'ArrowUp':{
    e.preventDefault();
    if(!choices.length)break;
    const index=choices.indexOf(active);
    const step=e.key==='ArrowDown'?1:-1;
    setActiveId(choices[(index+step+choices.length)%choices.length]?.id);
    break;
   }
   case 'Home':case 'End':e.preventDefault();setActiveId((e.key==='Home'?choices[0]:choices.at(-1))?.id);break;
   case 'Enter':case ' ':e.preventDefault();choose(active);break;
  }
 }
 function renderOption(item){
  return <div key={item.id} id={optionId(item)} role={actions?'menuitem':'option'} aria-selected={actions?undefined:item.id===selected}
   className={item.id===active?.id?'is-focused':''} onMouseEnter={()=>setActiveId(item.id)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(item)}>
   {item.icon}<span>{item.name}</span>{item.detail&&<small>{item.detail}</small>}{item.id===selected&&<Icon name="Check" size={15}/>}
  </div>;
 }
 return <div className="ac-composer-picker" onBlur={e=>{if(open&&!e.currentTarget.contains(e.relatedTarget))show(false);}}>
  <button ref={trigger} type="button" className={actions?'ac-attachment-trigger ac-picker-trigger':'ac-picker-trigger'} aria-label={actions?label:`${label}: ${value}`} aria-haspopup={actions?'menu':'listbox'} aria-expanded={open} aria-controls={open?listId:undefined} disabled={disabled}
   onClick={()=>open?close():openPicker()} onKeyDown={e=>{if(!open&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();openPicker();}}}>
   {actions?<Icon name="Plus" size={20}/>:<><span>{value}</span>{!disabled&&<Icon name="ChevronDown" size={11}/>}</>}
  </button>
  {open&&<div ref={options} id={listId} className="ac-composer-popup ac-picker-menu" role={actions?'menu':'listbox'} aria-label={label} tabIndex={-1} aria-activedescendant={active?optionId(active):undefined} onKeyDown={handleKeys}>
   {!choices.length&&emptyText&&<div className="ac-popup-label" role="status">{emptyText}</div>}
   {groups.map(group=>group.label?<div key={group.label} role="group" aria-label={group.label}>
    <div className="ac-popup-label" aria-hidden="true">{group.label}</div>{group.items.map(renderOption)}
   </div>:group.items.map(renderOption))}
  </div>}
 </div>;
}

<<<<<<< HEAD
function ChatAddMenu({onFiles,onDataset,attachments,busy,direct,agent,agents,agentsLocked,onSelectAgent,onBuild}){
  const {t,language}=useLocale();
  const [open,setOpen]=useState(false),[pickingDataset,setPickingDataset]=useState(false);
  const fileInput=useRef(null),imageInput=useRef(null);
  const acquired=useAcquiredResources();
  const {downloaded}=useDownloadedResources({enabled:open});
  const owned=new Set([...acquired.list,...downloaded].map(resourceKey));
  const templates=AGENT_TEMPLATES.filter(template=>(template.startInChat||owned.has(resourceKey({kind:'agent',id:template.id})))
   && !agents.some(item=>item.id==='resource-'+template.id));
  const files=attachments?[
   {id:'file',name:t('Upload files'),icon:<Icon name="FileImport" size={17}/>,choose:()=>fileInput.current.click()},
   {id:'image',name:t('Upload images'),icon:<Icon name="Focus2" size={17}/>,choose:()=>imageInput.current.click()},
   {id:'dataset',name:t('Choose a dataset'),icon:<Icon name="Database" size={17}/>,choose:()=>setPickingDataset(true)},
  ]:[];
  const agentItems=agentsLocked?[]:[
   ...agents.map(item=>({id:'agent:'+item.id,name:item.name,icon:<AgentPortrait agent={item}/>,choose:()=>onSelectAgent(item.id)})),
   ...templates.map(template=>({id:'agent:template:'+template.id,name:t(template.name),icon:<AgentPortrait agent={template}/>,
     detail:template.startInChat?(language==='zh'?'内置':'Built in'):(language==='zh'?'从模板构建':'Build from template'),
     choose:()=>template.startInChat?onSelectAgent('template:'+template.id,template):onBuild(template)}))];
  const groups=[...(files.length?[{items:files}]:[]),...(agentItems.length?[{label:t('Agents'),items:agentItems}]:[])];
  function selectFiles(event,type){
   const chosen=Array.from(event.target.files||[]);
   event.target.value='';
   if(chosen.length)void onFiles(chosen,type);
  }
  return <>
   <ComposerPicker label={language==='zh'?'添加附件或选择 Agent':'Add files or choose an agent'} actions groups={groups}
    selected={direct?undefined:'agent:'+agent.id} disabled={busy||(!attachments&&agentsLocked)} onOpenChange={setOpen}
    emptyText={language==='zh'?'仓库中还没有 Agent':'No agents in your repository'} onSelect={item=>item.choose()}/>
   <input ref={fileInput} type="file" hidden multiple accept={CHAT_FILE_ACCEPT} onChange={event=>selectFiles(event,'file')}/>
   <input ref={imageInput} type="file" hidden multiple accept={CHAT_IMAGE_ACCEPT} onChange={event=>selectFiles(event,'image')}/>
   {pickingDataset&&<DatasetPicker zh={language==='zh'} all onClose={()=>setPickingDataset(false)} onPick={meta=>{setPickingDataset(false);onDataset(meta);}}/>}
  </>;
=======
function ChatAttachmentMenu({onFiles,onDataset,disabled}){
 const {t,language}=useLocale();
 const [pickingDataset,setPickingDataset]=useState(false);
 const fileInput=useRef(null),imageInput=useRef(null);
 const items=[
  {id:'file',name:t('Upload files'),icon:<Icon name="FileImport" size={17}/>,choose:()=>fileInput.current.click()},
  {id:'image',name:t('Upload images'),icon:<Icon name="Focus2" size={17}/>,choose:()=>imageInput.current.click()},
  {id:'dataset',name:t('Choose a dataset'),icon:<Icon name="Database" size={17}/>,choose:()=>setPickingDataset(true)},
 ];
 function selectFiles(event,type){
  const files=Array.from(event.target.files||[]);
  event.target.value='';
  if(files.length)void onFiles(files,type);
 }
 return <>
  <ComposerPicker label={t('Add attachments')} actions groups={[{items}]} disabled={disabled} onSelect={item=>item.choose()}/>
  <input ref={fileInput} type="file" hidden multiple accept={CHAT_FILE_ACCEPT} onChange={event=>selectFiles(event,'file')}/>
  <input ref={imageInput} type="file" hidden multiple accept={CHAT_IMAGE_ACCEPT} onChange={event=>selectFiles(event,'image')}/>
  {pickingDataset&&<DatasetPicker zh={language==='zh'} all onClose={()=>setPickingDataset(false)} onPick={meta=>{setPickingDataset(false);onDataset(meta);}}/>}
 </>;
}

function ChatContextPicker({direct,agent,agents,disabled,onSelect,onBuild}){
 const {t,language}=useLocale();
 const [open,setOpen]=useState(false);
 const acquired=useAcquiredResources();
 const {downloaded}=useDownloadedResources({enabled:open});
 const owned=new Set([...acquired.list,...downloaded].map(resourceKey));
 const isOwnerBuiltin=template=>ownerMode&&OWNER_CHAT_AGENTS.has(template.id);
 const templates=AGENT_TEMPLATES.filter(template=>(template.startInChat||isOwnerBuiltin(template)||owned.has(resourceKey({kind:'agent',id:template.id})))
  && !agents.some(agent=>agent.id==='resource-'+template.id));
 const items=[
  ...agents.map(item=>({id:item.id,name:item.name,icon:<AgentPortrait agent={item}/>})),
  ...templates.map(template=>({id:'template:'+template.id,name:t(template.name),icon:<AgentPortrait agent={template}/>,
   detail:template.startInChat||isOwnerBuiltin(template)?(language==='zh'?'内置':'Built in'):(language==='zh'?'从模板构建':'Build from template'),template}))];
 return <ComposerPicker label={t('Chat context')} value={direct?t('Choose an agent'):agent.name} groups={[{items}]}
  selected={direct?undefined:agent.id} disabled={disabled} onOpenChange={setOpen}
  emptyText={language==='zh'?'仓库中还没有 Agent':'No agents in your repository'}
  onSelect={item=>item.template&&!item.template.startInChat&&!isOwnerBuiltin(item.template)?onBuild(item.template):onSelect(item.id,item.template)}/>;
>>>>>>> 6a98e8f32c76c9cdf466d557dc4e328a8f29bfc9
}

function DesktopChatContext({direct,agent,messages,tools}){
 const {t,language}=useLocale(),{navigate}=useApp();
 const calls=messages.flatMap(m=>m.role==='assistant'&&Array.isArray(m.content)?m.content.filter(b=>b.type==='tool_use'):[]).reverse();
 const edit=()=>navigate(direct?'agent-builder/new':'agent-builder/'+agent.id);
 return <aside className="ac-context ac-desktop-context" aria-label={t('Agent details')}>
  {calls.length>0&&<section className="ac-context-card">
   <div className="ac-context-heading"><h2>{t('Tool activity')}</h2><span>{calls.length}</span></div>
   <ul>{calls.map(call=><li key={call.id}><button type="button" onClick={()=>document.getElementById('ac-tool-'+call.id)?.focus()}><Icon name={TOOL_ICONS[call.name]||'Tool'} size={17}/><span>{t(TOOL_LABELS[call.name]||call.name)}</span></button></li>)}</ul>
  </section>}
  <section className="ac-context-card">
   <div className="ac-context-heading"><h2>{t('Tools')}</h2><IconButton name="Plus" label={direct?"Create agent":"Edit agent"} onClick={edit}/></div>
   {tools.length>0?<ul>{tools.map(tool=><li key={tool.id}><button type="button" onClick={tool.kind==='mcp'?edit:()=>navigate((tool.kind==='model'?'model/':'tool/')+tool.ref)}><Icon name={tool.icon} size={17}/><span>{tool.raw?tool.name:t(tool.name)}</span></button></li>)}</ul>:<p>{language==='zh'?'还没有添加工具。':'No tools added yet.'}</p>}
   <div className="ac-context-heading ac-context-divider"><h2>{t('Research')}</h2></div>
   <ul>{[['datasets','Database','Datasets'],['workflows','Hierarchy','Workflows']].map(([route,icon,label])=><li key={route}><button type="button" onClick={()=>navigate(route)}><Icon name={icon} size={17}/><span>{t(label)}</span></button></li>)}</ul>
  </section>
 </aside>;
}

function McpCard({block,result}){
 const {t}=useLocale();const [open,setOpen]=useState(false);
 const status=result?(result.is_error?'error':'done'):'running';
 return <div className={'ac-tool '+status}>
  <button type="button" className="ac-tool-head" aria-expanded={open} onClick={()=>setOpen(x=>!x)}><Icon name="Plug" size={15}/><b>{block.name}</b><span className="ac-tool-summary">{block.server_name}</span><Badge tone={status==='error'?'warning':status==='done'?'success':'muted'}>{t(status==='error'?'Failed':status==='done'?'Done':'Running')}</Badge><Icon name={open?'ChevronDown':'ChevronRight'} size={14}/></button>
  {open&&<div className="ac-tool-body"><span>{t('Input')}</span><pre className="ab-json">{JSON.stringify(block.input,null,2)}</pre>{result&&<><span>{t('Result')}</span><pre className="ab-json">{(Array.isArray(result.content)?result.content.map(c=>c.text||'').join('\n'):String(result.content||''))}</pre></>}</div>}
 </div>;
}

function SettingsDialog({provider,close}){
 const {t}=useLocale();
 return <PlatformDialog title={t('Chat settings')} icon="Settings" onClose={close}>
   {provider!=='anthropic'&&<PlatformOpenAIAvailability/>}
   {provider!=='openai'&&<ApiKeyField provider="anthropic" label="Claude API key" onSaved={close}/>}
 </PlatformDialog>;
}

// Minimal Markdown: headings, lists, code blocks, tables, bold, italics and inline code. No HTML is injected.
function inline(text,keyBase){
 const parts=[];const re=/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;let last=0,m,i=0;
 while((m=re.exec(text))){if(m.index>last)parts.push(text.slice(last,m.index));const s=m[0],k=keyBase+'-'+i++;
  if(s.startsWith('`'))parts.push(<code key={k}>{s.slice(1,-1)}</code>);
  else if(s.startsWith('**'))parts.push(<b key={k}>{s.slice(2,-2)}</b>);
  else if(s.startsWith('['))parts.push(<a key={k} href={s.slice(s.indexOf('(')+1,-1)} target="_blank" rel="noreferrer">{s.slice(1,s.indexOf(']'))}</a>);
  else parts.push(<em key={k}>{s.slice(1,-1)}</em>);
  last=m.index+s.length;}
 if(last<text.length)parts.push(text.slice(last));
 return parts;
}
function CodeBlock({language,code}){
 const {t}=useLocale(),[copyState,setCopyState]=useState('');
 async function copy(){try{await navigator.clipboard.writeText(code);setCopyState('Copied');}catch{setCopyState('Copy is not available in this browser.');}}
 return <div className="ac-code-block"><div className="ac-code-header"><span>{language?language[0].toUpperCase()+language.slice(1):'Code'}</span><button type="button" onClick={copy}><Icon name={copyState==='Copied'?'Check':'Copy'} size={14}/>{t(copyState||'Copy')}</button></div>
  <pre className="ac-code"><code>{code.split('\n').map((line,i)=><span className="ac-code-line" key={i}><span className="ac-code-number" aria-hidden="true">{i+1}</span><span>{line||' '}</span></span>)}</code></pre>
 </div>;
}
// Syntara-style blocks: ```steps (icon | title | detail per line), ```key / ```warning / ```tip callouts,
// and 高/中/低 table cells shown as coloured tags. Unclosed blocks still render while streaming.
const CALLOUTS={key:{icon:'Target',zh:'重点',en:'Key point'},warning:{icon:'AlertTriangle',zh:'注意',en:'Watch out'},tip:{icon:'Sparkles',zh:'提示',en:'Tip'}};
const STEP_ICONS={check:'Check',search:'Search',target:'Target',alert:'AlertTriangle',idea:'Sparkles',flask:'Flask',atom:'Atom',chart:'ChartBar',repeat:'Repeat',flag:'Note'};
const TAG_TONES=[[/^(最高|很高|高|极高|高风险|严重|high|critical|severe)$/i,'hi'],[/^(中|中等|较高|一般|medium|moderate)$/i,'mid'],[/^(低|较低|低风险|low|minor|pass|通过)$/i,'lo']];
const tagTone=c=>c.length<=8?TAG_TONES.find(([re])=>re.test(c.trim()))?.[1]:undefined;
function Callout({kind,title,text}){
 const {language}=useLocale(),c=CALLOUTS[kind];
 return <aside className={'ac-callout '+kind}><header><Icon name={c.icon} size={14}/><span>{title||c[language==='zh'?'zh':'en']}</span></header><Markdown text={text}/></aside>;
}
function RichSteps({lines}){
 return <ol className="ac-rich-steps">{lines.map((line,i)=>{
  const cells=line.replace(/^\s*(?:[-*]|\d+[.)])\s+/,'').split('|').map(x=>x.trim());
  const icon=cells.length>=2?STEP_ICONS[cells[0].toLowerCase()]:undefined;
  const [title='',...detail]=icon||(cells.length>=3&&!cells[0])?cells.slice(1):cells;
  return <li key={i}><span className="ac-rich-step-icon" aria-hidden="true">{icon?<Icon name={icon} size={14}/>:i+1}</span><div><b>{inline(title,'t'+i)}</b>{detail.length>0&&<p>{inline(detail.join(' | '),'d'+i)}</p>}</div></li>;
 })}</ol>;
}
export function Markdown({text}){
 const lines=String(text||'').split('\n');const out=[];let i=0;
 const cells=l=>l.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
 while(i<lines.length){
  const line=lines[i];
  if(/^```/.test(line)){const info=line.slice(3).trim();const body=[];i++;while(i<lines.length&&!/^```/.test(lines[i]))body.push(lines[i++]);i++;
   const [kind,...title]=info.split(/\s+/);
   if(kind==='steps')out.push(<RichSteps key={out.length} lines={body.filter(x=>x.trim())}/>);
   else if(CALLOUTS[kind])out.push(<Callout key={out.length} kind={kind} title={title.join(' ')} text={body.join('\n')}/>);
   else out.push(<CodeBlock key={out.length} language={info} code={body.join('\n')}/>);
   continue;}
  if(/^#{1,4}\s/.test(line)){const level=line.match(/^#+/)[0].length;const H=level<=2?'h3':'h4';out.push(<H key={out.length}>{inline(line.replace(/^#+\s/,''),out.length)}</H>);i++;continue;}
  if(/^\s*\|.*\|\s*$/.test(line)&&/^\s*\|?\s*:?-{2,}/.test(lines[i+1]||'')){const head=cells(line);i+=2;const body=[];while(i<lines.length&&/^\s*\|.*\|\s*$/.test(lines[i]))body.push(cells(lines[i++]));
   out.push(<div key={out.length} className="table-wrap ac-table"><table><thead><tr>{head.map((c,j)=><th key={j}>{inline(c,'h'+j)}</th>)}</tr></thead><tbody>{body.map((r,ri)=><tr key={ri}>{r.map((c,j)=><td key={j}>{tagTone(c)?<span className={'ac-tag '+tagTone(c)}>{c}</span>:inline(c,ri+'-'+j)}</td>)}</tr>)}</tbody></table></div>);continue;}
  if(/^\s*([-*]|\d+\.)\s/.test(line)){const ordered=/^\s*\d+\./.test(line);const items=[];while(i<lines.length&&/^\s*([-*]|\d+\.)\s/.test(lines[i]))items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/,''));const L=ordered?'ol':'ul';const start=ordered?parseInt(line,10)||1:undefined;out.push(<L key={out.length} start={start>1?start:undefined}>{items.map((x,j)=><li key={j}>{inline(x,out.length+'-'+j)}</li>)}</L>);continue;}
  if(!line.trim()){i++;continue;}
  const para=[];while(i<lines.length&&lines[i].trim()&&!/^(```|#{1,4}\s|\s*([-*]|\d+\.)\s|\s*\|)/.test(lines[i]))para.push(lines[i++]);
  if(!para.length)para.push(lines[i++]);
  out.push(<p key={out.length}>{para.flatMap((x,j)=>j?[<br key={'br'+j}/>,...inline(x,out.length+'-'+j)]:inline(x,out.length+'-'+j))}</p>);
 }
 return <div className="ac-md">{out}</div>;
}
