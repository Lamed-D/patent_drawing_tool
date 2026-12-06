import type { Arrow, Box } from '../src/shared/pbd';
import {
  arrowRoute,
  bendGeom,
  bendT,
  borderPoint,
  boundsOf,
  cloudPath,
  dedupePoints,
  labelBackoff,
  nearestBorderPoint,
  nearestPointOnPolyline,
  polylineMidpoint,
  orthoRoute,
  snap
} from '../src/renderer/core/geometry';

const box = (id: number, x: number, y: number, w = 100, h = 50, extra: Partial<Box> = {}): Box => ({
  id,
  x,
  y,
  w,
  h,
  text: '',
  ...extra
});
const arrow = (extra: Partial<Arrow> = {}): Arrow => ({ id: 9, from: 1, to: 2, style: 'ortho', ...extra });

describe('borderPoint / nearestBorderPoint', () => {
  const b = box(1, 0, 0, 100, 50);
  it('hits the side facing the point', () => {
    expect(borderPoint(b, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(borderPoint(b, { x: 50, y: -300 })).toEqual({ x: 50, y: 0 });
    expect(borderPoint(b, { x: 50, y: 25 })).toEqual({ x: 50, y: 25 });
  });
  it('follows the diamond outline', () => {
    const d = box(1, 0, 0, 100, 100, { shape: 'diamond' });
    const p = borderPoint(d, { x: 200, y: 200 });
    expect(p.x).toBeCloseTo(75);
    expect(p.y).toBeCloseTo(75);
  });
  it('follows the ellipse of circles, junctions and points', () => {
    for (const shape of ['circle', 'sum', 'mul', 'dot'] as const) {
      const c = box(1, 0, 0, 100, 100, { shape });
      const p = borderPoint(c, { x: 200, y: 200 });
      expect(p.x).toBeCloseTo(50 + 50 / Math.SQRT2);
      expect(p.y).toBeCloseTo(50 + 50 / Math.SQRT2);
      expect(nearestBorderPoint(c, { x: 50, y: -80 })).toEqual({ x: 50, y: 0 });
    }
  });
  it('clamps outside points and snaps inside points to the nearest side', () => {
    expect(nearestBorderPoint(b, { x: 150, y: -20 })).toEqual({ x: 100, y: 0 });
    expect(nearestBorderPoint(b, { x: 95, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(nearestBorderPoint(b, { x: 50, y: 3 })).toEqual({ x: 50, y: 0 });
  });
});

describe('orthoRoute', () => {
  it('is a straight line when centres line up', () => {
    const r = orthoRoute(arrow(), box(1, 0, 0), box(2, 300, 0));
    expect(r.pts).toEqual([
      { x: 100, y: 25 },
      { x: 300, y: 25 }
    ]);
    expect(r.axis).toBeUndefined();
  });

  it('bends half way by default (horizontal first)', () => {
    const r = orthoRoute(arrow(), box(1, 0, 0), box(2, 300, 100));
    expect(r.axis).toBe('x');
    expect(r.pts).toEqual([
      { x: 100, y: 25 },
      { x: 200, y: 25 },
      { x: 200, y: 125 },
      { x: 300, y: 125 }
    ]);
  });

  it('moves the bend by ratio and reselects the entry side', () => {
    const s = box(1, 0, 0),
      t = box(2, 300, 200);
    expect(orthoRoute(arrow({ bend: { axis: 'x', t: 0.25 } }), s, t).v).toBe(150);
    // a bend past the target lands on its top side: arrow points down into it
    const r = orthoRoute(arrow({ bend: { axis: 'x', t: 1.5 } }), s, t);
    expect(r.pts[r.pts.length - 1]).toEqual({ x: 400, y: 200 });
    // a bend for the other axis is ignored
    expect(bendT({ bend: { axis: 'y', t: 0.1 } }, 'x')).toBe(0.5);
  });

  it('goes vertical first when boxes are stacked', () => {
    const r = orthoRoute(arrow(), box(1, 0, 0), box(2, 50, 300));
    expect(r.axis).toBe('y');
    expect(r.pts[0]).toEqual({ x: 50, y: 50 });
    expect(r.pts[r.pts.length - 1]).toEqual({ x: 100, y: 300 });
  });
});

describe('arrowRoute', () => {
  const s = box(1, 0, 0),
    t = box(2, 300, 100);
  it('straight arrows join the border points facing each other', () => {
    const r = arrowRoute(arrow({ style: 'straight' }), s, t);
    expect(r.pts).toHaveLength(2);
  });
  it('honours manual endpoints relative to the box', () => {
    const r = arrowRoute(arrow({ fromOff: { dx: 100, dy: 10 }, toOff: { dx: 0, dy: 40 } }), s, t);
    expect(r.pts[0]).toEqual({ x: 100, y: 10 });
    expect(r.pts[r.pts.length - 1]).toEqual({ x: 300, y: 140 });
  });
  it('passes through via points', () => {
    const r = arrowRoute(
      arrow({
        via: [
          { x: 50, y: 400 },
          { x: 350, y: 400 }
        ]
      }),
      s,
      t
    );
    expect(r.pts.slice(1, 3)).toEqual([
      { x: 50, y: 400 },
      { x: 350, y: 400 }
    ]);
    expect(r.axis).toBeUndefined();
  });
  it('bendGeom finds the draggable middle segment', () => {
    const g = bendGeom(arrow(), s, t)!;
    expect(g.axis).toBe('x');
    expect(g.mx).toBe(200);
    expect(g.span).toBe(200);
    expect(bendGeom(arrow(), box(1, 0, 0), box(2, 300, 0))).toBeNull();
  });
});

describe('helpers', () => {
  it('dedupePoints removes zero-length segments', () => {
    expect(
      dedupePoints([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 5, y: 0 }
      ])
    ).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 }
    ]);
  });
  it('snap to the 5px grid', () => {
    expect(snap(12)).toBe(10);
    expect(snap(13)).toBe(15);
  });
  it('labelBackoff grows with the label width', () => {
    expect(labelBackoff(60, 15, 1, 0)).toBeGreaterThan(labelBackoff(20, 15, 1, 0));
    expect(labelBackoff(20, 15, 0, 1)).toBeCloseTo(15 / 2 + 4);
  });
  it('cloudPath is a closed arc path inside the box', () => {
    const d = cloudPath(box(1, 10, 20, 200, 100), 0, 0);
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
    expect(d.match(/ A /g)).toHaveLength(6);
  });
  it('boundsOf', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([box(1, 0, 0), box(2, 200, 100)])).toEqual({ x1: 0, y1: 0, x2: 300, y2: 150 });
  });
});

