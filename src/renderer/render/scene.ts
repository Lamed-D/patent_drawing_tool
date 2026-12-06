/**
 * @fileoverview Builds the SVG markup of a drawing: boxes (with the patent-style hard offset
 * shadow), arrows, reference-numeral tags with wavy leader lines, selection handles and smart
 * guides. Pure string building, so the same code drives the canvas, PNG / SVG export and tests.
 */

import { ELECTRIC_SHAPES, type Arrow, type Box, type PbdState, type Point, type Tag } from '../../shared/pbd';
import { compileCached, ExprError } from '../core/expr';
import {
  arrowCurve,
  arrowRoute,
  curvePoint,
  bendGeom,
  clamp,
  cloudPath,
  cylRy,
  isRound,
  labelBackoff,
  nearestBorderPoint,
  nearestPointOnPolyline
} from '../core/geometry';
import type { GuideLine, GuideSpan } from '../core/guides';
import { electricSVG, freePath, outline, outlineDetail } from './shapes';
import { esc, FS, fsOf, lhOf } from './text';

export const SHADOW = 5;
export const SEL = '#2b7de9';
export const SOURCE = '#e2723a';
export const GUIDE_COLOR = '#e8443a';
export const ARROW_WIDTH_DEFAULT = 4;
export const ARROW_WIDTH_MIN = 1;
export const ARROW_WIDTH_MAX = 12;

export type ElType = 'box' | 'arrow' | 'tag';

export interface MathFragment {
  inner: string;
  vb: number[];
}

export interface RenderCtx {
  isSelected(type: ElType, id: number): boolean;
  /** number of selected elements (handles only show for a single selection) */
  selCount: number;
  primary: { type: ElType; id: number } | null;
  arrowSource: number | null;
  imageHref(id: string | undefined): string;
  textWidth(s: string, fs: number): number;
  math(tex: string): MathFragment | null;
  lines: GuideLine[];
  spans: GuideSpan[];
  /** drawing on the editor canvas (not an export): shows free line ends */
  screen?: boolean;
  /** the connect tool is on: free line ends show as rings */
  connecting?: boolean;
  /** a connection started on empty canvas: where it starts */
  sourcePt?: Point | null;
}

/** A context for export: nothing selected, no guides. */
export function exportCtx(base: Pick<RenderCtx, 'imageHref' | 'textWidth' | 'math'>): RenderCtx {
  return { ...base, isSelected: () => false, selCount: 0, primary: null, arrowSource: null, lines: [], spans: [] };
}

export const DEFS = `<defs>
    <marker id="ah" viewBox="0 0 12 10" refX="11" refY="5" markerWidth="6" markerHeight="5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0,0 L12,5 L0,10 Z" fill="black"/></marker>
    <marker id="ah-sel" viewBox="0 0 12 10" refX="11" refY="5" markerWidth="6" markerHeight="5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0,0 L12,5 L0,10 Z" fill="${SEL}"/></marker>
    <pattern id="hatch" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="30" height="30" fill="white"/><line x1="0" y1="0" x2="0" y2="30" stroke="black" stroke-width="0.9"/></pattern>
    <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="white"/><circle cx="3.5" cy="3.5" r="1.1" fill="black"/></pattern>
  </defs>`;

export function arrowWidth(a: Arrow | null | undefined): number {
  return a && typeof a.lw === 'number' ? clamp(a.lw, ARROW_WIDTH_MIN, ARROW_WIDTH_MAX) : ARROW_WIDTH_DEFAULT;
}

// ---------- labels: plain text or $LaTeX$ ----------
const MATH_LABEL = /^\$([\s\S]+)\$$/;

/** The TeX source of a label written as `$…$`, or null for plain text. */
export function labelTex(text: string): string | null {
  const m = MATH_LABEL.exec(String(text).trim());
  return m ? m[1] : null;
}

/** Width of a label as drawn by {@link labelSVG}. */
export function labelWidth(text: string, fs: number, ctx: Pick<RenderCtx, 'math' | 'textWidth'>): number {
  const tex = labelTex(text);
  const f = tex ? ctx.math(tex) : null;
  return f ? (f.vb[2] * fs) / 1000 : ctx.textWidth(tex ?? text, fs);
}

