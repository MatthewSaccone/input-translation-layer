// Local presentation preferences only. No mutation of saved reviews or jobs.
const prefix='hu-chat-management-v1:';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const key=id=>{if(!validId(id))throw Error('Invalid conversation identifier');return prefix+id;};
const empty=()=>({title:'',archived:false});
export function cleanTitle(value){
 if(typeof value!=='string')throw Error('Invalid title');
 const title=value.trim();
 if(title.length>80||/[\u0000-\u001f\u007f]/.test(title))throw Error('Use a title of up to 80 characters on one line.');
 return title;
}
export function readPreference(storage,id){
 const raw=storage.getItem(key(id));if(raw===null)return empty();
 if(raw.length>1000)throw Error('Invalid chat preference');
 const value=JSON.parse(raw);
 if(!value||typeof value.archived!=='boolean'||typeof value.title!=='string')throw Error('Invalid chat preference');
 return {title:cleanTitle(value.title),archived:value.archived};
}
export function writePreference(storage,id,changes){
 const previous=readPreference(storage,id);
 const title=Object.hasOwn(changes,'title')?cleanTitle(changes.title):previous.title;
 const archived=Object.hasOwn(changes,'archived')?changes.archived:previous.archived;
 if(typeof archived!=='boolean')throw Error('Invalid archive state');
 const value={title,archived};storage.setItem(key(id),JSON.stringify(value));return value;
}
export function historyView(rows,read,{query='',showArchived=false,active=null}={}){
 const seen=new Set(),entries=[];let unavailable=false,archivedCount=0;
 const filter=String(query).trim().toLowerCase();
 for(const row of rows){
  if(!row||!validId(row.id)||typeof row.title!=='string'||seen.has(row.id))continue;
  seen.add(row.id);let pref=empty();
  try{pref=read(row.id);}catch{unavailable=true;}
  const title=pref.title||row.title||'New chat';
  if(pref.archived)archivedCount++;
  const matches=title.toLowerCase().includes(filter)||row.title.toLowerCase().includes(filter);
  if(row.id===active||((showArchived||!pref.archived)&&matches))entries.push({id:row.id,title,archived:pref.archived});
 }
 return {entries,archivedCount,unavailable};
}
