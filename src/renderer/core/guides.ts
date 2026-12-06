/**
 * @fileoverview Smart guides while dragging (like PowerPoint's): edges / centres snap to other
 * boxes with a red dashed line, and equal spacing (between neighbours, or matching a gap that
 * already exists in the row) shows double-headed markers. Pure: the caller draws the result.
 */

import type { Box } from '../../shared/pbd';
import { snap } from './geometry';

export interface GuideLine {
  type: 'v' | 'h';
  at: number;
  a: number;
  b: number;
}

export interface GuideSpan {
  type: 'x' | 'y';
  from: number;
  to: number;
  at: number;
}

export interface Mover {
  b: Box;
  ox: number;
  oy: number;
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

type Key = 'x' | 'y' | 'w' | 'h';
type RKey = keyof Rect;

/** Field names for the main / cross axis. */
function ax(axis: 'x' | 'y') {
  return axis === 'x'
    ? {
        p: 'x' as Key,
        s: 'w' as Key,
        q: 'y' as Key,
        t: 'h' as Key,
        r1: 'x1' as RKey,
        r2: 'x2' as RKey,
        c1: 'y1' as RKey,
        c2: 'y2' as RKey
      }
    : {
        p: 'y' as Key,
        s: 'h' as Key,
        q: 'x' as Key,
        t: 'w' as Key,
        r1: 'y1' as RKey,
        r2: 'y2' as RKey,
        c1: 'x1' as RKey,
        c2: 'x2' as RKey
      };
}

export function movingRect(movers: Mover[], dx: number, dy: number): Rect {
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const o of movers) {
    x1 = Math.min(x1, o.ox + dx);
    y1 = Math.min(y1, o.oy + dy);
    x2 = Math.max(x2, o.ox + dx + o.b.w);
    y2 = Math.max(y2, o.oy + dy + o.b.h);
  }
  return { x1, y1, x2, y2 };
}

/** Nearest edge / centre alignment within `tol`. */
export function alignOn(R: Rect, statics: Box[], axis: 'x' | 'y', tol: number): { d: number; at: number } | null {
  const mv = axis === 'x' ? [R.x1, (R.x1 + R.x2) / 2, R.x2] : [R.y1, (R.y1 + R.y2) / 2, R.y2];
  let best: { d: number; at: number } | null = null;
  for (const s of statics) {
    const sv = axis === 'x' ? [s.x, s.x + s.w / 2, s.x + s.w] : [s.y, s.y + s.h / 2, s.y + s.h];
    for (const v of sv)
      for (const m of mv) {
        const d = v - m;
        if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: v };
      }
  }
  return best;
}

function alignSpan(R: Rect, statics: Box[], axis: 'x' | 'y', at: number) {
  let a = axis === 'x' ? R.y1 : R.x1;
  let b = axis === 'x' ? R.y2 : R.x2;
  for (const s of statics) {
    const vals = axis === 'x' ? [s.x, s.x + s.w / 2, s.x + s.w] : [s.y, s.y + s.h / 2, s.y + s.h];
    if (!vals.some((v) => Math.abs(v - at) < 0.01)) continue;
    a = Math.min(a, axis === 'x' ? s.y : s.x);
    b = Math.max(b, axis === 'x' ? s.y + s.h : s.x + s.w);
  }
  return { a: a - 14, b: b + 14 };
}

interface SpacingCand {
  d: number;
  lo?: Box;
  hi?: Box;
  ref?: { a: Box; b: Box; g: number };
}

/**
 * Equal spacing: ① equal gaps to both neighbours (centring between them) and ② a gap equal to
 * one that already exists in the row (lining up three or more).
 */
