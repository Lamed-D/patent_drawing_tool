/**
 * @fileoverview Folder sidebar data: the scanned tree of drawing files and the pure helpers that
 * sort it and flatten it into the "도면 목록" (path list) view.
 */

export interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  /** last modified time (ms) */
  mtime: number;
  children?: FileNode[];
}

export type SortMode = 'natural' | 'name' | 'modified';
export const SORT_MODES: readonly SortMode[] = ['natural', 'name', 'modified'];

export interface SortOpts {
  reverse: boolean;
  /** tree view: folders first */
  foldersFirst: boolean;
}

export interface FolderView {
  rootPath: string;
  tree: FileNode[];
}

const natural = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });
const plain = new Intl.Collator('ko', { numeric: false, sensitivity: 'base' });

function compare(a: FileNode, b: FileNode, mode: SortMode): number {
  if (mode === 'modified') return b.mtime - a.mtime || natural.compare(a.name, b.name);
  return (mode === 'natural' ? natural : plain).compare(a.name, b.name);
}

/** Sorted copy of the tree (every level). */
export function sortTree(nodes: FileNode[], mode: SortMode, opts: SortOpts): FileNode[] {
  const sorted = nodes
    .map((n) => (n.children ? { ...n, children: sortTree(n.children, mode, opts) } : n))
    .sort((a, b) => {
      if (opts.foldersFirst && a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      const c = compare(a, b, mode);
      return opts.reverse ? -c : c;
    });
  return sorted;
}

export interface FlatItem {
  fullPath: string;
  stem: string;
  ext: string;
  /** folder relative to the root ('' at the root) */
  folderPath: string;
  mtime: number;
}

function relDir(root: string, full: string): string {
  const sep = full.includes('\\') ? '\\' : '/';
  const rest = full.startsWith(root) ? full.slice(root.length).replace(/^[\\/]+/, '') : full;
  const i = rest.lastIndexOf(sep);
  return i < 0 ? '' : rest.slice(0, i).split(/[\\/]/).join('/');
}

/** Every drawing file in the tree as one list. */
export function flattenFiles(nodes: FileNode[], rootPath: string, mode: SortMode, opts: SortOpts): FlatItem[] {
  const out: FlatItem[] = [];
  const walk = (list: FileNode[]) => {
    for (const n of list) {
      if (n.isDirectory) walk(n.children ?? []);
      else {
        const dot = n.name.lastIndexOf('.');
        out.push({
          fullPath: n.path,
          stem: dot > 0 ? n.name.slice(0, dot) : n.name,
          ext: dot > 0 ? n.name.slice(dot) : '',
          folderPath: relDir(rootPath, n.path),
          mtime: n.mtime
        });
      }
    }
  };
  walk(nodes);
  out.sort((a, b) => {
    let c: number;
    if (mode === 'modified') c = b.mtime - a.mtime;
    else {
      const col = mode === 'natural' ? natural : plain;
      c = opts.foldersFirst ? col.compare(a.folderPath, b.folderPath) : 0;
      if (!c) c = col.compare(a.stem, b.stem);
    }
    return opts.reverse ? -c : c;
  });
  return out;
}

/** Keeps files whose name (or relative folder) contains `query`, and the folders leading to them. */
export function filterTree(nodes: FileNode[], query: string): FileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: FileNode[] = [];
  for (const n of nodes) {
    if (n.isDirectory) {
      const kids = n.name.toLowerCase().includes(q) ? (n.children ?? []) : filterTree(n.children ?? [], q);
      if (kids.length) out.push({ ...n, children: kids });
    } else if (n.name.toLowerCase().includes(q)) out.push(n);
  }
  return out;
}

export function countFiles(nodes: FileNode[]): number {
  return nodes.reduce((s, n) => s + (n.isDirectory ? countFiles(n.children ?? []) : 1), 0);
}

export function baseName(p: string): string {
  const parts = p.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

/** True when `child` is `dir` itself or inside it (case-insensitive when `ci`). */
export function isInside(child: string, dir: string, ci: boolean): boolean {
  const norm = (s: string) => {
    const t = s.replace(/[\\/]+/g, '/').replace(/\/$/, '');
    return ci ? t.toLowerCase() : t;
  };
  const c = norm(child),
    d = norm(dir);
  return c === d || c.startsWith(d + '/');
}
