"""Account conversation storage. Existing table names are retained for compatibility.
Research drafts store an agent selection. A research turn is two messages (the request and a
Markdown reply) plus one `research_turns` row that tracks whether a native run is still active.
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
    CREATE TABLE IF NOT EXISTS research_turns (
      chat_id TEXT NOT NULL REFERENCES active_help_chats(id) ON DELETE CASCADE,
      turn_id TEXT NOT NULL, state TEXT NOT NULL, run_id TEXT, algorithm_id TEXT,
      message_index INTEGER NOT NULL, request_json TEXT, created INTEGER NOT NULL,
      PRIMARY KEY(chat_id,turn_id));
    ''')


def view(row):
    cid,rev,created,updated,title,messages,agent_id,agent_name=row
    result={'id':cid,'agentId':agent_id or 'direct','revision':rev,'createdAt':created,'updatedAt':updated,'title':title,'messages':json.loads(messages),'tools':{},'model':'','pending':None}
    if agent_id is not None:
        result.update(isDraft=True,agentName=agent_name)
    return result


SELECT_CHATS = ("SELECT c.id,c.revision,c.created,c.updated,c.title,c.messages,a.agent_id,a.agent_name "
                "FROM active_help_chats c LEFT JOIN draft_chat_agents a ON c.id=a.chat_id")


def _annotate(db,chats):
    active={r[0] for r in db.execute("SELECT DISTINCT chat_id FROM research_turns WHERE state='running'")}
    for chat in chats:
        if chat['id'] in active:chat['runActive']=True
    return chats


def list_chats(db):
    return _annotate(db,[view(row) for row in db.execute(SELECT_CHATS+' ORDER BY c.updated DESC,c.id')])


def fetch_chat(db,cid):
    row=db.execute(SELECT_CHATS+' WHERE c.id=?',(cid,)).fetchone()
    return _annotate(db,[view(row)])[0] if row else None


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
    if chat.get('runActive'):raise Conflict('A research run is still active in this conversation')
    db.execute('DELETE FROM active_help_chats WHERE id=?',(cid,))


# ---- research turns -------------------------------------------------------------------------
REQUEST_ID=re.compile(r'[A-Za-z0-9_-]{8,64}')
TURN_STATES=('running','complete','failed','needs_input','interrupted')


def has_request(db,cid,request_id):
    return db.execute('SELECT 1 FROM help_turns WHERE chat_id=? AND request_id=?',(cid,request_id)).fetchone() is not None


def draft_agent_id(db,cid):
    row=db.execute('SELECT agent_id FROM draft_chat_agents WHERE chat_id=?',(cid,)).fetchone()
    return row[0] if row else None


def last_turn(db,cid):
    row=db.execute('SELECT turn_id,state,request_json FROM research_turns WHERE chat_id=? ORDER BY message_index DESC LIMIT 1',(cid,)).fetchone()
    return {'turn_id':row[0],'state':row[1],'request':json.loads(row[2]) if row[2] else None} if row else None


def begin_turn(db,cid,revision,request_id,turn_id,user_text,reply,state,*,algorithm_id=None,request=None):
    """Append a request and its reply. Returns (chat, duplicate). Idempotent per request_id."""
    if not CHAT_ID.fullmatch(cid) or not REQUEST_ID.fullmatch(request_id) or state not in TURN_STATES or type(revision) is not int:
        raise ValueError('Invalid turn')
    db.execute('BEGIN IMMEDIATE')
    chat=fetch_chat(db,cid)
    if chat is None:raise LookupError('Conversation not found')
    if has_request(db,cid,request_id):
        return chat,True
    if chat['revision']!=revision:raise Conflict('Conversation changed; reload history.')
    if not chat.get('isDraft'):raise ValueError('Choose a research agent first')
    if chat.get('runActive'):raise Conflict('A research run is still active in this conversation')
    messages=chat['messages']
    index=len(messages)+1
    messages+= [{'role':'user','content':user_text},{'role':'assistant','content':reply}]
    now=time.time_ns()//1_000_000
    db.execute('UPDATE active_help_chats SET revision=revision+1,updated=?,messages=? WHERE id=?',(now,json.dumps(messages),cid))
    db.execute('INSERT INTO help_turns VALUES(?,?,?)',(cid,request_id,json.dumps({'turn_id':turn_id})))
    db.execute('INSERT INTO research_turns VALUES(?,?,?,?,?,?,?,?)',(cid,turn_id,state,None,algorithm_id,index,json.dumps(request) if request is not None else None,now))
    return fetch_chat(db,cid),False


def link_run(db,cid,turn_id,run_id):
    """Record the native run id as soon as it exists, so a restart can find it."""
    db.execute('UPDATE research_turns SET run_id=? WHERE chat_id=? AND turn_id=?',(run_id,cid,turn_id))


def finish_turn(db,cid,turn_id,state,reply,run_id=None):
    """Replace a running turn's placeholder reply with its final text. No-op if already finished."""
    if state not in TURN_STATES or state=='running':raise ValueError('Invalid final state')
    db.execute('BEGIN IMMEDIATE')
    row=db.execute("SELECT message_index,run_id FROM research_turns WHERE chat_id=? AND turn_id=? AND state='running'",(cid,turn_id)).fetchone()
    if not row:return False
    chat=fetch_chat(db,cid)
    if chat is None:return False
    messages=chat['messages'];messages[row[0]]={'role':'assistant','content':reply}
    now=time.time_ns()//1_000_000
    db.execute('UPDATE active_help_chats SET revision=revision+1,updated=?,messages=? WHERE id=?',(now,json.dumps(messages),cid))
    db.execute('UPDATE research_turns SET state=?,run_id=? WHERE chat_id=? AND turn_id=?',(state,run_id or row[1],cid,turn_id))
    return True


def running_turns(db):
    return [(r[0],r[1],r[2]) for r in db.execute("SELECT chat_id,turn_id,run_id FROM research_turns WHERE state='running'")]