/**
 * A one-line label centred vertically on `y`; `anchor` places `x` at its start, middle or end.
 * `$…$` labels are typeset with MathJax (subscripts like `$S_{d1}$`, Greek letters like `$\alpha_1$`).
 */
export function labelSVG(
  text: string,
  x: number,
  y: number,
  fs: number,
  col: string,
  anchor: 'start' | 'middle' | 'end',
  ctx: Pick<RenderCtx, 'math' | 'textWidth'>,
  weight: 'bold' | 'normal' = 'bold'
): string {
  const tex = labelTex(text);
  const f = tex ? ctx.math(tex) : null;
  if (f) {
    const s = fs / 1000;
    const w = f.vb[2] * s,
      h = f.vb[3] * s;
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    return (
      `<g transform="translate(${x0 - s * f.vb[0]} ${y - h / 2 - s * f.vb[1]}) scale(${s})"` +
      ` style="color:${col}">${f.inner}</g>`
    );
  }
  const shown = tex ?? text; // MathJax not ready / bad TeX: show the source without the $ signs
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central" font-size="${fs}" font-weight="${weight}" fill="${col}">${esc(shown)}</text>`;
}

/** Shapes drawn without the hard shadow: operator circles, points, graphs, triangles, clouds. */
const NO_SHADOW = new Set(['cloud', 'sum', 'mul', 'dot', 'triangle', 'plot']);

/** Person icon: a head circle over one closed upper-body outline; outline only, no shadow. */
function personSVG(b: Box, stroke: string): string {
  const cx = b.x + b.w / 2;
  const r = Math.min(b.w, b.h) * 0.18;
  const hy = b.y + r + b.h * 0.05;
  const top = hy + r + b.h * 0.09;
  const by = b.y + b.h * 0.84;
  const half = b.w * 0.4;
  const st = ` fill="white" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"`;
  const body =
    `M ${cx - half} ${by} C ${cx - half} ${top + (by - top) * 0.15},` +
    ` ${cx - half * 0.42} ${top}, ${cx} ${top}` +
    ` C ${cx + half * 0.42} ${top}, ${cx + half} ${top + (by - top) * 0.15}, ${cx + half} ${by} Z`;
  return (
    `<path d="${body}"${st}/>` +
    `<circle cx="${cx}" cy="${hy}" r="${r}" fill="white" stroke="${stroke}" stroke-width="2"/>`
  );
}

/** One shape's markup; with `stroke` null it is the solid black shadow copy. */
export function shapeSVG(b: Box, ox: number, oy: number, fill: string, stroke: string | null): string {
  const x = b.x + ox,
    y = b.y + oy,
    w = b.w,
    h = b.h;
  const dash = b.dash ? ` stroke-dasharray="12 7"` : '';
  const st = stroke ? ` stroke="${stroke}" stroke-width="${b.lw || 2}"${dash}` : '';
  if (b.shape === 'round') {
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(14, h / 3)}" fill="${fill}"${st}/>`;
  }
  if (b.shape === 'diamond') {
    return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}"${st}/>`;
  }
  if (b.shape === 'cloud') {
    return `<path d="${cloudPath(b, ox, oy)}" fill="${fill}"${st}/>`;
  }
  if (isRound(b)) {
    return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}"${st}/>`;
  }
  if (b.shape === 'triangle') {
    return `<polygon points="${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}" fill="${fill}"${st} stroke-linejoin="round"/>`;
  }
  if (b.shape === 'cylinder') {
    const ry = cylRy(b),
      rx = w / 2;
    const sil = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry} L ${x + w} ${y + h - ry} A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry} Z`;
    const rim = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 0 ${x + w} ${y + ry}`;
    return `<path d="${sil}" fill="${fill}"${st}/>` + (stroke ? `<path d="${rim}" fill="none"${st}/>` : '');
  }
  const o = outline(b.shape, x, y, w, h);
  if (o) {
    const el = o.points
      ? `<polygon points="${o.points}" fill="${fill}"${st} stroke-linejoin="round"/>`
      : `<path d="${o.d}" fill="${fill}"${st} stroke-linejoin="round"/>`;
    return el + (stroke ? outlineDetail({ ...b, x, y }, st) : '');
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${st}/>`;
}

function mathSVG(b: Box, col: string, ctx: RenderCtx): string | null {
  const f = ctx.math(b.text);
  if (!f) return null;
  const s = fsOf(b) / 1000;
  const w = f.vb[2] * s,
    h = f.vb[3] * s;
  const cy = b.textTop ? b.y + 12 + h / 2 : b.y + b.h / 2;
  const x0 = b.x + b.w / 2 - w / 2,
    y0 = cy - h / 2;
  return (
    `<g transform="translate(${x0 - s * f.vb[0]} ${y0 - s * f.vb[1]}) scale(${s})"` +
    ` style="color:${col}">${f.inner}</g>`
  );
}

/** ⊕ / ⊗: the cross or saltire inside a junction circle. */
function operatorSVG(b: Box, col: string): string {
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2;
  const r = Math.min(b.w, b.h) / 2;
  const k = b.shape === 'mul' ? r * 0.38 : r * 0.5;
  const sw = b.lw || 2;
  const d =
    b.shape === 'mul'
      ? `M ${cx - k} ${cy - k} L ${cx + k} ${cy + k} M ${cx + k} ${cy - k} L ${cx - k} ${cy + k}`
      : `M ${cx - k} ${cy} L ${cx + k} ${cy} M ${cx} ${cy - k} L ${cx} ${cy + k}`;
  return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>`;
}

