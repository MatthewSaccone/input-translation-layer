"""Read-only checks for a running loopback account workbench; no credential or provider calls."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import HTTPError

BASE='http://127.0.0.1:4174'
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def get(path,headers=None):
    req=Request(BASE+path,headers=headers or {})
    opener=build_opener(ProxyHandler({}),NoRedirect())
    try:
        with opener.open(req,timeout=5) as resp:return resp.status,resp.read(65536),resp.headers
    except HTTPError as err:
        with err:return err.code,err.read(65536),err.headers

def checks(fetch=get,background=False):
    cases=[
        ('React entry page','/',{},lambda status,body,h:status==200 and b'<html' in body.lower()),
        ('Anonymous session','/api/auth/get-session',{},lambda status,body,h:status==200 and json.loads(body)=={'user':None}),
        ('Provider access protected','/api/platform/openai',{},lambda s,b,h:s==401),
        ('Conversation access protected','/api/hulab/owner-chats',{},lambda s,b,h:s==401),
        ('Resource access protected','/api/hulab/owner-resources',{},lambda s,b,h:s==401),
        ('Account status protected','/api/hulab/owner-status',{},lambda s,b,h:s==401),
        ('Foreign origin rejected','/api/auth/get-session',{'Origin':'https://example.invalid'},lambda s,b,h:s==403),
        ('Private configuration not served','/.env',{},lambda s,b,h:s==404),
        ('Session response not cached','/api/auth/get-session',{},lambda s,b,h:s==200 and h.get('Cache-Control')=='no-store'),
    ]
    def run(case):
        name,path,headers,validate=case
        try:return name,bool(validate(*fetch(path,headers)))
        except Exception:return name,False
    if background:
        with ThreadPoolExecutor(max_workers=4) as pool:return list(pool.map(run,cases))
    return [run(c) for c in cases]

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--background',action='store_true');args=parser.parse_args()
    results=checks(background=args.background)
    for name,passed in results:print(f'[{"PASS" if passed else "FAIL"}] {name}')
    count=sum(passed for _,passed in results)
    print(f'{count}/{len(results)} account workbench HTTP checks passed. No login or provider requests made.')
    return 0 if count==len(results) else 1
if __name__=='__main__':raise SystemExit(main())
