import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { FolderView } from '../shared/folder';
import { IPC, IPC_FOLDER, type Api, type MenuCommand, type OpenedFile } from '../shared/ipc';

const api: Api = {
  save: (data, saveAs) => ipcRenderer.invoke(IPC.save, data, saveAs),
  open: () => ipcRenderer.invoke(IPC.open),
  openPath: (p) => ipcRenderer.invoke(IPC.openPath, p),
  openHere: (p) => ipcRenderer.invoke(IPC.openHere, p),
  newInFolder: (dir, name) => ipcRenderer.invoke(IPC.newInFolder, dir, name),
  confirmDiscard: (name) => ipcRenderer.invoke(IPC.confirmDiscard, name),
  setDocState: (s) => ipcRenderer.send(IPC.docState, s),
  closeWindow: () => ipcRenderer.send(IPC.closeWindow),
  newWindow: () => ipcRenderer.send(IPC.newWindow),
  exportImage: (kind, data) => ipcRenderer.invoke(IPC.exportImage, kind, data),
  loadImage: () => ipcRenderer.invoke(IPC.loadImage),
  clipboardImage: () => ipcRenderer.invoke(IPC.clipboardImage),
  appInfo: () => ipcRenderer.invoke(IPC.appInfo),
  reveal: (p) => ipcRenderer.send(IPC.reveal, p),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onOpenFile: (cb) => void ipcRenderer.on(IPC.openFile, (_e, f: OpenedFile) => cb(f)),
  onMenu: (cb) => void ipcRenderer.on(IPC.menu, (_e, cmd: MenuCommand) => cb(cmd)),
  openFolder: () => ipcRenderer.invoke(IPC_FOLDER.open),
  openFolderPath: (p) => ipcRenderer.invoke(IPC_FOLDER.openPath, p),
  refreshFolder: () => ipcRenderer.invoke(IPC_FOLDER.refresh),
  closeFolder: () => ipcRenderer.send(IPC_FOLDER.close),
  recentFolders: () => ipcRenderer.invoke(IPC_FOLDER.recent),
  onFolderOpened: (cb) => void ipcRenderer.on(IPC_FOLDER.opened, (_e, v: FolderView) => cb(v)),
  onFolderChanged: (cb) => void ipcRenderer.on(IPC_FOLDER.changed, (_e, v: FolderView) => cb(v))
};

contextBridge.exposeInMainWorld('api', api);
