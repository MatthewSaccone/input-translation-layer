// Convert only complete, plain-text direct chats. Never archive tool calls,
// uploads, agent metadata, pending decisions or executable state.
export function textSnapshot(chat){
  if(!chat||chat.agentId!=='direct'||chat.pending||Object.keys(chat.tools||{}).length||!Array.isArray(chat.messages)||!chat.messages.length||chat.messages.length>100)return null;
  const messages=[];
  for(const m of chat.messages){
    if(!m||!['user','assistant'].includes(m.role)||m.uploads?.length||m.mosaHandoff)return null;
    let text;
    if(typeof m.content==='string')text=m.content;
    else if(m.role==='assistant'&&Array.isArray(m.content)&&m.content.length&&m.content.every(b=>b.type==='text'&&typeof b.text==='string'))text=m.content.map(b=>b.text).join('\n');
    else return null;
    if(!text.trim()||text.length>8000)return null;
    messages.push({role:m.role,text});
  }
  const title=(typeof chat.title==='string'&&chat.title.trim()?chat.title:messages[0].text.replace(/\s+/g,' ')).slice(0,120);
  const value={title,messages};
  return new TextEncoder().encode(JSON.stringify(value)).length<=128*1024?value:null;
}
