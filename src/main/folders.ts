/**
 * @fileoverview Folder sidebar backend: scanning a folder for drawings, watching it for outside
 * changes, the open-folder dialog and recent locations. A window may only list a folder the user
 * picked (dialog, drop, or a recent location), and only read drawings inside it.
 */

import { BrowserWindow, dialog } from 'electron';
import { watch, type FSWatcher } from 'fs';
import { promises as fs } from 'fs';
import { join } from 'path';
import { IPC_FOLDER } from '../shared/ipc';
import type { FileNode, FolderView } from '../shared/folder';
import { addRecentFolder } from './recent';

const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '$RECYCLE.BIN', 'System Volume Information']);
const MAX_DEPTH = 8;
const MAX_ENTRIES = 5000;

/** Recursively lists `.pbd` drawings; folders without any drawing are left out. */
export async function scanTree(root: string): Promise<FileNode[]> {
  let budget = MAX_ENTRIES;
  const walk = async (dir: string, depth: number): Promise<FileNode[]> => {
    let entries: import('fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const out: FileNode[] = [];
    for (const e of entries) {
      if (budget <= 0) break;
      if (e.name.startsWith('.')) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (depth >= MAX_DEPTH || SKIP_DIRS.has(e.name)) continue;
        const children = await walk(p, depth + 1);
        if (children.length) {
          const st = await fs.stat(p).catch(() => null);
          out.push({ name: e.name, path: p, isDirectory: true, mtime: st?.mtimeMs ?? 0, children });
        }
      } else if (e.isFile() && /\.pbd$/i.test(e.name)) {
        budget--;
        const st = await fs.stat(p).catch(() => null);
        out.push({ name: e.name, path: p, isDirectory: false, mtime: st?.mtimeMs ?? 0 });
      }
    }
    return out;
  };
  return walk(root, 0);
}

export async function openFolder(win: BrowserWindow, root: string): Promise<FolderView> {
  const tree = await scanTree(root);
  addRecentFolder(root);
  watchFolder(win, root);
  return { rootPath: root, tree };
}

export async function folderDialog(win: BrowserWindow): Promise<string | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '도면 폴더 열기',
    properties: ['openDirectory']
  });
  return canceled || !filePaths[0] ? null : filePaths[0];
}

// ---------- watching ----------
const watchers = new Map<number, { root: string; w: FSWatcher | null; timer: NodeJS.Timeout | null }>();

/** Watches the folder of a window; drawing changes refresh its sidebar (debounced). */
export function watchFolder(win: BrowserWindow, root: string | null): void {
  stopWatch(win.id, root);
  if (!root || watchers.has(win.id)) return;
  const id = win.id;
  const entry = { root, w: null as FSWatcher | null, timer: null as NodeJS.Timeout | null };
  const fire = () => {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = setTimeout(async () => {
      entry.timer = null;
      if (win.isDestroyed()) return;
      win.webContents.send(IPC_FOLDER.changed, { rootPath: root, tree: await scanTree(root) } satisfies FolderView);
    }, 400);
  };
  try {
    entry.w = watch(root, { recursive: true }, (_ev, name) => {
      if (!name || /\.pbd$/i.test(String(name)) || !/\.[^\\/]+$/.test(String(name))) fire();
    });
    entry.w.on('error', () => undefined);
  } catch {
    entry.w = null; // recursive watch unsupported: the refresh button still works
  }
  watchers.set(id, entry);
  win.once('closed', () => stopWatch(id, null));
}

/** Stops watching for window `id` unless it already watches `keep`. */
function stopWatch(id: number, keep: string | null): void {
  const prev = watchers.get(id);
  if (!prev || prev.root === keep) return;
  prev.w?.close();
  if (prev.timer) clearTimeout(prev.timer);
  watchers.delete(id);
}

export function watchedFolder(win: BrowserWindow): string | null {
  return watchers.get(win.id)?.root ?? null;
}
