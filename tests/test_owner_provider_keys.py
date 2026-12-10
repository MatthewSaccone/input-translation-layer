import json
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import pytest
from owner_provider_keys import register_personal_key_routes, namespace, valid_key, metadata_check

BASE='/api/hulab/personal-provider-keys/'
KEY='fixture-only-key-1234'

class Vault:
    def __init__(self): self.values={}
    def get_password(self,s,p): return self.values.get((s,p))
    def set_password(self,s,p,k): self.values[s,p]=k
    def delete_password(self,s,p): del self.values[s,p]

@pytest.fixture
def setup(tmp_path):
    app=FastAPI(); vault=Vault(); calls=[]
    def current(req):
        return {'email':req.headers['x-fixture-user']} if 'x-fixture-user' in req.headers else None
    async def body(req): return json.loads(await req.body())
    def check(p,k): calls.append((p,k)); return 'metadata_accessible'
    register_personal_key_routes(app,tmp_path/'owner.sqlite3',current,lambda:JSONResponse({},401),body,lambda:vault,check)
    return TestClient(app),vault,calls

def test_unauthorized(setup):
    c,_,calls=setup
    for method,path,kwargs in [('get','openai',{}),('put','openai',{'json':{'key':KEY}}),('delete','openai',{}),('post','openai/check',{'json':{'check':True}})]:
        assert getattr(c,method)(BASE+path,**kwargs).status_code==401
    assert calls==[]

def test_lifecycle_and_no_echo(setup):
    c,v,calls=setup; h={'x-fixture-user':'one@example.invalid'}
    assert c.get(BASE+'openai',headers=h).json()['configured'] is False
    r=c.put(BASE+'openai',headers=h,json={'key':KEY})
    assert r.json()=={'provider':'openai','configured':True} and KEY not in r.text
    assert c.get(BASE+'openai',headers=h).json()['configured'] is True
    assert c.get(BASE+'anthropic',headers=h).json()['configured'] is False
    assert calls==[]
    assert c.post(BASE+'openai/check',headers=h,json={'check':True}).json()['status']=='metadata_accessible'
    assert calls==[('openai',KEY)]
    assert c.put(BASE+'openai',headers=h,json={'key':KEY+'new'}).status_code==200
    assert list(v.values.values())==[KEY+'new']
    assert c.delete(BASE+'openai',headers=h).json()['configured'] is False
    assert c.delete(BASE+'openai',headers=h).status_code==200
    assert v.values=={}

def test_isolation(setup):
    c,v,_=setup; a={'x-fixture-user':'a@example.invalid'}; b={'x-fixture-user':'b@example.invalid'}
    c.put(BASE+'anthropic',headers=a,json={'key':KEY})
    assert c.get(BASE+'anthropic',headers=b).json()['configured'] is False
    c.delete(BASE+'anthropic',headers=b)
    assert c.get(BASE+'anthropic',headers=a).json()['configured'] is True

def test_invalid(setup):
    c,v,calls=setup; h={'x-fixture-user':'a@example.invalid'}
    for value in [None,123,'',' spaces here','abc\n12345678','a'*2049]:
        assert c.put(BASE+'openai',headers=h,json={'key':value}).status_code==400
    assert c.put(BASE+'other',headers=h,json={'key':KEY}).status_code==404
    assert c.post(BASE+'openai/check',headers=h,json={'check':False}).status_code==400
    assert not v.values and not calls

def test_unavailable_vault(tmp_path):
    app=FastAPI()
    def broken(): raise RuntimeError(KEY)
    register_personal_key_routes(app,tmp_path/'state',lambda r:{'email':'a@example.invalid'},lambda:JSONResponse({},401),None,broken)
    r=TestClient(app).get(BASE+'openai')
    assert r.status_code==503 and KEY not in r.text

@pytest.mark.parametrize('provider,url,header',[('openai','https://api.openai.com/v1/models','Authorization'),('anthropic','https://api.anthropic.com/v1/models','x-api-key')])
def test_metadata_only(monkeypatch,provider,url,header):
    import owner_provider_keys as module
    seen=[]
    class Reply:
        status_code=200
        def __enter__(self):return self
        def __exit__(self,*args):pass
    class Client:
        def __init__(self,**kwargs): assert kwargs['follow_redirects'] is False and kwargs['trust_env'] is False
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def stream(self,method,address,headers):
            seen.append((method,address,headers));return Reply()
    monkeypatch.setattr(module.httpx,'Client',Client)
    assert metadata_check(provider,KEY)=='metadata_accessible'
    assert seen[0][0:2]==('GET',url)
    assert KEY in seen[0][2][header]
