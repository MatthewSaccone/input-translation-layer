"""Local single-operator account service. Research chat runs only when a verified native runtime is attached."""
from __future__ import annotations
import argparse
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import subprocess
import socket
import threading
import time
from contextlib import contextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, FileResponse, Response
from starlette.concurrency import run_in_threadpool
from owner_research import Busy, ProviderUnavailable
from owner_chat_store import setup as setup_chats, list_chats, delete_chat, select_draft_agent, set_execution, draft_agent_id, Conflict

ROOT = Path(__file__).resolve().parent
PORT = 4174
COOKIE = 'hulab_owner_session'
SESSION_SECONDS = 12 * 60 * 60
EMAIL = re.compile(r'[^\s@]+@[^\s@]+\.[^\s@]+')
TOKEN = re.compile(r'[A-Za-z0-9_-]{43}')
RESOURCES = (
    ('mac_amp', 'MAC-AMP', 'Ready2Use (version not recorded)', ('algorithms/mac_amp', '../macamp-ready2use-main', '../MAC-AMP_v1')),
    ('rl_diffusion', 'RL-Diffusion', 'Undergraduate inference demo (version not recorded)', ('algorithms/rl_diffusion', '../a_undergraduate', '../RL-Diffusion')),
)


def default_state():
    base = Path(os.environ.get('LOCALAPPDATA', Path.home() / '.local' / 'share')) if os.name == 'nt' else Path.home() / '.local' / 'share'
    return base / 'hulab-workbench-owner' / 'owner.sqlite3'


@contextmanager
def connect(path):
    db = sqlite3.connect(path, timeout=5)
    try:
        db.execute('PRAGMA foreign_keys=ON')
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


def password_hash(password, salt):
    return hashlib.scrypt(password.encode('utf-8'), salt=salt, n=2**15, r=8, p=3, maxmem=128*1024*1024, dklen=32)


