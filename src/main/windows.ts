/**
 * @fileoverview Editor windows. Each window keeps its own document path and dirty flag (the
 * original app kept one global path). Opening a file reuses an untouched empty window, otherwise
 * it opens a new one; closing a window with unsaved changes asks first.
 */

import { app, BrowserWindow, dialog, shell } from 'electron';
import { promises as fs } from 'fs';
import { basename, join } from 'path';
import { IPC, type MenuCommand, type OpenedFile } from '../shared/ipc';
import { addRecent, pathKey } from './recent';

export const APP_NAME = '특허 도면 도구';

export interface DocWindow {
  win: BrowserWindow;
  path: string | null;
  dirty: boolean;
  empty: boolean;
  ready: boolean;
  forceClose: boolean;
  pending: OpenedFile | null;
  /** folder opened in this window's sidebar */
  folder: string | null;
}

const docs = new Map<number, DocWindow>();

export function docFor(win: BrowserWindow | null | undefined): DocWindow | undefined {
  return win ? docs.get(win.id) : undefined;
}

export function docForContents(id: number): DocWindow | undefined {
  for (const d of docs.values()) if (d.win.webContents.id === id) return d;
  return undefined;
}

export function allDocs(): DocWindow[] {
  return [...docs.values()];
}

export function rendererEntry(): { url?: string; file?: string } {
  const dev = process.env['ELECTRON_RENDERER_URL'];
  return dev ? { url: dev } : { file: join(__dirname, '../renderer/index.html') };
}

export function iconPath(): string | undefined {
  const p = app.isPackaged
    ? join(process.resourcesPath, process.platform === 'win32' ? 'icon.ico' : 'icon.png')
    : join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  return p;
}

export function updateTitle(d: DocWindow): void {
  const name = d.path ? basename(d.path) : '제목 없음';
  d.win.setTitle(`${d.dirty ? '• ' : ''}${name} — ${APP_NAME}`);
  if (process.platform === 'darwin') {
    d.win.setDocumentEdited(d.dirty);
    if (d.path) d.win.setRepresentedFilename(d.path);
  }
}

export function sendMenu(win: BrowserWindow | null | undefined, cmd: MenuCommand): void {
  if (win && !win.isDestroyed()) win.webContents.send(IPC.menu, cmd);
}

export function deliver(d: DocWindow, file: OpenedFile) {
  if (!d.ready) {
    d.pending = file;
    return;
  }
  d.path = file.path;
  d.dirty = false;
  d.empty = false;
  updateTitle(d);
  d.win.webContents.send(IPC.openFile, file);
}

export function createWindow(file?: OpenedFile): DocWindow {
  const focused = BrowserWindow.getFocusedWindow();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 560,
    title: APP_NAME,
    icon: iconPath(),
    show: false,
    backgroundColor: '#e3e5e8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  if (focused && !focused.isMaximized()) {
    const [x, y] = focused.getPosition();
    win.setPosition(x + 28, y + 28);
  }
  const d: DocWindow = {
    win,
    path: null,
    dirty: false,
    empty: true,
    ready: false,
    forceClose: false,
    pending: null,
    folder: null
  };
  docs.set(win.id, d);

  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => {
    d.ready = true;
    updateTitle(d);
    if (d.pending) {
      const f = d.pending;
      d.pending = null;
      deliver(d, f);
    }
  });

  // The page never navigates: links open in the browser, everything else is blocked
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    const dev = process.env['ELECTRON_RENDERER_URL'];
    if (dev && url.startsWith(dev)) return;
    e.preventDefault();
  });

  win.on('close', async (e) => {
    if (!d.dirty || d.forceClose) return;
    e.preventDefault();
    const name = d.path ? basename(d.path) : '제목 없음';
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: APP_NAME,
      message: `"${name}"의 변경 내용을 저장할까요?`,
      detail: '저장하지 않으면 변경 내용이 사라집니다.',
      buttons: ['저장', '저장 안 함', '취소'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    });
    if (response === 0) sendMenu(win, 'save-and-close');
    else if (response === 1) {
      d.forceClose = true;
      win.close();
    }
  });
  win.on('closed', () => docs.delete(win.id));

  const entry = rendererEntry();
  if (entry.url) void win.loadURL(entry.url);
  else void win.loadFile(entry.file!);

  if (file) deliver(d, file);
  return d;
}

export async function readDoc(p: string): Promise<OpenedFile> {
  return { path: p, name: basename(p), text: await fs.readFile(p, 'utf8') };
}

/**
 * Opens a drawing: focuses the window that already has it, else loads it into `target` when that
 * window is empty and untouched, else opens a new window.
 */
export async function openDocPath(p: string, target?: DocWindow): Promise<void> {
  const existing = allDocs().find((d) => d.path && pathKey(d.path) === pathKey(p));
  if (existing) {
    if (existing.win.isMinimized()) existing.win.restore();
    existing.win.focus();
    return;
  }
  let file: OpenedFile;
  try {
    file = await readDoc(p);
  } catch (e) {
    dialog.showErrorBox(APP_NAME, `파일을 열 수 없습니다.\n${p}\n${(e as Error).message}`);
    return;
  }
  addRecent(p);
  const reuse = target ?? docFor(BrowserWindow.getFocusedWindow()) ?? allDocs()[0];
  if (reuse && reuse.empty && !reuse.dirty && !reuse.path) {
    deliver(reuse, file);
    reuse.win.focus();
  } else createWindow(file);
}

export async function showOpenDialog(parent?: BrowserWindow | null): Promise<void> {
  const opts: Electron.OpenDialogOptions = {
    filters: [
      { name: '특허 도면 (*.pbd)', extensions: ['pbd', 'json'] },
      { name: '모든 파일', extensions: ['*'] }
    ],
    properties: ['openFile', 'multiSelections']
  };
  const { canceled, filePaths } = parent
    ? await dialog.showOpenDialog(parent, opts)
    : await dialog.showOpenDialog(opts);
  if (canceled) return;
  for (const p of filePaths) await openDocPath(p, docFor(parent));
}
