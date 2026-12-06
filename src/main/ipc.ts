/**
 * @fileoverview IPC handlers. Only the app's own page (top frame) may call them; paths that come
 * from the page are only honoured when the user put them there (dialog, drop, recent list, or the
 * window's opened folder).
 */

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent
} from 'electron';
import { existsSync, promises as fs } from 'fs';
import { basename, extname, join } from 'path';
import { fileURLToPath } from 'url';
import { isInside } from '../shared/folder';
import { IPC, IPC_FOLDER, type DiscardChoice, type DocState, type ExportKind, type OpenedFile } from '../shared/ipc';
import { folderDialog, openFolder, scanTree, watchFolder } from './folders';
import { isDocPath, writeFileAtomic } from './fsSafe';
import { addRecent, isRecentFile, isRecentFolder, recentFolders } from './recent';
import { APP_NAME, docFor, openDocPath, readDoc, showOpenDialog, updateTitle, createWindow } from './windows';

const ci = process.platform === 'win32' || process.platform === 'darwin';

function trusted(evt: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const frame = evt.senderFrame;
  if (!frame || frame !== evt.sender.mainFrame) return false;
  try {
    const url = new URL(frame.url);
    const dev = process.env['ELECTRON_RENDERER_URL'];
    if (dev) return url.origin === new URL(dev).origin;
    return (
      url.protocol === 'file:' &&
      fileURLToPath(url).toLowerCase() === join(__dirname, '../renderer/index.html').toLowerCase()
    );
  } catch {
    return false;
  }
}

function handle(channel: string, fn: (evt: IpcMainInvokeEvent, ...args: never[]) => unknown) {
  ipcMain.handle(channel, (evt, ...args) => {
    if (!trusted(evt)) throw new Error(`Blocked IPC "${channel}"`);
    return (fn as (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown)(evt, ...args);
  });
}

function on(channel: string, fn: (evt: IpcMainEvent, ...args: never[]) => void) {
  ipcMain.on(channel, (evt, ...args) => {
    if (trusted(evt)) (fn as (e: IpcMainEvent, ...a: unknown[]) => void)(evt, ...args);
  });
}

const winOf = (evt: IpcMainInvokeEvent | IpcMainEvent) => BrowserWindow.fromWebContents(evt.sender);

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp'
};

/** A drawing path the page may open in place: inside the window's folder, or a recent file. */
function mayOpen(win: BrowserWindow, p: string): boolean {
  const d = docFor(win);
  return isDocPath(p) && (!!(d?.folder && isInside(p, d.folder, ci)) || isRecentFile(p));
}

