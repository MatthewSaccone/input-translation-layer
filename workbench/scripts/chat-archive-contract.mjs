// Only explicit text snapshots. No forwarding of agent state, tools or credentials.
const prefix='/api/hulab/chat-archive';
const id=/^[0-9a-f]{64}$/;
const maxBytes=128*1024;
export function archivePath(route){
  if(route===prefix)return '/chat-archive';
  if(route.startsWith(prefix+'/')&&id.test(route.slice(prefix.length+1)))return '/chat-archive/'+route.slice(prefix.length+1);
  return null;
}
export function validSnapshot(x){
  return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')==='messages,title'&&typeof x.title==='string'&&x.title.trim()&&x.title.length<=120&&Array.isArray(x.messages)&&x.messages.length>0&&x.messages.length<=100&&x.messages.every(m=>m&&Object.keys(m).sort().join(',')==='role,text'&&['user','assistant'].includes(m.role)&&typeof m.text==='string'&&m.text.trim()&&m.text.length<=8000);
}
export async function archiveBody(req){
  if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')throw Error('JSON required');
  let total=0;const chunks=[];
  for await(const chunk of req){const bytes=Buffer.from(chunk);total+=bytes.length;if(total>maxBytes)throw Error('Snapshot too large');chunks.push(bytes);}
  const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!validSnapshot(value))throw Error('Invalid snapshot');
  return JSON.stringify(value);
}
export function cleanArchive(data,path,method){
  const time=x=>typeof x==='string'&&x.length<=80;
  const meta=x=>x&&id.test(x.id)&&time(x.saved_at);
  if(method==='POST'){
    if(!meta(data)||typeof data.already_saved!=='boolean')throw Error('Invalid receipt');
    return {id:data.id,saved_at:data.saved_at,already_saved:data.already_saved};
  }
  if(path==='/chat-archive'){
    if(!Array.isArray(data?.archives)||data.archives.length>200)throw Error('Invalid list');
    return {archives:data.archives.map(x=>{
      if(!meta(x)||typeof x.title!=='string'||x.title.length>120||!Number.isSafeInteger(x.message_count)||x.message_count<1||x.message_count>100)throw Error('Invalid row');
      return {id:x.id,saved_at:x.saved_at,title:x.title,message_count:x.message_count};
    })};
  }
  if(data?.snapshot===null)return {snapshot:null};
  const x=data?.snapshot;
  if(!meta(x)||x.id!==path.slice('/chat-archive/'.length)||!validSnapshot({title:x.title,messages:x.messages}))throw Error('Invalid snapshot');
  return {snapshot:{id:x.id,saved_at:x.saved_at,title:x.title,messages:x.messages}};
}
