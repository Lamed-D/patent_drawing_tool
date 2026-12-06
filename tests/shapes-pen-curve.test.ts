/**
 * 0.1.2 shape library, pen strokes and curved arrows: pure rendering checks plus the editor
 * tools in jsdom.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ELECTRIC_SHAPES, parsePbd, SHAPES, type Box, type PbdState, type Shape } from '../src/shared/pbd';
import { arrowCurve, arrowRoute, curvePoint } from '../src/renderer/core/geometry';
import { exportCtx, renderBox, type RenderCtx } from '../src/renderer/render/scene';
import { freePath, outline } from '../src/renderer/render/shapes';
import { estimateWidth } from '../src/renderer/render/text';

const ctx: RenderCtx = exportCtx({ imageHref: () => '', textWidth: estimateWidth, math: () => null });
const box = (extra: Partial<Box> = {}): Box => ({ id: 1, x: 0, y: 0, w: 100, h: 60, text: '', ...extra });

const LIBRARY: Shape[] = [
  'parallelogram',
  'trapezoid',
  'hexagon',
  'pentagon',
  'octagon',
  'star',
  'blockarrow',
  'document',
  'terminal',
  'predefined',
  'delay',
  'cube',
  'note'
];

describe('shape library', () => {
  it('knows every new shape in the file format', () => {
    for (const s of [...LIBRARY, ...ELECTRIC_SHAPES, 'free' as Shape]) expect(SHAPES).toContain(s);
  });

  it('draws each outline inside its frame with a shadow copy', () => {
    for (const shape of LIBRARY) {
      const o = outline(shape, 0, 0, 100, 60)!;
      expect(o).not.toBeNull();
      const nums = (o.points ?? o.d!).match(/-?\d+(\.\d+)?/g)!.map(Number);
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...nums)).toBeLessThanOrEqual(100);
      const svg = renderBox(box({ shape, text: 'X' }), ctx);
      expect(svg).toContain('fill="black"'); // the hard shadow
      expect(svg).toContain('>X<');
    }
  });

  it('draws electrical symbols as line art without text or shadow', () => {
    for (const shape of ELECTRIC_SHAPES) {
      const svg = renderBox(box({ shape, text: 'ignored' }), ctx);
      expect(svg).toContain('stroke="black"');
      expect(svg).not.toContain('ignored');
      expect(svg).not.toContain('fill="black" stroke="none"');
    }
  });

  it('turns electrical symbols with the box rotation', () => {
    expect(renderBox(box({ shape: 'resistor', rot: 90 }), ctx)).toContain('rotate(90 50 30)');
  });
});

describe('pen strokes', () => {
  it('scales a stroke with its frame and smooths it', () => {
    const b = box({
      shape: 'free',
      noFrame: true,
      pts: [
        [0, 0],
        [0.5, 1],
        [1, 0]
      ]
    });
    const d = freePath(b);
    expect(d.startsWith('M 0 0 C')).toBe(true);
    expect(d.endsWith('100 0')).toBe(true);
    expect(freePath({ ...b, w: 200 }).endsWith('200 0')).toBe(true);
    expect(freePath({ ...b, closed: true }).endsWith('Z')).toBe(true);
    // drawn even though it is frameless (noFrame keeps it invisible in the original app)
    expect(renderBox(b, ctx)).toContain('<path d="M 0 0 C');
  });

  it('drops malformed pen points on load', () => {
    const { state, warnings } = parsePbd(
      JSON.stringify({ boxes: [{ id: 1, x: 0, y: 0, w: 9, h: 9, text: '', shape: 'free', pts: [[0, 'a']] }] })
    );
    expect(state.boxes[0].pts).toBeUndefined();
    expect(warnings).toHaveLength(1);
  });
});

describe('curved arrows', () => {
  const s = box({ id: 1, x: 0, y: 0, w: 100, h: 60 });
  const t = box({ id: 2, x: 400, y: 0, w: 100, h: 60 });

  it('bows out by curve × length and ends on the box outlines', () => {
    const a = { id: 3, from: 1, to: 2, style: 'curve' as const, curve: 0.25 };
    const g = arrowCurve(a, s, t)!;
    const mid = curvePoint(g, 0.5);
    expect(mid.y - (g.p0.y + g.p1.y) / 2).toBeCloseTo(g.len * 0.125, 5); // middle of the arc: k·len/2 off the chord
    const pts = arrowRoute(a, s, t).pts;
    expect(pts.length).toBeGreaterThan(10);
    expect(pts[0].x).toBeGreaterThanOrEqual(50);
    expect(pts[pts.length - 1].x).toBeLessThanOrEqual(450);
  });

  it('is straight with curve 0 and has no arc for other styles', () => {
    const a = { id: 3, from: 1, to: 2, style: 'curve' as const, curve: 0 };
    expect(arrowRoute(a, s, t).pts.every((p) => Math.abs(p.y - 30) < 0.01)).toBe(true);
    expect(arrowCurve({ id: 3, from: 1, to: 2 }, s, t)).toBeNull();
  });
});

// ---------- editor tools ----------
interface AppHook {
  state: PbdState;
  reset(): void;
  select(...items: [string, number][]): void;
  undo(): void;
}
let app: AppHook;
const $ = (id: string) => document.getElementById(id) as HTMLButtonElement;
const svgEl = () => document.getElementById('canvas')!;
const mouse = (type: string, x: number, y: number, target: EventTarget = window) =>
  target.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true }));

beforeAll(async () => {
  const html = readFileSync(join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, '');
  const { start } = await import('../src/renderer/editor');
  start();
  app = (window as unknown as { _app: AppHook })._app;
});
beforeEach(() => app.reset());

describe('editor: more shapes, pen and curves', () => {
  it('adds shapes from the 도형 더보기 menu', () => {
    const sel = document.getElementById('sel-shape') as HTMLSelectElement;
    for (const v of ['terminal', 'resistor', 'cube']) {
      sel.value = v;
      sel.dispatchEvent(new Event('change'));
    }
    expect(app.state.boxes.map((b) => b.shape)).toEqual(['terminal', 'resistor', 'cube']);
    expect(app.state.boxes[0].text).toBe('시작');
    expect(sel.value).toBe('');
  });

  it('draws a pen stroke as a free box in one undo step; a loop closes', () => {
    $('btn-pen').click();
    mouse('mousedown', 100, 100, svgEl());
    for (let i = 1; i <= 20; i++) mouse('mousemove', 100 + i * 10, 100 + Math.sin(i / 3) * 30);
    mouse('mouseup', 300, 100);
    const b = app.state.boxes[0];
    expect(b).toMatchObject({ shape: 'free', noFrame: true, text: '' });
    expect(b.pts!.length).toBeGreaterThanOrEqual(3);
    expect(b.pts!.every(([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1)).toBe(true);
    expect(b.closed).toBeUndefined();
    // a loop back to the start
    mouse('mousedown', 500, 500, svgEl());
    for (const [x, y] of [
      [560, 500],
      [600, 540],
      [560, 580],
      [500, 580],
      [480, 540],
      [503, 503]
    ])
      mouse('mousemove', x, y);
    mouse('mouseup', 503, 503);
    expect(app.state.boxes[1].closed).toBe(true);
    app.undo();
    expect(app.state.boxes).toHaveLength(1);
  });

  it('cycles line style straight → ortho → curve → straight and shows it on the button', () => {
    app.state = {
      boxes: [box({ id: 1 }), box({ id: 2, x: 400 })],
      arrows: [{ id: 3, from: 1, to: 2 }],
      tags: [],
      nextId: 4
    };
    app.select(['arrow', 3]);
    expect($('btn-style').textContent).toBe('선: 직선');
    $('btn-style').click();
    $('btn-style').click();
    expect(app.state.arrows[0].style).toBe('curve');
    expect($('btn-style').textContent).toBe('선: 곡선');
    expect(svgEl().querySelector('[data-type="curvegrip"]')).not.toBeNull();
    $('btn-style').click();
    expect(app.state.arrows[0].style).toBe('straight');
  });
});
