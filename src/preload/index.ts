import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('pos', {
  call: (method: string, args?: unknown) => ipcRenderer.invoke('api', method, args)
})
