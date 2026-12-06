/**
 * @fileoverview Main process entry: single instance, file association / command-line opening,
 * native menu, IPC, and the headless `--render` mode.
 */

import { app, BrowserWindow } from 'electron';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { prepareRenderMode, runRender } from './cli';
import { isDocPath } from './fsSafe';
import { registerIpc } from './ipc';
import { buildMenu } from './menu';
import { parseRenderArgs } from './renderArgs';
import { allDocs, createWindow, openDocPath } from './windows';

if (process.platform === 'win32') app.setAppUserModelId('io.github.lamed-d.patent-drawing-tool');

/** Drawing files named on the command line (`electron .`, flags and missing files are skipped). */
function docsFromArgv(argv: string[], cwd = process.cwd()): string[] {
  return argv
    .slice(1)
    .filter((a) => !a.startsWith('-') && a !== '.' && isDocPath(a))
    .map((a) => resolve(cwd, a))
    .filter((p) => existsSync(p));
}

const render = parseRenderArgs(process.argv);

if (render) {
  // ---------- headless render ----------
  prepareRenderMode();
  app.disableHardwareAcceleration();
  void app.whenReady().then(async () => {
    if ('error' in render) {
      process.stderr.write(render.error + '\n');
      app.exit(2);
      return;
    }
    try {
      app.exit(await runRender(render));
    } catch (e) {
      process.stderr.write(`render failed: ${(e as Error).message}\n`);
      app.exit(1);
    }
  });
} else if (!app.requestSingleInstanceLock()) {
  // a second launch hands its files to the running instance
  app.quit();
} else {
  let pending: string[] = docsFromArgv(process.argv);

  app.on('second-instance', (_e, argv, cwd) => {
    const files = docsFromArgv(argv, cwd);
    if (files.length) for (const p of files) void openDocPath(p);
    else {
      const w = BrowserWindow.getAllWindows()[0];
      if (w) {
        if (w.isMinimized()) w.restore();
        w.focus();
      } else createWindow();
    }
  });

  // macOS: Finder double-click / drop on the Dock icon
  app.on('open-file', (e, p) => {
    e.preventDefault();
    if (app.isReady()) void openDocPath(p);
    else pending.push(p);
  });

  void app.whenReady().then(async () => {
    registerIpc();
    buildMenu();
    const first = createWindow();
    for (const p of pending) await openDocPath(p, first);
    pending = [];
    app.on('activate', () => {
      if (!allDocs().length) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
