'use strict';
const {BrowserWindow,ipcMain,dialog,session,app}=require('electron');
const path=require('node:path');
const {Bridge}=require('./hpc-bridge.cjs');
const bridge=new Bridge();
let projectRoot=null;
const {pathToFileURL}=require('node:url');
const {CLUSTERS,store,keyExists,probe}=require('./profiles.cjs');
const page=path.join(__dirname,'settings.html');
const pageURL=pathToFileURL(page).href;
let win=null, installed=false, checking=false;
const allowedPaths=new Set();
function installHandlers(){
  if(installed)return;installed=true;
  const handler=(name,fn)=>ipcMain.handle(`alliance:${name}`,async(event,...args)=>{
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==pageURL)throw new Error('Unauthorized settings request.');
    try{return {ok:true,value:await fn(...args)};}catch(e){return {ok:false,error:e instanceof Error?e.message:'Settings request failed.'};}
  });
  const profiles=store(app.getPath('userData'));
  handler('list',()=>{const entries=profiles.list();for(const p of entries)allowedPaths.add(p.keyPath);return {entries,clusters:CLUSTERS};});
  handler('pick',async()=>{const result=await dialog.showOpenDialog(win,{title:'Select your existing SSH private key',defaultPath:path.join(app.getPath('home'),'.ssh'),properties:['openFile']});if(result.canceled)return null;const selected=result.filePaths[0];if(!keyExists(selected)||/\.pub$/i.test(selected))throw new Error('Select a private key, not a public key.');allowedPaths.add(selected);return selected;});
  handler('save',input=>{if(bridge.child)throw new Error('Disconnect first.');if(!input||!allowedPaths.has(input.keyPath))throw new Error('Select a key using the file picker.');return profiles.save(input);});
  handler('remove',id=>{if(bridge.child)throw new Error('Disconnect first.');return profiles.remove(id);});
  handler('hpcState',()=>bridge.snapshot());
  handler('hpcConnect',id=>{const p=profiles.list().find(p=>p.id===id);if(!p||!projectRoot)throw new Error('Save a profile and open the project first.');return bridge.connect(projectRoot,p,path.join(app.getPath('userData'),'hpc-jobs.sqlite'));});
  handler('hpcAnswer',answers=>bridge.answer(answers));
  handler('hpcDisconnect',()=>bridge.disconnect());
  handler('hpcAction',async(op,job)=>{
    if(op==='submit'||op==='cancel'){
      const r=await dialog.showMessageBox(win,{type:'question',buttons:['Cancel',op==='submit'?'Submit H100 diagnostic':'Cancel job'],defaultId:0,cancelId:0,message:op==='submit'?'Submit one H100 diagnostic (5 minute limit)?':`Cancel diagnostic job ${job}?`});if(r.response!==1)return;
    }
    let destination;
    if(op==='download'){
      if(!/^\d{1,20}$/.test(job))throw new Error('Invalid job ID.');
      const r=await dialog.showSaveDialog(win,{defaultPath:`hulab-remote-test-${job}.out`});if(r.canceled)return;destination=r.filePath;
    }
    bridge.operation(op,job,destination);
  });
  handler('check',async cluster=>{if(checking)throw new Error('A network check is already running.');checking=true;try{return await probe(cluster);}finally{checking=false;}});
}
function openSettings(parent,root){
  projectRoot=root;
  if(win&&!win.isDestroyed()){win.focus();return;}
  installHandlers();allowedPaths.clear();
  const ses=session.fromPartition('hulab-alliance-settings');
  ses.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));ses.setPermissionCheckHandler(()=>false);
  const assets=new Set(['settings.html','settings.js','settings.css'].map(f=>pathToFileURL(path.join(__dirname,f)).href));
  ses.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!assets.has(details.url)}));
  win=new BrowserWindow({parent:parent||undefined,title:'HU LAB — Compute Canada',width:760,height:780,minWidth:580,minHeight:540,autoHideMenuBar:true,webPreferences:{session:ses,preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false,webviewTag:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  for(const event of ['will-navigate','will-redirect','will-attach-webview'])win.webContents.on(event,e=>e.preventDefault());
  win.on('closed',()=>{bridge.disconnect();win=null;allowedPaths.clear();});
  win.loadFile(page).catch(()=>{if(win&&!win.isDestroyed())win.close();});
}
module.exports={openSettings};