const PLOT_AXIS_W = 1.5;
const f2 = (n: number) => Math.round(n * 100) / 100;

/** A small filled arrow head at `tip`, pointing along (ux, uy). */
function headPolygon(tip: Point, ux: number, uy: number, len: number, col: string): string {
  const half = len * 0.38;
  const bx = tip.x - ux * len,
    by = tip.y - uy * len;
  return `<polygon points="${f2(tip.x)},${f2(tip.y)} ${f2(bx - uy * half)},${f2(by + ux * half)} ${f2(bx + uy * half)},${f2(by - ux * half)}" fill="${col}"/>`;
}

/**
 * Graph box: axes with heads, optional axis / origin names and the curve of `text` as an
 * expression of t (0 … tMax across the width), scaled to fit the height. Empty text = axes only.
 */
export function plotSVG(b: Box, col: string, ctx: Pick<RenderCtx, 'math' | 'textWidth'>): string {
  const fs = fsOf(b);
  const yl = b.yLabel || '',
    xl = b.xLabel || '',
    ol = b.oLabel || '';
  const leftW = Math.max(yl ? labelWidth(yl, fs, ctx) : 0, ol ? labelWidth(ol, fs, ctx) : 0);
  const x0 = b.x + (leftW ? leftW + 8 : 6);
  const right = b.x + b.w - (xl ? labelWidth(xl, fs, ctx) + 8 : 2);
  const top = b.y + 2;
  const bottomPad = b.origin === 'bottom' ? (ol || xl ? fs + 4 : 10) : 2;
  const axisY = b.origin === 'bottom' ? b.y + b.h - bottomPad : b.y + b.h / 2;
  const yEnd = b.origin === 'bottom' ? axisY + 8 : b.y + b.h;
  const head = 10;
  let out =
    `<path d="M ${f2(x0)} ${f2(yEnd)} L ${f2(x0)} ${f2(top + head - 1)} M ${f2(x0 - 8)} ${f2(axisY)} L ${f2(right - head + 1)} ${f2(axisY)}"` +
    ` fill="none" stroke="${col}" stroke-width="${PLOT_AXIS_W}"/>` +
    headPolygon({ x: x0, y: top }, 0, -1, head, col) +
    headPolygon({ x: right, y: axisY }, 1, 0, head, col);
  if (yl) out += labelSVG(yl, x0 - 6, top + fs * 0.6, fs, col, 'end', ctx, 'normal');
  if (xl) out += labelSVG(xl, right + 6, axisY + fs * 0.7, fs, col, 'start', ctx, 'normal');
  if (ol) out += labelSVG(ol, x0 - 6, axisY + fs * 0.7, fs, col, 'end', ctx, 'normal');

  const src = String(b.text).trim();
  if (!src) return out;
  const fn = compileCached(src);
  if (fn instanceof ExprError) {
    return (
      out +
      `<text x="${b.x + b.w / 2}" y="${b.y + b.h / 2 - fs}" text-anchor="middle" font-size="${Math.min(fs, 14)}" fill="#d22">식 오류: ${esc(fn.message)}</text>`
    );
  }
  const tMax = typeof b.tMax === 'number' && b.tMax > 0 ? b.tMax : 10;
  const xa = x0 + 2,
    xb = right - head - 4;
  const n = clamp(Math.round((xb - xa) * 1.5), 60, 1500);
  const vs: number[] = [];
  let amp = 0;
  for (let i = 0; i <= n; i++) {
    const v = fn((i / n) * tMax);
    vs.push(v);
    if (Number.isFinite(v)) amp = Math.max(amp, Math.abs(v));
  }
  const room = axisY - top - head - 4;
  const k = amp > 0 ? room / amp : 0;
  let d = '',
    pen = false;
  for (let i = 0; i <= n; i++) {
    const v = vs[i];
    if (!Number.isFinite(v)) {
      pen = false;
      continue;
    }
    const px = xa + ((xb - xa) * i) / n,
      py = axisY - v * k;
    d += `${pen ? 'L' : 'M'} ${f2(px)} ${f2(py)} `;
    pen = true;
  }
  return (
    out +
    `<path d="${d.trim()}" fill="none" stroke="${col}" stroke-width="${b.lw || 2}" stroke-linejoin="round" stroke-linecap="round"/>`
  );
}

