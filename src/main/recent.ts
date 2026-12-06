/**
 * @fileoverview Recent files and recent folders (sidebar "최근 위치"), persisted as JSON in the
 * user data folder.
 */

import { app } from 'electron';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { writeFileAtomic } from './fsSafe';

const MAX_FILES = 12;
const MAX_FOLDERS = 10;

interface Store {
  files: string[];
  folders: string[];
}

let store: Store | null = null;
const listeners: (() => void)[] = [];

const file = () => join(app.getPath('userData'), 'recent.json');
export const pathKey = (s: string): string => (process.platform === 'win32' ? s.toLowerCase() : s);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string') : []);

function load(): Store {
  if (!store) {
    try {
      const raw = JSON.parse(readFileSync(file(), 'utf8'));
      // version 0.1.0 alpha stored a bare array of files
      store = Array.isArray(raw)
        ? { files: strings(raw), folders: [] }
        : { files: strings(raw.files), folders: strings(raw.folders) };
    } catch {
      store = { files: [], folders: [] };
    }
  }
  return store;
}

function persist() {
  void writeFileAtomic(file(), JSON.stringify(load(), null, 2)).catch(() => undefined);
  for (const l of listeners) l();
}

export function recentFiles(): string[] {
  return load().files.filter((p) => existsSync(p));
}

export function recentFolders(): string[] {
  return load().folders.filter((p) => existsSync(p));
}

export function isRecentFolder(p: string): boolean {
  return load().folders.some((f) => pathKey(f) === pathKey(p));
}

export function isRecentFile(p: string): boolean {
  return load().files.some((f) => pathKey(f) === pathKey(p));
}

export function addRecent(p: string): void {
  const s = load();
  s.files = [p, ...s.files.filter((x) => pathKey(x) !== pathKey(p))].slice(0, MAX_FILES);
  app.addRecentDocument(p);
  persist();
}

export function addRecentFolder(p: string): void {
  const s = load();
  s.folders = [p, ...s.folders.filter((x) => pathKey(x) !== pathKey(p))].slice(0, MAX_FOLDERS);
  persist();
}

export function clearRecent(): void {
  load().files = [];
  app.clearRecentDocuments();
  persist();
}

export function clearRecentFolders(): void {
  load().folders = [];
  persist();
}

export function onRecentChange(cb: () => void): void {
  listeners.push(cb);
}
