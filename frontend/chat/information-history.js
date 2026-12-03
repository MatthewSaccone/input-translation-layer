import {informationCommand,informationReply} from './conversation-help.js';

// Separate from server review turns: never submitted to an LLM or job queue.
// Persist recognized help prompts only, and reconstruct the deterministic
// reply from its original review anchor, not the newest review.
const PREFIX='hu-information-history-v1:';
const LIMIT=40;
function key(id){
 if(id===null)return PREFIX+'draft';
 if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))throw Error('Invalid conversation identifier');
 return PREFIX+id;
}
function project(row){
 if(!row||!Number.isSafeInteger(row.after)||row.after<0||!informationCommand(row.prompt))throw Error('Invalid informational exchange');
 return {after:row.after,prompt:row.prompt};
}
export function readInformation(storage,id){
 const raw=storage.getItem(key(id));if(raw===null)return [];
 if(raw.length>24000)throw Error('Information history exceeds storage limit');
 const rows=JSON.parse(raw);if(!Array.isArray(rows)||rows.length>LIMIT)throw Error('Invalid information history');
 return rows.map(project);
}
export function saveInformation(storage,id,prompt,after){
 const row=project({prompt,after});if(id===null&&after!==0)throw Error('Draft has no saved review');
 const rows=[...readInformation(storage,id),row].slice(-LIMIT);
 storage.setItem(key(id),JSON.stringify(rows));
}
export function clearDraft(storage){storage.removeItem(key(null));}
export function promoteDraft(draftStorage,savedStorage,id){
 if(id===null)throw Error('Expected a saved conversation');
 const draft=readInformation(draftStorage,null);
 if(draft.some(row=>row.after!==0))throw Error('Invalid draft anchor');
 if(!draft.length)return;
 const saved=readInformation(savedStorage,id);
 if(saved.length)throw Error('New conversation already has information history');
 savedStorage.setItem(key(id),JSON.stringify(draft));
 clearDraft(draftStorage);
}
export function informationExchanges(rows,turns){
 const anchors=new Map([[0,[]]]);
 for(const turn of turns){
  if(!Number.isSafeInteger(turn.revision)||turn.revision<=0||anchors.has(turn.revision))throw Error('Invalid review anchor');
  anchors.set(turn.revision,[turn]);
 }
 const byAnchor=new Map();let omitted=0;
 for(const raw of rows){
  const row=project(raw),context=anchors.get(row.after);
  if(!context){omitted++;continue;}
  const reply=informationReply(informationCommand(row.prompt),context);
  const group=byAnchor.get(row.after)??[];group.push({prompt:row.prompt,reply});byAnchor.set(row.after,group);
 }
 return {byAnchor,omitted};
}
