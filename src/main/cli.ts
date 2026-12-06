/**
 * @fileoverview Headless rendering: `PatentDrawingTool --render <in.pbd> <out.png|out.svg> [--scale N] [--rotate 0|90|270]`.
 * Loads the drawing into a hidden editor window, exports it with the app's own exporter and
 * quits, without touching the user's open windows (its own user-data folder, no instance lock).
 * This replaces the CDP-based render script of the KR_PATENT_SKILL `patent-block-diagram` skill.
 */

import { app, BrowserWindow } from 'electron';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { RenderArgs } from './renderArgs';
import { rendererEntry } from './windows';

/** Before app ready: isolate the render process from a running editor. */
export function prepareRenderMode(): void {
  app.setPath('userData', join(tmpdir(), `patent-drawing-tool-render-${process.pid}`));
}

export async function runRender(args: RenderArgs): Promise<number> {
  const text = await fs.readFile(args.input, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 1600,
    height: 1200,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  try {
    const entry = rendererEntry();
    // ?headless=1: the page skips the folder sidebar (no IPC handlers are registered in this mode)
    if (entry.url) await win.loadURL(`${entry.url}${entry.url.includes('?') ? '&' : '?'}headless=1`);
    else await win.loadFile(entry.file!, { query: { headless: '1' } });
    const kind = /\.svg$/i.test(args.output) ? 'svg' : 'png';
    const result: string = await win.webContents.executeJavaScript(
      `window._app.renderJob(${JSON.stringify(text)}, ${JSON.stringify(kind)}, ${args.scale}, ${args.rotate ?? null})`
    );
    const body = kind === 'svg' ? result : Buffer.from(result.split(',')[1] ?? '', 'base64');
    await fs.writeFile(args.output, body);
    process.stdout.write(`rendered ${args.output} (${kind}, scale ${args.scale})\n`);
    return 0;
  } finally {
    win.destroy();
    await fs.rm(app.getPath('userData'), { recursive: true, force: true }).catch(() => undefined);
  }
}
