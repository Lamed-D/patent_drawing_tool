/**
 * @fileoverview Pure drawing geometry: border points, orthogonal arrow routing (bend ratio,
 * entry-side reselection, manual endpoints, via points), the cloud outline and tag leader
 * back-off. Ported unchanged in behaviour from the original patent-block-diagram-app.
 */

import { isAnchor, ROUND_SHAPES, type Arrow, type Box, type Point } from '../../shared/pbd';

/** Circles, ⊕ / ⊗ junctions and points: their outline is the ellipse inscribed in the box. */
export const isRound = (b: Box): boolean => !!b.shape && ROUND_SHAPES.includes(b.shape);

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const GRID = 5;
export const snap = (v: number): number => Math.round(v / GRID) * GRID;

export function center(b: Box): Point {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Where the line from the box centre towards `p` leaves the box outline (diamonds included). */
export function borderPoint(b: Box, p: Point): Point {
  const c = center(b);
  const dx = p.x - c.x,
    dy = p.y - c.y;
  if ((!dx && !dy) || isAnchor(b)) return c;
  if (b.shape === 'diamond') {
    const k = Math.abs(dx) / (b.w / 2) + Math.abs(dy) / (b.h / 2);
    return { x: c.x + dx / k, y: c.y + dy / k };
  }
  if (isRound(b)) {
    const k = Math.hypot(dx / (b.w / 2), dy / (b.h / 2));
    return { x: c.x + dx / k, y: c.y + dy / k };
  }
  const sx = dx !== 0 ? b.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy !== 0 ? b.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: c.x + dx * s, y: c.y + dy * s };
}

/** The point of the outline nearest to `p` (where a reference tag's leader line starts). */
export function nearestBorderPoint(b: Box, p: Point): Point {
  if (isAnchor(b)) return center(b);
  if (b.shape === 'diamond' || isRound(b)) return borderPoint(b, p);
  const x = clamp(p.x, b.x, b.x + b.w);
  const y = clamp(p.y, b.y, b.y + b.h);
  if (x !== p.x || y !== p.y) return { x, y };
  const dl = p.x - b.x,
    dr = b.x + b.w - p.x,
    dt = p.y - b.y,
    db = b.y + b.h - p.y;
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) return { x: b.x, y: p.y };
  if (m === dr) return { x: b.x + b.w, y: p.y };
  if (m === dt) return { x: p.x, y: b.y };
  return { x: p.x, y: b.y + b.h };
}

/**
 * The bend position of an orthogonal arrow as a 0–1 ratio between its two ends (0.5 when untouched).
 * A ratio rather than a coordinate, so the bend follows when boxes move or resize (like
 * PowerPoint's elbow connector handle). Values outside 0–1 make the line turn back.
 */
export function bendT(a: Pick<Arrow, 'bend'> | null | undefined, axis: 'x' | 'y'): number {
  return a && a.bend && a.bend.axis === axis && typeof a.bend.t === 'number' ? a.bend.t : 0.5;
}

export interface Route {
  pts: Point[];
  /** the axis the middle segment moves along ('x' = vertical segment moving left/right) */
  axis?: 'x' | 'y';
  /** coordinates at t=0 / t=1 */
  v1?: number;
  v2?: number;
  /** the current bend coordinate */
  v?: number;
}

