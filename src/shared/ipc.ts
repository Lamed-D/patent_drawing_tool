/**
 * @fileoverview The contract between the renderer and the main process: channel names, the
 * commands the native menu sends to the page, and the API the preload exposes as `window.api`.
 */

import type { FolderView } from './folder';

export const IPC = {
  save: 'doc:save',
  open: 'doc:open',
  openPath: 'doc:open-path',
  openHere: 'doc:open-here',
  newInFolder: 'doc:new-in-folder',
  confirmDiscard: 'doc:confirm-discard',
  docState: 'doc:state',
  closeWindow: 'win:close',
  newWindow: 'win:new',
  exportImage: 'export:image',
  loadImage: 'image:load',
  clipboardImage: 'image:clipboard',
  appInfo: 'app:info',
  reveal: 'shell:reveal',
  // main → renderer
  openFile: 'doc:opened',
  menu: 'menu:command'
} as const;

export const IPC_FOLDER = {
  open: 'folder:open',
  openPath: 'folder:open-path',
  refresh: 'folder:refresh',
  recent: 'folder:recent',
  close: 'folder:close',
  // main → renderer
  opened: 'folder:opened',
  changed: 'folder:changed'
} as const;

/** Commands the native menu (and its accelerators) send to the page. */
export type MenuCommand =
  | 'save'
  | 'save-as'
  | 'save-and-close'
  | 'export-png-3'
  | 'export-png-2'
  | 'export-svg'
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'paste-image'
  | 'select-all'
  | 'delete'
  | 'insert-image'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'align-top'
  | 'align-middle'
  | 'align-bottom'
  | 'distribute-h'
  | 'distribute-v'
  | 'rotate'
  | 'page-rotate'
  | 'bring-front'
  | 'send-back'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'zoom-fit'
  | 'toggle-grid'
  | 'toggle-guides'
  | 'toggle-sidebar'
  | 'shortcuts';

export interface OpenedFile {
  path: string | null;
  name: string;
  text: string;
}

export interface SaveResult {
  path: string;
  name: string;
}

export type ExportKind = 'png' | 'svg';

export interface DocState {
  dirty: boolean;
  empty: boolean;
}

export interface AppInfo {
  version: string;
  platform: NodeJS.Platform;
}

export type DiscardChoice = 'save' | 'discard' | 'cancel';

export interface Api {
  save(data: string, saveAs: boolean): Promise<SaveResult | null>;
  /** File > Open dialog (opens in this window when it is empty, else in a new one). */
  open(): Promise<void>;
  /** Opens a dropped / recent file the same way. */
  openPath(path: string): Promise<void>;
  /** Sidebar click: replaces this window's drawing (the page has already handled unsaved changes). */
  openHere(path: string): Promise<OpenedFile | null>;
  /** Creates an empty drawing in the opened folder and returns it; null when cancelled / failed. */
  newInFolder(dir: string, name: string): Promise<OpenedFile | { error: string } | null>;
  confirmDiscard(name: string): Promise<DiscardChoice>;
  setDocState(state: DocState): void;
  closeWindow(): void;
  newWindow(): void;
  exportImage(kind: ExportKind, data: string): Promise<boolean>;
  loadImage(): Promise<string | null>;
  clipboardImage(): Promise<string | null>;
  appInfo(): Promise<AppInfo>;
  reveal(path: string): void;
  pathForFile(file: File): string;
  onOpenFile(cb: (file: OpenedFile) => void): void;
  onMenu(cb: (cmd: MenuCommand) => void): void;
  // folder sidebar
  openFolder(): Promise<FolderView | null>;
  openFolderPath(path: string): Promise<FolderView | null>;
  refreshFolder(): Promise<FolderView | null>;
  closeFolder(): void;
  recentFolders(): Promise<string[]>;
  onFolderOpened(cb: (view: FolderView) => void): void;
  onFolderChanged(cb: (view: FolderView) => void): void;
}
