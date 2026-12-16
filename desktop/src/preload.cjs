'use strict';
const { contextBridge, ipcRenderer } = require('electron');

function invoke(channel, ...args) { return ipcRenderer.invoke(channel, ...args).then(result => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}); }
function listen(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, value) => callback(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}
contextBridge.exposeInMainWorld('tscDesktop', Object.freeze({
  status: () => invoke('tsc:status'),
  activate: () => invoke('tsc:activate'),
  disconnect: () => invoke('tsc:disconnect'),
  estimate: range => invoke('tsc:estimate', range),
  download: id => invoke('tsc:download', id),
  openReplay: () => invoke('tsc:open-replay'),
  onConnection: cb => listen('tsc:connection', cb),
  portalKeys: () => invoke('tsc:portal-keys'),
  portalBrowser: () => invoke('tsc:portal-browser'),
  pasteConnect: () => invoke('tsc:connect', 'paste'),
  manualConnect: key => invoke('tsc:connect', 'manual', key),
  onPortalLocation: cb => listen('tsc:portal-location', cb)
}));