describe('free ends and lines (0.1.2)', () => {
  const anchor: Box = { id: 9, x: 98, y: 98, w: 4, h: 4, text: '', shape: 'anchor', noFrame: true };
  const target: Box = { id: 2, x: 300, y: 70, w: 100, h: 60, text: '' };

  it('ends a line exactly at a free point', () => {
    expect(borderPoint(anchor, { x: 500, y: 100 })).toEqual({ x: 100, y: 100 });
    expect(nearestBorderPoint(anchor, { x: 0, y: 0 })).toEqual({ x: 100, y: 100 });
    const r = arrowRoute({ id: 3, from: 9, to: 2, style: 'ortho' }, anchor, target);
    expect(r.pts[0]).toEqual({ x: 100, y: 100 });
    expect(r.pts[r.pts.length - 1]).toEqual({ x: 300, y: 100 });
  });

  it('finds the nearest point and the midpoint of a polyline', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 }
    ];
    expect(nearestPointOnPolyline(pts, { x: 50, y: -20 })).toEqual({ x: 50, y: 0 });
    expect(nearestPointOnPolyline(pts, { x: 130, y: 70 })).toEqual({ x: 100, y: 70 });
    expect(polylineMidpoint(pts)).toEqual({ x: 100, y: 0 });
  });
});
