/**
 * @fileoverview Builds the SVG markup of a drawing: boxes (with the patent-style hard offset
 * shadow), arrows, reference-numeral tags with wavy leader lines, selection handles and smart
 * guides. Pure string building, so the same code drives the canvas, PNG / SVG export and tests.
 */

import type { Arrow, Box, PbdState, Tag } from '../../shared/pbd';
import { arrowRoute, bendGeom, clamp, cloudPath, cylRy, labelBackoff, nearestBorderPoint } from '../core/geometry';
import type { GuideLine, GuideSpan } from '../core/guides';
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
}

/** A context for export: nothing selected, no guides. */
export function exportCtx(base: Pick<RenderCtx, 'imageHref' | 'textWidth' | 'math'>): RenderCtx {
  return { ...base, isSelected: () => false, selCount: 0, primary: null, arrowSource: null, lines: [], spans: [] };
}

export const DEFS = `<defs>
    <marker id="ah" viewBox="0 0 12 10" refX="11" refY="5" markerWidth="6" markerHeight="5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L12,5 L0,10 Z" fill="black"/></marker>
    <marker id="ah-sel" viewBox="0 0 12 10" refX="11" refY="5" markerWidth="6" markerHeight="5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L12,5 L0,10 Z" fill="${SEL}"/></marker>
    <pattern id="hatch" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="30" height="30" fill="white"/><line x1="0" y1="0" x2="0" y2="30" stroke="black" stroke-width="0.9"/></pattern>
    <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="white"/><circle cx="3.5" cy="3.5" r="1.1" fill="black"/></pattern>
  </defs>`;

export function arrowWidth(a: Arrow | null | undefined): number {
  return a && typeof a.lw === 'number' ? clamp(a.lw, ARROW_WIDTH_MIN, ARROW_WIDTH_MAX) : ARROW_WIDTH_DEFAULT;
}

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
  if (b.shape === 'cylinder') {
    const ry = cylRy(b),
      rx = w / 2;
    const sil = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry} L ${x + w} ${y + h - ry} A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry} Z`;
    const rim = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 0 ${x + w} ${y + ry}`;
    return `<path d="${sil}" fill="${fill}"${st}/>` + (stroke ? `<path d="${rim}" fill="none"${st}/>` : '');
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

const resizeHandle = (b: Box) =>
  `<rect data-type="resize" data-id="${b.id}" x="${b.x + b.w - 6}" y="${b.y + b.h - 6}" width="12" height="12" fill="${SEL}"/>`;
const dashedFrame = (b: Box, stroke: string) =>
  `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="4 4"/>`;

export function renderBox(b: Box, ctx: RenderCtx): string {
  const sel = ctx.isSelected('box', b.id);
  const src = ctx.arrowSource === b.id;
  const stroke = src ? SOURCE : sel ? SEL : 'black';
  const handle = sel && ctx.selCount === 1 ? resizeHandle(b) : '';
  if (b.shape === 'image') {
    return `<g data-type="box" data-id="${b.id}" class="el">
      <image href="${ctx.imageHref(b.imgId)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="none"/>
      ${sel || src ? dashedFrame(b, stroke) : ''}${handle}
    </g>`;
  }
  if (b.shape === 'person') {
    const label = String(b.text).trim()
      ? `<text x="${b.x + b.w / 2}" y="${b.y + b.h - 2}" text-anchor="middle" font-size="${fsOf(b)}" font-weight="bold"${sel ? ` fill="${SEL}"` : ''}>${esc(b.text)}</text>`
      : '';
    return `<g data-type="box" data-id="${b.id}" class="el">
      <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent"/>
      ${personSVG(b, stroke)}${label}${handle}
    </g>`;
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
        : b.y + b.h / 2;
  const y0 = cy - ((lines.length - 1) * lh) / 2;
  const texts = lines
    .map(
      (ln, i) =>
        `<text x="${b.x + b.w / 2}" y="${y0 + i * lh}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="bold">${esc(ln)}</text>`
    )
    .join('');
  // the shadow grows with the font so it still shows when a big drawing is scaled down in Word
  const shadowOffset = Math.max(SHADOW, Math.round(fs / 6));
  const fill = b.dash ? 'none' : b.hatch ? (b.hatch === 'dot' ? 'url(#dots)' : 'url(#hatch)') : 'white';
  const body = b.noFrame
    ? `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent"/>` +
      (sel || src ? dashedFrame(b, stroke) : '')
    : (b.dash || b.noShadow || b.shape === 'cloud' ? '' : shapeSVG(b, shadowOffset, shadowOffset, 'black', null)) +
      shapeSVG(b, 0, 0, fill, stroke);
  return `<g data-type="box" data-id="${b.id}" class="el">
    ${body}
    ${mathBody || texts}
    ${handle}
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
  return `<g data-type="arrow" data-id="${a.id}" class="el">
    <path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(14, lw + 12)}"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="${lw}"${a.dash ? ` stroke-dasharray="${lw * 5.5} ${lw * 3.5}"` : ''} marker-end="url(#${sel ? 'ah-sel' : 'ah'})"/>
  </g>`;
}

export function renderTag(tg: Tag, boxes: Map<number, Box>, ctx: RenderCtx): string {
  const b = boxes.get(tg.boxId);
  if (!b) return '';
  const sel = ctx.isSelected('tag', tg.id);
  const col = sel ? SEL : 'black';
  const fs = fsOf(tg);
  const L = { x: b.x + tg.dx, y: b.y + tg.dy };
  const A = nearestBorderPoint(b, L);
  const vx = L.x - A.x,
    vy = L.y - A.y;
  const len = Math.hypot(vx, vy) || 1;
  const ux = vx / len,
    uy = vy / len;
  const tw = ctx.textWidth(tg.label, fs);
  const back = labelBackoff(tw, fs, ux, uy);
  // ul: numerals for a whole (1000, 2000) are underlined by convention; drawn by hand because
  // text-decoration follows the alphabetic baseline, which sits above the text with central baseline
  const ulY = L.y + fs * 0.46;
  const ul = tg.ul
    ? `<line x1="${L.x - tw / 2}" y1="${ulY}" x2="${L.x + tw / 2}" y2="${ulY}" stroke="${col}" stroke-width="${Math.max(1.5, fs / 14)}"/>`
    : '';
  const text = `<text x="${L.x}" y="${L.y}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="bold" fill="${col}">${esc(tg.label)}</text>${ul}`;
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
  const items: { z: number; s: string }[] = [];
  for (const a of state.arrows) items.push({ z: a.z ?? 0, s: renderArrow(a, boxes, ctx) });
  for (const b of state.boxes) items.push({ z: b.z ?? 0, s: renderBox(b, ctx) });
  for (const t of state.tags) items.push({ z: t.z ?? 0, s: renderTag(t, boxes, ctx) });
  items.sort((p, q) => p.z - q.z);
  return DEFS + items.map((i) => i.s).join('') + arrowHandles(state, boxes, ctx) + guideOverlay(ctx.lines, ctx.spans);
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
