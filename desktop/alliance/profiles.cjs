'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const net = require('node:net');
const CLUSTERS = Object.freeze(Object.fromEntries(['Fir','Narval','Nibi','Rorqual','Trillium'].map(name => [name, `${name.toLowerCase()}.alliancecan.ca`])));
function hostname(cluster) {
  if (!Object.hasOwn(CLUSTERS,cluster)) throw new Error('Select a supported cluster.');
  return CLUSTERS[cluster];
}
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid profile.');
  const {name,username,cluster,keyPath} = input;
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) throw new Error('Enter a profile name (1–80 characters).');
  if (typeof username !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(username)) throw new Error('Enter your Alliance username, not an email address.');
  hostname(cluster);
  if (typeof keyPath !== 'string' || keyPath.length > 4096 || !path.isAbsolute(keyPath) || /[\x00-\x1f\x7f]/.test(keyPath) || /\.pub$/i.test(keyPath)) throw new Error('Choose a local private-key file (not a .pub file).');
  const account=input.account||'';
  if(typeof account!=='string'||(account&&!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(account)))throw new Error('Invalid SLURM allocation.');
  return {name:name.trim(),username,cluster,keyPath,...(account?{account}:{})};
}
function keyExists(file) {try {return fs.statSync(file).isFile();} catch {return false;}}
function store(directory) {
  const file = path.join(directory,'alliance-profiles.json');
  function list() {
    let raw; try {raw=fs.readFileSync(file,'utf8');} catch(e) {if(e.code==='ENOENT')return []; throw e;}
    const entries=JSON.parse(raw);
    if(!Array.isArray(entries)||entries.length>100)throw new Error('Invalid saved profile file.');
    const seen=new Set();
    return entries.map(p=>{
      if(typeof p.id!=='string'||!/^[0-9a-f-]{36}$/.test(p.id)||seen.has(p.id))throw new Error('Invalid saved profile identifier.');
      seen.add(p.id); return {id:p.id,...validate(p)};
    });
  }
  function write(entries) {
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    const temp=path.join(directory,`.alliance-${randomUUID()}.tmp`);
    try {fs.writeFileSync(temp,JSON.stringify(entries,null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(temp,file);} finally {fs.rmSync(temp,{force:true});}
  }
  return {list,save(input) {
    const p=validate(input); if(!keyExists(p.keyPath))throw new Error('Selected key file is unavailable.');
    const entries=list(); const id=input.id||randomUUID();
    const i=entries.findIndex(e=>e.id===id);
    if(input.id&&i<0)throw new Error('Profile no longer exists.');
    const entry={id,...p}; if(i>=0)entries[i]=entry; else {if(entries.length>=100)throw new Error('Profile limit reached.');entries.push(entry);}
    write(entries);return entries;
  },remove(id) {const entries=list();if(!entries.some(e=>e.id===id))throw new Error('Profile not found.');const next=entries.filter(e=>e.id!==id);write(next);return next;}};
}
// TCP only: no SSH protocol, credentials, authentication, commands, or jobs.
function probe(cluster, {connect=net.createConnection, timeout=5000}={}) {
  const host=hostname(cluster);
  return new Promise(resolve=>{
    let socket, done=false;
    const finish=(reachable,reason)=>{if(done)return;done=true;clearTimeout(timer);if(socket)socket.destroy();resolve({host,port:22,reachable,reason});};
    const timer=setTimeout(()=>finish(false,'Timed out'),timeout);
    try {socket=connect({host,port:22});socket.once('connect',()=>finish(true,'TCP port reachable; authentication not tested'));socket.once('error',()=>finish(false,'Network connection failed'));} catch {finish(false,'Network connection failed');}
  });
}
module.exports={CLUSTERS,hostname,validate,keyExists,store,probe};
