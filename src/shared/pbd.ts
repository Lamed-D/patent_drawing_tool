/**
 * @fileoverview The `.pbd` drawing format: types, load-time validation / normalization and
 * serialization. The format is the original patent-block-diagram-app's save format (plain JSON),
 * kept 100% compatible: files written by the KR_PATENT_SKILL `patent-block-diagram` skill open
 * unchanged, and files saved here open in the original app. Unknown fields are preserved.
 */

export type Shape =
  | 'rect'
  | 'round'
  | 'diamond'
  | 'cylinder'
  | 'cloud'
  | 'person'
  | 'image'
  | 'circle'
  | 'sum'
  | 'mul'
  | 'triangle'
  | 'dot'
  | 'plot'
  | 'anchor'
  | 'parallelogram'
  | 'trapezoid'
  | 'hexagon'
  | 'pentagon'
  | 'octagon'
  | 'star'
  | 'blockarrow'
  | 'document'
  | 'terminal'
  | 'predefined'
  | 'delay'
  | 'cube'
  | 'note'
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'battery'
  | 'ground'
  | 'antenna'
  | 'free';
export const SHAPES: readonly Shape[] = [
  'rect',
  'round',
  'diamond',
  'cylinder',
  'cloud',
  'person',
  'image',
  'circle',
  'sum',
  'mul',
  'triangle',
  'dot',
  'plot',
  'anchor',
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
  'note',
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'battery',
  'ground',
  'antenna',
  'free'
];

/** Electrical symbols: line art with terminals at the left and right (no fill, text or shadow). */
export const ELECTRIC_SHAPES: readonly Shape[] = [
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'battery',
  'ground',
  'antenna'
];

/** Shapes added by this app (the original app draws them as plain rectangles). */
export const ROUND_SHAPES: readonly Shape[] = ['circle', 'sum', 'mul', 'dot'];

/**
 * `anchor`: an invisible point box that a free arrow / line end is attached to. Saved as
 * `noFrame` with no text, so the original app (which draws unknown shapes as rectangles) shows
 * nothing there either and keeps the line end at that point.
 */
export const isAnchor = (b: { shape?: unknown } | null | undefined): boolean => !!b && b.shape === 'anchor';

/** Box rotation in degrees (clockwise); the box frame x / y / w / h stays as it is. */
export type Rotation = 0 | 90 | 180 | 270;
export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

/** Whole-drawing rotation applied on export (a wide drawing turned to fit a portrait page). */
export type PageRotation = 0 | 90 | 270;
export const PAGE_ROTATIONS: readonly PageRotation[] = [0, 90, 270];

/** Where a plot box puts its horizontal axis. */
export type PlotOrigin = 'mid' | 'bottom';

/** Which ends of an arrow get a head. */
export type ArrowHead = 'end' | 'start' | 'both' | 'none';
export const ARROW_HEADS: readonly ArrowHead[] = ['end', 'both', 'none', 'start'];

export type Hatch = true | 'dot';

export interface Box {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  shape?: Shape;
  z?: number;
  fs?: number;
  dash?: boolean;
  noFrame?: boolean;
  noShadow?: boolean;
  textTop?: boolean;
  hatch?: Hatch;
  lw?: number;
  math?: boolean;
  imgId?: string;
  origImgId?: string;
  /** plot: horizontal / vertical axis names and the origin name (`$…$` = LaTeX) */
  xLabel?: string;
  yLabel?: string;
  oLabel?: string;
  /** plot: horizontal axis in the middle (signals, default) or at the bottom (coordinates) */
  origin?: PlotOrigin;
  /** plot: `t` runs from 0 to tMax across the width (default 10) */
  tMax?: number;
  /** clockwise rotation of the drawn shape and text inside the unchanged frame */
  rot?: Rotation;
  /** free: the pen stroke as [u, v] points scaled to the frame (0–1), so resizing scales it */
  pts?: [number, number][];
  /** free: close the stroke into an outline */
  closed?: boolean;
  [extra: string]: unknown;
}

export interface Point {
  x: number;
  y: number;
}

export interface Offset {
  dx: number;
  dy: number;
}

export interface Bend {
  axis: 'x' | 'y';
  t: number;
}

export interface Arrow {
  id: number;
  from: number;
  to: number;
  /** curve: a smooth arc (the original app draws it straight) */
  style?: 'ortho' | 'straight' | 'curve';
  z?: number;
  dash?: boolean;
  lw?: number;
  via?: Point[];
  fromOff?: Offset;
  toOff?: Offset;
  bend?: Bend;
  /** curve: how far the arc bows out, as a fraction of the end-to-end length (sign = side) */
  curve?: number;
  /** arrow heads (default 'end'); 'none' is a plain connecting line */
  head?: ArrowHead;
  /** text written beside the arrow (signal name); `$…$` = LaTeX */
  label?: string;
  /** label offset from its automatic place */
  ldx?: number;
  ldy?: number;
  /** label font size */
  fs?: number;
  [extra: string]: unknown;
}

