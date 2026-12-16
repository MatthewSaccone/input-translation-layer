'use strict';
const {app,BrowserWindow,dialog,Menu,session} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {ORIGIN,localURL,launchSpec,portFree,startReview,waitForReview,stopReview} = require('./review-shell.cjs');
const {openSettings} = require('./alliance/window.cjs');
let window = null, child = null, closing = false;
const title = 'HU LAB — Desktop Review';
// Research execution is on by default; set HULAB_DESKTOP_REVIEW_ONLY=1 to start the non-executing review mode.
const research = process.env.HULAB_DESKTOP_REVIEW_ONLY !== '1';
const loading = path.join(__dirname,'loading.html');
const loadingURL = pathToFileURL(loading).href;
function settingsFile() { return path.join(app.getPath('userData'),'project.json'); }
function savedRoot() {
  try { return JSON.parse(fs.readFileSync(settingsFile(),'utf8')).projectRoot; } catch { return null; }
}
function saveRoot(root) {
  fs.mkdirSync(app.getPath('userData'),{recursive:true});
  fs.writeFileSync(settingsFile(),JSON.stringify({projectRoot:root},null,2),{mode:0o600});
}
function spec_(root) { return launchSpec(root,process.platform,process.env,{research}); }
async function selectProject(force=false) {
  const candidates = force ? [] : [savedRoot(), ...(!app.isPackaged ? [path.resolve(__dirname,'..')] : [])];
  for(const candidate of candidates) { try { return spec_(candidate); } catch {} }
  while(!closing) {
    const result = await dialog.showOpenDialog({title:'Select the existing input-translation-layer folder',properties:['openDirectory']});
    if(result.canceled) return null;
    try { return spec_(result.filePaths[0]); }
    catch(error) { dialog.showErrorBox(title,error.message); }
  }
  return null;
}
function createWindow() {
  const ses = session.fromPartition('persist:hulab-desktop-review');
  ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  ses.setPermissionCheckHandler(()=>false);
  ses.webRequest.onBeforeRequest((details,callback)=>{
    const url = details.url;
    const allowed = localURL(url) || url === loadingURL || url.startsWith('data:') || url.startsWith('blob:'+ORIGIN+'/');
    callback({cancel:!allowed});
  });
  window = new BrowserWindow({title,width:1320,height:860,minWidth:850,minHeight:620,backgroundColor:'#171a21',webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,devTools:false,webviewTag:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  for(const event of ['will-navigate','will-redirect']) window.webContents.on(event,(e,url)=>{if(!localURL(url))e.preventDefault();});
  window.webContents.on('will-attach-webview',e=>e.preventDefault());
  window.on('page-title-updated',e=>e.preventDefault());
  window.on('closed',()=>{window=null;});
  return window.loadFile(loading);
}
async function boot() {
  const spec = await selectProject();
  if(!spec || closing) { app.quit(); return; }
  saveRoot(spec.options.cwd);
  await createWindow();
  await portFree();
  if(closing)return;
  child = startReview(spec);
  const current = child;
  // Install a permanent error listener so post-start errors cannot be unhandled.
  current.on('error',()=>{if(!closing){dialog.showErrorBox(title,'The local review process failed.');app.quit();}});
  await waitForReview(current,180000,spec.ready);
  if(closing || !window || current.exitCode!==null || current.signalCode!==null) return;
  current.on('exit',()=>{if(!closing){dialog.showErrorBox(title,'The local review workspace stopped.');app.quit();}});
  await window.loadURL(ORIGIN+'/');
}
if(!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
  app.whenReady().then(async()=>{
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform==='darwin'?[{role:'appMenu'}]:[]),
      {label:'File',submenu:[{label:'Forget project folder',click:()=>{try{fs.rmSync(settingsFile(),{force:true});}catch{}dialog.showMessageBox({message:'The folder preference was cleared. Reopen the app to choose a different folder.'});}},{role:'quit'}]},
      {label:'Settings',submenu:[{label:'Compute Canada…',click:()=>openSettings(window,savedRoot())}]},
      {role:'editMenu'}, {label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]}
    ]));
    try { await boot(); } catch(error) { if(!closing){dialog.showErrorBox(title,error.message);app.quit();} }
  });
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',e=>{
    if(closing)return;
    e.preventDefault(); closing=true;
    stopReview(child).finally(()=>app.exit(0));
  });
}
