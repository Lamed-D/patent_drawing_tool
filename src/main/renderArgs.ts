/**
 * @fileoverview Command-line arguments of the headless render mode (no Electron imports, so it
 * is unit-testable).
 */

import { resolve } from 'path';

export interface RenderArgs {
  input: string;
  output: string;
  scale: number;
  /** --rotate: page rotation overriding the drawing's own (0 = none) */
  rotate?: 0 | 90 | 270;
}

const VALUE_FLAGS = ['--scale', '--rotate'];

/** Parses `--render in out [--scale N] [--rotate 0|90|270]` anywhere in argv; null when not in render mode. */
export function parseRenderArgs(argv: string[]): RenderArgs | { error: string } | null {
  const i = argv.indexOf('--render');
  if (i < 0) return null;
  const rest = argv.slice(i + 1).filter((a, k, all) => !VALUE_FLAGS.includes(a) && !VALUE_FLAGS.includes(all[k - 1]));
  const [input, output] = rest;
  if (!input || !output)
    return { error: 'usage: --render <in.pbd> <out.png|out.svg> [--scale 1-6] [--rotate 0|90|270]' };
  const si = argv.indexOf('--scale');
  const scale = si >= 0 ? Number(argv[si + 1]) : 3;
  if (!Number.isFinite(scale) || scale < 0.5 || scale > 6) return { error: '--scale must be between 0.5 and 6' };
  const out: RenderArgs = { input: resolve(input), output: resolve(output), scale };
  const ri = argv.indexOf('--rotate');
  if (ri >= 0) {
    const r = Number(argv[ri + 1]);
    if (r !== 0 && r !== 90 && r !== 270) return { error: '--rotate must be 0, 90 or 270' };
    out.rotate = r;
  }
  return out;
}