const resizeHandle = (b: Box) =>
  `<rect data-type="resize" data-id="${b.id}" x="${b.x + b.w - 6}" y="${b.y + b.h - 6}" width="12" height="12" fill="${SEL}"/>`;
const dashedFrame = (b: Box, stroke: string) =>
  `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="4 4"/>`;

/** The frame a rotated box's shape is drawn in before rotating: 90° / 270° swap width and height. */
export function drawFrame(b: Box): Box {
  if (b.rot !== 90 && b.rot !== 270) return b;
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2;
  return { ...b, x: cx - b.h / 2, y: cy - b.w / 2, w: b.h, h: b.w };
}

/**
 * The hard shadow offset in the box's own (unrotated) frame, chosen so that after rotation the
 * shadow still falls to the lower right as patent drawings expect.
 */
function shadowVector(rot: number, s: number): { x: number; y: number } {
  if (rot === 90) return { x: s, y: -s };
  if (rot === 180) return { x: -s, y: -s };
  if (rot === 270) return { x: -s, y: s };
  return { x: s, y: s };
}

/** Free line end: nothing in the drawing; on screen a small ring while connecting or selected. */
function anchorSVG(b: Box, ctx: RenderCtx, sel: boolean, src: boolean): string {
  if (!ctx.screen) return '';
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2;
  const ring =
    sel || src || ctx.connecting
      ? `<circle cx="${cx}" cy="${cy}" r="5" fill="white" stroke="${src ? SOURCE : sel ? SEL : '#8a96a8'}" stroke-width="2"/>`
      : '';
  return `<g data-type="box" data-id="${b.id}" class="el"><circle cx="${cx}" cy="${cy}" r="8" fill="transparent"/>${ring}</g>`;
}

