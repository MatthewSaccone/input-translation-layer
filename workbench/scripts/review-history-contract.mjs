// Fixed read-only history routes; no arbitrary forwarding, execution or raw review records.
const ID=/^[0-9a-f]{32}$/;
const validText=(value,limit)=>typeof value==='string'&&value.length<=limit;
const validCount=value=>Number.isSafeInteger(value)&&value>=0;
export function historyPath(route){
  if(route==='/api/hulab/history')return '/history';
  const prefix='/api/hulab/history/';
  if(route.startsWith(prefix)&&ID.test(route.slice(prefix.length)))return '/history/'+route.slice(prefix.length);
  return null;
}
export function cleanHistory(data,path){
  if(!data||data.mode!=='review_only'||data.execution_enabled!==false||!['available','not_present','not_found','unavailable'].includes(data.storage))throw Error('Unexpected history response');
  const base={mode:'review_only',execution_enabled:false,storage:data.storage};
  if(data.storage!=='available')return base;
  const row=x=>{
    if(!x||typeof x.id!=='string'||!ID.test(x.id)||!validText(x.title,240)||!validText(x.updated_at,80))throw Error('Invalid conversation');
    return {id:x.id,title:x.title,updated_at:x.updated_at};
  };
  if(path==='/history'){
    if(!Array.isArray(data.conversations)||data.conversations.length>100||data.limit!==100)throw Error('Invalid history list');
    return {...base,limit:100,conversations:data.conversations.map(x=>{
      if(!validCount(x.turn_count))throw Error('Invalid turn count');
      return {...row(x),turn_count:x.turn_count};
    })};
  }
  const conversation=row(data.conversation);
  if(conversation.id!==path.slice('/history/'.length)||!Array.isArray(data.turns)||data.turns.length>50||data.limit!==50)throw Error('Invalid history detail');
  return {...base,conversation,limit:50,turns:data.turns.map(t=>{
    if(!t||!validCount(t.revision)||!validText(t.prompt,8000)||![0,1].includes(t.truncated))throw Error('Invalid turn');
    return {revision:t.revision,prompt:t.prompt,truncated:Boolean(t.truncated)};
  })};
}
