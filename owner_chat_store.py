"""Historical account conversation storage. Existing table names are retained for compatibility.
Empty research drafts may store a display-only agent selection. No turns are created.
"""
import json
import re
import time

CHAT_ID=re.compile(r'chat-[a-z0-9]{1,48}-[a-z0-9]{1,16}')

class Conflict(ValueError): pass


def setup(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS active_help_chats (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL, created INTEGER NOT NULL,
      updated INTEGER NOT NULL, title TEXT NOT NULL, messages TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS help_turns (
      chat_id TEXT NOT NULL REFERENCES active_help_chats(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL, request_body TEXT NOT NULL, PRIMARY KEY(chat_id,request_id));
    CREATE TABLE IF NOT EXISTS draft_chat_agents (
      chat_id TEXT PRIMARY KEY REFERENCES active_help_chats(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL, agent_name TEXT NOT NULL);
    ''')


def view(row):
    cid,rev,created,updated,title,messages,agent_id,agent_name=row
    result={'id':cid,'agentId':agent_id or 'direct','revision':rev,'createdAt':created,'updatedAt':updated,'title':title,'messages':json.loads(messages),'tools':{},'model':'','pending':None}
    if agent_id is not None:
        result.update(isDraft=True,agentName=agent_name)
    return result


SELECT_CHATS = ("SELECT c.id,c.revision,c.created,c.updated,c.title,c.messages,a.agent_id,a.agent_name "
                "FROM active_help_chats c LEFT JOIN draft_chat_agents a ON c.id=a.chat_id")


def list_chats(db):
    return [view(row) for row in db.execute(SELECT_CHATS+' ORDER BY c.updated DESC,c.id')]


def fetch_chat(db,cid):
    row=db.execute(SELECT_CHATS+' WHERE c.id=?',(cid,)).fetchone()
    return view(row) if row else None


def select_draft_agent(db,cid,data):
    # Store a display identity only. No instructions, inputs, messages or execution state.
    if not CHAT_ID.fullmatch(cid) or set(data)!={'agent_id','agent_name','revision'}:
        raise ValueError('Invalid draft selection')
    agent_id,name,revision=data['agent_id'],data['agent_name'],data['revision']
    if not isinstance(agent_id,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,99}',agent_id) or agent_id=='direct':
        raise ValueError('Invalid agent identity')
    if not isinstance(name,str) or not 1<=len(name.strip())<=120 or any(ord(c)<32 or ord(c)==127 for c in name):
        raise ValueError('Invalid agent name')
    name=name.strip();name.encode('utf-8')
    if type(revision) is not int or revision<0:raise ValueError('Invalid revision')
    db.execute('BEGIN IMMEDIATE')
    chat=fetch_chat(db,cid)
    now=time.time_ns()//1_000_000
    if chat is None:
        if revision!=0:raise Conflict('Draft changed; reload history')
        db.execute('INSERT INTO active_help_chats VALUES(?,?,?,?,?,?)',(cid,1,now,now,name,'[]'))
        db.execute('INSERT INTO draft_chat_agents VALUES(?,?,?)',(cid,agent_id,name))
    else:
        if not chat.get('isDraft') or chat['messages'] or chat['revision']!=revision:
            raise Conflict('Only an unchanged empty research draft can be edited')
        db.execute('UPDATE active_help_chats SET revision=revision+1,updated=?,title=? WHERE id=?',(now,name,cid))
        db.execute('UPDATE draft_chat_agents SET agent_id=?,agent_name=? WHERE chat_id=?',(agent_id,name,cid))
    return fetch_chat(db,cid)


def delete_chat(db,cid,revision):
    if not CHAT_ID.fullmatch(cid) or type(revision) is not int:raise ValueError('Invalid deletion')
    db.execute('BEGIN IMMEDIATE')
    chat=fetch_chat(db,cid)
    if chat is None or chat['revision']!=revision:raise Conflict('Conversation changed; reopen it')
    db.execute('DELETE FROM active_help_chats WHERE id=?',(cid,))