/** Shape, text and decorations of a box in frame `b` (handles and selection frame excluded). */
function boxBody(b: Box, ctx: RenderCtx, sel: boolean, stroke: string): { body: string; frame: boolean } {
  if (b.shape === 'image') {
    return {
      body: `<image href="${ctx.imageHref(b.imgId)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="none"/>`,
      frame: true
    };
  }
  if (b.shape === 'person') {
    const label = String(b.text).trim()
      ? `<text x="${b.x + b.w / 2}" y="${b.y + b.h - 2}" text-anchor="middle" font-size="${fsOf(b)}" font-weight="bold"${sel ? ` fill="${SEL}"` : ''}>${esc(b.text)}</text>`
      : '';
    return { body: personSVG(b, stroke) + label, frame: false };
  }
  if (b.shape === 'plot') return { body: plotSVG(b, stroke, ctx), frame: true };
  if (b.shape === 'dot') return { body: shapeSVG(b, 0, 0, stroke, null), frame: false };
  if (b.shape && ELECTRIC_SHAPES.includes(b.shape)) return { body: electricSVG(b, stroke), frame: true };
  if (b.shape === 'free') {
    const dash = b.dash ? ` stroke-dasharray="12 7"` : '';
    const fill = b.closed && b.hatch ? (b.hatch === 'dot' ? 'url(#dots)' : 'url(#hatch)') : 'none';
    return {
      body: `<path d="${freePath(b)}" fill="${fill}" stroke="${stroke}" stroke-width="${b.lw || 2}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`,
      frame: true
    };
  }
  if (b.shape === 'sum' || b.shape === 'mul') {
    return { body: shapeSVG(b, 0, 0, b.dash ? 'none' : 'white', stroke) + operatorSVG(b, stroke), frame: false };
  }
  const mathBody = b.math ? mathSVG(b, sel ? SEL : '#000', ctx) : null;
  const lines = String(b.text).split('\n');
  const fs = fsOf(b),
    lh = lhOf(b);
  // textTop: containers put their title at the top; clouds sit their text a little low
  const cy = b.textTop
    ? b.y + fs + 7
    : b.shape === 'cylinder'
      ? b.y + cylRy(b) + b.h / 2
      : b.shape === 'cloud'
        ? b.y + b.h * 0.58
        : b.shape === 'triangle'
          ? b.y + b.h * 0.66
          : b.y + b.h / 2;
  const y0 = cy - ((lines.length - 1) * lh) / 2;
  const texts = lines
    .map(
      (ln, i) =>
        `<text x="${b.x + b.w / 2}" y="${y0 + i * lh}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="bold">${esc(ln)}</text>`
    )
    .join('');
  // the shadow grows with the font so it still shows when a big drawing is scaled down in Word
  const sv = shadowVector(b.rot ?? 0, Math.max(SHADOW, Math.round(fs / 6)));
  const fill = b.dash ? 'none' : b.hatch ? (b.hatch === 'dot' ? 'url(#dots)' : 'url(#hatch)') : 'white';
  if (b.noFrame) return { body: mathBody || texts, frame: true };
  const body =
    (b.dash || b.noShadow || NO_SHADOW.has(b.shape ?? '') ? '' : shapeSVG(b, sv.x, sv.y, 'black', null)) +
    shapeSVG(b, 0, 0, fill, stroke);
  return { body: body + (mathBody || texts), frame: false };
}

const HIT_FRAME = new Set<string>(['person', 'plot', 'dot', 'free', ...ELECTRIC_SHAPES]);

export function renderBox(b: Box, ctx: RenderCtx): string {
  const sel = ctx.isSelected('box', b.id);
  const src = ctx.arrowSource === b.id;
  if (b.shape === 'anchor') return anchorSVG(b, ctx, sel, src);
  const stroke = src ? SOURCE : sel ? SEL : 'black';
  const handle = sel && ctx.selCount === 1 ? resizeHandle(b) : '';
  const rot = b.rot ?? 0;
  const { body, frame } = boxBody(drawFrame(b), ctx, sel, stroke);
  const turned = rot ? `<g transform="rotate(${rot} ${b.x + b.w / 2} ${b.y + b.h / 2})">${body}</g>` : body;
  // outline-only shapes and frameless text stay clickable over their whole frame (as before);
  // dashed containers (fill none) are not, so clicks inside reach the boxes in them
  const hit =
    HIT_FRAME.has(b.shape ?? '') || b.noFrame
      ? `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent"/>`
      : '';
  return `<g data-type="box" data-id="${b.id}" class="el">
    ${hit}${turned}${frame && (sel || src) ? dashedFrame(b, stroke) : ''}${handle}
  </g>`;
}