export function spacingOn(R: Rect, statics: Box[], axis: 'x' | 'y', tol: number): SpacingCand | null {
  const A = ax(axis);
  const row = statics.filter((s) => s[A.q] < R[A.c2] && s[A.q] + s[A.t] > R[A.c1]);
  if (!row.length) return null;
  const lo = row.filter((s) => s[A.p] + s[A.s] <= R[A.r1] + tol).sort((a, b) => b[A.p] + b[A.s] - (a[A.p] + a[A.s]))[0];
  const hi = row.filter((s) => s[A.p] >= R[A.r2] - tol).sort((a, b) => a[A.p] - b[A.p])[0];
  const cands: SpacingCand[] = [];
  if (lo && hi) {
    const gL = R[A.r1] - (lo[A.p] + lo[A.s]);
    const gR = hi[A.p] - R[A.r2];
    if (gL > 0 && gR > 0 && Math.abs(gR - gL) <= tol * 2) cands.push({ d: (gR - gL) / 2, lo, hi });
  }
  const sorted = row.slice().sort((a, b) => a[A.p] - b[A.p]);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const g = sorted[i + 1][A.p] - (sorted[i][A.p] + sorted[i][A.s]);
    if (g <= 1) continue;
    const ref = { a: sorted[i], b: sorted[i + 1], g };
    if (lo) {
      const d = lo[A.p] + lo[A.s] + g - R[A.r1];
      if (Math.abs(d) <= tol) cands.push({ d, lo, ref });
    }
    if (hi) {
      const d = hi[A.p] - g - R[A.r2];
      if (Math.abs(d) <= tol) cands.push({ d, hi, ref });
    }
  }
  if (!cands.length) return null;
  return cands.reduce((m, c) => (Math.abs(c.d) < Math.abs(m.d) ? c : m));
}

function spacingMarks(R2: Rect, cand: SpacingCand, axis: 'x' | 'y'): GuideSpan[] {
  const A = ax(axis);
  const at = (R2[A.c1] + R2[A.c2]) / 2;
  const out: GuideSpan[] = [];
  if (cand.lo) out.push({ type: axis, from: cand.lo[A.p] + cand.lo[A.s], to: R2[A.r1], at });
  if (cand.hi) out.push({ type: axis, from: R2[A.r2], to: cand.hi[A.p], at });
  if (cand.ref) {
    const r = cand.ref;
    const lo2 = Math.max(r.a[A.q], r.b[A.q]);
    const hi2 = Math.min(r.a[A.q] + r.a[A.t], r.b[A.q] + r.b[A.t]);
    out.push({ type: axis, from: r.a[A.p] + r.a[A.s], to: r.b[A.p], at: (lo2 + hi2) / 2 });
  }
  return out;
}

export interface SmartResult {
  dx: number;
  dy: number;
  lines: GuideLine[];
  spans: GuideSpan[];
}

/**
 * Turns a raw drag delta into the final one: snapped exactly onto a guide when there is one,
 * otherwise onto the 5 px grid (computed from the first mover so the group keeps its spacing).
 */
export function smartAdjust(
  movers: Mover[],
  dx: number,
  dy: number,
  statics: Box[],
  opts: { enabled: boolean; tol: number }
): SmartResult {
  const lines: GuideLine[] = [];
  const spans: GuideSpan[] = [];
  if (!movers.length) return { dx, dy, lines, spans };
  const gridDx = snap(movers[0].ox + dx) - movers[0].ox;
  const gridDy = snap(movers[0].oy + dy) - movers[0].oy;
  if (!opts.enabled || !statics.length) return { dx: gridDx, dy: gridDy, lines, spans };

  const R = movingRect(movers, dx, dy);
  const pick = (axis: 'x' | 'y') => {
    const a = alignOn(R, statics, axis, opts.tol);
    const sp = spacingOn(R, statics, axis, opts.tol);
    if (a && sp) return Math.abs(sp.d) < Math.abs(a.d) - 0.01 ? { sp } : { a };
    return a ? { a } : sp ? { sp } : null;
  };
  const px = pick('x'),
    py = pick('y');
  const fdx = px ? dx + (px.a ? px.a.d : px.sp!.d) : gridDx;
  const fdy = py ? dy + (py.a ? py.a.d : py.sp!.d) : gridDy;

  const R2 = movingRect(movers, fdx, fdy);
  if (px?.a) {
    const s = alignSpan(R2, statics, 'x', px.a.at);
    lines.push({ type: 'v', at: px.a.at, a: s.a, b: s.b });
  }
  if (py?.a) {
    const s = alignSpan(R2, statics, 'y', py.a.at);
    lines.push({ type: 'h', at: py.a.at, a: s.a, b: s.b });
  }
  if (px?.sp) spans.push(...spacingMarks(R2, px.sp, 'x'));
  if (py?.sp) spans.push(...spacingMarks(R2, py.sp, 'y'));
  return { dx: fdx, dy: fdy, lines, spans };
}
