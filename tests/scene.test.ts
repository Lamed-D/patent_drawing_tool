import { readFileSync } from 'fs';
import { join } from 'path';
import { parsePbd, type Box, type PbdState } from '../src/shared/pbd';
import {
  arrowWidth,
  contentExtent,
  exportCtx,
  renderBox,
  renderScene,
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