export function renderArrow(a: Arrow, boxes: Map<number, Box>, ctx: RenderCtx): string {
  const s = boxes.get(a.from),
    t = boxes.get(a.to);
  if (!s || !t) return '';
  const sel = ctx.isSelected('arrow', a.id);
  const pts = arrowRoute(a, s, t).pts;
  const d = 'M ' + pts.map((p) => `${p.x} ${p.y}`).join(' L ');
  const col = sel ? SEL : 'black';
  const lw = arrowWidth(a);
  const m = `url(#${sel ? 'ah-sel' : 'ah'})`;
  const head = a.head || 'end';
  const markers =
    (head === 'end' || head === 'both' ? ` marker-end="${m}"` : '') +
    (head === 'start' || head === 'both' ? ` marker-start="${m}"` : '');
  return `<g data-type="arrow" data-id="${a.id}" class="el">
    <path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(14, lw + 12)}"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="${lw}"${a.dash ? ` stroke-dasharray="${lw * 5.5} ${lw * 3.5}"` : ''}${markers}/>
    ${arrowLabelSVG(a, pts, col, ctx)}
  </g>`;
}

/**
 * Where an arrow's label goes: beside the middle of its longest segment (right of a vertical
 * segment, above a horizontal one), moved by the label's own ldx / ldy.
 */
export function arrowLabelPos(a: Arrow, pts: Point[]): { x: number; y: number; anchor: 'start' | 'middle' | 'end' } {
  let best = 0,
    bl = -1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (l > bl) {
      bl = l;
      best = i;
    }
  }
  const p = pts[best],
    q = pts[best + 1] ?? p;
  const mx = (p.x + q.x) / 2,
    my = (p.y + q.y) / 2;
  const fs = fsOf(a);
  const gap = arrowWidth(a) / 2 + 6;
  const vertical = Math.abs(q.x - p.x) < Math.abs(q.y - p.y);
  const base = vertical
    ? { x: mx + gap, y: my, anchor: 'start' as const }
    : { x: mx, y: my - gap - fs * 0.55, anchor: 'middle' as const };
  return { x: base.x + (a.ldx ?? 0), y: base.y + (a.ldy ?? 0), anchor: base.anchor };
}

function arrowLabelSVG(a: Arrow, pts: Point[], col: string, ctx: RenderCtx): string {
  const text = typeof a.label === 'string' ? a.label : '';
  if (!text.trim()) return '';
  const fs = fsOf(a);
  const pos = arrowLabelPos(a, pts);
  const lines = labelTex(text) ? [text] : text.split('\n');
  const lh = lhOf(a);
  const y0 = pos.y - ((lines.length - 1) * lh) / 2;
  const w = Math.max(...lines.map((ln) => labelWidth(ln, fs, ctx)));
  const xs = pos.anchor === 'start' ? pos.x : pos.anchor === 'end' ? pos.x - w : pos.x - w / 2;
  return `<g data-type="alabel" data-id="${a.id}">
    <rect x="${xs - 3}" y="${y0 - lh / 2 - 2}" width="${w + 6}" height="${(lines.length - 1) * lh + Math.max(lh, fs * 1.4) + 4}" fill="transparent"/>
    ${lines.map((ln, i) => labelSVG(ln, pos.x, y0 + i * lh, fs, col, pos.anchor, ctx)).join('')}
  </g>`;
}

/** The route of the arrow a tag points at, or null when the tag points at its box. */
function tagLine(tg: Tag, boxes: Map<number, Box>, arrows?: Map<number, Arrow>): Point[] | null {
  if (tg.arrowId === undefined || !arrows) return null;
  const a = arrows.get(tg.arrowId);
  const s = a && boxes.get(a.from),
    t = a && boxes.get(a.to);
  return a && s && t ? arrowRoute(a, s, t).pts : null;
}