export interface Tag {
  id: number;
  boxId: number;
  label: string;
  dx: number;
  dy: number;
  z?: number;
  fs?: number;
  ul?: boolean;
  /**
   * The arrow the leader points at (a numeral on a signal line). `boxId` is still set (the
   * arrow's `from` box) and dx / dy stay relative to it, so the original app opens the tag too.
   */
  arrowId?: number;
  [extra: string]: unknown;
}

/** The drawing as the editor holds it. Image bodies live outside (see `_images` in the file). */
export interface PbdState {
  boxes: Box[];
  arrows: Arrow[];
  tags: Tag[];
  nextId: number;
  /** export-only rotation of the whole drawing (the editor view stays upright) */
  pageRot?: PageRotation;
  [extra: string]: unknown;
}

export type ImageMap = Record<string, string>;

export interface ParseResult {
  state: PbdState;
  images: ImageMap;
  warnings: string[];
}

export function emptyState(): PbdState {
  return { boxes: [], arrows: [], tags: [], nextId: 1 };
}

export class PbdError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Parses and normalizes `.pbd` text. Throws {@link PbdError} when the text is not a drawing at all
 * (not JSON, or no `boxes` array). Recoverable problems are fixed and reported in `warnings`:
 * missing / non-numeric geometry gets defaults, duplicate or missing ids get fresh ones, a
 * `nextId` that would collide is raised, and `_images` that is not a string map is dropped.
 */
