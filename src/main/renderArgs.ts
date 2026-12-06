/**
 * @fileoverview Command-line arguments of the headless render mode (no Electron imports, so it
 * is unit-testable).
 */

import { resolve } from 'path';

export interface RenderArgs {
  input: string;
  output: string;
  scale: number;
}

/** Parses `--render in out [--scale N]` anywhere in argv; null when not in render mode. */
export function parseRenderArgs(argv: string[]): RenderArgs | { error: string } | null {
  const i = argv.indexOf('--render');
  if (i < 0) return null;
  const rest = argv.slice(i + 1).filter((a, k, all) => a !== '--scale' && all[k - 1] !== '--scale');
  const [input, output] = rest;
  if (!input || !output) return { error: 'usage: --render <in.pbd> <out.png|out.svg> [--scale 1-6]' };
  const si = argv.indexOf('--scale');
  const scale = si >= 0 ? Number(argv[si + 1]) : 3;
  if (!Number.isFinite(scale) || scale < 0.5 || scale > 6) return { error: '--scale must be between 0.5 and 6' };
  return { input: resolve(input), output: resolve(output), scale };
}