export function renderTag(tg: Tag, boxes: Map<number, Box>, ctx: RenderCtx, arrows?: Map<number, Arrow>): string {
  const b = boxes.get(tg.boxId);
  if (!b) return '';
  const sel = ctx.isSelected('tag', tg.id);
  const col = sel ? SEL : 'black';
  const fs = fsOf(tg);
  const L = { x: b.x + tg.dx, y: b.y + tg.dy };
  // a numeral on a pen stroke points at the stroke itself, not at its frame
  const line =
    tagLine(tg, boxes, arrows) ??
    (b.shape === 'free' && b.pts && b.pts.length > 1
      ? b.pts.map(([u, v]) => ({ x: b.x + u * b.w, y: b.y + v * b.h }))
      : null);
  const A = line ? nearestPointOnPolyline(line, L) : nearestBorderPoint(b, L);
  const vx = L.x - A.x,
    vy = L.y - A.y;
  const len = Math.hypot(vx, vy) || 1;
  const ux = vx / len,
    uy = vy / len;
  const tw = labelWidth(tg.label, fs, ctx);
  const back = labelBackoff(tw, fs, ux, uy);
  // ul: numerals for a whole (1000, 2000) are underlined by convention; drawn by hand because
  // text-decoration follows the alphabetic baseline, which sits above the text with central baseline
  const ulY = L.y + fs * 0.46;
  const ul = tg.ul
    ? `<line x1="${L.x - tw / 2}" y1="${ulY}" x2="${L.x + tw / 2}" y2="${ulY}" stroke="${col}" stroke-width="${Math.max(1.5, fs / 14)}"/>`
    : '';
  const text = labelSVG(tg.label, L.x, L.y, fs, col, 'middle', ctx) + ul;
  if (len - back < 6) return `<g data-type="tag" data-id="${tg.id}" class="el">${text}</g>`;
  const end = { x: L.x - ux * back, y: L.y - uy * back };
  const l2 = len - back;
  const amp = Math.min(7, l2 / 3);
  const nx = -uy,
    ny = ux;
  const c1 = { x: A.x + (ux * l2) / 3 + nx * amp, y: A.y + (uy * l2) / 3 + ny * amp };
  const c2 = { x: A.x + (ux * l2 * 2) / 3 - nx * amp, y: A.y + (uy * l2 * 2) / 3 - ny * amp };
  return `<g data-type="tag" data-id="${tg.id}" class="el">
    <path d="M ${A.x} ${A.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}" fill="none" stroke="${col}" stroke-width="1.5"/>
    ${text}
  </g>`;
}

/** Endpoint and bend handles of the single selected arrow; always drawn on top. */
export function arrowHandles(state: PbdState, boxes: Map<number, Box>, ctx: RenderCtx): string {
  if (ctx.selCount !== 1 || !ctx.primary || ctx.primary.type !== 'arrow') return '';
  const id = ctx.primary.id;
  const a = state.arrows.find((x) => x.id === id);
  if (!a) return '';
  const s = boxes.get(a.from),
    t = boxes.get(a.to);
  if (!s || !t) return '';
  const pts = arrowRoute(a, s, t).pts;
  const h = (p: { x: number; y: number }, end: string) =>
    `<rect data-type="ep" data-id="${a.id}" data-end="${end}" x="${p.x - 6}" y="${p.y - 6}" width="12" height="12" fill="white" stroke="${SEL}" stroke-width="2"/>`;
  let bend = '';
  const g = bendGeom(a, s, t);
  if (g) {
    const grip =
      g.axis === 'x'
        ? `<rect x="${g.mx - 4}" y="${g.my - 9}" width="8" height="18" rx="3" fill="#f0a000" stroke="white" stroke-width="1.5"/>`
        : `<rect x="${g.mx - 9}" y="${g.my - 4}" width="18" height="8" rx="3" fill="#f0a000" stroke="white" stroke-width="1.5"/>`;
    bend = `<g data-type="bend" data-id="${a.id}" data-axis="${g.axis}">
    <path d="M ${g.p1.x} ${g.p1.y} L ${g.p2.x} ${g.p2.y}" fill="none" stroke="transparent" stroke-width="14"/>
    ${grip}
  </g>`;
  }
  const cg = arrowCurve(a, s, t);
  if (cg) {
    const m = curvePoint(cg, 0.5);
    bend = `<circle data-type="curvegrip" data-id="${a.id}" cx="${m.x}" cy="${m.y}" r="7" fill="#f0a000" stroke="white" stroke-width="1.5"/>`;
  }
  return bend + h(pts[0], 'from') + h(pts[pts.length - 1], 'to');
}

