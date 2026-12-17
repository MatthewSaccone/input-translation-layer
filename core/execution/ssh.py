"""Interactive SSH transport; credentials are supplied interactively, never stored in profiles."""
import getpass
import socket
from pathlib import Path

class SSHSession:
    def __init__(self, profile, known_hosts, key=None, prompt_handler=None):
        import paramiko
        self.transport = None
        self.socket = socket.create_connection((profile.host,22),timeout=15)
        try:
            t = self.transport = paramiko.Transport(self.socket)
            t.start_client(timeout=20)
            hosts = paramiko.HostKeys(str(known_hosts))
            remote = t.get_remote_server_key()
            if not hosts.check(profile.host,remote):
                raise RuntimeError('Unknown or changed SSH host key; verify with Alliance first')
            t.auth_timeout=180
            def prompts(title, instructions, questions):
                if prompt_handler is not None: return prompt_handler(title, instructions, questions)
                if title: print(title)
                if instructions: print(instructions)
                return [input(q) if echo else getpass.getpass(q) for q,echo in questions]
            if key:
                try:
                    try: private = paramiko.PKey.from_path(Path(key))
                    except paramiko.PasswordRequiredException:
                        private = paramiko.PKey.from_path(Path(key),passphrase=prompts('', '', [('Key passphrase: ', False)])[0])
                except paramiko.SSHException:
                    raise RuntimeError('Could not read the SSH key file (wrong passphrase, or a key format Paramiko cannot read). Duo is not asked until the key works.') from None
                try: methods=t.auth_publickey(profile.username,private)
                except paramiko.AuthenticationException:
                    raise RuntimeError('The cluster rejected your SSH key, so no Duo request was sent. Check the username and that this key\'s public half is registered in your Alliance account (CCDB).') from None
                if not t.is_authenticated() and 'keyboard-interactive' not in methods:
                    raise RuntimeError('The cluster accepted the key but offered no Duo/interactive step (allowed: ' + ', '.join(methods) + ').')
                if not t.is_authenticated():
                    try: t.auth_interactive(profile.username,prompts)
                    except paramiko.AuthenticationException:
                        raise RuntimeError('The Duo step failed or was denied. Approve the push on your phone, or enter a passcode.') from None
            else:
                raise RuntimeError('No SSH key was given. Alliance clusters need your key first; the Duo request only follows a successful key login.')
            if not t.is_authenticated(): raise RuntimeError('SSH authentication incomplete')
            t.set_keepalive(30)
        except BaseException:
            self.close(); raise
    def run(self, command):
        import time
        channel=self.transport.open_session(timeout=15)
        try:
            channel.settimeout(30); channel.exec_command(command)
            out,err=bytearray(),bytearray(); deadline=time.monotonic()+60
            while True:
                if channel.recv_ready(): out.extend(channel.recv(32768))
                if channel.recv_stderr_ready(): err.extend(channel.recv_stderr(32768))
                if len(out)+len(err)>1024*1024: raise RuntimeError('Remote output limit exceeded')
                if channel.exit_status_ready() and not channel.recv_ready() and not channel.recv_stderr_ready(): break
                if time.monotonic()>deadline: raise TimeoutError('Remote command timed out; check queue before retrying')
                time.sleep(.05)
            if channel.recv_exit_status()!=0: raise RuntimeError(err.decode(errors='replace') or 'Remote command failed')
            return out.decode(errors='replace')
        finally: channel.close()
    def download(self, remote, destination):
        import paramiko
        with paramiko.SFTPClient.from_transport(self.transport) as sftp:
            sftp.get_channel().settimeout(30)
            with sftp.open(remote,'rb') as src, open(destination,'xb') as dst:
                data=src.read(1024*1024+1)
                if len(data)>1024*1024: raise RuntimeError('Diagnostic log exceeds limit')
                dst.write(data)
    def upload(self, local, remote):
        """Upload one file atomically (temporary name, then rename) and check the size."""
        import os, paramiko
        with paramiko.SFTPClient.from_transport(self.transport) as sftp:
            sftp.get_channel().settimeout(120)
            part = remote + '.part'
            sftp.put(str(local), part)
            if sftp.stat(part).st_size != os.path.getsize(local): raise RuntimeError('Upload size mismatch: ' + os.path.basename(str(local)))
            sftp.posix_rename(part, remote)
    def upload_bytes(self, data, remote):
        import io, paramiko
        with paramiko.SFTPClient.from_transport(self.transport) as sftp:
            sftp.putfo(io.BytesIO(data), remote + '.part'); sftp.posix_rename(remote + '.part', remote)
    def close(self):
        if self.transport: self.transport.close()
        self.socket.close()
    def __enter__(self): return self
    def __exit__(self,*args): self.close()