export function registerIpc(): void {
  handle(IPC.save, async (evt, data: string, saveAs: boolean) => {
    const win = winOf(evt);
    const d = docFor(win);
    if (!win || !d || typeof data !== 'string') return null;
    let target = d.path;
    if (!target || saveAs) {
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        filters: [{ name: '특허 도면', extensions: ['pbd'] }],
        defaultPath: target || join(d.folder ?? app.getPath('documents'), '도면.pbd')
      });
      if (canceled || !filePath) return null;
      target = filePath;
    }
    try {
      await writeFileAtomic(target, data);
    } catch (e) {
      dialog.showErrorBox(APP_NAME, `저장하지 못했습니다.\n${target}\n${(e as Error).message}`);
      return null;
    }
    d.path = target;
    d.dirty = false;
    updateTitle(d);
    addRecent(target);
    return { path: target, name: basename(target) };
  });

  handle(IPC.open, async (evt) => showOpenDialog(winOf(evt)));

  handle(IPC.openPath, async (evt, p: string) => {
    // dropped files: the page only gets a path through webUtils for a real user drop
    if (typeof p === 'string' && isDocPath(p) && existsSync(p)) await openDocPath(p, docFor(winOf(evt)));
  });

  handle(IPC.openHere, async (evt, p: string): Promise<OpenedFile | null> => {
    const win = winOf(evt);
    const d = docFor(win);
    if (!win || !d || typeof p !== 'string' || !mayOpen(win, p)) return null;
    try {
      const file = await readDoc(p);
      addRecent(p);
      d.path = p;
      d.dirty = false;
      d.empty = false;
      updateTitle(d);
      return file;
    } catch (e) {
      dialog.showErrorBox(APP_NAME, `파일을 열 수 없습니다.\n${p}\n${(e as Error).message}`);
      return null;
    }
  });

  handle(IPC.newInFolder, async (evt, dir: string, name: string) => {
    const win = winOf(evt);
    const d = docFor(win);
    if (!win || !d?.folder || typeof dir !== 'string' || !isInside(dir, d.folder, ci)) return null;
    const clean = String(name ?? '').trim();
    if (!clean || /[\\/:*?"<>|]/.test(clean) || clean === '.' || clean === '..')
      return { error: '파일 이름에 쓸 수 없는 문자가 있습니다.' };
    const target = join(dir, extname(clean).toLowerCase() === '.pbd' ? clean : `${clean}.pbd`);
    const text = JSON.stringify({ boxes: [], arrows: [], tags: [], nextId: 1 }, null, 2);
    try {
      await fs.writeFile(target, text, { flag: 'wx' }); // never overwrite an existing drawing
    } catch (e) {
      return {
        error:
          (e as NodeJS.ErrnoException).code === 'EEXIST'
            ? `"${basename(target)}" 파일이 이미 있습니다.`
            : (e as Error).message
      };
    }
    addRecent(target);
    d.path = target;
    d.dirty = false;
    d.empty = true;
    updateTitle(d);
    return { path: target, name: basename(target), text } satisfies OpenedFile;
  });

  handle(IPC.confirmDiscard, async (evt, name: string): Promise<DiscardChoice> => {
    const win = winOf(evt);
    if (!win) return 'cancel';
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: APP_NAME,
      message: `"${String(name)}"의 변경 내용을 저장할까요?`,
      detail: '저장하지 않으면 변경 내용이 사라집니다.',
      buttons: ['저장', '저장 안 함', '취소'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    });
    return response === 0 ? 'save' : response === 1 ? 'discard' : 'cancel';
  });

  on(IPC.docState, (evt, s: DocState) => {
    const d = docFor(winOf(evt));
    if (!d || !s || typeof s !== 'object') return;
    d.dirty = !!s.dirty;
    d.empty = !!s.empty;
    updateTitle(d);
  });

  on(IPC.closeWindow, (evt) => {
    const d = docFor(winOf(evt));
    if (!d) return;
    d.forceClose = true;
    d.win.close();
  });

  on(IPC.newWindow, () => createWindow());

  handle(IPC.exportImage, async (evt, kind: ExportKind, data: string) => {
    const win = winOf(evt);
    const d = docFor(win);
    if (!win || typeof data !== 'string') return false;
    const ext = kind === 'svg' ? 'svg' : 'png';
    const base = d?.path ? d.path.replace(/\.(pbd|json)$/i, '') : join(d?.folder ?? app.getPath('documents'), '도면');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      filters: [{ name: kind === 'svg' ? 'SVG 이미지' : 'PNG 이미지', extensions: [ext] }],
      defaultPath: `${base}.${ext}`
    });
    if (canceled || !filePath) return false;
    const body = kind === 'svg' ? data : Buffer.from(data.split(',')[1] ?? '', 'base64');
    try {
      await writeFileAtomic(filePath, body);
      return true;
    } catch (e) {
      dialog.showErrorBox(APP_NAME, `내보내지 못했습니다.\n${(e as Error).message}`);
      return false;
    }
  });

  handle(IPC.loadImage, async (evt) => {
    const win = winOf(evt);
    if (!win) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      filters: [{ name: '이미지', extensions: Object.keys(IMAGE_MIME) }],
      properties: ['openFile']
    });
    if (canceled || !filePaths[0]) return null;
    const ext = extname(filePaths[0]).slice(1).toLowerCase();
    return `data:${IMAGE_MIME[ext] || 'image/png'};base64,` + (await fs.readFile(filePaths[0])).toString('base64');
  });

  // Electron 45's clipboard is the async, W3C-style API: look for an image entry
  handle(IPC.clipboardImage, async () => {
    try {
      for (const item of await clipboard.read()) {
        const type = item.types.find((t) => /^image\/(png|jpeg|gif|bmp|webp)$/.test(t));
        if (!type) continue;
        const blob = (await item.getType(type)) as Blob;
        return `data:${type};base64,` + Buffer.from(await blob.arrayBuffer()).toString('base64');
      }
    } catch {}
    return null;
  });

  handle(IPC.appInfo, async () => ({ version: app.getVersion(), platform: process.platform }));

  on(IPC.reveal, (evt, p: string) => {
    const win = winOf(evt);
    const d = docFor(win);
    if (typeof p !== 'string' || !d) return;
    // only the window's own file or something inside its opened folder
    const ok = (d.path && p === d.path) || (d.folder && isInside(p, d.folder, ci));
    if (ok) shell.showItemInFolder(p);
  });

  // ---------- folder sidebar ----------
  const show = async (win: BrowserWindow, root: string) => {
    const d = docFor(win);
    if (d) d.folder = root;
    return openFolder(win, root);
  };

  handle(IPC_FOLDER.open, async (evt) => {
    const win = winOf(evt);
    if (!win) return null;
    const root = await folderDialog(win);
    return root ? show(win, root) : null;
  });

  handle(IPC_FOLDER.openPath, async (evt, p: string) => {
    const win = winOf(evt);
    if (!win || typeof p !== 'string' || !existsSync(p)) return null;
    // a recent location, or a folder the user dropped (path obtained through webUtils)
    if (
      !isRecentFolder(p) &&
      !(await fs
        .stat(p)
        .then((s) => s.isDirectory())
        .catch(() => false))
    )
      return null;
    return show(win, p);
  });

  handle(IPC_FOLDER.refresh, async (evt) => {
    const d = docFor(winOf(evt));
    if (!d?.folder) return null;
    return { rootPath: d.folder, tree: await scanTree(d.folder) };
  });

  on(IPC_FOLDER.close, (evt) => {
    const win = winOf(evt);
    const d = docFor(win);
    if (!win || !d) return;
    d.folder = null;
    watchFolder(win, null);
  });

  handle(IPC_FOLDER.recent, async () => recentFolders());
}

/** Menu "폴더 열기…": dialog, then show the folder in the window's sidebar. */
export async function openFolderFromMenu(win: BrowserWindow | null): Promise<void> {
  if (!win) return;
  const root = await folderDialog(win);
  if (root) await openFolderInWindow(win, root);
}

export async function openFolderInWindow(win: BrowserWindow, root: string): Promise<void> {
  const d = docFor(win);
  if (d) d.folder = root;
  const view = await openFolder(win, root);
  win.webContents.send(IPC_FOLDER.opened, view);
}
