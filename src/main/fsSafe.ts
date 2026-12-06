/**
 * @fileoverview Atomic file writes: write a temp file next to the target, then rename it over the
 * target, so a crash or a full disk never leaves a half-written drawing behind.
 */

import { promises as fs } from 'fs';
import { basename, dirname, join } from 'path';

export async function writeFileAtomic(target: string, data: string | Buffer): Promise<void> {
  const tmp = join(dirname(target), `.${basename(target)}.${process.pid}.${Date.now()}.tmp`);
  try {
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, target);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** Drawing file extensions the app opens. */
export const DOC_EXTS = ['pbd', 'json'];

export function isDocPath(p: string): boolean {
  const m = /\.([^.\\/]+)$/.exec(p);
  return !!m && DOC_EXTS.includes(m[1].toLowerCase());
}
