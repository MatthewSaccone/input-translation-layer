import pytest
from core.execution.desktop_hpc import Jobs, parse_status

@pytest.mark.parametrize('raw,state,detail',[
    ('123|RUNNING|g13\n123|PENDING|0:0\n','RUNNING','g13'),
    ('123|PENDING|(Priority)\n123|PENDING|0:0\n','PENDING','(Priority)'),
    ('123|COMPLETED|0:0\n','COMPLETED','Exit code: 0:0'),
    ('123|CANCELLED by 1234|0:0\n','CANCELLED','Exit code: 0:0'),
    ('','UNKNOWN','Scheduler record not available')])
def test_status(raw,state,detail):
    assert parse_status(raw)=={'state':state,'detail':detail}

def test_persistence_and_scope(tmp_path):
    path=tmp_path/'jobs.sqlite'; j=Jobs(path,'profileA');j.add('123');j.update('123',{'state':'COMPLETED','detail':'Exit code: 0:0'});j.db.close()
    j=Jobs(path,'profileA');assert j.list()[0]['state']=='COMPLETED';j.require('123');j.db.close()
    j=Jobs(path,'profileB');assert j.list()==[]
    for bad in ('123','123;ls','../123'):
        with pytest.raises(ValueError):j.require(bad)
    j.db.close()

def test_worker_lifecycle(monkeypatch,tmp_path):
    from core.execution import desktop_hpc as worker
    class Transport:
        def is_active(self): return True
        def is_authenticated(self): return True
    class SSH:
        transport=Transport()
        finished=False
        def __init__(self,*args,**kwargs): pass
        def run(self,cmd):
            if cmd=='hostname; whoami': return 'login\nuser\n'
            if 'sbatch' in cmd: return '123\n'
            if 'squeue' in cmd:
                return '123|COMPLETED|0:0\n' if self.finished else '123|PENDING|(Priority)\n123|PENDING|0:0\n'
            return ''
        def download(self,remote,dest): dest.write_text('HULAB_REMOTE_DIAGNOSTIC_OK')
        def close(self): pass
    ssh=SSH(); monkeypatch.setattr(worker,'SSHSession',lambda *a,**kw:ssh)
    initial={'username':'user','account':'rrg-test_gpu','id':'profile','keyPath':'key','database':str(tmp_path/'jobs.sqlite')}
    destination=tmp_path/'log.out'; messages=[]
    def requests():
        yield initial
        yield {'op':'submit'}
        yield {'op':'download','job':'123','destination':str(destination)}
        assert not destination.exists()
        ssh.finished=True
        yield {'op':'download','job':'123','destination':str(destination)}
        yield {'op':'disconnect'}
    it=iter(requests()); monkeypatch.setattr(worker,'read',lambda:next(it));monkeypatch.setattr(worker,'emit',lambda **m:messages.append(m))
    worker.serve()
    assert [m['event'] for m in messages]==['connected','result','error','result']
    assert 'not ready' in messages[2]['message']
    assert destination.read_text()=='HULAB_REMOTE_DIAGNOSTIC_OK'
    it=iter([initial,{'op':'disconnect'}]);worker.serve();assert messages[-1]['jobs'][0]['state']=='COMPLETED'
