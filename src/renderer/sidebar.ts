/**
 * @fileoverview Folder sidebar, modelled on the markdown_editor sidebar: open a folder of
 * drawings, browse it as a path list ("도면 목록") or a folder tree, filter by name, sort, and
 * reach recent locations from the footer (＋ new drawing · folder name · ⋮ more).
 */

import {
  baseName,
  countFiles,
  filterTree,
  flattenFiles,
  SORT_MODES,
  sortTree,
  type FileNode,
  type FolderView,
  type SortMode,
  type SortOpts
} from '../shared/folder';
import type { Api } from '../shared/ipc';
import { editorHooks } from './editor';
import { iconSvg, type IconName } from './ui/icons';

type ViewMode = 'list' | 'tree';

const KEY = {
  visible: 'pdt.sidebar.visible',
  width: 'pdt.sidebar.width',
  view: 'pdt.sidebar.view',
  sort: 'pdt.sidebar.sort',
  sortOpts: 'pdt.sidebar.sortOpts'
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  }
};

const SORT_LABELS: Record<SortMode, [string, string, string]> = {
  natural: ['자연 정렬', '1 → 9', '9 → 1'],
  name: ['이름', 'ㄱ → ㅎ', 'ㅎ → ㄱ'],
  modified: ['수정한 날짜', '최신 먼저', '오래된 것 먼저']
};
const SORT_GLYPH: Record<SortMode, string> = { natural: '1·9', name: '가', modified: '🕒' };

const sameish = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.replace(/[\\/]+/g, '/').toLowerCase() === b.replace(/[\\/]+/g, '/').toLowerCase();

