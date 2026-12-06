import { readFileSync } from 'fs';
import { join } from 'path';
import { parsePbd, type Box, type PbdState } from '../src/shared/pbd';
import {
  arrowLabelPos,
  arrowWidth,
  contentExtent,
  exportCtx,
  labelSVG,
  labelTex,
  labelWidth,
  plotSVG,
  renderBox,
  renderScene,
  renderTag,
  type RenderCtx
} from '../src/renderer/render/scene';
import { estimateWidth } from '../src/renderer/render/text';

const ctx: RenderCtx = exportCtx({ imageHref: (id) => `blob:${id}`, textWidth: estimateWidth, math: () => null });
const box = (extra: Partial<Box> = {}): Box => ({ id: 1, x: 100, y: 100, w: 160, h: 60, text: '블록', ...extra });
const parse = (svg: string) =>
  new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`, 'image/svg+xml');

describe('renderBox', () => {
  it('draws a hard black offset shadow under solid boxes', () => {
    const doc = parse(renderBox(box(), ctx));
    const rects = [...doc.querySelectorAll('rect')];
    expect(rects[0].getAttribute('fill')).toBe('black');
    expect(rects[0].getAttribute('x')).toBe('105');
    expect(rects[1].getAttribute('fill')).toBe('white');
    expect(rects[1].getAttribute('stroke')).toBe('black');
  });

  it('grows the shadow with the font size', () => {
    const doc = parse(renderBox(box({ fs: 60 }), ctx));
    expect(doc.querySelector('rect')!.getAttribute('x')).toBe('110');
  });

  it('has no shadow for dashed, noShadow, cloud and frameless boxes', () => {
    for (const extra of [{ dash: true }, { noShadow: true }, { shape: 'cloud' as const }, { noFrame: true }]) {
      const svg = renderBox(box(extra), ctx);
      expect(svg).not.toContain('fill="black"');
    }
  });

  it('uses the hatch / dot patterns as fill', () => {
    expect(renderBox(box({ hatch: true }), ctx)).toContain('fill="url(#hatch)"');
    expect(renderBox(box({ hatch: 'dot' }), ctx)).toContain('fill="url(#dots)"');
  });

  it('splits text into lines and escapes markup', () => {
    const doc = parse(renderBox(box({ text: '<a>\n둘째 줄' }), ctx));
    const texts = [...doc.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts).toEqual(['<a>', '둘째 줄']);
  });

  it('draws each shape', () => {
    expect(renderBox(box({ shape: 'diamond' }), ctx)).toContain('<polygon');
    expect(renderBox(box({ shape: 'cylinder' }), ctx)).toContain(' A ');
    expect(renderBox(box({ shape: 'person', text: '' }), ctx)).toContain('<circle');
    expect(renderBox(box({ shape: 'image', imgId: 'i5' }), ctx)).toContain('href="blob:i5"');
  });

  it('shows a resize handle only for a single selection', () => {
    const sel: RenderCtx = { ...ctx, isSelected: () => true, selCount: 1 };
    expect(renderBox(box(), sel)).toContain('data-type="resize"');
    expect(renderBox(box(), { ...sel, selCount: 2 })).not.toContain('data-type="resize"');
  });
});

describe('new shapes', () => {
  it('draws circles with a shadow, junctions and points without', () => {
    const c = renderBox(box({ shape: 'circle', text: 'A' }), ctx);
    expect(c.match(/<ellipse/g)).toHaveLength(2);
    expect(c).toContain('fill="black"');
    for (const shape of ['sum', 'mul'] as const) {
      const s = renderBox(box({ shape, w: 40, h: 40, text: 'x' }), ctx);
      expect(s.match(/<ellipse/g)).toHaveLength(1);
      expect(s).not.toContain('fill="black"');
      expect(s).not.toContain('<text'); // the symbol is drawn, not the text
    }
    const dot = renderBox(box({ shape: 'dot', w: 10, h: 10 }), ctx);
    expect(dot).toMatch(/<ellipse[^>]*fill="black"/);
  });

  it('draws ⊕ as a cross and ⊗ as a saltire', () => {
    const plus = renderBox(box({ shape: 'sum', x: 0, y: 0, w: 40, h: 40 }), ctx);
    expect(plus).toContain('M 10 20 L 30 20 M 20 10 L 20 30');
    const times = renderBox(box({ shape: 'mul', x: 0, y: 0, w: 40, h: 40 }), ctx);
    expect(times).toMatch(/M 12\.4\d* 12\.4\d* L 27\.6\d* 27\.6\d*/);
  });

  it('draws a triangle without a shadow', () => {
    const t = renderBox(box({ shape: 'triangle', x: 0, y: 0, w: 100, h: 80, text: 'A' }), ctx);
    expect(t).toContain('points="50,0 100,80 0,80"');
    expect(t).not.toContain('fill="black"');
  });
});

describe('plot', () => {
  const plot = (extra: Partial<Box> = {}) =>
    box({ shape: 'plot', x: 0, y: 0, w: 300, h: 100, text: 'sin(t)', ...extra });

  it('draws two axes with heads and a curve within the box', () => {
    const doc = parse(plotSVG(plot(), 'black', ctx));
    expect(doc.querySelectorAll('polygon')).toHaveLength(2);
    const paths = [...doc.querySelectorAll('path')];
    expect(paths).toHaveLength(2);
    const nums = paths[1]
      .getAttribute('d')!
      .match(/-?\d+(\.\d+)?/g)!
      .map(Number);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
    // symmetric around the middle axis
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(100, 0);
  });

  it('axes only for an empty formula, labels on the axes', () => {
    const doc = parse(
      plotSVG(plot({ text: '', xLabel: 'x', yLabel: 'y', oLabel: 'O', origin: 'bottom' }), 'black', ctx)
    );
    expect(doc.querySelectorAll('path')).toHaveLength(1);
    expect([...doc.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['y', 'x', 'O']);
  });

  it('shows formula errors instead of a curve', () => {
    const s = plotSVG(plot({ text: 'sin(' }), 'black', ctx);
    expect(s).toContain('식 오류');
  });

  it('breaks the line where the formula is not finite', () => {
    const d = parse(plotSVG(plot({ text: 'log(t - 5)' }), 'black', ctx))
      .querySelectorAll('path')[1]
      .getAttribute('d')!;
    expect(d.startsWith('M')).toBe(true);
    expect(d.match(/M/g)!.length).toBe(1); // NaN before t = 5, then one stroke
  });

  it('renders through renderBox with a hit area and no shadow', () => {
    const s = renderBox(plot(), ctx);
    expect(s).toContain('fill="transparent"');
    expect(s).not.toMatch(/<rect[^>]*fill="black"/);
  });
});

describe('labels', () => {
  const mctx: RenderCtx = {
    ...ctx,
    math: (tex) => (tex === 'S_{d1}' ? { inner: '<path d="M0 0"/>', vb: [0, -500, 2000, 1000] } : null)
  };

  it('recognises $…$ as LaTeX', () => {
    expect(labelTex('$S_{d1}$')).toBe('S_{d1}');
    expect(labelTex(' $a$ ')).toBe('a');
    expect(labelTex('100')).toBeNull();
    expect(labelTex('$5 and 6')).toBeNull();
  });

  it('typesets math labels and measures them', () => {
    expect(labelWidth('$S_{d1}$', 20, mctx)).toBe(40);
    const s = labelSVG('$S_{d1}$', 100, 50, 20, 'black', 'middle', mctx);
    expect(s).toContain('translate(80 50) scale(0.02)');
  });

  it('falls back to the TeX source without dollars', () => {
    const s = labelSVG('$x_1$', 0, 0, 15, 'black', 'start', ctx);
    expect(s).toContain('>x_1<');
  });

  it('tags accept math labels', () => {
    const boxes = new Map([[1, box()]]);
    const s = renderTag({ id: 2, boxId: 1, label: '$S_{d1}$', dx: 300, dy: 0 }, boxes, mctx);
    expect(s).toContain('scale(');
    expect(s).toContain('<path d="M ');
  });
});

describe('arrow heads and labels', () => {
  const two: PbdState = {
    boxes: [box({ x: 0, y: 0, w: 100, h: 50 }), box({ id: 2, x: 300, y: 0, w: 100, h: 50 })],
    arrows: [],
    tags: [],
    nextId: 4
  };
  const one = (extra: object) =>
    renderScene({ ...structuredClone(two), arrows: [{ id: 3, from: 1, to: 2, ...extra }] }, ctx);

  it('puts heads at the end, both ends, the start or nowhere', () => {
    expect(one({})).toContain('marker-end="url(#ah)"');
    expect(one({})).not.toContain('marker-start');
    expect(one({ head: 'both' })).toMatch(/marker-end="url\(#ah\)" marker-start="url\(#ah\)"/);
    expect(one({ head: 'start' })).not.toContain('marker-end');
    const none = one({ head: 'none' });
    expect(none).not.toContain('marker-end=');
    expect(none).not.toContain('marker-start=');
    expect(one({})).toContain('orient="auto-start-reverse"');
  });

  it('writes the label above a horizontal arrow, right of a vertical one, moved by ldx / ldy', () => {
    const a = { id: 3, from: 1, to: 2 };
    const h = arrowLabelPos(a, [
      { x: 100, y: 25 },
      { x: 300, y: 25 }
    ]);
    expect(h.anchor).toBe('middle');
    expect(h.x).toBe(200);
    expect(h.y).toBeLessThan(25);
    const v = arrowLabelPos({ ...a, ldx: 5, ldy: 7 }, [
      { x: 50, y: 0 },
      { x: 50, y: 200 }
    ]);
    expect(v.anchor).toBe('start');
    expect(v.x).toBe(50 + 2 + 6 + 5);
    expect(v.y).toBe(107);
    const doc = parse(one({ label: '데이터' }));
    expect(doc.querySelector('g[data-type="alabel"] text')!.textContent).toBe('데이터');
    expect(one({ label: '   ' })).not.toContain('alabel');
  });

  it('splits multi-line labels', () => {
    const doc = parse(one({ label: '"BDEA"\n("AADA")' }));
    expect([...doc.querySelectorAll('g[data-type="alabel"] text')].map((t) => t.textContent)).toEqual([
      '"BDEA"',
      '("AADA")'
    ]);
  });
});

describe('renderScene', () => {
  const state = parsePbd(readFileSync(join(__dirname, '..', 'examples', 'system_architecture.pbd'), 'utf8')).state;

  it('renders every element, z-ordered', () => {
    const doc = parse(renderScene(structuredClone(state), ctx));
    expect(doc.querySelectorAll('g[data-type="box"]')).toHaveLength(state.boxes.length);
    expect(doc.querySelectorAll('g[data-type="arrow"]')).toHaveLength(state.arrows.length);
    expect(doc.querySelectorAll('g[data-type="tag"]')).toHaveLength(state.tags.length);
    const zs = [...doc.querySelectorAll('g[data-type]')].map((g) => {
      const id = Number(g.getAttribute('data-id'));
      return [...state.boxes, ...state.arrows, ...state.tags].find((e) => e.id === id)!.z!;
    });
    expect(zs).toEqual([...zs].sort((a, b) => a - b));
  });

  it('gives z to files without it', () => {
    const s: PbdState = {
      boxes: [box(), box({ id: 2, x: 400 })],
      arrows: [{ id: 3, from: 1, to: 2 }],
      tags: [],
      nextId: 4
    };
    renderScene(s, ctx);
    expect(s.arrows[0].z).toBe(1);
    expect(s.boxes.map((b) => b.z)).toEqual([2, 3]);
  });

  it('skips arrows and tags whose box is missing', () => {
    const s: PbdState = {
      boxes: [box()],
      arrows: [{ id: 3, from: 1, to: 42, z: 1 }],
      tags: [{ id: 4, boxId: 42, label: '100', dx: 0, dy: 0, z: 2 }],
      nextId: 5
    };
    const doc = parse(renderScene(s, ctx));
    expect(doc.querySelectorAll('g[data-type="arrow"], g[data-type="tag"]')).toHaveLength(0);
  });

  it('arrow width: lw clamps to 1..12, default 4 (ported arrow-size test)', () => {
    const fx = parsePbd(readFileSync(join(__dirname, 'fixtures', 'arrow-sizes.pbd'), 'utf8')).state;
    expect(fx.arrows.map(arrowWidth)).toEqual([1, 4, 6]);
    expect(arrowWidth({ id: 1, from: 1, to: 2, lw: 40 })).toBe(12);
    const svg = renderScene(fx, ctx);
    expect(svg).toContain('stroke-width="6" marker-end');
    expect(svg).toContain('markerUnits="strokeWidth"');
  });

  it('contentExtent covers tag labels beyond the boxes', () => {
    const s: PbdState = {
      boxes: [box()],
      arrows: [],
      tags: [{ id: 2, boxId: 1, label: '100', dx: 400, dy: 0 }],
      nextId: 3
    };
    expect(contentExtent(s, estimateWidth).w).toBeGreaterThan(500);
  });
});

describe('rotation and free ends (0.1.2)', () => {
  it('draws a 90° box in a swapped frame turned about the centre, shadow still lower right', () => {
    const b = box({ x: 0, y: 0, w: 200, h: 100, rot: 90 });
    const svg = renderBox(b, ctx);
    expect(svg).toContain('rotate(90 100 50)');
    const doc = parse(svg);
    const shapes = [...doc.querySelectorAll('g[transform] rect')];
    // drawn as 100×200 centred on (100,50) before turning
    expect(shapes[1].getAttribute('width')).toBe('100');
    expect(shapes[1].getAttribute('x')).toBe('50');
    // shadow offset (5,-5) in the box frame becomes (5,5) after a 90° turn
    expect(shapes[0].getAttribute('x')).toBe('55');
    expect(shapes[0].getAttribute('y')).toBe('-55');
  });

  it('draws nothing for a free end in an export and a ring on screen when selected', () => {
    const a = box({ shape: 'anchor', noFrame: true, text: '', w: 4, h: 4 });
    expect(renderBox(a, ctx)).toBe('');
    const screen: RenderCtx = { ...ctx, screen: true, isSelected: () => true, selCount: 1 };
    expect(renderBox(a, screen)).toContain('<circle');
  });

  it('points a line numeral at the nearest point of its arrow', () => {
    const s: PbdState = {
      boxes: [
        { id: 1, x: 0, y: 0, w: 100, h: 60, text: 'A' },
        { id: 2, x: 400, y: 0, w: 100, h: 60, text: 'B' }
      ],
      arrows: [{ id: 3, from: 1, to: 2 }],
      tags: [{ id: 4, boxId: 1, arrowId: 3, label: '100', dx: 200, dy: -60 }],
      nextId: 5
    };
    expect(renderScene(s, ctx)).toMatch(/<g data-type="tag" data-id="4" class="el">\s*<path d="M 200 30 /);
  });
});
