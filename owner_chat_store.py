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
    CREATE TABLE IF NOT EXISTS chat_execution (
      chat_id TEXT PRIMARY KEY REFERENCES active_help_chats(id) ON DELETE CASCADE,
      execution TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS research_plans (
      chat_id TEXT NOT NULL, turn_id TEXT NOT NULL, execution TEXT NOT NULL, algorithm_id TEXT NOT NULL,
      digest TEXT NOT NULL, payload_json TEXT NOT NULL,
      PRIMARY KEY(chat_id,turn_id),
      FOREIGN KEY(chat_id) REFERENCES active_help_chats(id) ON DELETE CASCADE);
    ''')


FILLER=re.compile(r"^(?:(?:hi|hello|hey|please|can you|could you|would you|help me(?: to)?|i want(?: you)? to|i would like to|i'd like to)\b[\s,!.:]*)+",re.I)


def topic_title(text):
    """A short title from the wording of the first request. No model call."""
    words=' '.join(text.split())
    title=FILLER.sub('',words).strip(' ,.!?:') or words
    if len(title)>48:title=(title[:49].rsplit(' ',1)[0] if ' ' in title[:49] else title[:48]).rstrip(' ,.;:')+'…'
    return title[:1].upper()+title[1:]


def view(row):
    cid,rev,created,updated,title,messages,agent_id,agent_name,run_active=row
    result={'id':cid,'agentId':agent_id or 'direct','revision':rev,'createdAt':created,'updatedAt':updated,'title':title,'messages':json.loads(messages),'tools':{},'model':'','pending':None}
    if agent_id is not None:
        result.update(isDraft=True,agentName=agent_name)
<<<<<<< HEAD
    first=next((m['content'] for m in result['messages'] if m.get('role')=='user' and isinstance(m.get('content'),str) and m['content'].strip()),None)
    # Drafts are stored under the agent name until they have a request to be named after.
    if first and title==agent_name:result['title']=topic_title(first)
=======
    if run_active:
        result['runActive']=True
>>>>>>> 6a98e8f32c76c9cdf466d557dc4e328a8f29bfc9
    return result


SELECT_CHATS = ("SELECT c.id,c.revision,c.created,c.updated,c.title,c.messages,a.agent_id,a.agent_name,"
                "EXISTS(SELECT 1 FROM research_turns rt WHERE rt.chat_id=c.id AND rt.state='running') "
                "FROM active_help_chats c LEFT JOIN draft_chat_agents a ON c.id=a.chat_id")


def _annotate(db,chats):
    active={r[0] for r in db.execute("SELECT DISTINCT chat_id FROM research_turns WHERE state='running'")}
    where={r[0]:r[1] for r in db.execute('SELECT chat_id,execution FROM chat_execution')}
    plans={r[0]:{'turnId':r[1],'execution':r[2],'digest':r[3]} for r in db.execute(
        "SELECT t.chat_id,t.turn_id,p.execution,p.digest FROM research_turns t JOIN research_plans p ON p.chat_id=t.chat_id AND p.turn_id=t.turn_id WHERE t.state='awaiting_confirmation'")}
    for chat in chats:
        if chat['id'] in active:chat['runActive']=True
        if chat.get('isDraft'):chat['execution']=where.get(chat['id'],'local')
        if chat['id'] in plans:chat['pendingPlan']=plans[chat['id']]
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
TURN_STATES=('running','complete','failed','needs_input','interrupted','awaiting_confirmation','declined')
EXECUTIONS=('local','compute_canada')


def has_request(db,cid,request_id):
    return db.execute('SELECT 1 FROM help_turns WHERE chat_id=? AND request_id=?',(cid,request_id)).fetchone() is not None


def draft_agent_id(db,cid):
    row=db.execute('SELECT agent_id FROM draft_chat_agents WHERE chat_id=?',(cid,)).fetchone()
    return row[0] if row else None


def last_turn(db,cid):
    row=db.execute('SELECT turn_id,state,request_json FROM research_turns WHERE chat_id=? ORDER BY message_index DESC LIMIT 1',(cid,)).fetchone()
    return {'turn_id':row[0],'state':row[1],'request':json.loads(row[2]) if row[2] else None} if row else None


def chat_execution(db,cid):
    row=db.execute('SELECT execution FROM chat_execution WHERE chat_id=?',(cid,)).fetchone()
    return row[0] if row else 'local'


def set_execution(db,cid,execution,*,allowed=True,reason=''):
    """Choose where this chat's runs happen. Refused while a run is active or a plan awaits confirmation."""
    if not CHAT_ID.fullmatch(cid) or execution not in EXECUTIONS:raise ValueError('Invalid execution choice')
    db.execute('BEGIN IMMEDIATE')
    chat=fetch_chat(db,cid)
    if chat is None:raise LookupError('Conversation not found')
    if not chat.get('isDraft'):raise ValueError('Choose a research agent first')
    if chat.get('runActive'):raise Conflict('A research run is still active in this conversation')
    if chat.get('pendingPlan'):raise Conflict('Confirm or cancel the pending plan first')
    if execution!='local' and not allowed:raise ValueError(reason or 'This agent cannot run there.')
    db.execute('INSERT OR REPLACE INTO chat_execution VALUES(?,?)',(cid,execution))
    return fetch_chat(db,cid)


def get_plan(db,cid,turn_id):
    """The plan of a turn that is still waiting for confirmation, or None."""
    row=db.execute("SELECT p.execution,p.algorithm_id,p.digest,p.payload_json,t.message_index FROM research_plans p JOIN research_turns t "
                   "ON t.chat_id=p.chat_id AND t.turn_id=p.turn_id WHERE p.chat_id=? AND p.turn_id=? AND t.state='awaiting_confirmation'",(cid,turn_id)).fetchone()
    return {'execution':row[0],'algorithm_id':row[1],'digest':row[2],'payload':json.loads(row[3]),'message_index':row[4]} if row else None


def _resolve_plan(db,cid,turn_id,from_state,to_state,reply,*,keep_plan):
    db.execute('BEGIN IMMEDIATE')
    row=db.execute('SELECT message_index FROM research_turns WHERE chat_id=? AND turn_id=? AND state=?',(cid,turn_id,from_state)).fetchone()
    if not row:return False
    chat=fetch_chat(db,cid)
    if chat is None:return False
    messages=chat['messages'];messages[row[0]]={'role':'assistant','content':reply}
    now=time.time_ns()//1_000_000
    db.execute('UPDATE active_help_chats SET revision=revision+1,updated=?,messages=? WHERE id=?',(now,json.dumps(messages),cid))
    db.execute('UPDATE research_turns SET state=? WHERE chat_id=? AND turn_id=?',(to_state,cid,turn_id))
    if not keep_plan:db.execute('DELETE FROM research_plans WHERE chat_id=? AND turn_id=?',(cid,turn_id))
    return True


def confirm_plan(db,cid,turn_id,reply):
    """Atomically move a waiting plan to 'running'. False if it was already confirmed, declined or is gone."""
    return _resolve_plan(db,cid,turn_id,'awaiting_confirmation','running',reply,keep_plan=False)


def decline_plan(db,cid,turn_id,reply):
    return _resolve_plan(db,cid,turn_id,'awaiting_confirmation','declined',reply,keep_plan=False)


def reply_of(db,cid,turn_id):
    row=db.execute('SELECT message_index FROM research_turns WHERE chat_id=? AND turn_id=?',(cid,turn_id)).fetchone()
    chat=fetch_chat(db,cid)
    return chat['messages'][row[0]]['content'] if row and chat else ''


def begin_turn(db,cid,revision,request_id,turn_id,user_text,reply,state,*,algorithm_id=None,request=None,plan=None):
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
    if chat.get('pendingPlan'):raise Conflict('Confirm or cancel the pending plan first')
    messages=chat['messages']
    index=len(messages)+1
    messages+= [{'role':'user','content':user_text},{'role':'assistant','content':reply}]
    now=time.time_ns()//1_000_000
    db.execute('UPDATE active_help_chats SET revision=revision+1,updated=?,messages=? WHERE id=?',(now,json.dumps(messages),cid))
    db.execute('INSERT INTO help_turns VALUES(?,?,?)',(cid,request_id,json.dumps({'turn_id':turn_id})))
    db.execute('INSERT INTO research_turns VALUES(?,?,?,?,?,?,?,?)',(cid,turn_id,state,None,algorithm_id,index,json.dumps(request) if request is not None else None,now))
    if state=='awaiting_confirmation':
        if not plan:raise ValueError('A plan awaiting confirmation needs its plan')
        db.execute('INSERT INTO research_plans VALUES(?,?,?,?,?,?)',(cid,turn_id,plan['execution'],plan['algorithm_id'],plan['digest'],json.dumps(plan['payload'])))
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
