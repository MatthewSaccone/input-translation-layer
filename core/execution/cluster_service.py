"""Application-wide Compute Canada session for the local workbench (Nibi, diagnostic jobs only).

One authenticated SSH session is owned by this object, i.e. by the backend process, not by any window.
Credentials (key passphrase, Duo answers) are passed straight to the SSH transport and never stored,
logged or returned in state. No algorithm is deployed or dispatched from here.
"""
import os
import re
import sqlite3
import tempfile
import threading
import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from core.execution.desktop_hpc import parse_status
from core.execution.hpc import Profile, SlurmDiagnostic

HOST = 'nibi.alliancecan.ca'
CLUSTERS = [{'id': 'nibi', 'host': HOST, 'gpu': 'h100'}]
TERMINAL = {'COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT', 'OUT_OF_MEMORY', 'NODE_FAIL', 'PREEMPTED', 'BOOT_FAIL', 'DEADLINE', 'REVOKED'}
USERNAME = re.compile(r'^[a-z_][a-z0-9_.-]{0,31}$')
ALLOCATION = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$')
SETTING_KEYS = ('username', 'clusterID', 'customHost', 'allocation', 'root', 'modules', 'keyPath')
DEPLOY_NOTE = 'Remote algorithm deployment is not implemented in this build; only the H100 diagnostic runs on Nibi.'
DEPLOYMENTS = [('rl-diffusion', 'RL-Diffusion'), ('mac-amp', 'MAC-AMP')]


class ClusterError(ValueError):
    """A user-facing, safe error message."""


def _default_ssh(profile, known_hosts, key, prompt_handler):
    from core.execution.ssh import SSHSession
    return SSHSession(profile, known_hosts, key, prompt_handler=prompt_handler)


