"""Auth probe: shows how far a login gets. Prints no secrets. Run: python probe_login.py USERNAME [KEYFILE]"""
import sys, os, socket, paramiko
user = sys.argv[1]; key = sys.argv[2] if len(sys.argv) > 2 else None
if not key:
    for n in ('id_ed25519', 'id_ecdsa', 'id_rsa'):
        p = os.path.expanduser('~/.ssh/' + n)
        if os.path.isfile(p): key = p; break
print('key file:', key)
s = socket.create_connection(('nibi.alliancecan.ca', 22), timeout=15)
t = paramiko.Transport(s); t.start_client(timeout=20)
print('server host key type:', t.get_remote_server_key().get_name())
try: k = paramiko.PKey.from_path(key)
except paramiko.PasswordRequiredException:
    import getpass; k = paramiko.PKey.from_path(key, passphrase=getpass.getpass('key passphrase: '))
try:
    methods = t.auth_publickey(user, k); print('KEY ACCEPTED; still needed:', methods)
except paramiko.AuthenticationException:
    print('KEY REJECTED by the cluster (no Duo would be sent)'); sys.exit(1)
def handler(title, instr, prompts):
    print('server asks:', repr(title), repr(instr), [p[0] for p in prompts])
    return [input('> ') for _ in prompts]
if not t.is_authenticated():
    try: t.auth_interactive(user, handler)
    except Exception as e: print('interactive step failed:', type(e).__name__)
print('AUTHENTICATED' if t.is_authenticated() else 'NOT authenticated'); t.close()