export function parsePbd(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new PbdError(`JSON 형식이 아닙니다: ${(e as Error).message}`);
  }
  if (!isObj(raw) || !Array.isArray(raw.boxes)) throw new PbdError('도면 파일이 아닙니다 (boxes 배열이 없음).');

  const warnings: string[] = [];
  const images: ImageMap = {};
  if (raw._images !== undefined) {
    if (isObj(raw._images)) {
      for (const [k, v] of Object.entries(raw._images)) {
        if (typeof v === 'string') images[k] = v;
        else warnings.push(`이미지 ${k}의 데이터가 올바르지 않아 버렸습니다.`);
      }
    } else warnings.push('_images 항목이 올바르지 않아 버렸습니다.');
  }

  const { _images: _drop, ...rest } = raw;
  const used = new Set<number>();
  const needId: { id: number }[] = [];
  const claim = (el: { id: number }, what: string) => {
    if (!finite(el.id) || used.has(el.id)) {
      if (finite(el.id)) warnings.push(`${what} id ${el.id}가 중복되어 새 번호를 붙였습니다.`);
      needId.push(el);
    } else used.add(el.id);
  };

  const boxes: Box[] = [];
  for (const b of raw.boxes as unknown[]) {
    if (!isObj(b)) {
      warnings.push('박스가 아닌 항목을 버렸습니다.');
      continue;
    }
    const box = { ...b } as Box;
    for (const [k, def] of [
      ['x', 0],
      ['y', 0],
      ['w', 160],
      ['h', 60]
    ] as const) {
      if (!finite(box[k])) {
        if (box[k] !== undefined)
          warnings.push(`박스 ${String(b.id)}의 ${k} 값이 숫자가 아니어서 ${def}로 바꿨습니다.`);
        box[k] = def;
      }
    }
    if (typeof box.text !== 'string') box.text = box.text == null ? '' : String(box.text);
    if (box.shape !== undefined && !SHAPES.includes(box.shape)) {
      warnings.push(`박스 ${String(b.id)}의 도형 "${String(box.shape)}"을(를) 알 수 없어 사각형으로 그립니다.`);
      box.shape = 'rect';
    }
    if (box.rot !== undefined && !ROTATIONS.includes(box.rot)) {
      warnings.push(`박스 ${String(b.id)}의 회전 값 "${String(box.rot)}"은(는) 0·90·180·270이 아니어서 지웠습니다.`);
      delete box.rot;
    }
    if (box.pts !== undefined) {
      const ok =
        Array.isArray(box.pts) &&
        box.pts.length >= 2 &&
        box.pts.every((q) => Array.isArray(q) && q.length === 2 && finite(q[0]) && finite(q[1]));
      if (!ok) {
        warnings.push(`박스 ${String(b.id)}의 펜 좌표(pts)가 올바르지 않아 지웠습니다.`);
        delete box.pts;
      }
    }
    claim(box, '박스');
    boxes.push(box);
  }

  const arrows: Arrow[] = [];
  for (const a of Array.isArray(raw.arrows) ? (raw.arrows as unknown[]) : []) {
    if (!isObj(a) || !finite(a.from) || !finite(a.to)) {
      warnings.push('양 끝이 지정되지 않은 화살표를 버렸습니다.');
      continue;
    }
    const arrow = { ...a } as Arrow;
    if (arrow.head !== undefined && !ARROW_HEADS.includes(arrow.head)) {
      warnings.push(`화살표 ${String(a.id)}의 head 값 "${String(arrow.head)}"을(를) 알 수 없어 기본값으로 바꿨습니다.`);
      delete arrow.head;
    }
    if (arrow.label !== undefined && typeof arrow.label !== 'string') arrow.label = String(arrow.label);
    for (const k of ['ldx', 'ldy', 'curve'] as const) if (arrow[k] !== undefined && !finite(arrow[k])) delete arrow[k];
    if (arrow.via !== undefined) {
      const ok = Array.isArray(arrow.via) && arrow.via.every((p) => isObj(p) && finite(p.x) && finite(p.y));
      if (!ok) {
        warnings.push(`화살표 ${String(a.id)}의 via 경유점이 올바르지 않아 지웠습니다.`);
        delete arrow.via;
      }
    }
    claim(arrow, '화살표');
    arrows.push(arrow);
  }

  const tags: Tag[] = [];
  for (const t of Array.isArray(raw.tags) ? (raw.tags as unknown[]) : []) {
    if (!isObj(t) || !finite(t.boxId)) {
      warnings.push('대상 박스가 없는 부호 태그를 버렸습니다.');
      continue;
    }
    const tag = { ...t } as Tag;
    tag.label = tag.label == null ? '' : String(tag.label);
    if (!finite(tag.dx)) tag.dx = 0;
    if (!finite(tag.dy)) tag.dy = 0;
    claim(tag, '태그');
    tags.push(tag);
  }

  const arrowIds = new Set(arrows.map((a) => a.id));
  for (const tag of tags) {
    if (tag.arrowId !== undefined && !(finite(tag.arrowId) && arrowIds.has(tag.arrowId))) {
      warnings.push(`부호 ${tag.label}이(가) 가리키는 화살표 ${String(tag.arrowId)}가 없어 박스 부호로 바꿨습니다.`);
      delete tag.arrowId;
    }
  }

  let next = Math.max(0, ...used) + 1;
  for (const el of needId) el.id = next++;
  let nextId = finite(raw.nextId) ? raw.nextId : next;
  if (nextId < next) {
    if (finite(raw.nextId)) warnings.push(`nextId(${raw.nextId})가 쓰인 id보다 작아 ${next}로 올렸습니다.`);
    nextId = next;
  }
  // Image ids look like "i<number>" and are allocated from nextId too; keep clear of them
  for (const k of Object.keys(images)) {
    const n = /^i(\d+)$/.exec(k);
    if (n && +n[1] >= nextId) nextId = +n[1] + 1;
  }

  const dangling = arrows.filter((a) => !used.has(a.from) || !used.has(a.to)).length;
  if (dangling) warnings.push(`없는 박스를 가리키는 화살표 ${dangling}개는 그려지지 않습니다.`);

  const state: PbdState = { ...rest, boxes, arrows, tags, nextId };
  if (state.pageRot !== undefined && !PAGE_ROTATIONS.includes(state.pageRot)) {
    warnings.push(`용지 회전 값 "${String(state.pageRot)}"은(는) 0·90·270이 아니어서 지웠습니다.`);
    delete state.pageRot;
  }
  return { state, images, warnings };
}

/**
 * Serializes the drawing for saving, attaching only the images the drawing still uses
 * (deleted images do not linger in the file). Same shape and formatting as the original app.
 */
export function serializePbd(state: PbdState, images: ReadonlyMap<string, string>): string {
  const used: ImageMap = {};
  for (const b of state.boxes) {
    for (const key of ['imgId', 'origImgId'] as const) {
      const id = b[key];
      if (id && images.has(id)) used[id] = images.get(id)!;
    }
  }
  const out: Record<string, unknown> = { ...state };
  if (Object.keys(used).length) out._images = used;
  return JSON.stringify(out, null, 2);
}

/** True when the drawing has nothing in it (used to reuse an untouched window for an opened file). */
export function isEmptyState(s: PbdState): boolean {
  return !s.boxes.length && !s.arrows.length && !s.tags.length;
}