class ClusterService:
    def __init__(self, directory, ssh_factory=_default_ssh, known_hosts=None, prompt_timeout=300):
        self.dir = Path(directory)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.settings_path = self.dir / 'compute-canada.json'
        self.known_hosts = Path(known_hosts) if known_hosts else Path.home() / '.ssh' / 'known_hosts'
        self.ssh_factory = ssh_factory
        self.prompt_timeout = prompt_timeout
        self.mutex = threading.RLock()
        self.op_lock = threading.Lock()
        self.db = sqlite3.connect(self.dir / 'compute-canada-jobs.sqlite3', check_same_thread=False)
        self.db.execute('CREATE TABLE IF NOT EXISTS cluster_jobs (owner TEXT, job TEXT, account TEXT, submitted TEXT, state TEXT, detail TEXT, PRIMARY KEY(owner,job))')
        self.db.commit()
        self.settings = {'username': '', 'clusterID': 'nibi', 'customHost': '', 'allocation': '', 'root': '', 'modules': '', 'keyPath': ''}
        self._load()
        self.ssh = None
        self.connection = 'disconnected'
        self.failure = ''
        self.message = ''
        self.log = ''
        self.busy = ''
        self.prompt = None
        self.answer = None
        self.answer_event = threading.Event()
        self.generation = 0
        self.allocations = []
        self.allocations_loaded = False
        self.allocation_error = ''
        self.last_refresh = None
        self.connected_user = ''

    # ----- persistence of non-secret settings
    def _load(self):
        try:
            saved = json.loads(self.settings_path.read_text('utf-8'))
            for k in SETTING_KEYS:
                if isinstance(saved.get(k), str):
                    self.settings[k] = saved[k]
        except (OSError, ValueError):
            pass

    def _save(self):
        tmp = self.settings_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(self.settings, indent=2), 'utf-8')
        os.replace(tmp, self.settings_path)
        try:
            os.chmod(self.settings_path, 0o600)
        except OSError:
            pass

    def _apply(self, changes):
        if changes is None:
            return
        if not isinstance(changes, dict) or set(changes) - set(SETTING_KEYS) or any(not isinstance(v, str) for v in changes.values()):
            raise ClusterError('Invalid settings')
        new = {**self.settings, **{k: v.strip() for k, v in changes.items()}}
        if new['clusterID'] not in ('nibi', 'other'):
            raise ClusterError('Unknown cluster')
        if new['clusterID'] == 'other' and new['customHost'].lower() != HOST:
            raise ClusterError('Only Nibi (' + HOST + ') is supported by this build.')
        if new['username'] and not USERNAME.match(new['username']):
            raise ClusterError('Invalid username')
        if new['allocation'] and not ALLOCATION.match(new['allocation']):
            raise ClusterError('Invalid allocation')
        if len(new['keyPath']) > 512 or len(new['root']) > 256 or len(new['modules']) > 256 or len(new['customHost']) > 253:
            raise ClusterError('A setting is too long')
        identity_changed = (new['username'], new['clusterID']) != (self.settings['username'], self.settings['clusterID'])
        if identity_changed and self.connection == 'connected':
            raise ClusterError('Disconnect before changing the account.')
        if identity_changed:
            self.allocations, self.allocations_loaded, self.allocation_error = [], False, ''
        self.settings = new
        self._save()

    # ----- state for the panel
    def _owner(self):
        return HOST + '|' + self.settings['username']

    def _jobs(self):
        rows = self.db.execute('SELECT job,account,submitted,state,detail FROM cluster_jobs WHERE owner=? ORDER BY submitted DESC', (self._owner(),)).fetchall()
        mine = self.connection == 'connected' and self.connected_user == self.settings['username']
        return [{'id': j, 'summary': 'H100 diagnostic', 'label': s, 'state': s, 'slurmID': j, 'user': self.settings['username'], 'cluster': 'nibi',
                 'gpu': 'H100', 'timeLimit': '00:05:00', 'elapsed': '', 'reason': d if s not in ('COMPLETED',) else '', 'finished': s in TERMINAL,
                 'currentAccount': mine, 'hasResult': False, 'candidates': 0, 'submitted': sub, 'allocation': acct} for j, acct, sub, s, d in rows]

    def state(self):
        with self.mutex:
            s = dict(self.settings)
            return {
                'settings': s, 'clusters': CLUSTERS, 'connection': self.connection, 'failure': self.failure,
                'destination': (s['username'] + '@' + HOST) if s['username'] else '',
                'allocationChoices': list(self.allocations), 'allocationsLoading': False,
                'allocationsLoaded': self.allocations_loaded, 'allocationError': self.allocation_error,
                'jobs': self._jobs(), 'busy': self.busy, 'canStopDeployment': False, 'message': self.message, 'log': self.log,
                'lastRefresh': self.last_refresh, 'root': 'hulab', 'displayRoot': '~/hulab', 'deploymentsLoaded': True,
                'deployProgress': None, 'deletingDeployment': None, 'prompt': self.prompt,
                'deployments': [{'id': i, 'name': n, 'folder': 'models/' + i, 'deployed': False, 'present': False, 'localProblem': DEPLOY_NOTE} for i, n in DEPLOYMENTS],
            }

    # ----- actions
    def handle(self, body):
        if not isinstance(body, dict) or not isinstance(body.get('action'), str):
            raise ClusterError('Invalid request')
        action = body['action']
        with self.mutex:
            self.message = '' if action not in ('state',) else self.message
        if action == 'state':
            return self.state()
        if action == 'save':
            with self.mutex:
                self._apply(body.get('changes'))
                self.message = 'Settings saved.'
        elif action == 'connect':
            with self.mutex:
                self._apply(body.get('changes'))
                self._start_connect()
        elif action == 'cancelConnect':
            self._cancel_connect()
        elif action == 'answer':
            self._answer(body.get('answers'))
        elif action == 'disconnect':
            self.disconnect()
        elif action in ('refresh', 'refreshAllocations'):
            self._guarded(action)
        elif action in ('submit', 'cancelJob', 'log'):
            self._guarded(action, body.get('jobId'))
        elif action == 'forget':
            job = SlurmDiagnostic.job_id(str(body.get('jobId', '')))
            with self.mutex:
                row = self.db.execute('SELECT state FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)).fetchone()
                if row and row[0] in TERMINAL:
                    self.db.execute('DELETE FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)); self.db.commit()
        elif action in ('refreshDeployments', 'deploy', 'deleteDeployment', 'terminal', 'fetch', 'openResult', 'showInFinder', 'stop'):
            with self.mutex:
                self.message = DEPLOY_NOTE if 'eploy' in action else 'Not available in this build.'
        else:
            raise ClusterError('Unsupported action')
        return self.state()

    def _start_connect(self):
        if self.connection in ('connecting', 'connected'):
            return
        s = self.settings
        if not s['username']:
            raise ClusterError('Enter your Alliance username first.')
        self.generation += 1
        gen = self.generation
        self.connection, self.failure, self.message = 'connecting', '', ''
        threading.Thread(target=self._connect, args=(gen, s['username'], s['keyPath']), daemon=True).start()

    def _connect(self, gen, username, key):
        ssh = None
        try:
            profile = SimpleNamespace(host=HOST, username=username)
            key_file = os.path.expanduser(key) if key else None
            if key_file and not Path(key_file).is_file():
                raise ClusterError('SSH key file not found: ' + key)
            ssh = self.ssh_factory(profile, self.known_hosts, key_file, lambda t, i, q: self._ask(gen, t, i, q))
            identity = ssh.run('hostname; whoami').strip().splitlines()
            if not identity or identity[-1] != username:
                raise ClusterError('Remote identity does not match the username.')
            with self.mutex:
                if gen != self.generation:
                    raise ClusterError('cancelled')
                self.ssh, self.connection, self.connected_user = ssh, 'connected', username
                self.message = 'Connected to ' + HOST + '.'
                ssh = None
            self._load_allocations()
        except BaseException as exc:
            with self.mutex:
                if gen == self.generation:
                    self.connection, self.failure = 'failed', self._safe(exc)
                    if self.failure == 'cancelled':
                        self.connection, self.failure = 'disconnected', ''
        finally:
            with self.mutex:
                self.prompt = None
            if ssh is not None:
                try: ssh.close()
                except Exception: pass

    @staticmethod
    def _safe(exc):
        if isinstance(exc, ModuleNotFoundError):
            return 'Install requirements-hpc.txt in the project .venv (python -m pip install -r requirements-hpc.txt).'
        if isinstance(exc, (ClusterError, RuntimeError, ValueError, TimeoutError)):
            return str(exc)[:300]
        if type(exc).__name__ == 'AuthenticationException':
            return 'SSH authentication failed. Check your username, key and Duo approval.'
        return 'SSH connection failed. Check the key, known_hosts entry, network and MFA.'

    def _ask(self, gen, title, instructions, questions):
        if not questions:
            return []
        with self.mutex:
            if gen != self.generation:
                raise RuntimeError('cancelled')
            self.answer = None
            self.answer_event.clear()
            self.prompt = {'id': os.urandom(6).hex(), 'title': title or 'Authentication', 'instructions': instructions or '',
                           'questions': [{'text': q, 'echo': bool(e)} for q, e in questions]}
        got = self.answer_event.wait(self.prompt_timeout)
        with self.mutex:
            answers, self.answer, self.prompt = self.answer, None, None
            if not got or answers is None or gen != self.generation:
                raise RuntimeError('Authentication cancelled or timed out')
            if len(answers) != len(questions):
                raise RuntimeError('Authentication cancelled or invalid response')
            return answers

    def _answer(self, answers):
        if not isinstance(answers, list) or any(not isinstance(a, str) or len(a) > 4096 for a in answers):
            raise ClusterError('Invalid response')
        with self.mutex:
            if not self.prompt:
                raise ClusterError('No authentication prompt is waiting.')
            self.answer = answers
        self.answer_event.set()

    def _cancel_connect(self):
        with self.mutex:
            if self.connection == 'connecting':
                self.generation += 1
                self.connection, self.failure, self.prompt = 'disconnected', '', None
        self.answer_event.set()

    def disconnect(self):
        with self.mutex:
            self.generation += 1
            ssh, self.ssh = self.ssh, None
            self.connection, self.connected_user, self.prompt = 'disconnected', '', None
            self.message = 'Disconnected. Submitted jobs keep running on the cluster.'
        self.answer_event.set()
        if ssh is not None:
            try: ssh.close()
            except Exception: pass

    close = disconnect

    def _live(self):
        ssh = self.ssh
        if ssh is None or self.connection != 'connected':
            raise ClusterError('Not connected. Connect first.')
        t = ssh.transport
        if not (t and t.is_active() and t.is_authenticated()):
            self.disconnect()
            raise ClusterError('SSH disconnected; reconnect to continue.')
        return ssh

    def _guarded(self, action, job=None):
        if not self.op_lock.acquire(blocking=False):
            raise ClusterError('Another cluster operation is running.')
        try:
            with self.mutex:
                self.busy = {'submit': 'Submitting the H100 diagnostic…', 'log': 'Reading the job log…'}.get(action, 'Talking to the cluster…')
            ssh = self._live()
            getattr(self, '_op_' + action)(ssh, job)
        except ClusterError:
            raise
        except Exception as exc:
            with self.mutex:
                if ssh_dead(self.ssh): self.connection = 'disconnected'
            raise ClusterError(self._safe(exc) if isinstance(exc, (RuntimeError, ValueError, TimeoutError)) else 'The cluster operation failed.')
        finally:
            with self.mutex:
                self.busy = ''
            self.op_lock.release()

    def _slurm(self, ssh):
        s = self.settings
        if not s['allocation']:
            raise ClusterError('Choose and save an allocation first.')
        return SlurmDiagnostic(ssh, Profile(s['username'], s['allocation']))

    def _registered(self, job):
        job = SlurmDiagnostic.job_id(str(job or ''))
        if not self.db.execute('SELECT 1 FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)).fetchone():
            raise ClusterError('Job is not registered to this account.')
        return job

    def _update(self, job, status):
        self.db.execute('UPDATE cluster_jobs SET state=?,detail=? WHERE owner=? AND job=?', (status['state'], status['detail'], self._owner(), job))
        self.db.commit()

    def _op_submit(self, ssh, _):
        job = self._slurm(ssh).submit()
        with self.mutex:
            self.db.execute('INSERT OR REPLACE INTO cluster_jobs VALUES (?,?,?,?,?,?)', (self._owner(), job, self.settings['allocation'], datetime.now(timezone.utc).isoformat(), 'PENDING', 'Submitted'))
            self.db.commit()
            self.message = 'Submitted diagnostic job ' + job + '.'

    def _op_cancelJob(self, ssh, job):
        job = self._registered(job)
        self._slurm(ssh).cancel(job)
        with self.mutex:
            self._update(job, {'state': 'CANCELLING', 'detail': 'Cancellation requested'})

    def _op_refresh(self, ssh, _):
        slurm = self._slurm(ssh) if self.settings['allocation'] else None
        if slurm:
            for j in [j for j in self._jobs() if not j['finished']]:
                self._update(j['id'], parse_status(slurm.status(j['id'])))
        with self.mutex:
            self.last_refresh = datetime.now(timezone.utc).isoformat()

    def _op_refreshAllocations(self, ssh, _):
        self._load_allocations(ssh)

    def _op_log(self, ssh, job):
        job = self._registered(job)
        slurm = self._slurm(ssh)
        status = parse_status(slurm.status(job))
        with self.mutex:
            self._update(job, status)
        if status['state'] not in TERMINAL:
            raise ClusterError('Output is not ready; wait until the job finishes.')
        with tempfile.TemporaryDirectory() as tmp:
            staged = Path(tmp) / 'diagnostic.out'
            try:
                slurm.download(job, staged)
            except FileNotFoundError:
                raise ClusterError('Output file does not exist (the job may have ended before running).')
            text = staged.read_text('utf-8', errors='replace')
        with self.mutex:
            self.log = text[:100_000]

    def _load_allocations(self, ssh=None):
        try:
            ssh = ssh or self._live()
            out = ssh.run('sacctmgr -nP show assoc user=$USER format=account')
            found = sorted({l.strip() for l in out.splitlines() if ALLOCATION.match(l.strip())})
            with self.mutex:
                self.allocations, self.allocations_loaded, self.allocation_error = found, True, '' if found else 'No allocations were listed for this account.'
        except Exception:
            with self.mutex:
                self.allocations_loaded = True
                self.allocation_error = 'Could not list allocations; the saved allocation is kept.'
                if self.settings['allocation'] and self.settings['allocation'] not in self.allocations:
                    self.allocations = [self.settings['allocation']]


def ssh_dead(ssh):
    try:
        return ssh is None or not ssh.transport.is_active()
    except Exception:
        return True
