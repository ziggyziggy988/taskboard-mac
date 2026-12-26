// 预加载脚本：以安全的方式向渲染进程暴露最小 API（contextIsolation 开启）
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('state:get'),
  setState: (state) => ipcRenderer.invoke('state:set', state),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  toggleWindow: () => ipcRenderer.invoke('window:toggle'),
});
