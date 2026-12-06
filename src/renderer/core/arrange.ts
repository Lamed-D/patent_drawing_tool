/**
 * @fileoverview Align and distribute selected boxes (new in this app). Positions are kept on the
 * 5 px grid where the input already is; distribution makes the gaps between boxes equal.
 */

import type { Box } from '../../shared/pbd';
import { boundsOf } from './geometry';

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Aligns boxes to the selection's bounding box. Returns false when there is nothing to do. */
export function alignBoxes(boxes: Box[], mode: AlignMode): boolean {
  if (boxes.length < 2) return false;
  const r = boundsOf(boxes)!;
  for (const b of boxes) {
    if (mode === 'left') b.x = r.x1;
    else if (mode === 'right') b.x = r.x2 - b.w;
    else if (mode === 'center') b.x = Math.round((r.x1 + r.x2) / 2 - b.w / 2);
    else if (mode === 'top') b.y = r.y1;
    else if (mode === 'bottom') b.y = r.y2 - b.h;
    else b.y = Math.round((r.y1 + r.y2) / 2 - b.h / 2);
  }
  return true;
}

/**
 * Spreads boxes so the gaps between neighbours are equal, keeping the first and last box in
 * place (ordered by position on the axis). Needs at least three boxes.
 */
export function distributeBoxes(boxes: Box[], axis: 'x' | 'y'): boolean {
  if (boxes.length < 3) return false;
  const size = axis === 'x' ? 'w' : 'h';
  const sorted = boxes.slice().sort((a, b) => a[axis] - b[axis]);
  const first = sorted[0],
    last = sorted[sorted.length - 1];
  const total = sorted.reduce((s, b) => s + b[size], 0);
  const span = last[axis] + last[size] - first[axis];
  const gap = (span - total) / (sorted.length - 1);
  let pos = first[axis] + first[size] + gap;
  for (const b of sorted.slice(1, -1)) {
    b[axis] = Math.round(pos);
    pos += b[size] + gap;
  }
  return true;
}