function spacingMark(s: GuideSpan): string {
  const A = 4,
    C = 5;
  if (Math.abs(s.to - s.from) < 2) return '';
  const st = `fill="none" stroke="${GUIDE_COLOR}" stroke-width="1"`;
  if (s.type === 'x') {
    const y = s.at;
    return (
      `<path d="M ${s.from} ${y} L ${s.to} ${y}" ${st}/>` +
      `<path d="M ${s.from} ${y - C} L ${s.from} ${y + C} M ${s.to} ${y - C} L ${s.to} ${y + C}" ${st}/>` +
      `<path d="M ${s.from} ${y} l ${A} ${-A} l 0 ${2 * A} Z" fill="${GUIDE_COLOR}"/>` +
      `<path d="M ${s.to} ${y} l ${-A} ${-A} l 0 ${2 * A} Z" fill="${GUIDE_COLOR}"/>`
    );
  }
  const x = s.at;
  return (
    `<path d="M ${x} ${s.from} L ${x} ${s.to}" ${st}/>` +
    `<path d="M ${x - C} ${s.from} L ${x + C} ${s.from} M ${x - C} ${s.to} L ${x + C} ${s.to}" ${st}/>` +
    `<path d="M ${x} ${s.from} l ${-A} ${A} l ${2 * A} 0 Z" fill="${GUIDE_COLOR}"/>` +
    `<path d="M ${x} ${s.to} l ${-A} ${-A} l ${2 * A} 0 Z" fill="${GUIDE_COLOR}"/>`
  );
}

export function guideOverlay(lines: GuideLine[], spans: GuideSpan[]): string {
  let out = '';
  for (const g of lines) {
    const d = g.type === 'v' ? `M ${g.at} ${g.a} L ${g.at} ${g.b}` : `M ${g.a} ${g.at} L ${g.b} ${g.at}`;
    out += `<path d="${d}" fill="none" stroke="${GUIDE_COLOR}" stroke-width="1" stroke-dasharray="5 4"/>`;
  }
  for (const s of spans) out += spacingMark(s);
  return out;
}

/** Gives every element a z when a file has none (current paint order: arrows, boxes, tags). */
export function ensureZ(state: PbdState): void {
  const all = [...state.arrows, ...state.boxes, ...state.tags];
  if (all.every((e) => typeof e.z === 'number')) return;
  let z = 1;
  for (const e of all) e.z = z++;
}

/** The whole scene, z-ordered (lower z underneath), handles and guides on top. */
export function renderScene(state: PbdState, ctx: RenderCtx): string {
  ensureZ(state);
  const boxes = new Map(state.boxes.map((b) => [b.id, b]));
  const arrows = new Map(state.arrows.map((a) => [a.id, a]));
  const items: { z: number; s: string }[] = [];
  for (const a of state.arrows) items.push({ z: a.z ?? 0, s: renderArrow(a, boxes, ctx) });
  for (const b of state.boxes) items.push({ z: b.z ?? 0, s: renderBox(b, ctx) });
  for (const t of state.tags) items.push({ z: t.z ?? 0, s: renderTag(t, boxes, ctx, arrows) });
  items.sort((p, q) => p.z - q.z);
  const src = ctx.sourcePt
    ? `<circle cx="${ctx.sourcePt.x}" cy="${ctx.sourcePt.y}" r="5" fill="white" stroke="${SOURCE}" stroke-width="2"/>`
    : '';
  return (
    DEFS + items.map((i) => i.s).join('') + arrowHandles(state, boxes, ctx) + src + guideOverlay(ctx.lines, ctx.spans)
  );
}

/** Right / bottom extent of the content (boxes and tag labels), for sizing the canvas. */
export function contentExtent(state: PbdState, textWidth: (s: string, fs: number) => number): { w: number; h: number } {
  let mx = 0,
    my = 0;
  const boxes = new Map(state.boxes.map((b) => [b.id, b]));
  for (const b of state.boxes) {
    mx = Math.max(mx, b.x + b.w);
    my = Math.max(my, b.y + b.h);
  }
  for (const t of state.tags) {
    const b = boxes.get(t.boxId);
    if (!b) continue;
    const fs = fsOf(t);
    mx = Math.max(mx, b.x + t.dx + textWidth(t.label, fs) / 2 + 10);
    my = Math.max(my, b.y + t.dy + fs);
  }
  return { w: mx, h: my };
}

export { FS };