export function installSidebar(api: Api | undefined): void {
  const sidebar = $('sidebar');
  const resizer = $('sidebar-resizer');
  const host = $('file-host');
  const label = $('sidebar-folder-label');
  const filter = $<HTMLInputElement>('sidebar-filter');
  const footerFolder = $('sidebar-footer-folder');
  const moreMenu = $('sidebar-more-menu');
  const moreBtn = $('btn-sb-more');
  const locMenu = $('sidebar-location-menu');

  let root: string | null = null;
  let tree: FileNode[] = [];
  let view: ViewMode = store.get(KEY.view) === 'tree' ? 'tree' : 'list';
  let sortMode: SortMode = SORT_MODES.includes(store.get(KEY.sort) as SortMode)
    ? (store.get(KEY.sort) as SortMode)
    : 'natural';
  let sortOpts: SortOpts = { reverse: false, foldersFirst: true };
  try {
    sortOpts = { ...sortOpts, ...JSON.parse(store.get(KEY.sortOpts) ?? '{}') };
  } catch {}
  let visible = store.get(KEY.visible) !== '0';
  const collapsed = new Set<string>();

  // ---------- visibility / width ----------
  const applyVisibility = (v: boolean) => {
    visible = v;
    store.set(KEY.visible, v ? '1' : '0');
    sidebar.hidden = !v;
    resizer.hidden = !v;
    const sb = $('btn-status-sidebar');
    sb.innerHTML = iconSvg(v ? 'chevronLeft' : 'chevronRight', 15);
    sb.title = v ? '사이드바 숨기기 (Ctrl+Shift+L)' : '사이드바 보이기 (Ctrl+Shift+L)';
    $('btn-sidebar').classList.toggle('active', v);
  };
  const w = Number(store.get(KEY.width));
  if (w >= 180 && w <= 520) sidebar.style.width = `${w}px`;
  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const x0 = e.clientX,
      w0 = sidebar.getBoundingClientRect().width;
    const move = (ev: MouseEvent) => {
      sidebar.style.width = `${Math.max(180, Math.min(520, w0 + ev.clientX - x0))}px`;
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      store.set(KEY.width, String(Math.round(sidebar.getBoundingClientRect().width)));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });

  // ---------- opening ----------
  const setFolder = (v: FolderView | null) => {
    root = v?.rootPath ?? null;
    tree = v?.tree ?? [];
    if (v) applyVisibility(true);
    render();
  };
  const openFolderDialog = async () => setFolder((await api?.openFolder()) ?? (root ? { rootPath: root, tree } : null));
  const openFolderAt = async (dir: string) => {
    const v = await api?.openFolderPath(dir);
    if (v) setFolder(v);
    else editorHooks.status(`폴더를 열 수 없습니다: ${dir}`);
  };
  const refresh = async () => {
    const v = await api?.refreshFolder();
    if (v) setFolder(v);
  };
  const closeFolder = () => {
    api?.closeFolder();
    setFolder(null);
  };

  const openItem = async (path: string) => {
    if (sameish(path, editorHooks.currentPath)) return;
    if (!(await editorHooks.confirmLeave())) return;
    const f = await api?.openHere(path);
    if (f) editorHooks.loadFile(f);
  };

  const newDrawing = async () => {
    if (!root) return openFolderDialog();
    const name = await promptName('새 도면 이름', '도면');
    if (!name) return;
    if (!(await editorHooks.confirmLeave())) return;
    const res = await api?.newInFolder(root, name);
    if (!res) return;
    if ('error' in res) {
      editorHooks.status(res.error, 6000);
      return;
    }
    editorHooks.loadFile(res);
    void refresh();
  };

  // ---------- rendering ----------
  const row = (icon: IconName, text: string, cls: string, depth: number, caret: IconName | null) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.style.paddingLeft = `${6 + depth * 14}px`;
    b.innerHTML = `<span class="caret">${caret ? iconSvg(caret, 12) : ''}</span>${iconSvg(icon, 15)}`;
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = text;
    b.appendChild(n);
    return b;
  };

  const renderTree = (nodes: FileNode[], depth: number, forceOpen: boolean): HTMLElement => {
    const ul = document.createElement('ul');
    ul.className = 'file-tree-list';
    for (const n of nodes) {
      const li = document.createElement('li');
      if (n.isDirectory) {
        const closed = !forceOpen && collapsed.has(n.path);
        const b = row(
          closed ? 'folder' : 'folderOpen',
          n.name,
          'file-tree-row is-dir',
          depth,
          closed ? 'caretRight' : 'caretDown'
        );
        b.title = n.path;
        b.addEventListener('click', () => {
          if (collapsed.has(n.path)) collapsed.delete(n.path);
          else collapsed.add(n.path);
          render();
        });
        li.appendChild(b);
        if (!closed && n.children?.length) li.appendChild(renderTree(n.children, depth + 1, forceOpen));
      } else {
        const b = row(
          'drawing',
          n.name.replace(/\.pbd$/i, ''),
          `file-tree-row${sameish(n.path, editorHooks.currentPath) ? ' is-selected' : ''}`,
          depth,
          null
        );
        b.title = n.path;
        b.addEventListener('click', () => void openItem(n.path));
        li.appendChild(b);
      }
      ul.appendChild(li);
    }
    return ul;
  };

  const renderList = (nodes: FileNode[]): HTMLElement => {
    const ul = document.createElement('ul');
    ul.className = 'path-list';
    for (const it of flattenFiles(nodes, root!, sortMode, sortOpts)) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `path-item${sameish(it.fullPath, editorHooks.currentPath) ? ' is-selected' : ''}`;
      b.title = it.fullPath;
      const t = document.createElement('div');
      t.className = 'path-title';
      t.innerHTML = iconSvg('drawing', 14);
      const nm = document.createElement('span');
      nm.className = 'path-name';
      nm.textContent = it.stem;
      const ext = document.createElement('span');
      ext.className = 'path-ext';
      ext.textContent = it.ext;
      t.append(nm, ext);
      const dir = document.createElement('div');
      dir.className = 'path-dir';
      dir.textContent = it.folderPath || '/';
      b.append(t, dir);
      b.addEventListener('click', () => void openItem(it.fullPath));
      li.appendChild(b);
      ul.appendChild(li);
    }
    return ul;
  };

  const renderNoFolder = (): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'sidebar-empty-state';
    box.innerHTML = `<div class="sidebar-empty-icon">${iconSvg('folderOpen', 30)}</div>
      <div class="sidebar-empty-msg">열린 폴더가 없습니다.</div>
      <div class="sidebar-empty-hint">사건 폴더를 열면 그 안의 .pbd 도면을 바로 고를 수 있습니다.</div>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sidebar-empty-btn';
    btn.textContent = '폴더 열기…';
    btn.addEventListener('click', () => void openFolderDialog());
    const recent = document.createElement('div');
    recent.className = 'sidebar-empty-recent';
    box.append(btn, recent);
    void renderRecentInto(recent, 5, '최근 위치');
    return box;
  };

  const render = () => {
    footerFolder.textContent = root ? baseName(root) : '폴더 열기…';
    footerFolder.title = root ?? '위치';
    document.querySelector('.sidebar-footer')?.classList.toggle('no-folder', !root);
    $('btn-view-list').classList.toggle('is-active', view === 'list');
    $('btn-view-tree').classList.toggle('is-active', view === 'tree');
    filter.disabled = !root;
    host.innerHTML = '';
    if (!root) {
      label.textContent = '';
      host.appendChild(renderNoFolder());
      return;
    }
    const q = filter.value;
    const shown = filterTree(tree, q);
    const n = countFiles(shown);
    label.textContent = `${baseName(root)} (${q ? `${n}/${countFiles(tree)}` : n})`;
    label.title = root;
    if (!n) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.textContent = q ? '찾는 도면이 없습니다.' : '이 폴더에는 .pbd 도면이 없습니다.';
      host.appendChild(empty);
      return;
    }
    host.appendChild(view === 'list' ? renderList(shown) : renderTree(sortTree(shown, sortMode, sortOpts), 0, !!q));
  };

  // ---------- recent locations ----------
  async function renderRecentInto(el: HTMLElement, max = 8, title?: string) {
    el.innerHTML = '';
    const folders = (await api?.recentFolders()) ?? [];
    if (!folders.length) {
      if (!title) {
        const e = document.createElement('div');
        e.className = 'sb-recent-empty';
        e.textContent = '최근 위치가 없습니다.';
        el.appendChild(e);
      }
      return;
    }
    if (title) {
      const t = document.createElement('div');
      t.className = 'sidebar-empty-recent-title';
      t.textContent = title;
      el.appendChild(t);
    }
    for (const dir of folders.slice(0, max)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sb-recent-item${sameish(dir, root) ? ' is-current' : ''}`;
      b.title = dir;
      const nm = document.createElement('span');
      nm.className = 'sb-recent-name';
      nm.innerHTML = iconSvg('folder', 14);
      nm.append(` ${baseName(dir)}`);
      b.appendChild(nm);
      b.addEventListener('click', () => {
        closeMenus();
        void openFolderAt(dir);
      });
      el.appendChild(b);
    }
  }

  // ---------- popovers ----------
  const closeMenus = () => {
    moreMenu.hidden = true;
    locMenu.hidden = true;
    moreBtn.classList.remove('is-active');
    footerFolder.classList.remove('is-active');
  };
  const syncSortButtons = () => {
    document.querySelectorAll<HTMLButtonElement>('.sb-sort-btn[data-sort]').forEach((b) => {
      const mode = b.dataset.sort as SortMode;
      const active = mode === sortMode;
      const [name, asc, desc] = SORT_LABELS[mode];
      b.classList.toggle('is-active', active);
      b.textContent = SORT_GLYPH[mode] + (active ? (sortOpts.reverse ? ' ↑' : ' ↓') : '');
      b.title = active ? `${name}: ${sortOpts.reverse ? desc : asc} (다시 누르면 반대로)` : name;
    });
    const g = $('btn-sort-group');
    g.classList.toggle('is-active', sortOpts.foldersFirst);
    g.title = sortOpts.foldersFirst ? '폴더별로 묶기: 켬' : '폴더별로 묶기: 끔';
  };
  const persistSort = () => {
    store.set(KEY.sort, sortMode);
    store.set(KEY.sortOpts, JSON.stringify(sortOpts));
  };

  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = moreMenu.hidden;
    closeMenus();
    moreMenu.hidden = !open;
    moreBtn.classList.toggle('is-active', open);
    if (open) {
      syncSortButtons();
      moreMenu.querySelectorAll<HTMLElement>('[data-needs-folder]').forEach((el) => (el.hidden = !root));
      void renderRecentInto($('sidebar-recent-folders'));
    }
  });
  footerFolder.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = locMenu.hidden;
    closeMenus();
    locMenu.hidden = !open;
    footerFolder.classList.toggle('is-active', open);
    if (open) {
      locMenu.querySelectorAll<HTMLElement>('[data-needs-folder]').forEach((el) => (el.hidden = !root));
      void renderRecentInto($('sidebar-location-recent'));
    }
  });
  $('btn-sb-more-close').addEventListener('click', closeMenus);
  document.addEventListener('mousedown', (e) => {
    const t = e.target as Node;
    if (!moreMenu.hidden && !moreMenu.contains(t) && !moreBtn.contains(t)) closeMenus();
    if (!locMenu.hidden && !locMenu.contains(t) && !footerFolder.contains(t)) closeMenus();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && (!moreMenu.hidden || !locMenu.hidden)) {
        e.stopPropagation();
        closeMenus();
      }
    },
    true
  );

  const actions: Record<string, () => unknown> = {
    newFile: newDrawing,
    openFolder: openFolderDialog,
    refresh,
    reveal: () => {
      const target = root ?? editorHooks.currentPath;
      if (target) api?.reveal(target);
    },
    closeFolder,
    filter: () => {
      applyVisibility(true);
      filter.focus();
    }
  };
  document.querySelectorAll<HTMLButtonElement>('[data-sb-action]').forEach((b) =>
    b.addEventListener('click', () => {
      closeMenus();
      void actions[b.dataset.sbAction!]?.();
    })
  );
  document.querySelectorAll<HTMLButtonElement>('.sb-sort-btn[data-sort]').forEach((b) =>
    b.addEventListener('click', () => {
      const mode = b.dataset.sort as SortMode;
      if (mode === sortMode) sortOpts.reverse = !sortOpts.reverse;
      else {
        sortMode = mode;
        sortOpts.reverse = false;
      }
      persistSort();
      syncSortButtons();
      render();
    })
  );
  $('btn-sort-group').addEventListener('click', () => {
    sortOpts.foldersFirst = !sortOpts.foldersFirst;
    persistSort();
    syncSortButtons();
    render();
  });

  // ---------- other wiring ----------
  $('btn-tree-new-file').addEventListener('click', () => void newDrawing());
  $('btn-view-list').addEventListener('click', () => {
    view = 'list';
    store.set(KEY.view, view);
    render();
  });
  $('btn-view-tree').addEventListener('click', () => {
    view = 'tree';
    store.set(KEY.view, view);
    render();
  });
  filter.addEventListener('input', render);
  filter.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      filter.value = '';
      render();
      filter.blur();
    }
    e.stopPropagation();
  });
  $('btn-sidebar').addEventListener('click', () => applyVisibility(!visible));
  $('btn-status-sidebar').addEventListener('click', () => applyVisibility(!visible));
  $('btn-open-folder').addEventListener('click', () => void openFolderDialog());
  for (const el of document.querySelectorAll<HTMLElement>('[data-icon]'))
    el.innerHTML = iconSvg(el.dataset.icon as IconName, 16);

  // a folder dropped on the window opens in the sidebar
  sidebar.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files ?? [])][0];
    if (!f || f.type || /\.[a-z0-9]+$/i.test(f.name)) return; // files are handled by the canvas drop
    e.preventDefault();
    e.stopPropagation();
    const p = api?.pathForFile(f);
    if (p) void openFolderAt(p);
  });

  editorHooks.command('toggle-sidebar', () => applyVisibility(!visible));
  editorHooks.onPathChange(() => render());
  api?.onFolderOpened((v) => setFolder(v));
  api?.onFolderChanged((v) => {
    if (sameish(v.rootPath, root)) {
      tree = v.tree;
      render();
    }
  });

  applyVisibility(visible);
  syncSortButtons();
  render();
}

/** Small in-page name prompt (window.prompt is not available in Electron). */
function promptName(title: string, initial: string): Promise<string | null> {
  const dlg = document.getElementById('prompt-dialog') as HTMLDialogElement;
  const input = document.getElementById('prompt-input') as HTMLInputElement;
  document.getElementById('prompt-title')!.textContent = title;
  input.value = initial;
  return new Promise((resolve) => {
    const done = (v: string | null) => {
      dlg.removeEventListener('close', onClose);
      resolve(v);
    };
    const onClose = () => done(dlg.returnValue === 'ok' && input.value.trim() ? input.value.trim() : null);
    dlg.addEventListener('close', onClose);
    dlg.returnValue = '';
    dlg.showModal();
    input.select();
  });
}