/** Automatic orthogonal route between two boxes, with the data needed to drag the bend. */
export function orthoRoute(a: Pick<Arrow, 'bend'>, s: Box, t: Box): Route {
  const sc = center(s),
    tc = center(t);
  if (Math.abs(tc.x - sc.x) >= Math.abs(tc.y - sc.y)) {
    const x1 = tc.x >= sc.x ? s.x + s.w : s.x;
    const x2 = tc.x >= sc.x ? t.x : t.x + t.w;
    if (sc.y === tc.y)
      return {
        pts: [
          { x: x1, y: sc.y },
          { x: x2, y: tc.y }
        ]
      };
    const mx = x1 + (x2 - x1) * bendT(a, 'x');
    // A bend inside a box's horizontal span attaches to its top/bottom side instead of left/right;
    // otherwise the last segment is shorter than the arrow head and the head points sideways.
    const inS = mx >= s.x && mx <= s.x + s.w;
    const inT = mx >= t.x && mx <= t.x + t.w;
    const down = tc.y >= sc.y;
    const pts: Point[] = [inS ? { x: mx, y: down ? s.y + s.h : s.y } : { x: x1, y: sc.y }];
    if (!inS) pts.push({ x: mx, y: sc.y });
    if (!inT) pts.push({ x: mx, y: tc.y });
    pts.push(inT ? { x: mx, y: down ? t.y : t.y + t.h } : { x: x2, y: tc.y });
    return { pts, axis: 'x', v1: x1, v2: x2, v: mx };
  }
  const y1 = tc.y >= sc.y ? s.y + s.h : s.y;
  const y2 = tc.y >= sc.y ? t.y : t.y + t.h;
  if (sc.x === tc.x)
    return {
      pts: [
        { x: sc.x, y: y1 },
        { x: tc.x, y: y2 }
      ]
    };
  const my = y1 + (y2 - y1) * bendT(a, 'y');
  const inS = my >= s.y && my <= s.y + s.h;
  const inT = my >= t.y && my <= t.y + t.h;
  const right = tc.x >= sc.x;
  const pts: Point[] = [inS ? { x: right ? s.x + s.w : s.x, y: my } : { x: sc.x, y: y1 }];
  if (!inS) pts.push({ x: sc.x, y: my });
  if (!inT) pts.push({ x: tc.x, y: my });
  pts.push(inT ? { x: right ? t.x : t.x + t.w, y: my } : { x: tc.x, y: y2 });
  return { pts, axis: 'y', v1: y1, v2: y2, v: my };
}

/** Manually placed endpoints are stored relative to the box's top-left, so they follow the box. */
export function manualPoint(off: Arrow['fromOff'], b: Box): Point | null {
  return off ? { x: b.x + off.dx, y: b.y + off.dy } : null;
}

/** Orthogonal route between two pinned points (same bend ratio; no entry-side reselection). */
export function orthoRouteManual(p0: Point, p1: Point, a: Pick<Arrow, 'bend'>): Route {
  if (p0.x === p1.x || p0.y === p1.y) return { pts: [p0, p1] };
  if (Math.abs(p1.x - p0.x) >= Math.abs(p1.y - p0.y)) {
    const mx = p0.x + (p1.x - p0.x) * bendT(a, 'x');
    return {
      pts: [p0, { x: mx, y: p0.y }, { x: mx, y: p1.y }, p1],
      axis: 'x',
      v1: p0.x,
      v2: p1.x,
      v: mx
    };
  }
  const my = p0.y + (p1.y - p0.y) * bendT(a, 'y');
  return {
    pts: [p0, { x: p0.x, y: my }, { x: p1.x, y: my }, p1],
    axis: 'y',
    v1: p0.y,
    v2: p1.y,
    v: my
  };
}

/** Drops zero-length segments; left in, they make the arrow head (marker orient) spin. */
export function dedupePoints(pts: Point[]): Point[] {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i],
      q = out[out.length - 1];
    if (Math.abs(p.x - q.x) > 0.01 || Math.abs(p.y - q.y) > 0.01) out.push(p);
  }
  return out.length > 1 ? out : pts.slice(0, 2);
}

/** The full route of an arrow from box `s` to box `t`. */
export function arrowRoute(a: Arrow, s: Box, t: Box): Route {
  // a free end (anchor) is a point: the line ends exactly at its centre
  const fp = manualPoint(a.fromOff, s) ?? (isAnchor(s) ? center(s) : null);
  const tp = manualPoint(a.toOff, t) ?? (isAnchor(t) ? center(t) : null);
  // via: absolute waypoints, for routes automatic routing cannot produce (a return line in the margin)
  if (a.via && a.via.length) {
    const v = a.via.map((p) => ({ x: p.x, y: p.y }));
    const p0 = fp || borderPoint(s, v[0]);
    const p1 = tp || borderPoint(t, v[v.length - 1]);
    return { pts: dedupePoints([p0, ...v, p1]) };
  }
  if (a.style === 'curve') return curveRoute(a, s, t, fp, tp);
  let r: Route;
  if (!fp && !tp) {
    r = a.style === 'ortho' ? orthoRoute(a, s, t) : { pts: [borderPoint(s, center(t)), borderPoint(t, center(s))] };
  } else {
    // with one end pinned, the other is the border point facing it
    const p0 = fp || borderPoint(s, tp!);
    const p1 = tp || borderPoint(t, fp!);
    r = a.style === 'ortho' ? orthoRouteManual(p0, p1, a) : { pts: [p0, p1] };
  }
  r.pts = dedupePoints(r.pts);
  return r;
}