def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if path.is_symlink():
        raise ValueError('State database must not be a symlink')
    if not path.exists():
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
    with connect(path) as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS owner (singleton INTEGER PRIMARY KEY CHECK(singleton=1), email TEXT NOT NULL, name TEXT NOT NULL, salt BLOB NOT NULL, digest BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS resource_preferences (id TEXT PRIMARY KEY, saved INTEGER NOT NULL CHECK(saved IN (0,1)));
        CREATE TABLE IF NOT EXISTS login_throttle (singleton INTEGER PRIMARY KEY CHECK(singleton=1), attempts INTEGER NOT NULL, window_start INTEGER NOT NULL);
        ''')
        setup_chats(db)
    if os.name != 'nt':
        path.chmod(0o600)


def provision(path, email, name, password):
    email = email.strip().casefold()
    name = name.strip()
    if not EMAIL.fullmatch(email) or len(email)>254 or not 1<=len(name)<=100 or not 12<=len(password)<=128:
        raise ValueError('Valid email, display name and password of 12–128 characters required')
    initialize(path)
    salt = secrets.token_bytes(16)
    digest = password_hash(password, salt)
    with connect(path) as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM owner').fetchone():
            raise ValueError('An owner already exists; refusing to replace the account')
        db.execute('INSERT INTO owner VALUES(1,?,?,?,?)', (email,name,salt,digest))


def user_view(row):
    return {'id':'local-owner','email':row[0],'name':row[1],'role':'user'}


def token_hash(token):
    return hashlib.sha256(token.encode('ascii')).hexdigest()


def authenticate(path, email, password):
    now=int(time.time())
    # Persist an attempt budget across process restarts, before performing a KDF.
    with connect(path) as db:
        db.execute('BEGIN IMMEDIATE')
        throttle=db.execute('SELECT attempts,window_start FROM login_throttle WHERE singleton=1').fetchone()
        count,start=throttle if throttle and now-throttle[1]<300 else (0,now)
        if count>=6:
            return None,429
        db.execute('INSERT OR REPLACE INTO login_throttle VALUES(1,?,?)',(count+1,start))
        row=db.execute('SELECT email,name,salt,digest FROM owner WHERE singleton=1').fetchone()
    if not row:
        return None,401
    valid=hmac.compare_digest(password_hash(password,row[2]),row[3])
    if not valid or email.strip().casefold()!=row[0]:
        return None,401
    token=secrets.token_urlsafe(32)
    with connect(path) as db:
        db.execute('DELETE FROM login_throttle')
        db.execute('DELETE FROM sessions WHERE expires<=?',(now,))
        # A single operator can have up to ten live sessions; revoke the oldest.
        db.execute('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions ORDER BY expires DESC LIMIT -1 OFFSET 9)')
        db.execute('INSERT INTO sessions VALUES(?,?)',(token_hash(token),now+SESSION_SECONDS))
    return token,200


def lookup_session(path, token):
    if not token or not TOKEN.fullmatch(token):
        return None
    with connect(path) as db:
        row=db.execute('SELECT email,name FROM owner WHERE singleton=1 AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND expires>?)',(token_hash(token),int(time.time()))).fetchone()
    return user_view(row) if row else None


def resource_inventory(path, root):
    with connect(path) as db:
        saved={r[0] for r in db.execute('SELECT id FROM resource_preferences WHERE saved=1')}
    return {'resources':[{'id':rid,'name':name,'reference':reference,'directory_present':any((root/p).is_dir() for p in candidates),'availability':'not_verified','execution_enabled':False,'saved':rid in saved} for rid,name,reference,candidates in RESOURCES]}


def check_provider(root):
    """Explicit metadata-only provider diagnostic, never send a prompt or enable chat."""
    from dotenv import dotenv_values
    import httpx
    from openai import OpenAI, AuthenticationError, PermissionDeniedError, NotFoundError, RateLimitError
    key = os.environ.get('OPENAI_API_KEY') or dotenv_values(root/'.env', interpolate=False).get('OPENAI_API_KEY')
    if not key or not key.strip():return {'status':'not_configured','model':'gpt-4o-mini','chat_enabled':False}
    status='unavailable'
    try:
        with httpx.Client(trust_env=False, follow_redirects=False, timeout=10) as http:
            with OpenAI(api_key=key.strip(),base_url='https://api.openai.com/v1',max_retries=0,timeout=10,http_client=http) as client:
                client.models.retrieve('gpt-4o-mini')
                status='metadata_accessible'
    except (AuthenticationError,PermissionDeniedError):status='credential_rejected'
    except NotFoundError:status='model_not_accessible'
    except RateLimitError:status='rate_limited'
    except Exception:pass # Never expose provider exception content or credentials.
    return {'status':status,'model':'gpt-4o-mini','chat_enabled':False}


async def body_json(request, max_bytes=4096):
    if request.headers.get('content-type','').split(';')[0].strip()!='application/json':
        raise ValueError('JSON required')
    raw=bytearray()
    async for part in request.stream():
        if len(raw)+len(part)>max_bytes: raise ValueError('Request too large')
        raw.extend(part)
    value=json.loads(raw)
    if not isinstance(value,dict): raise ValueError('JSON object required')
    return value


def make_app(state, dist, root=ROOT, port=PORT, runtime=None):
    initialize(state)
    if runtime is not None:
        runtime.reconcile()
    host=f'127.0.0.1:{port}'
    origin='http://'+host
    app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
    auth_lock=threading.Lock()
    provider_lock=threading.Lock()
    turn_lock=threading.Lock()
    @app.middleware('http')
    async def guard(request,call_next):
        if request.headers.get('host')!=host or request.headers.get('origin') not in (None,origin) or request.headers.get('sec-fetch-site')=='cross-site':
            return JSONResponse({'error':'Local origin required'},403)
        if request.method not in ('GET','HEAD') and request.headers.get('origin')!=origin:
            return JSONResponse({'error':'Same-origin write required'},403)
        response=await call_next(request)
        response.headers['Cache-Control']='no-store'
        response.headers['X-Content-Type-Options']='nosniff'
        response.headers['X-Frame-Options']='DENY'
        response.headers['Referrer-Policy']='no-referrer'
        response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        return response
    def current(req): return lookup_session(state,req.cookies.get(COOKIE))
    def unauthorized(): return JSONResponse({'error':'Sign in required'},401)
    @app.get('/api/hulab/owner-status')
    def owner_status(req:Request):
        if not current(req):return unauthorized()
        if runtime is None:return {'mode':'local-owner','chat_available':False,'native_execution':False,'multi_user':False}
        return {'mode':'local-owner','multi_user':False,**runtime.status()}
    @app.get('/api/auth/get-session')
    def session(req:Request): return {'user':current(req)}
    @app.get('/api/auth/providers')
    def providers(): return {'google':False}
    @app.post('/api/auth/sign-in/email')
    async def signin(req:Request):
        try:
            data=await body_json(req)
            email,password=data.get('email'),data.get('password')
            if not isinstance(email,str) or not isinstance(password,str) or len(email)>254 or not 1<=len(password)<=128: raise ValueError()
            email.encode('utf-8');password.encode('utf-8')
        except (ValueError,UnicodeError,RecursionError): return JSONResponse({'message':'Invalid email or password'},400)
        def login():
            if not auth_lock.acquire(blocking=False): return None,429
            try:return authenticate(state,email,password)
            finally:auth_lock.release()
        token,status=await run_in_threadpool(login)
        if status!=200:return JSONResponse({'message':'Too many attempts. Try again in five minutes.' if status==429 else 'Invalid email or password'},status)
        response=JSONResponse({'ok':True})
        response.set_cookie(COOKIE,token,max_age=SESSION_SECONDS,httponly=True,samesite='strict',secure=False,path='/api')
        return response
    @app.post('/api/auth/sign-out')
    def signout(req:Request):
        token=req.cookies.get(COOKIE)
        if token and TOKEN.fullmatch(token):
            with connect(state) as db:db.execute('DELETE FROM sessions WHERE digest=?',(token_hash(token),))
        response=JSONResponse({'ok':True});response.delete_cookie(COOKIE,path='/api',httponly=True,samesite='strict');return response
    @app.post('/api/auth/sign-up/email')
    def no_signup():return JSONResponse({'message':'Create the local owner account in Terminal first.'},403)
    @app.get('/api/platform/openai')
    def provider(req:Request):return {'configured':False} if current(req) else unauthorized()
    @app.post('/api/hulab/owner-provider-check')
    async def provider_check(req:Request):
        if not current(req):return unauthorized()
        try:
            data=await body_json(req)
            if set(data)!={'check'} or data['check'] is not True:raise ValueError()
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Explicit check required'},400)
        def run():
            if not provider_lock.acquire(blocking=False):return {'status':'busy','model':'gpt-4o-mini','chat_enabled':False}
            try:return check_provider(root)
            finally:provider_lock.release()
        return await run_in_threadpool(run)
    @app.get('/manifest.json')
    def manifest():return {'format':'hu-lab.downloads','version':1,'items':[]}
    @app.get('/api/hulab/owner-run-inventory')
    def run_inventory(req:Request):
        if not current(req):return unauthorized()
        # Fixed, read-only source: no client paths, artifact contents, or execution.
        from core.standalone_runs import inventory
        source = root.resolve().parent / 'a_undergraduate'
        try:
            if source.resolve() != source or source.is_symlink():
                return {**inventory(None), 'status':'directory_unavailable'}
        except (OSError, RuntimeError):
            return {**inventory(None), 'status':'directory_unavailable'}
        return inventory(source)
    @app.get('/api/hulab/native-runs')
    def native_runs(req:Request,algorithm:str|None=None,limit:int=20):
        if not current(req):return unauthorized()
        if algorithm is not None and algorithm not in ('rl_diffusion','mac_amp'):
            return JSONResponse({'error':'Unknown algorithm'},400)
        if runtime is None:return {'runs':[]}
        return {'runs':runtime.list_native_runs(algorithm_id=algorithm,limit=limit)}
    @app.get('/api/hulab/native-runs/{run_id}')
    def native_run_detail(run_id:str,req:Request):
        if not current(req):return unauthorized()
        if runtime is None:return JSONResponse({'error':'Run not found'},404)
        try:return runtime.get_native_run(run_id)
        except LookupError:return JSONResponse({'error':'Run not found'},404)
    @app.get('/api/hulab/native-runs/{run_id}/sdf')
    def native_run_sdf(run_id:str,req:Request):
        if not current(req):return unauthorized()
        if runtime is None:return JSONResponse({'error':'SDF not available'},404)
        try:data=runtime.read_native_run_sdf(run_id)
        except LookupError:return JSONResponse({'error':'SDF not available'},404)
        return Response(content=data,media_type='chemical/x-mdl-sdfile')
    @app.get('/api/hulab/owner-resources')
    def resources(req:Request):return resource_inventory(state,root) if current(req) else unauthorized()
    @app.put('/api/hulab/owner-resources/{rid}')
    async def save_resource(rid:str,req:Request):
        if not current(req):return unauthorized()
        if rid not in {r[0] for r in RESOURCES}:return JSONResponse({'error':'Unknown resource'},404)
        try:
            data=await body_json(req)
            if set(data)!={'saved'} or type(data['saved']) is not bool:raise ValueError()
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid preference'},400)
        with connect(state) as db:db.execute('INSERT OR REPLACE INTO resource_preferences VALUES(?,?)',(rid,int(data['saved'])))
        return resource_inventory(state,root)
    @app.get('/api/hulab/macamp-connection')
    def macamp_connection(req:Request):
        if not current(req):return unauthorized()
        return runtime.macamp_connection() if runtime is not None else {'enabled':False}
    @app.put('/api/hulab/macamp-connection')
    async def macamp_connect(req:Request):
        if not current(req):return unauthorized()
        if runtime is None or not runtime.macamp_enabled:return JSONResponse({'error':'MAC-AMP is not enabled on this server.'},404)
        try:
            data=await body_json(req,4096)
            if not data or set(data)-{'link','api_key'} or any(not isinstance(v,str) for v in data.values()):raise ValueError()
            runtime.macamp_credentials().set(**data)
        except (ValueError,UnicodeError,RecursionError) as e:
            return JSONResponse({'error':str(e) if isinstance(e,ValueError) and str(e) else 'Invalid MAC-AMP connection'},400)
        return await run_in_threadpool(runtime.macamp_connection)
    @app.post('/api/hulab/macamp-connection/start')
    async def macamp_start(req:Request):
        if not current(req):return unauthorized()
        if runtime is None or not runtime.macamp_enabled:return JSONResponse({'error':'MAC-AMP is not enabled on this server.'},404)
        try:runtime.macamp_start()
        except ValueError as e:return JSONResponse({'error':str(e)},400)
        return await run_in_threadpool(runtime.macamp_connection)
    @app.post('/api/hulab/macamp-connection/stop')
    async def macamp_stop(req:Request):
        if not current(req):return unauthorized()
        if runtime is None or not runtime.macamp_enabled:return JSONResponse({'error':'MAC-AMP is not enabled on this server.'},404)
        try:await run_in_threadpool(runtime.macamp_stop)
        except ValueError as e:return JSONResponse({'error':str(e)},400)
        except Exception as e:
            if type(e).__name__=='Busy':return JSONResponse({'error':str(e)},409)
            raise
        return await run_in_threadpool(runtime.macamp_connection)
    @app.delete('/api/hulab/macamp-connection')
    async def macamp_disconnect(req:Request):
        if not current(req):return unauthorized()
        if runtime is None or not runtime.macamp_enabled:return JSONResponse({'error':'MAC-AMP is not enabled on this server.'},404)
        runtime.macamp_credentials().clear()
        return await run_in_threadpool(runtime.macamp_connection)
    cluster=None
    def cluster_service():
        nonlocal cluster
        if cluster is None:
            # The research runner and the Settings panel must share one SSH session and one job table.
            cluster=getattr(runtime,'cluster',None) if runtime is not None else None
            if cluster is None:cluster=make_cluster(root,state)
        return cluster
    @app.post('/api/local/compute-canada')
    async def compute_canada(req:Request):
        if not current(req):return unauthorized()
        from core.execution.cluster_service import ClusterError
        try:
            data=await body_json(req,16384)
            return {'data':await run_in_threadpool(cluster_service().handle,data)}
        except ClusterError as e:return JSONResponse({'error':str(e)},400)
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid request'},400)
    @app.get('/api/hulab/owner-chats')
    def chats(req:Request):
        if not current(req):return unauthorized()
        with connect(state) as db:return {'chats':list_chats(db)}
    @app.put('/api/hulab/owner-chats/{cid}/agent')
    async def choose_draft_agent(cid:str,req:Request):
        if not current(req):return unauthorized()
        try:
            data=await body_json(req)
            def save():
                if not turn_lock.acquire(blocking=False):return JSONResponse({'error':'Conversation update in progress'},409)
                try:
                    if not current(req):return unauthorized()
                    with connect(state) as db:return select_draft_agent(db,cid,data)
                finally:turn_lock.release()
            return await run_in_threadpool(save)
        except Conflict:return JSONResponse({'error':'Draft changed; reload history.'},409)
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid agent selection'},400)
    @app.put('/api/hulab/owner-chats/{cid}/execution')
    async def choose_execution(cid:str,req:Request):
        if not current(req):return unauthorized()
        if runtime is None:return JSONResponse({'error':'Algorithm execution is not connected to the account workbench.','code':'research_chat_unavailable'},503)
        try:
            data=await body_json(req)
            if set(data)!={'execution'} or not isinstance(data['execution'],str):raise ValueError()
            def save():
                if not turn_lock.acquire(blocking=False):return JSONResponse({'error':'Conversation update in progress'},409)
                try:
                    if not current(req):return unauthorized()
                    with connect(state) as db:
                        allowed,reason=runtime.execution_allowed(draft_agent_id(db,cid) or '',data['execution'])
                        return set_execution(db,cid,data['execution'],allowed=allowed,reason=reason)
                finally:turn_lock.release()
            return await run_in_threadpool(save)
        except Conflict as e:return JSONResponse({'error':str(e) or 'Conversation changed; reload history.'},409)
        except LookupError:return JSONResponse({'error':'Conversation not found'},404)
        except ValueError as e:return JSONResponse({'error':str(e) if str(e) else 'Invalid execution choice'},400)
        except (UnicodeError,RecursionError):return JSONResponse({'error':'Invalid execution choice'},400)
    def plan_action(kind):
        async def handler(cid:str,turn_id:str,req:Request):
            if not current(req):return unauthorized()
            if runtime is None:return JSONResponse({'error':'Algorithm execution is not connected to the account workbench.','code':'research_chat_unavailable'},503)
            try:
                data=await body_json(req,4096)
                allowed={'digest','language'} if kind=='confirm' else {'language'}
                if set(data)-allowed or (kind=='confirm' and 'digest' not in data) or data.get('language') not in (None,'en','zh'):raise ValueError()
            except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid request','code':'invalid_request'},400)
            def act():
                try:
                    if not current(req):return unauthorized()
                    if kind=='confirm':return runtime.confirm_turn(cid,turn_id,data['digest'],data.get('language') or 'en')
                    return runtime.decline_turn(cid,turn_id,data.get('language') or 'en')
                except Busy as e:return JSONResponse({'error':str(e),'code':'run_in_progress'},409)
                except Conflict as e:return JSONResponse({'error':str(e) or 'Conversation changed; reload history.','code':'conflict'},409)
                except LookupError:return JSONResponse({'error':'Conversation not found','code':'not_found'},404)
                except ValueError as e:return JSONResponse({'error':str(e) or 'Invalid request','code':'not_ready' if kind=='confirm' else 'invalid_request'},400)
            return await run_in_threadpool(act)
        return handler
    app.post('/api/hulab/owner-chats/{cid}/turns/{turn_id}/confirm')(plan_action('confirm'))
    app.post('/api/hulab/owner-chats/{cid}/turns/{turn_id}/decline')(plan_action('decline'))
    @app.post('/api/hulab/owner-chats/{cid}/turn')
    async def chat_turn(cid:str,req:Request):
        if not current(req):return unauthorized()
        if runtime is None:
            return JSONResponse({'error':'Algorithm execution is not connected to the account workbench.', 'code':'research_chat_unavailable'},503)
        try:
            data=await body_json(req,16384)
            if set(data)-{'text','language','revision','request_id'} or not {'text','revision','request_id'}<=set(data):raise ValueError()
            if type(data['revision']) is not int or not isinstance(data['request_id'],str) or not isinstance(data['text'],str):raise ValueError()
            if data.get('language') not in (None,'en','zh'):raise ValueError()
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid research request','code':'invalid_request'},400)
        def start():
            try:
                if not current(req):return unauthorized()
                return runtime.start_turn(cid,data['text'],data['revision'],data['request_id'],data.get('language') or 'en')
            except Busy as e:return JSONResponse({'error':str(e),'code':'run_in_progress'},409)
            except Conflict as e:return JSONResponse({'error':str(e) or 'Conversation changed; reload history.','code':'conflict'},409)
            except LookupError:return JSONResponse({'error':'Conversation not found','code':'not_found'},404)
            except ProviderUnavailable as e:return JSONResponse({'error':str(e),'code':'interpretation_failed'},503)
            except ValueError as e:return JSONResponse({'error':str(e),'code':'invalid_request'},400)
        return await run_in_threadpool(start)
    @app.delete('/api/hulab/owner-chats/{cid}')
    async def remove_chat(cid:str,req:Request):
        if not current(req):return unauthorized()
        try:
            data=await body_json(req)
            if set(data)!={'revision'}:raise ValueError()
            def remove():
                if not turn_lock.acquire(blocking=False):return JSONResponse({'error':'Conversation update in progress'},409)
                try:
                    if not current(req):return unauthorized()
                    with connect(state) as db:delete_chat(db,cid,data['revision'])
                    return {'ok':True}
                finally:turn_lock.release()
            return await run_in_threadpool(remove)
        except Conflict:return JSONResponse({'error':'Conversation changed; reload history.'},409)
        except (ValueError,UnicodeError,RecursionError):return JSONResponse({'error':'Invalid deletion'},400)
    @app.api_route('/{filename:path}',methods=['GET','HEAD'])
    def static(filename:str):
        # Only files in the dedicated build, never Python source, config or state.
        if filename.startswith(('api/','native/')):return JSONResponse({'error':'Unavailable'},404)
        if filename not in ('','index.html') and not filename.startswith(('assets/','structures/')):return Response(status_code=404)
        if any(part.startswith('.') for part in filename.split('/')):return Response(status_code=404)
        candidate=(dist/(filename or 'index.html')).resolve()
        if not candidate.is_relative_to(dist.resolve()) or not candidate.is_file():return Response(status_code=404)
        return FileResponse(candidate)
    return app


def build(root):
    node=shutil.which('node')
    vite=root/'workbench/node_modules/vite/bin/vite.js'
    if not node or not vite.is_file():raise SystemExit('Install workbench dependencies first: npm --prefix workbench ci')
    # Do not pass provider keys or arbitrary VITE_* configuration to the build.
    allowed={'path','systemroot','windir','systemdrive','comspec','pathext','temp','tmp','tmpdir','home','userprofile','appdata','localappdata','homedrive','homepath','programdata','programfiles','programfiles(x86)','lang','lc_all','term','number_of_processors','processor_architecture'}
    env={k:v for k,v in os.environ.items() if k.lower() in allowed}
    env.update(VITE_TEST_REPOSITORY='true',VITE_LOCAL_REVIEW='true',VITE_DESKTOP_PREVIEW='false',VITE_HULAB_OWNER='true')
    # Vite loads .env files from its root. Refuse those in this dedicated build.
    if any((root/'workbench').glob('.env*')):raise SystemExit('Remove workbench .env files from the build directory before using owner mode (do not delete your root Python .env).')
    subprocess.run([node,str(vite),'build','--outDir','dist/owner'],cwd=root/'workbench',env=env,check=True)


def check_prerequisites(root,state):
    if not shutil.which('node') or not (root/'workbench/node_modules/vite/bin/vite.js').is_file():
        raise SystemExit('Install dependencies first: npm --prefix workbench ci')
    if any((root/'workbench').glob('.env*')):
        raise SystemExit('Remove workbench .env files from build directory; keep root Python .env.')
    if not state.is_file() or state.is_symlink():
        raise SystemExit('Create the local owner first: python owner_workbench.py --create-owner')
    try:
        db=sqlite3.connect(state.resolve().as_uri()+'?mode=ro',uri=True)
        try:
            if not db.execute('SELECT 1 FROM owner').fetchone():raise SystemExit('Create the local owner first.')
        finally:db.close()
    except sqlite3.Error:raise SystemExit('Local account database is unavailable.')
    with socket.socket() as sock:
        try:sock.bind(('127.0.0.1',PORT))
        except OSError:raise SystemExit('Port 4174 is in use. Stop the account server before checking startup.')
    print('Account workbench prerequisites present. Native execution readiness is reported after sign-in.')


def make_cluster(root,state):
    """The one Compute Canada session for this backend process (Nibi; RL-Diffusion deployment only)."""
    from core.execution.cluster_service import ClusterService
    def rl_source():
        from core.integration_manager import resolve_directory
        return resolve_directory(root,'rl_diffusion')[0]
    service=ClusterService(state.parent,sources={'rl-diffusion':rl_source})
    import atexit;atexit.register(service.close)
    return service


def build_runtime(root,state):
    """Attach the native research runtime: configured packages, local run store, OpenAI interpreter."""
    from dotenv import load_dotenv
    from core.integration_manager import resolve_directory
    from core.macamp_launcher import MacAmpLauncher
    from core.macamp_service import ENV_AUTOSTART, MacAmpCredentials, macamp_enabled, resolve_home
    from core.native_execution import NativeExecutionBridge, NativeSettings
    from llm.interpreter import OpenAIIntentProvider
    from owner_research import ResearchRuntime
    load_dotenv(dotenv_path=root/'.env',override=False)
    if not os.environ.get('OPENAI_API_KEY','').strip():
        print('Warning: OPENAI_API_KEY is not configured; research requests cannot be interpreted.')
    runs=root/'data'/'native-runs';runs.mkdir(parents=True,exist_ok=True)
    rl,_=resolve_directory(root,'rl_diffusion');mac,_=resolve_directory(root,'mac_amp')
    macamp=macamp_enabled()
    creds=MacAmpCredentials.from_env() if macamp else None
    launcher=None
    if macamp:
        home=resolve_home(root)
        if home is not None and creds.package_dir is None:creds.package_dir=home  # verifies the real weights
        launcher=MacAmpLauncher(home,creds)
        if os.environ.get(ENV_AUTOSTART,'').strip()=='1' and launcher.available:launcher.start()
    try:hours=max(2.0,float(os.environ.get('HULAB_MACAMP_TIMEOUT_HOURS') or 6))
    except ValueError:hours=6.0
    from core.execution.cluster_runs import ClusterRunner
    bridge=NativeExecutionBridge(NativeSettings(runs_dir=runs,db_path=root/'data'/'native-runs.sqlite3',
        rl_package_dir=rl,mac_package_dir=mac,mac_port=8766,lock_path=runs/'.gpu.lock',
        mac_timeout_seconds=hours*3600,mac_config=creds),cluster_runner=ClusterRunner(make_cluster(root,state)))
    return ResearchRuntime(bridge,OpenAIIntentProvider(os.environ.get('OPENAI_MODEL') or 'gpt-4o-mini'),lambda:connect(state),
        enable_numeric_objectives=os.environ.get('HULAB_NUMERIC_OBJECTIVES','1')!='0',macamp_enabled=macamp,macamp_launcher=launcher)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--create-owner',action='store_true')
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--no-research',action='store_true',help='Start without native algorithm execution (research chat unavailable)')
    args=parser.parse_args();state=default_state()
    if args.create_owner and args.check:parser.error('--create-owner must be used alone')
    if args.check:
        check_prerequisites(ROOT,state);return
    if args.create_owner:
        initialize(state)
        with connect(state) as db:
            if db.execute('SELECT 1 FROM owner').fetchone():raise SystemExit('Local owner already exists. No changes made.')
        email=input('Local owner email: ');name=input('Display name: ');password=getpass.getpass('Password (12+ characters): ')
        if password!=getpass.getpass('Confirm password: '):raise SystemExit('Passwords do not match.')
        try:provision(state,email,name,password)
        except ValueError as e:raise SystemExit(str(e))
        print('Local owner created. Start the account workbench to sign in.');return
    if not state.is_file():raise SystemExit('Create the local owner first: python owner_workbench.py --create-owner')
    initialize(state)
    with connect(state) as db:
        if not db.execute('SELECT 1 FROM owner').fetchone():raise SystemExit('Create the local owner first.')
    check_prerequisites(ROOT,state)
    build(ROOT)
    import uvicorn
    runtime=None if args.no_research else build_runtime(ROOT,state)
    print('Authenticated local workbench: http://127.0.0.1:4174/ ('+('native algorithm execution attached' if runtime else 'algorithm execution not connected')+')')
    try:uvicorn.run(make_app(state,ROOT/'workbench/dist/owner',runtime=runtime),host='127.0.0.1',port=PORT,proxy_headers=False,server_header=False)
    finally:
        if runtime:runtime.close()

if __name__=='__main__':main()
