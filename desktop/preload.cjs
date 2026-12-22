const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('vertexiaDesktop', {
  isDesktop: true,
  getPrinters: () => ipcRenderer.invoke('vertexia:get-printers'),
  printReceipt: (options) => ipcRenderer.invoke('vertexia:print-receipt', options),
  selectFolder: () => ipcRenderer.invoke('vertexia:select-folder'),
  controlWindow: (action) => ipcRenderer.invoke('vertexia:window-control', action),
  getWindowState: () => ipcRenderer.invoke('vertexia:window-state'),
  onWindowStateChange: (callback) => {
    const handler = (_event, state) => callback(state)
    ipcRenderer.on('vertexia:window-state-changed', handler)
    return () => ipcRenderer.removeListener('vertexia:window-state-changed', handler)
  },
  setZoom: (action) => ipcRenderer.invoke('vertexia:zoom', action),
})
