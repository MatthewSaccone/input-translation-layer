'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('alliance',Object.freeze({
  list:()=>ipcRenderer.invoke('alliance:list'),
  pick:()=>ipcRenderer.invoke('alliance:pick'),
  save:profile=>ipcRenderer.invoke('alliance:save',profile),
  remove:id=>ipcRenderer.invoke('alliance:remove',id),
  check:cluster=>ipcRenderer.invoke('alliance:check',cluster),
  hpcState:()=>ipcRenderer.invoke('alliance:hpcState'),
  hpcConnect:id=>ipcRenderer.invoke('alliance:hpcConnect',id),
  hpcAnswer:answers=>ipcRenderer.invoke('alliance:hpcAnswer',answers),
  hpcDisconnect:()=>ipcRenderer.invoke('alliance:hpcDisconnect'),
  hpcAction:(op,job)=>ipcRenderer.invoke('alliance:hpcAction',op,job)
}));
