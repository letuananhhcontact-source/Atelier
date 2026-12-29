const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('atelier', {
  invoke: async (action, payload) => {try{return await ipcRenderer.invoke('atelier:invoke', action, payload);}catch(error){throw new Error(error.message.replace(/^Error invoking remote method 'atelier:invoke': Error: /,''));}},
  onEvent: callback => { const fn = (_event,data) => callback(data); ipcRenderer.on('atelier:event',fn); return () => ipcRenderer.removeListener('atelier:event',fn); },
  files: files => ipcRenderer.invoke('atelier:invoke','attachmentsDrop',{paths:Array.from(files).map(file=>webUtils.getPathForFile(file)).filter(Boolean)}),
  filePath: file => webUtils.getPathForFile(file),
  platform: process.platform,
});
