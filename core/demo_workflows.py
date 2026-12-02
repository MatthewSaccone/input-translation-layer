"""Persistent, manually advanced demonstration records. No task runner or model calls.

Only two built-in UI demonstrations are accepted. No arbitrary stage definitions,
commands, paths, resource references, scientific inputs or adapter dispatch.
"""
from datetime import datetime, timezone
from uuid import uuid4

STAGES = ('Check example input', 'Process example text', 'Check example result', 'Create demonstration summary')
TEMPLATES = ('success', 'recoverable_failure')
ACTIONS = ('start', 'advance', 'retry', 'cancel')


def now():
    return datetime.now(timezone.utc).isoformat()


class DemoConflict(ValueError):
    pass


class DemoWorkflows:
    def __init__(self, store):
        self.store = store
        with store._connection(write=True) as c:
            c.execute('''CREATE TABLE IF NOT EXISTS demo_workflows (
                workflow_id TEXT PRIMARY KEY, template TEXT NOT NULL CHECK(template IN ('success','recoverable_failure')),
                status TEXT NOT NULL CHECK(status IN ('draft','running','failed','completed','cancelled')),
                stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 4), attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 2),
                revision INTEGER NOT NULL CHECK(revision >= 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)''')
            c.execute('''CREATE TABLE IF NOT EXISTS demo_workflow_events (
                workflow_id TEXT NOT NULL REFERENCES demo_workflows(workflow_id) ON DELETE CASCADE,
                revision INTEGER NOT NULL, stage INTEGER NOT NULL, attempt INTEGER NOT NULL,
                event TEXT NOT NULL, recorded_at TEXT NOT NULL, PRIMARY KEY(workflow_id,revision))''')

    @staticmethod
    def _row(c, workflow_id):
        row = c.execute('SELECT * FROM demo_workflows WHERE workflow_id=?', (workflow_id,)).fetchone()
        if row is None:
            raise KeyError(workflow_id)
        return dict(row)

    @staticmethod
    def _view(c, row):
        events = [dict(e) for e in c.execute('SELECT revision,stage,attempt,event,recorded_at FROM demo_workflow_events WHERE workflow_id=? ORDER BY revision', (row['workflow_id'],))]
        status, stage = row['status'], row['stage']
        allowed = {'draft':['start','cancel'], 'running':['advance','cancel'], 'failed':['retry','cancel']}.get(status, [])
        return {**row, 'kind':'manual_synthetic_demo', 'execution_enabled':False, 'scientific_output':False,
                'completed_stages':stage, 'total_stages':len(STAGES), 'allowed_actions':allowed,
                'stages':[{'index':i,'name':name,'status':'completed' if i<stage else status if i==stage and status in ('running','failed','cancelled') else 'pending'} for i,name in enumerate(STAGES)],
                'error':{'code':'DEMO_INJECTED_FAILURE','message':'Intentional demonstration failure. Retry records a new attempt.'} if status=='failed' else None,
                'events':events}

    def create(self, template):
        if template not in TEMPLATES:
            raise ValueError('Unknown demonstration template')
        ident, stamp = uuid4().hex, now()
        with self.store._connection(write=True) as c:
            c.execute('INSERT INTO demo_workflows VALUES (?,?,?,?,?,?,?,?)',(ident,template,'draft',0,1,0,stamp,stamp))
            c.execute('INSERT INTO demo_workflow_events VALUES (?,?,?,?,?,?)',(ident,0,0,1,'created',stamp))
            return self._view(c,self._row(c,ident))

    def get(self, ident):
        with self.store._connection() as c:
            return self._view(c,self._row(c,ident))

    def list(self):
        with self.store._connection() as c:
            rows = c.execute('SELECT * FROM demo_workflows ORDER BY updated_at DESC,workflow_id DESC LIMIT 51').fetchall()
            return {'records':[self._view(c,dict(r)) for r in rows[:50]],'truncated':len(rows)>50,
                    'kind':'manual_synthetic_demo','execution_enabled':False,'scientific_output':False}

    def transition(self, ident, revision, action):
        if action not in ACTIONS:
            raise ValueError('Unknown demonstration action')
        with self.store._connection(write=True) as c:
            row = self._row(c,ident)
            if row['revision'] != revision:
                raise DemoConflict('Record changed; refresh before trying again')
            status, stage, attempt = row['status'], row['stage'], row['attempt']
            event_stage, event_attempt = stage, attempt
            if action=='start' and status=='draft':
                status,event='running','approved_and_started'
            elif action=='advance' and status=='running':
                if row['template']=='recoverable_failure' and stage==1 and attempt==1:
                    status,event='failed','stage_failed'
                else:
                    stage+=1
                    attempt=1
                    status='completed' if stage==len(STAGES) else 'running'
                    event='stage_completed'
            elif action=='retry' and status=='failed':
                attempt+=1
                event_attempt=attempt
                status,event='running','retry_started'
            elif action=='cancel' and status in ('draft','running','failed'):
                status,event='cancelled','cancelled'
            else:
                raise DemoConflict('Action not allowed in current state')
            stamp=now()
            c.execute('UPDATE demo_workflows SET status=?,stage=?,attempt=?,revision=?,updated_at=? WHERE workflow_id=?',(status,stage,attempt,revision+1,stamp,ident))
            c.execute('INSERT INTO demo_workflow_events VALUES (?,?,?,?,?,?)',(ident,revision+1,event_stage,event_attempt,event,stamp))
            return self._view(c,self._row(c,ident))