export const CURVE_DEFAULT = 0.25;
const CURVE_STEPS = 32;

export interface CurveGeom {
  p0: Point;
  p1: Point;
  /** quadratic control point */
  c: Point;
  /** unit normal the arc bows along (positive `curve` = this side) */
  n: Point;
  len: number;
}

/** The arc of a `curve` arrow: ends on the box outlines facing the bulge, bowed by `curve`. */
export function curveGeom(a: Pick<Arrow, 'curve'>, s: Box, t: Box, fp: Point | null, tp: Point | null): CurveGeom {
  const k = typeof a.curve === 'number' ? a.curve : CURVE_DEFAULT;
  const bow = (p: Point, q: Point) => {
    const dx = q.x - p.x,
      dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const n = { x: -dy / len, y: dx / len };
    return { len, n, c: { x: (p.x + q.x) / 2 + n.x * k * len, y: (p.y + q.y) / 2 + n.y * k * len } };
  };
  const first = bow(fp || center(s), tp || center(t));
  const p0 = fp || borderPoint(s, first.c);
  const p1 = tp || borderPoint(t, first.c);
  const g = bow(p0, p1);
  return { p0, p1, c: g.c, n: g.n, len: g.len };
}

/** The arc geometry of a curved arrow (null for other styles or when via points route it). */
export function arrowCurve(a: Arrow, s: Box, t: Box): CurveGeom | null {
  if (a.style !== 'curve' || (a.via && a.via.length)) return null;
  const fp = manualPoint(a.fromOff, s) ?? (isAnchor(s) ? center(s) : null);
  const tp = manualPoint(a.toOff, t) ?? (isAnchor(t) ? center(t) : null);
  return curveGeom(a, s, t, fp, tp);
}

/** A point of the quadratic arc at parameter u (0–1). */
export function curvePoint(g: CurveGeom, u: number): Point {
  const v = 1 - u;
  return {
    x: v * v * g.p0.x + 2 * v * u * g.c.x + u * u * g.p1.x,
    y: v * v * g.p0.y + 2 * v * u * g.c.y + u * u * g.p1.y
  };
}

/** The arc as a fine polyline, so labels, numerals and hit testing treat it like any route. */
function curveRoute(a: Arrow, s: Box, t: Box, fp: Point | null, tp: Point | null): Route {
  const g = curveGeom(a, s, t, fp, tp);
  const pts: Point[] = [];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const p = curvePoint(g, i / CURVE_STEPS);
    pts.push({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  }
  return { pts: dedupePoints(pts) };
}

/** The point of a polyline nearest to `p` (where a leader to a line ends). */
export function nearestPointOnPolyline(pts: Point[], p: Point): Point {
  let best = pts[0],
    bd = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i],
      b = pts[i + 1];
    const vx = b.x - a.x,
      vy = b.y - a.y;
    const l2 = vx * vx + vy * vy;
    const t = l2 ? clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / l2, 0, 1) : 0;
    const q = { x: a.x + vx * t, y: a.y + vy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}

/** The point halfway along a polyline. */
export function polylineMidpoint(pts: Point[]): Point {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
  let rest = lens.reduce((x, y) => x + y, 0) / 2;
  for (let i = 0; i < lens.length; i++) {
    if (rest <= lens[i] && lens[i] > 0) {
      const k = rest / lens[i];
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
    }
    rest -= lens[i];
  }
  return pts[pts.length - 1];
}

export interface BendGeom {
  p1: Point;
  p2: Point;
  axis: 'x' | 'y';
  span: number;
  v1: number;
  v0: number;
  mx: number;
  my: number;
}

