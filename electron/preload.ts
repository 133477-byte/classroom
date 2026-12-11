import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  selectFile: () => ipcRenderer.invoke('select-file'),
  readPDF: (filePath: string) => ipcRenderer.invoke('read-pdf', filePath),
  readPPTX: (filePath: string) => ipcRenderer.invoke('read-pptx', filePath),
});
