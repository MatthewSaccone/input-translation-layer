'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {localURL,childEnvironment,launchSpec,readiness,waitForReview,stopReview} = require('../review-shell.cjs');
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hulab-review-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const name of ['.venv/Scripts/python.exe','.venv/bin/python','workbench/node_modules/vite/bin/vite.js','owner_workbench.py']) {
    const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,name==='owner_workbench.py'?'# --no-research':'');
  }
  return root;
}
const review='Authenticated local workbench: http://127.0.0.1:4174/ (algorithm execution not connected)';
const listener='Uvicorn running on http://127.0.0.1:4174';
test('only the exact loopback origin is allowed',()=>{
  assert(localURL('http://127.0.0.1:4174/#agent-chat'));
  for(const url of ['https://127.0.0.1:4174','http://127.0.0.1:4173','http://localhost:4174','http://127.0.0.1:4174.evil.test','http://user:pass@127.0.0.1:4174','file:///tmp/secret','https://example.org','not a URL'])assert(!localURL(url));
});
test('only allowlisted environment metadata is forwarded',()=>{
  const env=childEnvironment({PATH:'/bin',OPENAI_API_KEY:'fake',ANTHROPIC_API_KEY:'fake',VITE_TEST:'fake',PYTHONPATH:'/bad',HOME:'/home/test'},'darwin');
  assert.equal(env.HOME,'/home/test');assert(env.PATH.includes('/opt/homebrew/bin'));assert.equal(env.PYTHONUNBUFFERED,'1');assert.equal(env.OPENAI_API_KEY,undefined);assert.equal(env.PYTHONPATH,undefined);assert.equal(env.VITE_TEST,undefined);
});
test('Windows uses existing venv and only review flag',t=>{
  const spec=launchSpec(fixture(t),'win32',{});assert(spec.command.endsWith(path.join('Scripts','python.exe')));assert.deepEqual(spec.args,['-u',spec.args[1],'--no-research']);assert.equal(spec.options.shell,false);assert.equal(spec.options.windowsHide,true);
});
test('macOS uses existing venv and only review flag',t=>{
  const spec=launchSpec(fixture(t),'darwin',{});assert(spec.command.endsWith(path.join('bin','python')));assert.deepEqual(spec.args,['-u',spec.args[1],'--no-research']);assert.equal(spec.options.detached,true);
});
test('missing project dependencies fail closed',t=>{
  const root=fixture(t);fs.rmSync(path.join(root,'.venv','Scripts','python.exe'));assert.throws(()=>launchSpec(root,'win32',{}),/venv is missing/);
});
test('unsupported source fails closed',t=>{
  const root=fixture(t);fs.writeFileSync(path.join(root,'owner_workbench.py'),'# unknown source');assert.throws(()=>launchSpec(root,'darwin',{}),/review-only/);
});
test('readiness requires review confirmation and server listener',()=>{
  const r=readiness();assert(!r.push('stderr',listener));assert(!r.push('stdout',review.slice(0,30)));assert(r.push('stdout',review.slice(30)));
  const active=readiness();assert(!active.push('stdout',review.replace('algorithm execution not connected','native algorithm execution attached')));assert(!active.push('stderr',listener));
});
function fakeChild(){const c=new EventEmitter();c.stdout=new PassThrough();c.stderr=new PassThrough();return c;}
test('synthetic process startup resolves only on both markers',async()=>{
  const c=fakeChild();const p=waitForReview(c,1000);c.stdout.write(review);c.stderr.write(listener);await p;
});
test('synthetic startup exit is reported',async()=>{
  const c=fakeChild();const p=waitForReview(c,1000);c.emit('exit',1);await assert.rejects(p,/exited during startup/);
});
test('synthetic startup timeout is reported',async()=>{
  const c=fakeChild();await assert.rejects(waitForReview(c,5),/did not start/);
});
test('no process is killed if no child exists',async()=>{await stopReview(null);});