/** The draggable middle segment of an orthogonal arrow, or null when it has none. */
export function bendGeom(a: Arrow, s: Box, t: Box): BendGeom | null {
  const r = arrowRoute(a, s, t);
  if (!r.axis || r.v1 === undefined || r.v2 === undefined || r.v === undefined) return null;
  const span = r.v2 - r.v1;
  if (!span) return null;
  const along = (p: Point, q: Point) =>
    r.axis === 'x'
      ? Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) > 0.01
      : Math.abs(q.y - p.y) < 0.01 && Math.abs(q.x - p.x) > 0.01;
  const i = r.pts.findIndex((p, k) => k + 1 < r.pts.length && along(p, r.pts[k + 1]));
  if (i < 0) return null;
  const p1 = r.pts[i],
    p2 = r.pts[i + 1];
  return { p1, p2, axis: r.axis, span, v1: r.v1, v0: r.v, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
}

// ---------- cloud outline ----------
// The real outer boundary (union) of overlapping circles; joining neighbours with half circles
// makes deep valleys and a flower shape instead. Computed on a unit square, then stretched.
const CLOUD_LOBES: [number, number, number][] = [
  [0.8, 0.5, 0.2],
  [0.65, 0.69, 0.17],
  [0.35, 0.69, 0.22],
  [0.2, 0.5, 0.18],
  [0.35, 0.31, 0.21],
  [0.65, 0.31, 0.17]
];

function outerIntersect(c1: [number, number, number], c2: [number, number, number]) {
  const dx = c2[0] - c1[0],
    dy = c2[1] - c1[1];
  const d = Math.hypot(dx, dy);
  if (!d || d > c1[2] + c2[2]) return { u: (c1[0] + c2[0]) / 2, v: (c1[1] + c2[1]) / 2 };
  const a = (c1[2] * c1[2] - c2[2] * c2[2] + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, c1[2] * c1[2] - a * a));
  const mx = c1[0] + (a * dx) / d,
    my = c1[1] + (a * dy) / d;
  const px = (-dy / d) * hh,
    py = (dx / d) * hh;
  const A = { u: mx + px, v: my + py },
    B = { u: mx - px, v: my - py };
  return Math.hypot(A.u - 0.5, A.v - 0.5) >= Math.hypot(B.u - 0.5, B.v - 0.5) ? A : B;
}

export function cloudPath(b: Box, ox: number, oy: number): string {
  const L = CLOUD_LOBES;
  const n = L.length;
  const J = L.map((_, i) => outerIntersect(L[i], L[(i + 1) % n]));
  const X = (p: { u: number }) => b.x + ox + p.u * b.w;
  const Y = (p: { v: number }) => b.y + oy + p.v * b.h;
  let d = `M ${X(J[n - 1])} ${Y(J[n - 1])}`;
  for (let i = 0; i < n; i++) {
    const c = L[i],
      from = J[(i - 1 + n) % n],
      to = J[i];
    const a1 = Math.atan2(from.v - c[1], from.u - c[0]);
    const a2 = Math.atan2(to.v - c[1], to.u - c[0]);
    let delta = a2 - a1;
    while (delta < 0) delta += Math.PI * 2;
    const large = delta > Math.PI ? 1 : 0;
    d += ` A ${c[2] * b.w} ${c[2] * b.h} 0 ${large} 1 ${X(to)} ${Y(to)}`;
  }
  return d + ' Z';
}

export function cylRy(b: Box): number {
  return Math.min(14, b.h / 4);
}

/**
 * How far a leader line heading in direction (ux, uy) must stop short of the label centre so it
 * does not run into the text (wide labels like "S150" need more than a fixed 14 px).
 */
export function labelBackoff(textW: number, fs: number, ux: number, uy: number): number {
  const halfW = textW / 2 + 5;
  const halfH = fs / 2 + 4;
  const sx = ux !== 0 ? halfW / Math.abs(ux) : Infinity;
  const sy = uy !== 0 ? halfH / Math.abs(uy) : Infinity;
  return Math.min(sx, sy);
}

/** Bounding rectangle of a set of boxes. */
export function boundsOf(boxes: Box[]): { x1: number; y1: number; x2: number; y2: number } | null {
  if (!boxes.length) return null;
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x1, y1, x2, y2 };
}
