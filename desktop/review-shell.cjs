'use strict';
// Desktop launcher. Starts the existing backend either with native research execution attached (default)
// or in the non-executing review mode. It contains no scientific code and no cluster commands.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const ORIGIN = 'http://127.0.0.1:4174';
const READY_REVIEW = 'Authenticated local workbench: http://127.0.0.1:4174/ (algorithm execution not connected)';
const READY_RESEARCH = 'Authenticated local workbench: http://127.0.0.1:4174/ (native algorithm execution attached)';
const READY = READY_REVIEW;
const LISTENING = 'Uvicorn running on http://127.0.0.1:4174';
// Non-secret, project-specific settings the research backend reads. Provider keys (OPENAI_API_KEY etc.) are
// never forwarded; the backend loads its own key from the project's git-ignored .env.
const forwardedPrefixes = ['hulab_macamp','hulab_numeric_objectives'];
const forwardedExact = new Set(['openai_model']);
const secretSuffix = /(_api_key|_key|_secret|_password)$/i;
const allowedEnvironment = new Set('path systemroot windir systemdrive comspec pathext temp tmp tmpdir home userprofile appdata localappdata homedrive homepath programdata programfiles programfiles(x86) lang lc_all term number_of_processors processor_architecture'.split(' '));
function localURL(value) {
  try {
    const u = new URL(value);
    return u.origin === ORIGIN && !u.username && !u.password && u.protocol === 'http:';
  } catch { return false; }
}
function childEnvironment(source = process.env, platform = process.platform) {
  const allowed = k => { const l = k.toLowerCase(); if (allowedEnvironment.has(l)) return true; if (secretSuffix.test(l)) return false; return forwardedExact.has(l) || forwardedPrefixes.some(p => l.startsWith(p)); };
  const out = Object.fromEntries(Object.entries(source).filter(([k]) => allowed(k)));
  if (platform === 'darwin') {
    out.PATH = [...new Set([...(out.PATH || '').split(':').filter(Boolean), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'])].join(':');
  }
  out.PYTHONUNBUFFERED = '1';
  return out;
}
function projectInfo(root, platform = process.platform) {
  if (!root || typeof root !== 'string') throw new Error('Choose the input-translation-layer folder.');
  if (!['win32','darwin','linux'].includes(platform)) throw new Error('Unsupported operating system.');
  const dir = fs.realpathSync(root);
  const python = platform === 'win32' ? path.join(dir,'.venv','Scripts','python.exe') : path.join(dir,'.venv','bin','python');
  const entry = path.join(dir,'owner_workbench.py');
  for (const [file, message] of [[entry,'Choose the current input-translation-layer source folder.'], [python,'The project .venv is missing. Set up the existing application environment first.'], [path.join(dir,'workbench','node_modules','vite','bin','vite.js'),'Install the existing workbench dependencies first.']]) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(message);
  }
  // Fail closed if the selected source lacks the existing non-executing mode.
  if (!fs.readFileSync(entry,'utf8').includes('--no-research')) throw new Error('This source does not expose the supported review-only startup mode.');
  return {dir, python, entry};
}
function launchSpec(root, platform = process.platform, env = process.env, {research = true} = {}) {
  const {dir, python, entry} = projectInfo(root, platform);
  return {research, ready:research ? READY_RESEARCH : READY_REVIEW, command:python, args:research ? ['-u',entry] : ['-u',entry,'--no-research'], options:{cwd:dir, env:childEnvironment(env,platform), shell:false, windowsHide:true, detached:platform!=='win32', stdio:['ignore','pipe','pipe']}};
}
function portFree() {
  return new Promise((resolve,reject) => {
    const s = net.createServer();
    s.once('error', () => reject(new Error('Port 4174 is occupied. Close the other HU LAB instance before starting Desktop Review.')));
    s.listen({host:'127.0.0.1',port:4174,exclusive:true}, () => s.close(err => err ? reject(err) : resolve()));
  });
}
function readiness(ready = READY) {
  let stdout = '', stderr = '', review = false, listening = false;
  return {push(channel, chunk) {
    if (channel === 'stdout') { stdout = (stdout + String(chunk)).slice(-8192); review ||= stdout.includes(ready); }
    else { stderr = (stderr + String(chunk)).slice(-8192); listening ||= stderr.includes(LISTENING); }
    return review && listening;
  }};
}
function waitForReview(child, timeout = 180000, ready = READY) {
  return new Promise((resolve,reject) => {
    const state = readiness(ready);
    let done = false;
    const timer = setTimeout(() => finish(new Error('The review workspace did not start. Check the existing project prerequisites.')),timeout);
    const onOut = chunk => { if(state.push('stdout',chunk)) finish(); };
    const onErr = chunk => { if(state.push('stderr',chunk)) finish(); };
    const onExit = () => finish(new Error('The review workspace exited during startup. Check the local account and project dependencies.'));
    const onError = () => finish(new Error('The local Python process could not start.'));
    function finish(error) {
      if (done) return;
      done = true; clearTimeout(timer);
      child.stdout.removeListener('data',onOut); child.stderr.removeListener('data',onErr);
      // Drain remaining output without recording credentials or request contents.
      child.stdout.resume(); child.stderr.resume();
      child.removeListener('exit',onExit); child.removeListener('error',onError);
      if(error) reject(error); else resolve();
    }
    child.stdout.on('data',onOut); child.stderr.on('data',onErr);
    child.once('exit',onExit); child.once('error',onError);
  });
}
function startReview(spec) { return spawn(spec.command,spec.args,spec.options); }
function stopReview(child, platform = process.platform) {
  if (!child || !child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    let finished = false;
    const finish = () => { if(finished)return; finished=true; clearTimeout(timer); child.removeListener('exit',finish); resolve(); };
    const timer = setTimeout(() => {
      if(platform !== 'win32') { try { process.kill(-child.pid,'SIGKILL'); } catch {} }
      else { try { child.kill(); } catch {} }
      finish();
    },4000);
    child.once('exit',finish);
    try {
      if(platform === 'win32') {
        const killer = spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{shell:false,windowsHide:true,stdio:'ignore'});
        killer.once('error',()=>{try{child.kill();}catch{}});
      } else process.kill(-child.pid,'SIGTERM');
    } catch { try {child.kill();}catch{} }
  });
}
module.exports = {READY_REVIEW, READY_RESEARCH, ORIGIN, localURL, childEnvironment, projectInfo, launchSpec, readiness, waitForReview, portFree, startReview, stopReview};
