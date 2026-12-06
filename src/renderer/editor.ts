/**
 * @fileoverview The interactive editor: selection, dragging (move / resize / arrow endpoints /
 * bends), text editing, toolbar and menu commands, clipboard, images, zoom, export and the
 * `window._app` hook used by the KR_PATENT_SKILL render script and by the headless renderer.
 */

import { baseName } from '../shared/folder';
import type { Api, ExportKind, MenuCommand, OpenedFile } from '../shared/ipc';
import {
  ARROW_HEADS,
  ELECTRIC_SHAPES,
  emptyState,
  isAnchor,
  isEmptyState,
  PAGE_ROTATIONS,
  parsePbd,
  PbdError,
  ROTATIONS,
  serializePbd
} from '../shared/pbd';
import type { Arrow, Box, PbdState, Point, Shape, Tag } from '../shared/pbd';
import { alignBoxes, distributeBoxes, type AlignMode } from './core/arrange';
import { arrowCurve, arrowRoute, bendGeom, boundsOf, center, clamp, polylineMidpoint, snap } from './core/geometry';
import { smartAdjust, type GuideLine, type GuideSpan, type Mover } from './core/guides';
import { History } from './core/history';
import { mathFragment, onMathReady, whenMathReady } from './render/math';
import {
  ARROW_WIDTH_MAX,
  ARROW_WIDTH_MIN,
  arrowLabelPos,
  SEL,
  arrowWidth,
  contentExtent,
  ensureZ,
  exportCtx,
  renderScene,
  type ElType,
  type RenderCtx
} from './render/scene';
import { esc, FONT, fsOf, textWidth } from './render/text';

declare global {
  interface Window {
    api?: Api;
    _app?: unknown;
  }
}

interface Sel {
  type: ElType;
  id: number;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const api = (): Api | undefined => window.api;
const isMac = /Mac/i.test(navigator.platform);

const svg = document.getElementById('canvas') as unknown as SVGSVGElement;
const wrap = $('wrap');
const scroller = $('scroll');

let state: PbdState = emptyState();
let selection: Sel | null = null;
let multi: Sel[] = [];
let arrowMode = false;
let arrowSource: number | null = null;
/** a connection started on empty canvas: its free start point (the anchor is made on the 2nd click) */
let arrowSourcePt: Point | null = null;
/** the arrow made by the last Shift+click, so a chain through free points reads as one polyline */
let chainArrow: number | null = null;
let lastArrowStyle: NonNullable<Arrow['style']> = 'straight';
let penMode = false;
let pickMode = false;
let smartGuidesOn = true;
let gridOn = false;
let zoom = 1;
let currentPath: string | null = null;
let guideLines: GuideLine[] = [];
let guideSpans: GuideSpan[] = [];
const history = new History(200);
const ZOOM_MIN = 0.25,
  ZOOM_MAX = 4;

// ---------- image store ----------
// Image bodies (data URLs) live outside the state, so undo snapshots do not copy megabytes of
// base64 each time; the state only holds ids. Saving attaches the used ones as `_images`.
const imageStore = new Map<string, string>();
const blobUrls = new Map<string, string>();

function uid(): number {
  return state.nextId++;
}

function putImage(dataURL: string): string {
  const id = 'i' + uid();
  imageStore.set(id, dataURL);
  return id;
}

/** Blob URLs for on-screen rendering: re-inserting MBs of base64 on every drag frame stutters. */
function imageHref(id: string | undefined): string {
  if (!id) return '';
  const cached = blobUrls.get(id);
  if (cached) return cached;
  const d = imageStore.get(id);
  if (!d) return '';
  const m = /^data:([^;]+);base64,(.*)$/.exec(d);
  if (!m) return d;
  const bin = atob(m[2]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const u = URL.createObjectURL(new Blob([arr], { type: m[1] }));
  blobUrls.set(id, u);
  return u;
}

function adoptImages(images: Record<string, string>): void {
  for (const [id, d] of Object.entries(images)) {
    imageStore.set(id, d);
    const old = blobUrls.get(id);
    if (old) {
      URL.revokeObjectURL(old);
      blobUrls.delete(id);
    }
  }
}

function serialize(): string {
  return serializePbd(state, imageStore);
}

// ---------- selection ----------
function setSelection(s: Sel | null) {
  selection = s;
  multi = s ? [s] : [];
}
function clearSelection() {
  selection = null;
  multi = [];
}
function isSelected(type: ElType, id: number) {
  return multi.some((s) => s.type === type && s.id === id);
}
function toggleSelection(type: ElType, id: number) {
  const i = multi.findIndex((s) => s.type === type && s.id === id);
  if (i >= 0) {
    multi.splice(i, 1);
    if (selection && selection.type === type && selection.id === id) selection = multi[multi.length - 1] || null;
  } else {
    selection = { type, id };
    multi.push(selection);
  }
}
function selectAll() {
  multi = [
    ...state.boxes.map((b) => ({ type: 'box' as const, id: b.id })),
    ...state.arrows.map((a) => ({ type: 'arrow' as const, id: a.id })),
    ...state.tags.map((t) => ({ type: 'tag' as const, id: t.id }))
  ];
  selection = multi[0] || null;
  render();
}
const boxById = (id: number) => state.boxes.find((b) => b.id === id);
const arrowById = (id: number) => state.arrows.find((a) => a.id === id);
const tagById = (id: number) => state.tags.find((t) => t.id === id);

function selectedElements(): (Box | Arrow | Tag)[] {
  return multi
    .map((s) => (s.type === 'box' ? boxById(s.id) : s.type === 'arrow' ? arrowById(s.id) : tagById(s.id)))
    .filter((e): e is Box | Arrow | Tag => !!e);
}
function selectedBoxes(): Box[] {
  return multi
    .filter((s) => s.type === 'box')
    .map((s) => boxById(s.id))
    .filter((b): b is Box => !!b);
}
/** Selected boxes that are real shapes (free line ends are left out of styling and arranging). */
function shapeBoxes(): Box[] {
  return selectedBoxes().filter((b) => !isAnchor(b));
}
function selectedArrows(): Arrow[] {
  return multi
    .filter((s) => s.type === 'arrow')
    .map((s) => arrowById(s.id))
    .filter((a): a is Arrow => !!a);
}
function imageBoxes() {
  return state.boxes.filter((b) => b.shape === 'image');
}

// ---------- z-order ----------
function allEls(): { z?: number }[] {
  return [...state.arrows, ...state.boxes, ...state.tags];
}
function zTop() {
  return allEls().reduce((m, e) => Math.max(m, e.z || 0), 0);
}
function zBottom() {
  return allEls().reduce((m, e) => Math.min(m, e.z || 0), 0);
}
function nextZ() {
  return zTop() + 1;
}

// ---------- undo / redo / dirty ----------
const snapshot = () => JSON.stringify(state);
let savedSnapshot = snapshot();

function pushUndo() {
  history.push(snapshot());
}

function restore(s: string | null) {
  if (s === null) return;
  state = JSON.parse(s);
  clearSelection();
  arrowMode = false;
  arrowSource = null;
  arrowSourcePt = null;
  chainArrow = null;
  render();
}
const undo = () => restore(history.undo(snapshot()));
const redo = () => restore(history.redo(snapshot()));

let lastDocState = { dirty: false, empty: true };
let docStateTimer: ReturnType<typeof setTimeout> | null = null;
/** Tells the main process whether the drawing has unsaved changes (throttled). */
function reportDocState() {
  if (docStateTimer) return;
  docStateTimer = setTimeout(() => {
    docStateTimer = null;
    const cur = { dirty: snapshot() !== savedSnapshot, empty: isEmptyState(state) };
    if (cur.dirty !== lastDocState.dirty || cur.empty !== lastDocState.empty) {
      lastDocState = cur;
      api()?.setDocState(cur);
    }
  }, 200);
}
function markSaved() {
  savedSnapshot = snapshot();
  reportDocState();
}

// ---------- rendering ----------
function ctx(): RenderCtx {
  return {
    isSelected,
    selCount: multi.length,
    primary: selection,
    arrowSource,
    imageHref,
    textWidth,
    math: mathFragment,
    lines: guideLines,
    spans: guideSpans,
    screen: true,
    connecting: arrowMode,
    sourcePt: arrowSourcePt
  };
}

const CANVAS_MIN_W = 2400,
  CANVAS_MIN_H = 1600,
  CANVAS_PAD = 120;

function fitCanvas() {
  const ext = contentExtent(state, textWidth);
  const w = Math.max(CANVAS_MIN_W, Math.ceil(ext.w + CANVAS_PAD));
  const h = Math.max(CANVAS_MIN_H, Math.ceil(ext.h + CANVAS_PAD));
  if (+svg.getAttribute('width')! !== w) svg.setAttribute('width', String(w));
  if (+svg.getAttribute('height')! !== h) svg.setAttribute('height', String(h));
  wrap.style.width = w + 'px';
  wrap.style.height = h + 'px';
}

const btn = (id: string) => $<HTMLButtonElement>(id);

function render() {
  svg.innerHTML = renderScene(state, ctx());
  fitCanvas();
  syncToolbar();
  syncEditField();
  reportDocState();
}

function syncToolbar() {
  const boxes = shapeBoxes();
  const boxSel = boxes.length > 0;
  btn('btn-arrow').classList.toggle('active', arrowMode);
  btn('btn-pen').classList.toggle('active', penMode);
  document.body.classList.toggle('pen', penMode);
  btn('btn-guides').classList.toggle('active', smartGuidesOn);
  btn('btn-grid').classList.toggle('active', gridOn);
  if (pickMode && !imageBoxes().length) pickMode = false;
  btn('btn-pick').classList.toggle('active', pickMode);
  btn('btn-pick').disabled = !imageBoxes().length;
  document.body.classList.toggle('pick', pickMode);
  btn('btn-img-reset').disabled = !boxes.some((b) => b.shape === 'image' && b.origImgId && b.imgId !== b.origImgId);
  const arrowSel = selection?.type === 'arrow' ? arrowById(selection.id) : undefined;
  btn('btn-style').disabled = !arrowSel;
  btn('btn-head').disabled = !selectedArrows().length;
  const plots = boxes.filter((b) => b.shape === 'plot');
  btn('btn-axes').disabled = plots.length !== 1;
  btn('btn-origin').disabled = !plots.length;
  const hasArrow = selectedArrows().length > 0;
  for (const id of ['btn-as-down', 'btn-as-up', 'btn-as-reset']) btn(id).disabled = !hasArrow;
  $('as-label').textContent = arrowSizeLabel();
  for (const id of ['btn-dash', 'btn-frame', 'btn-math', 'btn-hatch'])
    btn(id).disabled = !boxSel && !(id === 'btn-dash' && hasArrow);
  btn('btn-math').classList.toggle('active', boxSel && boxes.every((b) => b.math));
  btn('btn-hatch').classList.toggle('active', boxSel && boxes.every((b) => b.hatch));
  btn('btn-ep-reset').disabled = !(
    arrowSel &&
    (arrowSel.fromOff || arrowSel.toOff || arrowSel.bend || arrowSel.curve !== undefined)
  );
  btn('btn-style').textContent = `선: ${STYLE_NAMES[arrowSel?.style ?? lastArrowStyle]}`;
  const one = multi.length === 1 ? selection : null;
  btn('btn-tag').disabled = !(
    (one?.type === 'box' && !isAnchor(boxById(one.id))) ||
    (one?.type === 'arrow' && !!arrowById(one.id))
  );
  btn('btn-rotate').disabled = !boxes.length;
  btn('btn-rotate').classList.toggle(
    'active',
    boxes.some((b) => b.rot)
  );
  $('page-rot').textContent = pageRotLabel();
  for (const id of ['btn-front', 'btn-back', 'btn-del']) btn(id).disabled = !multi.length;
  const hasText = fontTargets().length > 0;
  for (const id of ['btn-fs-down', 'btn-fs-up', 'btn-fs-reset']) btn(id).disabled = !hasText;
  $('fs-label').textContent = fontLabel();
  $<HTMLSelectElement>('sel-align').disabled = boxes.length < 2;
  btn('btn-undo').disabled = !history.canUndo;
  btn('btn-redo').disabled = !history.canRedo;
  $('sel-label').textContent = multi.length > 1 ? `${multi.length}개 선택` : multi.length ? '1개 선택' : '';
}

/** Shapes without editable text (the ⊕ / ⊗ symbol or the point is the whole drawing). */
const NO_TEXT_SHAPES = new Set<string>(['image', 'sum', 'mul', 'dot', 'anchor', 'free', ...ELECTRIC_SHAPES]);

interface EditTarget {
  kind: 'box' | 'tag' | 'arrow';
  el: Box | Tag | Arrow;
  get(): string;
  set(v: string): void;
}

/** What the toolbar edit field / F2 edits: box text (graph: its formula), tag label or arrow label. */
function editTarget(): EditTarget | null {
  if (!selection || multi.length > 1) return null;
  if (selection.type === 'box') {
    const b = boxById(selection.id);
    if (!b || NO_TEXT_SHAPES.has(b.shape ?? '')) return null;
    return { kind: 'box', el: b, get: () => b.text, set: (v) => (b.text = v) };
  }
  if (selection.type === 'tag') {
    const t = tagById(selection.id);
    return t ? { kind: 'tag', el: t, get: () => t.label, set: (v) => (t.label = v) } : null;
  }
  const a = arrowById(selection.id);
  if (!a) return null;
  return {
    kind: 'arrow',
    el: a,
    get: () => a.label ?? '',
    set: (v) => {
      if (v) a.label = v;
      else delete a.label;
    }
  };
}

function editInPlace(t: EditTarget) {
  if (t.kind === 'box') editBoxText(t.el as Box);
  else if (t.kind === 'tag') editTagLabel(t.el as Tag);
  else editArrowLabel(t.el as Arrow);
}

function syncEditField() {
  const et = $<HTMLTextAreaElement>('edit-text');
  const target = editTarget();
  et.disabled = !target;
  const b = target?.kind === 'box' ? (target.el as Box) : null;
  et.placeholder =
    b?.shape === 'plot'
      ? '그래프 식 (t의 함수): 예) sin(t) + 0.3sin(7t) + 0.2noise(6t)'
      : target?.kind === 'arrow'
        ? '화살표 글자 (신호 이름). $S_{d1}$처럼 $…$로 감싸면 수식'
        : '박스·부호·화살표를 선택하면 여기서 글자 편집 (더블클릭·F2로 제자리 편집)';
  if (document.activeElement === et) return;
  et.value = target ? target.get() : '';
}

onMathReady(() => render());

// ---------- status message ----------
let msgTimer: ReturnType<typeof setTimeout> | undefined;
function status(text: string, ms = 4000) {
  $('msg').textContent = text;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => ($('msg').textContent = ''), ms);
}

// ---------- pointer interaction ----------
function pt(e: { clientX: number; clientY: number }) {
  const r = svg.getBoundingClientRect();
  return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
}

function clearGuides() {
  guideLines = [];
  guideSpans = [];
}

function drag(e0: MouseEvent, onMove: (dx: number, dy: number, ev: MouseEvent) => void) {
  let pushed = false;
  const p0 = pt(e0);
  const move = (ev: MouseEvent) => {
    const p = pt(ev);
    if (!pushed && (Math.abs(p.x - p0.x) > 2 || Math.abs(p.y - p0.y) > 2)) {
      pushUndo();
      pushed = true;
    }
    if (pushed) {
      onMove(p.x - p0.x, p.y - p0.y, ev);
      render();
    }
  };
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    if (guideLines.length || guideSpans.length) {
      clearGuides();
      render();
    }
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

const ANCHOR_SIZE = 4;

/** An invisible point box for a free line end, centred on `p` (snapped to the grid). */
function makeAnchor(p: Point): Box {
  const c = { x: snap(p.x), y: snap(p.y) };
  const b: Box = {
    id: uid(),
    x: c.x - ANCHOR_SIZE / 2,
    y: c.y - ANCHOR_SIZE / 2,
    w: ANCHOR_SIZE,
    h: ANCHOR_SIZE,
    text: '',
    shape: 'anchor',
    noFrame: true,
    noShadow: true,
    z: zBottom() - 1
  };
  state.boxes.push(b);
  return b;
}

/** The free line end under `p` (they lie under their arrows, so a click there hits the arrow). */
function anchorAt(p: Point): Box | undefined {
  const r = 9 / zoom;
  return state.boxes.find((b) => isAnchor(b) && Math.hypot(center(b).x - p.x, center(b).y - p.y) <= r);
}

/**
 * A click with the connect tool: on a shape (or a free line end) it is that shape; on empty
 * canvas it is a free point. Two clicks make an arrow; Shift keeps going from the end just made.
 */
function connectClick(boxId: number | null, p: Point, shift: boolean) {
  const hit = boxId ?? anchorAt(p)?.id ?? null;
  if (arrowSource == null && !arrowSourcePt) {
    if (hit != null) arrowSource = hit;
    else arrowSourcePt = { x: snap(p.x), y: snap(p.y) };
    render();
    return;
  }
  if (hit != null && hit === arrowSource) return;
  const sp = arrowSourcePt;
  if (hit == null && sp && Math.hypot(snap(p.x) - sp.x, snap(p.y) - sp.y) < 1) return;
  pushUndo();
  const from = arrowSource ?? makeAnchor(sp!).id;
  const to = hit ?? makeAnchor(p).id;
  const prev = chainArrow != null ? arrowById(chainArrow) : undefined;
  if (prev && prev.to === from && isAnchor(boxById(from))) {
    // a chain through a free point is one bent line: only its last piece keeps the end head
    const h = prev.head || 'end';
    if (h === 'end') prev.head = 'none';
    else if (h === 'both') prev.head = 'start';
  }
  const a: Arrow = { id: uid(), from, to, style: lastArrowStyle, z: nextZ() };
  state.arrows.push(a);
  arrowMode = shift; // Shift keeps the tool on for chains of arrows
  arrowSource = shift ? to : null;
  arrowSourcePt = null;
  chainArrow = null;
  chainArrow = shift ? a.id : null;
  setSelection({ type: 'arrow', id: a.id });
  render();
}

/** Drops free line ends no arrow uses any more (and tags left on them). */
function pruneAnchors() {
  const used = new Set(state.arrows.flatMap((a) => [a.from, a.to]));
  const gone = new Set(state.boxes.filter((b) => isAnchor(b) && !used.has(b.id)).map((b) => b.id));
  if (!gone.size) return;
  state.boxes = state.boxes.filter((b) => !gone.has(b.id));
  state.tags = state.tags.filter((t) => !gone.has(t.boxId));
}

// ---------- pen ----------
/** Ramer-Douglas-Peucker: drops points closer than `tol` to the line through their neighbours. */
export function simplifyStroke(pts: Point[], tol: number): Point[] {
  if (pts.length < 3) return pts.slice();
  const a = pts[0],
    b = pts[pts.length - 1];
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  let far = -1,
    fd = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = len ? Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len : Math.hypot(p.x - a.x, p.y - a.y);
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  if (fd <= tol) return [a, b];
  return [...simplifyStroke(pts.slice(0, far + 1), tol).slice(0, -1), ...simplifyStroke(pts.slice(far), tol)];
}

/** Turns a drawn stroke into a `free` box (frameless, so the original app shows nothing odd there). */
function finishStroke(raw: Point[]) {
  let pts = simplifyStroke(raw, 1.2);
  const span = Math.hypot(raw[raw.length - 1].x - raw[0].x, raw[raw.length - 1].y - raw[0].y);
  let length = 0;
  for (let i = 1; i < raw.length; i++) length += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
  if (pts.length < 2 || length < 4) return render();
  // a stroke that ends where it started is an outline
  const closed = pts.length > 3 && span < 12 && length > 60;
  if (closed) pts = pts.slice(0, -1);
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - x),
    h = Math.max(1, Math.max(...ys) - y);
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  pushUndo();
  const b: Box = {
    id: uid(),
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    w: Math.round(w * 10) / 10,
    h: Math.round(h * 10) / 10,
    text: '',
    shape: 'free',
    noFrame: true,
    pts: pts.map((p) => [r4((p.x - x) / w), r4((p.y - y) / h)] as [number, number]),
    z: nextZ()
  };
  if (closed) b.closed = true;
  state.boxes.push(b);
  setSelection({ type: 'box', id: b.id });
  render();
}

/** Pen tool: drag to draw; the tool stays on for the next stroke until Escape or the button. */
function penStroke(e0: MouseEvent) {
  const pts: Point[] = [pt(e0)];
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', SEL);
  path.setAttribute('stroke-width', '2');
  svg.appendChild(path);
  const move = (ev: MouseEvent) => {
    const p = pt(ev),
      q = pts[pts.length - 1];
    if (Math.hypot(p.x - q.x, p.y - q.y) < 2 / zoom) return;
    pts.push(p);
    path.setAttribute('d', 'M ' + pts.map((r) => `${r.x} ${r.y}`).join(' L '));
  };
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    path.remove();
    finishStroke(pts);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

// re-rendering on mousedown destroys the click target, so the browser never fires dblclick
let lastDown = { t: 0, x: 0, y: 0 };

svg.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  const g = (e.target as Element).closest<SVGElement>('[data-type]');
  const gType = g?.dataset.type;
  const gId = g ? Number(g.dataset.id) : NaN;

  if (pickMode) {
    const b = gType === 'box' ? boxById(gId) : undefined;
    if (b && b.shape === 'image') {
      const p = pt(e);
      setSelection({ type: 'box', id: b.id });
      render();
      makeColorTransparent(b, p.x, p.y);
    } else status('이미지 위를 클릭하세요.');
    return;
  }

  if (penMode) {
    e.preventDefault();
    penStroke(e);
    return;
  }

  if (arrowMode) {
    connectClick(gType === 'box' ? gId : null, pt(e), e.shiftKey);
    return;
  }

  const p = pt(e);
  const now = Date.now();
  const isDbl = now - lastDown.t < 400 && Math.abs(p.x - lastDown.x) < 6 && Math.abs(p.y - lastDown.y) < 6;
  lastDown = { t: now, x: p.x, y: p.y };
  if (isDbl) {
    lastDown.t = 0;
    e.preventDefault(); // keep focus off the SVG so the editor that opens is not blurred at once
    if (!g) {
      pushUndo();
      const b: Box = { id: uid(), x: snap(p.x - 80), y: snap(p.y - 30), w: 160, h: 60, text: '블록', z: nextZ() };
      state.boxes.push(b);
      setSelection({ type: 'box', id: b.id });
      render();
      editBoxText(b);
    } else if (gType === 'box') {
      const b = boxById(gId);
      if (b && !NO_TEXT_SHAPES.has(b.shape ?? '')) editBoxText(b);
    } else if (gType === 'arrow' || gType === 'alabel') {
      const a = arrowById(gId);
      if (a) {
        setSelection({ type: 'arrow', id: a.id });
        editArrowLabel(a);
      }
    } else if (gType === 'tag') {
      const t = tagById(gId);
      if (t) editTagLabel(t);
    }
    return;
  }

  if (!g) {
    if (!e.shiftKey) clearSelection();
    render();
    marquee(e);
    return;
  }

  if (gType === 'resize') {
    const b = boxById(gId)!;
    const ow = b.w,
      oh = b.h;
    const min = b.shape === 'dot' ? 4 : b.shape === 'sum' || b.shape === 'mul' ? 16 : 0;
    drag(e, (dx, dy) => {
      // small shapes are resized freely (a 10 px point would snap to 10 / 15 only)
      const sz = (v: number) => (min ? Math.round(v) : snap(v));
      b.w = Math.max(min || 40, sz(ow + dx));
      b.h = Math.max(min || 30, sz(oh + dy));
    });
    return;
  }

  if (gType === 'ep') {
    const a = arrowById(gId)!;
    const end = g.dataset.end as 'from' | 'to';
    const b = boxById(end === 'from' ? a.from : a.to)!;
    if (isAnchor(b)) {
      // a free end is moved itself (other lines on the same point follow)
      const c0 = center(b);
      drag(e, (dx, dy) => {
        b.x = snap(c0.x + dx) - b.w / 2;
        b.y = snap(c0.y + dy) - b.h / 2;
      });
      return;
    }
    const key = end === 'from' ? 'fromOff' : 'toOff';
    const pts = arrowRoute(a, boxById(a.from)!, boxById(a.to)!).pts;
    const p0 = end === 'from' ? pts[0] : pts[pts.length - 1];
    const ox = p0.x - b.x,
      oy = p0.y - b.y;
    drag(e, (dx, dy) => {
      a[key] = { dx: snap(ox + dx), dy: snap(oy + dy) };
    });
    return;
  }

  if (gType === 'alabel') {
    const a = arrowById(gId);
    if (!a) return;
    if (e.shiftKey) {
      toggleSelection('arrow', a.id);
      render();
      return;
    }
    setSelection({ type: 'arrow', id: a.id });
    render();
    const ox = a.ldx ?? 0,
      oy = a.ldy ?? 0;
    drag(e, (dx, dy) => {
      a.ldx = Math.round(ox + dx);
      a.ldy = Math.round(oy + dy);
    });
    return;
  }

  if (gType === 'curvegrip') {
    const a = arrowById(gId)!;
    const cg = arrowCurve(a, boxById(a.from)!, boxById(a.to)!);
    if (!cg) return;
    const mid = { x: (cg.p0.x + cg.p1.x) / 2, y: (cg.p0.y + cg.p1.y) / 2 };
    const p0 = pt(e);
    const off0 = (p0.x - mid.x) * cg.n.x + (p0.y - mid.y) * cg.n.y;
    drag(e, (dx, dy) => {
      // the arc's middle sits at k*len/2 from the chord: dragging it sets k directly
      const off = off0 + dx * cg.n.x + dy * cg.n.y;
      a.curve = Math.round(((2 * off) / cg.len) * 100) / 100;
    });
    return;
  }

  if (gType === 'bend') {
    const a = arrowById(gId)!;
    const axis = g.dataset.axis as 'x' | 'y';
    const bg = bendGeom(a, boxById(a.from)!, boxById(a.to)!);
    if (!bg) return;
    drag(e, (dx, dy) => {
      const v = snap(bg.v0 + (axis === 'x' ? dx : dy));
      a.bend = { axis, t: (v - bg.v1) / bg.span };
    });
    return;
  }

  const type = gType as ElType;
  if (e.shiftKey) {
    toggleSelection(type, gId);
    render();
    return;
  }
  if (!isSelected(type, gId)) setSelection({ type, id: gId });
  else selection = { type, id: gId };
  render();

  if (type === 'box' || type === 'tag') {
    const movers: Mover[] = selectedBoxes().map((b) => ({ b, ox: b.x, oy: b.y }));
    const movingIds = new Set(movers.map((o) => o.b.id));
    // tags of moving boxes follow by themselves (dx/dy are relative); only free tags move here
    const freeTags = multi
      .filter((s) => s.type === 'tag')
      .map((s) => tagById(s.id))
      .filter((t): t is Tag => !!t && !movingIds.has(t.boxId))
      .map((t) => ({ t, odx: t.dx, ody: t.dy }));
    const statics = state.boxes.filter((b) => !movingIds.has(b.id));
    drag(e, (dx, dy, ev) => {
      const r = smartAdjust(movers, dx, dy, statics, { enabled: smartGuidesOn && !ev.altKey, tol: 6 / zoom });
      guideLines = r.lines;
      guideSpans = r.spans;
      for (const o of movers) {
        o.b.x = o.ox + r.dx;
        o.b.y = o.oy + r.dy;
      }
      for (const o of freeTags) {
        o.t.dx = o.odx + dx;
        o.t.dy = o.ody + dy;
      }
    });
  }
});

/** Rubber-band selection on empty canvas (new): selects boxes and tags fully inside. */
function marquee(e0: MouseEvent) {
  const p0 = pt(e0);
  const base = e0.shiftKey ? multi.slice() : [];
  let rect: SVGRectElement | null = null;
  const move = (ev: MouseEvent) => {
    const p = pt(ev);
    const x1 = Math.min(p0.x, p.x),
      y1 = Math.min(p0.y, p.y),
      x2 = Math.max(p0.x, p.x),
      y2 = Math.max(p0.y, p.y);
    if (!rect && x2 - x1 < 4 && y2 - y1 < 4) return;
    const inside = (bx: number, by: number, bw: number, bh: number) =>
      bx >= x1 && by >= y1 && bx + bw <= x2 && by + bh <= y2;
    const hit: Sel[] = state.boxes.filter((b) => inside(b.x, b.y, b.w, b.h)).map((b) => ({ type: 'box', id: b.id }));
    for (const t of state.tags) {
      const b = boxById(t.boxId);
      if (b && inside(b.x + t.dx - 1, b.y + t.dy - 1, 2, 2)) hit.push({ type: 'tag', id: t.id });
    }
    multi = [...base, ...hit.filter((h) => !base.some((s) => s.type === h.type && s.id === h.id))];
    selection = multi[multi.length - 1] || null;
    render();
    rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('class', 'marquee');
    rect.setAttribute('x', String(x1));
    rect.setAttribute('y', String(y1));
    rect.setAttribute('width', String(x2 - x1));
    rect.setAttribute('height', String(y2 - y1));
    svg.appendChild(rect);
  };
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    if (rect) render();
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

// ---------- in-place text editors ----------
function overlayEditor(
  el: HTMLTextAreaElement | HTMLInputElement,
  initial: string,
  onCommit: (v: string) => void,
  enterCommits: boolean
) {
  el.className = 'overlay-edit';
  el.value = initial;
  let done = false,
    cancel = false,
    ready = false;
  const commit = () => {
    if (done) return;
    done = true;
    if (!cancel && el.value !== initial) {
      pushUndo();
      onCommit(el.value);
    }
    el.remove();
    render();
  };
  // the editor is created during mousedown, whose default focus handling blurs it once later;
  // blurs before it is armed are ignored and focus is restored on the next tick
  const arm = () => (ready = true);
  el.addEventListener('blur', () => {
    if (ready) commit();
  });
  el.addEventListener('input', arm);
  el.addEventListener('keydown', (ev) => {
    const k = ev as KeyboardEvent;
    if (k.key === 'Escape') {
      cancel = true;
      ready = true;
      el.blur();
    } else if (k.key === 'Enter' && (enterCommits || k.ctrlKey || k.metaKey)) {
      ev.preventDefault();
      ready = true;
      el.blur();
    } else arm();
    ev.stopPropagation();
  });
  wrap.appendChild(el);
  el.focus();
  el.select();
  setTimeout(() => {
    if (!done && document.activeElement !== el) {
      el.focus();
      el.select();
    }
    arm();
  }, 0);
}

function editBoxText(b: Box) {
  const ta = document.createElement('textarea');
  Object.assign(ta.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  overlayEditor(ta, b.text, (v) => (b.text = v), false);
}

function editTagLabel(tg: Tag) {
  const b = boxById(tg.boxId);
  if (!b) return;
  const inp = document.createElement('input');
  Object.assign(inp.style, {
    left: b.x + tg.dx - 35 + 'px',
    top: b.y + tg.dy - 14 + 'px',
    width: '70px',
    height: '28px',
    paddingTop: '0'
  });
  overlayEditor(inp, tg.label, (v) => (tg.label = v), true);
}

function editArrowLabel(a: Arrow) {
  const s = boxById(a.from),
    t = boxById(a.to);
  if (!s || !t) return;
  const pos = arrowLabelPos(a, arrowRoute(a, s, t).pts);
  const w = 160;
  const inp = document.createElement('input');
  Object.assign(inp.style, {
    left: (pos.anchor === 'start' ? pos.x : pos.anchor === 'end' ? pos.x - w : pos.x - w / 2) + 'px',
    top: pos.y - 14 + 'px',
    width: w + 'px',
    height: '28px',
    paddingTop: '0'
  });
  inp.placeholder = '신호 이름 ($…$ = 수식)';
  overlayEditor(
    inp,
    a.label ?? '',
    (v) => {
      if (v) a.label = v;
      else delete a.label;
    },
    true
  );
}

// ---------- toolbar actions ----------
const SHAPE_DEFAULTS: Record<string, { w: number; h: number }> = {
  rect: { w: 160, h: 60 },
  round: { w: 160, h: 60 },
  diamond: { w: 160, h: 90 },
  cylinder: { w: 140, h: 90 },
  cloud: { w: 190, h: 120 },
  person: { w: 120, h: 130 },
  text: { w: 180, h: 40 },
  circle: { w: 90, h: 90 },
  sum: { w: 40, h: 40 },
  mul: { w: 40, h: 40 },
  triangle: { w: 120, h: 100 },
  dot: { w: 10, h: 10 },
  plot: { w: 380, h: 140 },
  parallelogram: { w: 170, h: 60 },
  trapezoid: { w: 160, h: 70 },
  hexagon: { w: 170, h: 70 },
  pentagon: { w: 110, h: 100 },
  octagon: { w: 100, h: 100 },
  star: { w: 110, h: 105 },
  blockarrow: { w: 150, h: 60 },
  document: { w: 150, h: 80 },
  terminal: { w: 150, h: 50 },
  predefined: { w: 170, h: 60 },
  delay: { w: 130, h: 70 },
  cube: { w: 140, h: 100 },
  note: { w: 150, h: 90 },
  resistor: { w: 120, h: 30 },
  capacitor: { w: 80, h: 50 },
  inductor: { w: 120, h: 30 },
  diode: { w: 90, h: 40 },
  battery: { w: 80, h: 60 },
  ground: { w: 50, h: 50 },
  antenna: { w: 50, h: 70 }
};

/** Starting text of a new box of each shape. */
function initialText(shape: Shape | 'text'): string {
  switch (shape) {
    case 'text':
      return '텍스트';
    case 'cloud':
      return '네트워크';
    case 'plot':
      return 'sin(t) + 0.3sin(7t) + 0.2noise(6t)';
    case 'terminal':
      return '시작';
    case 'document':
      return '문서';
    case 'parallelogram':
      return '입출력';
    case 'blockarrow':
    case 'pentagon':
    case 'octagon':
    case 'star':
    case 'cube':
    case 'note':
    case 'delay':
      return '';
    case 'person':
    case 'circle':
    case 'sum':
    case 'mul':
    case 'triangle':
    case 'dot':
      return '';
    default:
      if (ELECTRIC_SHAPES.includes(shape as Shape)) return '';
      return '블록';
  }
}

/** Where new elements go: the top-left of the visible area, cascading. */
function viewOrigin() {
  return { x: scroller.scrollLeft / zoom, y: scroller.scrollTop / zoom };
}

function addBox(shape: Shape | 'text' = 'rect') {
  pushUndo();
  const n = state.boxes.length;
  const d = SHAPE_DEFAULTS[shape] || SHAPE_DEFAULTS.rect;
  const isText = shape === 'text';
  const o = viewOrigin();
  const b: Box = {
    id: uid(),
    x: snap(o.x + 80 + (n % 5) * 30),
    y: snap(o.y + 80 + (n % 5) * 30),
    w: d.w,
    h: d.h,
    text: initialText(shape),
    shape: isText ? 'rect' : shape,
    z: nextZ()
  };
  if (isText) b.noFrame = true;
  if (shape === 'plot') {
    b.xLabel = '$t$';
    b.yLabel = '$x(t)$';
  }
  state.boxes.push(b);
  setSelection({ type: 'box', id: b.id });
  render();
}

const IMG_MAX = 700;

function insertImage(dataURL: string, at?: { x: number; y: number }) {
  const im = new Image();
  im.onload = () => {
    const k = Math.min(1, IMG_MAX / Math.max(im.naturalWidth, im.naturalHeight));
    pushUndo();
    const id = putImage(dataURL);
    const o = viewOrigin();
    const p = at || { x: o.x + 120, y: o.y + 120 };
    const b: Box = {
      id: uid(),
      x: snap(p.x),
      y: snap(p.y),
      w: Math.max(20, Math.round(im.naturalWidth * k)),
      h: Math.max(20, Math.round(im.naturalHeight * k)),
      text: '',
      shape: 'image',
      imgId: id,
      origImgId: id,
      z: nextZ()
    };
    state.boxes.push(b);
    setSelection({ type: 'box', id: b.id });
    render();
  };
  im.onerror = () => status('이미지를 읽을 수 없습니다.');
  im.src = dataURL;
}

async function pickImageFile() {
  const d = await api()?.loadImage();
  if (d) insertImage(d);
}

function tolerance() {
  return clamp(parseInt($<HTMLInputElement>('tol').value, 10) || 0, 0, 255);
}

/** Makes every pixel close to the clicked colour transparent (as a new image, so undo works). */
function makeColorTransparent(b: Box, px: number, py: number) {
  const src = b.imgId ? imageStore.get(b.imgId) : undefined;
  if (!src) return;
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const cx = c.getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(im, 0, 0);
    const ix = clamp(Math.floor(((px - b.x) / b.w) * c.width), 0, c.width - 1);
    const iy = clamp(Math.floor(((py - b.y) / b.h) * c.height), 0, c.height - 1);
    const img = cx.getImageData(0, 0, c.width, c.height);
    const a = img.data;
    const o = (iy * c.width + ix) * 4;
    if (a[o + 3] === 0) {
      status('이미 투명한 지점입니다.');
      return;
    }
    const tr = a[o],
      tg = a[o + 1],
      tb = a[o + 2];
    const tol = tolerance();
    const lim = tol * tol * 3;
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] === 0) continue;
      const dr = a[i] - tr,
        dg = a[i + 1] - tg,
        db = a[i + 2] - tb;
      if (dr * dr + dg * dg + db * db <= lim) {
        a[i + 3] = 0;
        n++;
      }
    }
    if (!n) {
      status('바뀐 픽셀이 없습니다. 허용오차를 올려 보세요.');
      return;
    }
    cx.putImageData(img, 0, 0);
    pushUndo();
    b.imgId = putImage(c.toDataURL('image/png'));
    render();
    status(`rgb(${tr},${tg},${tb}) ±${tol} → ${n.toLocaleString()}픽셀 투명 처리`);
  };
  im.onerror = () => status('이미지를 다시 읽지 못했습니다.');
  im.src = src;
}

function restoreImages() {
  const bs = selectedBoxes().filter((b) => b.shape === 'image' && b.origImgId && b.imgId !== b.origImgId);
  if (!bs.length) return;
  pushUndo();
  for (const b of bs) b.imgId = b.origImgId;
  render();
  status('원본 이미지로 되돌렸습니다.');
}

function nextLabel(): string {
  const used = new Set(state.tags.map((t) => t.label));
  let n = 100;
  while (used.has(String(n))) n += 10;
  return String(n);
}

function addTag() {
  if (!selection) return;
  if (selection.type === 'arrow') return addArrowTag(selection.id);
  if (selection.type !== 'box') return;
  const b = boxById(selection.id);
  if (!b || isAnchor(b)) return;
  pushUndo();
  const tg: Tag = { id: uid(), boxId: b.id, label: nextLabel(), dx: b.w + 45, dy: -18, z: nextZ() };
  state.tags.push(tg);
  setSelection({ type: 'tag', id: tg.id });
  render();
}

/**
 * A numeral on a line: the leader points at the arrow. The tag keeps `boxId` = the arrow's start
 * box (dx / dy relative to it as usual), so the original app still opens it.
 */
function addArrowTag(arrowId: number) {
  const a = arrowById(arrowId);
  const s = a && boxById(a.from),
    t = a && boxById(a.to);
  if (!a || !s || !t) return;
  pushUndo();
  const mid = polylineMidpoint(arrowRoute(a, s, t).pts);
  const tg: Tag = {
    id: uid(),
    boxId: s.id,
    arrowId: a.id,
    label: nextLabel(),
    dx: Math.round(mid.x + 40 - s.x),
    dy: Math.round(mid.y - 40 - s.y),
    z: nextZ()
  };
  state.tags.push(tg);
  setSelection({ type: 'tag', id: tg.id });
  render();
}

/** Solid ⇄ dashed: boxes become borders without shadow / fill; arrows become dashed lines. */
function toggleDash() {
  const boxes = shapeBoxes();
  const arrows = selectedArrows();
  if (!boxes.length && !arrows.length) return;
  pushUndo();
  const els = [...boxes, ...arrows];
  const to = !els.every((e) => e.dash);
  for (const b of boxes) {
    if (to) {
      b.dash = true;
      delete b.noFrame;
      delete b.hatch;
    } else delete b.dash;
  }
  for (const a of arrows) {
    if (to) a.dash = true;
    else delete a.dash;
  }
  render();
}

function toggleFrame() {
  const boxes = shapeBoxes();
  if (!boxes.length) return;
  pushUndo();
  const to = !boxes.every((b) => b.noFrame);
  for (const b of boxes) {
    if (to) {
      b.noFrame = true;
      delete b.dash;
    } else delete b.noFrame;
  }
  render();
}

const FILL_CYCLE: (Box['hatch'] | null)[] = [null, true, 'dot'];
function cycleHatch() {
  const boxes = shapeBoxes();
  if (!boxes.length) return;
  pushUndo();
  const cur = boxes.every((b) => b.hatch === boxes[0].hatch) ? boxes[0].hatch || null : null;
  const next = FILL_CYCLE[(FILL_CYCLE.indexOf(cur) + 1) % FILL_CYCLE.length];
  for (const b of boxes) {
    if (next) {
      b.hatch = next;
      delete b.dash;
      delete b.noFrame;
    } else delete b.hatch;
  }
  status(next === true ? '채움: 빗금' : next === 'dot' ? '채움: 점무늬' : '채움: 흰칠');
  render();
}

function toggleMath() {
  const boxes = shapeBoxes();
  if (!boxes.length) return;
  pushUndo();
  const to = !boxes.every((b) => b.math);
  for (const b of boxes) {
    if (to) b.math = true;
    else delete b.math;
  }
  render();
}

const HEAD_NAMES: Record<string, string> = {
  end: '화살촉: 끝',
  both: '화살촉: 양쪽',
  none: '화살촉: 없음 (연결선)',
  start: '화살촉: 시작'
};

/** Arrow heads: end → both → none → start → end. */
function cycleHead() {
  const arrows = selectedArrows();
  if (!arrows.length) return;
  pushUndo();
  const cur = arrows[0].head || 'end';
  const next = ARROW_HEADS[(ARROW_HEADS.indexOf(cur) + 1) % ARROW_HEADS.length];
  for (const a of arrows) {
    if (next === 'end') delete a.head;
    else a.head = next;
  }
  status(HEAD_NAMES[next]);
  render();
}

/** In-page text prompt (window.prompt is not available in Electron); empty input is allowed. */
function promptText(title: string, initial: string): Promise<string | null> {
  const dlg = $<HTMLDialogElement>('prompt-dialog');
  const input = $<HTMLInputElement>('prompt-input');
  $('prompt-title').textContent = title;
  input.value = initial;
  return new Promise((resolve) => {
    const onClose = () => {
      dlg.removeEventListener('close', onClose);
      resolve(dlg.returnValue === 'ok' ? input.value : null);
    };
    dlg.addEventListener('close', onClose);
    dlg.returnValue = '';
    dlg.showModal();
    input.select();
  });
}

/** Graph axis names: "horizontal | vertical | origin", `$…$` = LaTeX. */
async function editAxisNames() {
  const b = selectedBoxes().find((x) => x.shape === 'plot');
  if (!b) return;
  const cur = [b.xLabel ?? '', b.yLabel ?? '', b.oLabel ?? ''].join(' | ');
  const v = await promptText('축 이름: 가로축 | 세로축 | 원점  (예: $t$ | $x(t)$ | O, $…$ = 수식)', cur);
  if (v === null) return;
  const [xl = '', yl = '', ol = ''] = v.split('|').map((x) => x.trim());
  pushUndo();
  for (const [k, val] of [
    ['xLabel', xl],
    ['yLabel', yl],
    ['oLabel', ol]
  ] as const) {
    if (val) b[k] = val;
    else delete b[k];
  }
  render();
}

/** Graph horizontal axis: middle (signal) ⇄ bottom (coordinate plane). */
function toggleOrigin() {
  const plots = selectedBoxes().filter((b) => b.shape === 'plot');
  if (!plots.length) return;
  pushUndo();
  const toBottom = !plots.every((b) => b.origin === 'bottom');
  for (const b of plots) {
    if (toBottom) b.origin = 'bottom';
    else delete b.origin;
  }
  status(toBottom ? '가로축: 아래 (좌표 평면)' : '가로축: 가운데 (신호 파형)');
  render();
}

function resetEndpoints() {
  const arrows = selectedArrows().filter((a) => a.fromOff || a.toOff || a.bend || a.curve !== undefined);
  if (!arrows.length) return;
  pushUndo();
  for (const a of arrows) {
    delete a.fromOff;
    delete a.toOff;
    delete a.bend;
    delete a.curve;
  }
  render();
}

const STYLE_CYCLE: NonNullable<Arrow['style']>[] = ['straight', 'ortho', 'curve'];
const STYLE_NAMES: Record<string, string> = { straight: '직선', ortho: '직각', curve: '곡선' };

/** Line style of the selected arrows: straight -> orthogonal -> curve -> straight. */
function toggleStyle() {
  const arrows = selectedArrows();
  if (!arrows.length) return;
  pushUndo();
  const cur = arrows[0].style ?? 'straight';
  const to = STYLE_CYCLE[(STYLE_CYCLE.indexOf(cur) + 1) % STYLE_CYCLE.length];
  for (const a of arrows) a.style = to;
  lastArrowStyle = to;
  status(`선 모양: ${STYLE_NAMES[to]}`);
  render();
}

function deleteSelection() {
  if (!multi.length) return;
  pushUndo();
  const boxIds = new Set(multi.filter((s) => s.type === 'box').map((s) => s.id));
  const arrowIds = new Set(multi.filter((s) => s.type === 'arrow').map((s) => s.id));
  const tagIds = new Set(multi.filter((s) => s.type === 'tag').map((s) => s.id));
  state.boxes = state.boxes.filter((b) => !boxIds.has(b.id));
  state.arrows = state.arrows.filter((a) => !arrowIds.has(a.id) && !boxIds.has(a.from) && !boxIds.has(a.to));
  const arrowsLeft = new Set(state.arrows.map((a) => a.id));
  state.tags = state.tags.filter(
    (t) => !tagIds.has(t.id) && !boxIds.has(t.boxId) && (t.arrowId === undefined || arrowsLeft.has(t.arrowId))
  );
  pruneAnchors();
  clearSelection();
  render();
}

/** Turns the selected shapes 90° clockwise inside their frames (0 → 90 → 180 → 270 → 0). */
function rotateSelection() {
  const boxes = shapeBoxes();
  if (!boxes.length) return;
  pushUndo();
  for (const b of boxes) {
    const r = ROTATIONS[(ROTATIONS.indexOf(b.rot ?? 0) + 1) % ROTATIONS.length];
    if (r) b.rot = r;
    else delete b.rot;
  }
  status(`회전: ${boxes[0].rot ?? 0}°`);
  render();
}

function pageRotLabel(): string {
  const r = state.pageRot ?? 0;
  return r ? `용지 ${r}°` : '용지 그대로';
}

/** Whole-drawing rotation for export: none → 90° → 270° (saved in the drawing). */
function cyclePageRotation() {
  pushUndo();
  const r = PAGE_ROTATIONS[(PAGE_ROTATIONS.indexOf(state.pageRot ?? 0) + 1) % PAGE_ROTATIONS.length];
  if (r) state.pageRot = r;
  else delete state.pageRot;
  status(r ? `내보낼 때 도면 전체를 ${r}° 돌립니다 (화면은 그대로).` : '용지 회전 없음');
  render();
}

function reorderSelection(dir: 'front' | 'back') {
  ensureZ(state);
  const els = selectedElements();
  if (!els.length) return;
  pushUndo();
  els.sort((p, q) => (p.z ?? 0) - (q.z ?? 0));
  if (dir === 'front') {
    let z = zTop() + 1;
    for (const el of els) el.z = z++;
  } else {
    let z = zBottom() - els.length;
    for (const el of els) el.z = z++;
  }
  render();
}

function arrange(cmd: AlignMode | 'distribute-h' | 'distribute-v') {
  const boxes = shapeBoxes();
  const need = cmd.startsWith('distribute') ? 3 : 2;
  if (boxes.length < need) {
    status(need === 3 ? '등간격 분배는 박스를 3개 이상 선택하세요.' : '정렬은 박스를 2개 이상 선택하세요.');
    return;
  }
  pushUndo();
  if (cmd === 'distribute-h') distributeBoxes(boxes, 'x');
  else if (cmd === 'distribute-v') distributeBoxes(boxes, 'y');
  else alignBoxes(boxes, cmd);
  render();
}

// ---------- font size ----------
const FS_MIN = 8,
  FS_MAX = 120;
function fontTargets(): (Box | Tag | Arrow)[] {
  return selectedElements().filter(
    (el): el is Box | Tag | Arrow => !NO_TEXT_SHAPES.has((el as Box).shape ?? '') && ('text' in el || 'label' in el)
  );
}
function changeFontSize(delta: number) {
  const els = fontTargets();
  if (!els.length) return;
  pushUndo();
  for (const el of els) el.fs = clamp(fsOf(el) + delta, FS_MIN, FS_MAX);
  render();
}
function resetFontSize() {
  const els = fontTargets();
  if (!els.length) return;
  pushUndo();
  for (const el of els) delete el.fs;
  render();
}
function fontLabel() {
  const els = fontTargets();
  if (!els.length) return '-';
  const sizes = new Set(els.map(fsOf));
  return sizes.size === 1 ? String([...sizes][0]) : '혼합';
}

// ---------- arrow size ----------
function changeArrowSize(delta: number) {
  const arrows = selectedArrows();
  if (!arrows.length) return;
  pushUndo();
  for (const a of arrows) a.lw = clamp(arrowWidth(a) + delta, ARROW_WIDTH_MIN, ARROW_WIDTH_MAX);
  render();
}
function resetArrowSize() {
  const arrows = selectedArrows();
  if (!arrows.length) return;
  pushUndo();
  for (const a of arrows) delete a.lw;
  render();
}
function arrowSizeLabel() {
  const arrows = selectedArrows();
  if (!arrows.length) return '-';
  const sizes = new Set(arrows.map(arrowWidth));
  return sizes.size === 1 ? String([...sizes][0]) : '혼합';
}

// ---------- nudge with arrow keys ----------
let lastNudge = 0;
function nudge(dx: number, dy: number) {
  const boxes = selectedBoxes();
  const ids = new Set(boxes.map((b) => b.id));
  const tags = multi
    .filter((s) => s.type === 'tag')
    .map((s) => tagById(s.id))
    .filter((t): t is Tag => !!t && !ids.has(t.boxId));
  if (!boxes.length && !tags.length) return;
  const now = Date.now();
  if (now - lastNudge > 800) pushUndo(); // a burst of key presses is one undo step
  lastNudge = now;
  for (const b of boxes) {
    b.x += dx;
    b.y += dy;
  }
  for (const t of tags) {
    t.dx += dx;
    t.dy += dy;
  }
  render();
}

// ---------- clipboard ----------
// In-app clipboard: the selected boxes with the arrows between them and their tags, so a group
// pastes as a unit. The last thing copied wins: a screenshot copied afterwards pastes as an image.
interface Clip {
  boxes: Box[];
  arrows: Arrow[];
  tags: Tag[];
  count: number;
}
let clip: Clip | null = null;
let sysClipSeen: string | null = null;

const clipFingerprint = (d: string | null) => (d ? d.length + '|' + d.slice(0, 64) + '|' + d.slice(-64) : null);

async function systemClipImage(): Promise<string | null> {
  return (await api()?.clipboardImage()) ?? null;
}

async function copySelection(): Promise<boolean> {
  const boxes = selectedBoxes();
  const ids = new Set(boxes.map((b) => b.id));
  // a selected free line brings its free ends, so it is copied with the boxes around it
  for (const a of selectedArrows()) {
    for (const end of [a.from, a.to]) {
      const b = boxById(end);
      if (b && isAnchor(b) && !ids.has(end)) {
        boxes.push(b);
        ids.add(end);
      }
    }
  }
  const tagSel = new Set(multi.filter((s) => s.type === 'tag').map((s) => s.id));
  const tags = state.tags.filter((t) => ids.has(t.boxId) || tagSel.has(t.id));
  // arrows whose both ends are copied go along, so a copied group keeps its connections
  const arrows = state.arrows.filter((a) => ids.has(a.from) && ids.has(a.to));
  if (!boxes.length && !tags.length) return false;
  sysClipSeen = clipFingerprint(await systemClipImage());
  clip = JSON.parse(JSON.stringify({ boxes, arrows, tags, count: 0 })) as Clip;
  // images travel with the clip (the store keeps bodies; ids stay valid inside this window)
  status(`${boxes.length + tags.length}개 복사`);
  return true;
}

async function cutSelection() {
  if (await copySelection()) deleteSelection();
}

async function pasteClipboard(forceImage: boolean) {
  const d = await systemClipImage();
  const fresh = d && clipFingerprint(d) !== sysClipSeen;
  if (d && (forceImage || fresh || !clip)) {
    insertImage(d);
    return;
  }
  if (!clip) return;
  pushUndo();
  clip.count++;
  const off = 20 * clip.count;
  const map = new Map<number, number>();
  const sel: Sel[] = [];
  for (const b of clip.boxes) {
    const nb: Box = { ...JSON.parse(JSON.stringify(b)), id: uid(), x: b.x + off, y: b.y + off, z: nextZ() };
    map.set(b.id, nb.id);
    state.boxes.push(nb);
    sel.push({ type: 'box', id: nb.id });
  }
  const arrowMap = new Map<number, number>();
  for (const a of clip.arrows) {
    const na: Arrow = {
      ...JSON.parse(JSON.stringify(a)),
      id: uid(),
      from: map.get(a.from)!,
      to: map.get(a.to)!,
      z: nextZ()
    };
    if (na.via) na.via = na.via.map((p) => ({ x: p.x + off, y: p.y + off }));
    arrowMap.set(a.id, na.id);
    state.arrows.push(na);
    sel.push({ type: 'arrow', id: na.id });
  }
  for (const t of clip.tags) {
    const onCopied = map.has(t.boxId);
    if (!onCopied && !boxById(t.boxId)) continue;
    const nt: Tag = {
      ...t,
      id: uid(),
      boxId: onCopied ? map.get(t.boxId)! : t.boxId,
      dx: onCopied ? t.dx : t.dx + off,
      dy: onCopied ? t.dy : t.dy + off,
      label: nextLabel(),
      z: nextZ()
    };
    if (t.arrowId !== undefined) {
      const na = arrowMap.get(t.arrowId);
      if (na !== undefined) nt.arrowId = na;
      else if (onCopied || !arrowById(t.arrowId)) delete nt.arrowId;
    }
    state.tags.push(nt);
    sel.push({ type: 'tag', id: nt.id });
  }
  multi = sel;
  selection = sel[0] || null;
  render();
}

// ---------- open / save / export ----------
async function save(saveAs = false, closeAfter = false): Promise<boolean> {
  const a = api();
  if (!a) return false;
  const res = await a.save(serialize(), saveAs);
  if (!res) return false;
  currentPath = res.path;
  markSaved();
  for (const l of pathListeners) l(currentPath);
  status(`저장: ${res.name}`);
  if (closeAfter) {
    // let the throttled clean state reach the main process before closing
    if (docStateTimer) clearTimeout(docStateTimer);
    docStateTimer = null;
    lastDocState = { dirty: false, empty: isEmptyState(state) };
    a.setDocState(lastDocState);
    a.closeWindow();
  }
  return true;
}

/** Replaces the drawing with file text. Returns false (with a message) when it is not a drawing. */
function applyLoaded(text: string, name?: string): boolean {
  try {
    const { state: s, images, warnings } = parsePbd(text);
    adoptImages(images);
    state = s;
    history.clear();
    clearSelection();
    arrowMode = false;
    arrowSource = null;
    arrowSourcePt = null;
    chainArrow = null;
    pickMode = false;
    clearGuides();
    render();
    markSaved();
    if (warnings.length) {
      console.warn(warnings.join('\n'));
      status(`${name ?? '도면'}: 경고 ${warnings.length}건 — ${warnings[0]}`, 8000);
    } else if (name) status(`열기: ${name}`);
    return true;
  } catch (e) {
    const msg = e instanceof PbdError ? e.message : String(e);
    alert(`파일을 읽을 수 없습니다.\n${msg}`);
    return false;
  }
}

/** A standalone SVG of the drawing (no selection, guides or handles), cropped to the content. */
function renderSVGString(): string {
  const prev = svg.innerHTML;
  svg.innerHTML = renderScene(state, exportCtx({ imageHref, textWidth, math: mathFragment }));
  const bb = svg.getBBox();
  let inner = svg.innerHTML;
  svg.innerHTML = prev;
  // blob URLs do not resolve inside a standalone SVG: put the data URLs back for export
  for (const [id, u] of blobUrls) {
    if (inner.includes(u)) inner = inner.split(u).join(imageStore.get(id) ?? '');
  }
  const m = 20;
  const x = bb.x - m,
    y = bb.y - m,
    w = bb.width + 2 * m,
    h = bb.height + 2 * m;
  const rot = state.pageRot ?? 0;
  if (rot === 90 || rot === 270) {
    // the whole drawing turned for a portrait page: 90° = clockwise, 270° = counter-clockwise
    const t =
      rot === 90
        ? `translate(${h} 0) rotate(90) translate(${-x} ${-y})`
        : `translate(0 ${w}) rotate(-90) translate(${-x} ${-y})`;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${h} ${w}" width="${h}" height="${w}" font-family="${esc(FONT)}">` +
      `<rect x="0" y="0" width="${h}" height="${w}" fill="white"/>` +
      `<g transform="${t}">${inner}</g>` +
      `</svg>`
    );
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" font-family="${esc(FONT)}">` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white"/>` +
    inner +
    `</svg>`
  );
}

function renderPNGDataURL(scale: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const str = renderSVGString();
    const vb = /viewBox="([^"]+)"/.exec(str)![1].split(' ').map(Number);
    const w = vb[2],
      h = vb[3];
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale);
      c.height = Math.round(h * scale);
      const cx = c.getContext('2d')!;
      cx.scale(scale, scale);
      cx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
  });
}

async function exportImage(kind: ExportKind, scale = 3) {
  if (!state.boxes.length) {
    status('내보낼 도형이 없습니다.');
    return;
  }
  const data = kind === 'svg' ? renderSVGString() : await renderPNGDataURL(scale);
  if (await api()?.exportImage(kind, data))
    status(kind === 'svg' ? 'SVG로 내보냈습니다.' : `PNG(${scale}×)로 내보냈습니다.`);
}

// ---------- zoom ----------
function setZoom(z: number, clientX?: number, clientY?: number) {
  z = clamp(Math.round(z * 100) / 100, ZOOM_MIN, ZOOM_MAX);
  if (z === zoom) return;
  const r = scroller.getBoundingClientRect();
  const vx = clientX == null ? r.width / 2 : clientX - r.left;
  const vy = clientY == null ? r.height / 2 : clientY - r.top;
  const cx = (scroller.scrollLeft + vx) / zoom;
  const cy = (scroller.scrollTop + vy) / zoom;
  zoom = z;
  wrap.style.setProperty('zoom', String(z));
  $('zoom-label').textContent = Math.round(z * 100) + '%';
  scroller.scrollLeft = cx * z - vx;
  scroller.scrollTop = cy * z - vy;
}

/** Zooms so the whole drawing fits the window (new). */
function zoomFit() {
  const b = boundsOf(state.boxes);
  if (!b) {
    setZoom(1);
    return;
  }
  const ext = contentExtent(state, textWidth);
  const x1 = Math.max(0, b.x1 - 60),
    y1 = Math.max(0, b.y1 - 80),
    x2 = Math.max(b.x2, ext.w) + 60,
    y2 = Math.max(b.y2, ext.h) + 60;
  const r = scroller.getBoundingClientRect();
  const z = clamp(Math.min(r.width / (x2 - x1), r.height / (y2 - y1)), ZOOM_MIN, 2);
  setZoom(z);
  scroller.scrollLeft = x1 * zoom;
  scroller.scrollTop = y1 * zoom;
}

scroller.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY);
  },
  { passive: false }
);

// ---------- drag & drop ----------
for (const el of [window, wrap]) el.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  const a = api();
  for (const f of files.filter((f) => /\.(pbd|json)$/i.test(f.name))) {
    const p = a?.pathForFile(f);
    if (p) void a!.openPath(p);
  }
  const img = files.find((f) => /^image\//.test(f.type));
  if (!img) return;
  const p = pt(e);
  const r = new FileReader();
  r.onload = () => insertImage(String(r.result), { x: p.x - 20, y: p.y - 20 });
  r.readAsDataURL(img);
});

// ---------- keyboard ----------
const isEditable = (el: Element | null) =>
  !!el &&
  (el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'button') ||
    (el as HTMLElement).isContentEditable);

window.addEventListener('keydown', (e) => {
  if (isEditable(e.target as Element)) return;
  const k = e.key;
  if (k === 'Delete' || k === 'Backspace') {
    e.preventDefault();
    deleteSelection();
  } else if (k.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    if (d && multi.length) {
      e.preventDefault();
      nudge(d[0], d[1]);
    }
  } else if (k === 'Escape') {
    if (($('shortcuts') as HTMLDialogElement).open) return;
    penMode = false;
    arrowMode = false;
    arrowSource = null;
    arrowSourcePt = null;
    chainArrow = null;
    pickMode = false;
    clearSelection();
    render();
  } else if (k === 'F2' && editTarget()) {
    e.preventDefault();
    editInPlace(editTarget()!);
  }
});

/** Menu commands; in a text field the edit commands act on the text instead of the drawing. */
async function runCommand(cmd: MenuCommand) {
  const active = document.activeElement;
  const textCmds: Partial<Record<MenuCommand, string>> = {
    undo: 'undo',
    redo: 'redo',
    cut: 'cut',
    copy: 'copy',
    paste: 'paste',
    'select-all': 'selectAll',
    delete: 'delete'
  };
  if (isEditable(active) && textCmds[cmd]) {
    // Windows / Linux already performed the native edit before the accelerator; macOS needs us to
    if (isMac) document.execCommand(textCmds[cmd]!);
    return;
  }
  switch (cmd) {
    case 'save':
      return void (await save(false));
    case 'save-as':
      return void (await save(true));
    case 'save-and-close':
      return void (await save(false, true));
    case 'export-png-3':
      return exportImage('png', 3);
    case 'export-png-2':
      return exportImage('png', 2);
    case 'export-svg':
      return exportImage('svg');
    case 'undo':
      return undo();
    case 'redo':
      return redo();
    case 'cut':
      return cutSelection();
    case 'copy':
      return void (await copySelection());
    case 'paste':
      return pasteClipboard(false);
    case 'paste-image':
      return pasteClipboard(true);
    case 'select-all':
      return selectAll();
    case 'delete':
      return deleteSelection();
    case 'insert-image':
      return pickImageFile();
    case 'align-left':
    case 'align-center':
    case 'align-right':
    case 'align-top':
    case 'align-middle':
    case 'align-bottom':
      return arrange(cmd.slice(6) as AlignMode);
    case 'distribute-h':
    case 'distribute-v':
      return arrange(cmd);
    case 'rotate':
      return rotateSelection();
    case 'page-rotate':
      return cyclePageRotation();
    case 'bring-front':
      return reorderSelection('front');
    case 'send-back':
      return reorderSelection('back');
    case 'zoom-in':
      return setZoom(zoom * 1.1);
    case 'zoom-out':
      return setZoom(zoom / 1.1);
    case 'zoom-reset':
      return setZoom(1);
    case 'zoom-fit':
      return zoomFit();
    case 'toggle-grid':
      return toggleGrid();
    case 'toggle-guides':
      return toggleGuides();
    case 'shortcuts':
      return ($('shortcuts') as HTMLDialogElement).showModal();
    default:
      return extraCommands.get(cmd)?.();
  }
}

// ---------- hooks for other UI parts (folder sidebar) ----------
const extraCommands = new Map<MenuCommand, () => unknown>();
const pathListeners: ((p: string | null) => void)[] = [];

/** Loads an opened file into this window (path tracked for the sidebar). */
function loadFile(f: OpenedFile): boolean {
  if (!applyLoaded(f.text, f.name)) return false;
  currentPath = f.path;
  for (const l of pathListeners) l(currentPath);
  return true;
}

/**
 * Before replacing the drawing: asks to save unsaved changes. Resolves false when the user
 * cancels (or the save is cancelled).
 */
async function confirmLeave(): Promise<boolean> {
  const a = api();
  if (!a || snapshot() === savedSnapshot) return true;
  const name = currentPath ? baseName(currentPath) : '제목 없음';
  const choice = await a.confirmDiscard(name);
  if (choice === 'cancel') return false;
  if (choice === 'save') return save(false);
  return true;
}

export const editorHooks = {
  loadFile,
  confirmLeave,
  get currentPath() {
    return currentPath;
  },
  onPathChange(cb: (p: string | null) => void) {
    pathListeners.push(cb);
  },
  command(cmd: MenuCommand, fn: () => unknown) {
    extraCommands.set(cmd, fn);
  },
  status
};

function toggleGrid() {
  gridOn = !gridOn;
  svg.classList.toggle('grid', gridOn);
  render();
}

function toggleGuides() {
  smartGuidesOn = !smartGuidesOn;
  clearGuides();
  render();
  status(smartGuidesOn ? '스마트 가이드 켬 (Alt를 누른 채 끌면 잠시 해제)' : '스마트 가이드 끔');
}

// ---------- wiring ----------
function wire() {
  const et = $<HTMLTextAreaElement>('edit-text');
  let pushed = false;
  et.addEventListener('focus', () => (pushed = false));
  et.addEventListener('input', () => {
    const target = editTarget();
    if (!target) return;
    if (!pushed) {
      pushUndo();
      pushed = true;
    }
    target.set(et.value);
    render();
  });
  et.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') et.blur();
    ev.stopPropagation();
  });

  const on = (id: string, fn: () => unknown) => btn(id).addEventListener('click', () => void fn());
  on('btn-box', () => addBox('rect'));
  on('btn-round', () => addBox('round'));
  on('btn-diamond', () => addBox('diamond'));
  on('btn-cyl', () => addBox('cylinder'));
  on('btn-cloud', () => addBox('cloud'));
  on('btn-person', () => addBox('person'));
  on('btn-text', () => addBox('text'));
  on('btn-circle', () => addBox('circle'));
  on('btn-sum', () => addBox('sum'));
  on('btn-mul', () => addBox('mul'));
  on('btn-triangle', () => addBox('triangle'));
  on('btn-dot', () => addBox('dot'));
  on('btn-plot', () => addBox('plot'));
  on('btn-head', cycleHead);
  on('btn-pen', () => {
    penMode = !penMode;
    arrowMode = false;
    arrowSource = null;
    arrowSourcePt = null;
    pickMode = false;
    render();
    status(penMode ? '끌어서 자유롭게 그리기. 시작점으로 돌아오면 닫힌 모양 (Escape로 끝)' : '');
  });
  const shapeSel = $<HTMLSelectElement>('sel-shape');
  shapeSel.addEventListener('change', () => {
    const v = shapeSel.value as Shape;
    shapeSel.value = '';
    if (v) addBox(v);
  });
  on('btn-rotate', rotateSelection);
  on('page-rot', cyclePageRotation);
  on('btn-axes', editAxisNames);
  on('btn-origin', toggleOrigin);
  on('btn-image', pickImageFile);
  on('btn-pick', () => {
    pickMode = !pickMode;
    arrowMode = false;
    arrowSource = null;
    arrowSourcePt = null;
    chainArrow = null;
    render();
    status(pickMode ? '이미지에서 없앨 색을 클릭하세요 (Escape로 해제)' : '');
  });
  on('btn-img-reset', restoreImages);
  on('btn-arrow', () => {
    arrowMode = !arrowMode;
    penMode = false;
    arrowSource = null;
    arrowSourcePt = null;
    chainArrow = null;
    pickMode = false;
    render();
    if (arrowMode) status('시작 도형 → 끝 도형을 차례로 클릭 (Shift+클릭: 이어서 연결)');
  });
  on('btn-tag', addTag);
  on('btn-style', toggleStyle);
  on('btn-as-down', () => changeArrowSize(-1));
  on('btn-as-up', () => changeArrowSize(1));
  on('btn-as-reset', resetArrowSize);
  on('btn-dash', toggleDash);
  on('btn-math', toggleMath);
  on('btn-hatch', cycleHatch);
  on('btn-frame', toggleFrame);
  on('btn-ep-reset', resetEndpoints);
  on('btn-fs-down', () => changeFontSize(-1));
  on('btn-fs-up', () => changeFontSize(1));
  on('btn-fs-reset', resetFontSize);
  on('btn-front', () => reorderSelection('front'));
  on('btn-back', () => reorderSelection('back'));
  on('btn-del', deleteSelection);
  on('btn-undo', undo);
  on('btn-redo', redo);
  on('btn-open', () => api()?.open());
  on('btn-save', () => save(false));
  on('btn-new', () => api()?.newWindow());
  on('btn-png', () => exportImage('png', 3));
  on('btn-guides', toggleGuides);
  on('btn-grid', toggleGrid);
  on('btn-zoom-in', () => setZoom(zoom * 1.1));
  on('btn-zoom-out', () => setZoom(zoom / 1.1));
  on('btn-zoom-fit', zoomFit);
  on('zoom-label', () => setZoom(1));
  on('btn-help', () => ($('shortcuts') as HTMLDialogElement).showModal());
  const align = $<HTMLSelectElement>('sel-align');
  align.addEventListener('change', () => {
    const v = align.value;
    align.value = '';
    if (v) void runCommand(v as MenuCommand);
  });

  const a = api();
  if (a) {
    a.onOpenFile((f) => loadFile(f));
    a.onMenu((cmd) => void runCommand(cmd));
  }
}

/** Headless render (`--render`): load a drawing, wait for MathJax if needed, return PNG / SVG. */
async function renderJob(text: string, kind: ExportKind, scale: number, rotate?: number | null): Promise<string> {
  const { state: s, images } = parsePbd(text);
  adoptImages(images);
  state = s;
  // --rotate on the command line overrides the drawing's own page rotation
  if (rotate === 0) delete state.pageRot;
  else if (rotate === 90 || rotate === 270) state.pageRot = rotate;
  clearSelection();
  const usesTex = (s: unknown) => typeof s === 'string' && /^\s*\$[\s\S]+\$\s*$/.test(s);
  if (
    state.boxes.some((b) => b.math || usesTex(b.xLabel) || usesTex(b.yLabel) || usesTex(b.oLabel)) ||
    state.tags.some((t) => usesTex(t.label)) ||
    state.arrows.some((a) => usesTex(a.label))
  )
    await whenMathReady(10000);
  render();
  await Promise.all(
    [...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => i.addEventListener('load', r)))
  );
  return kind === 'svg' ? renderSVGString() : renderPNGDataURL(scale);
}

export function start(): void {
  wire();
  render();
  // Hook for automation (KR_PATENT_SKILL render_pbd.mjs drives the app over CDP through this)
  window._app = {
    get state() {
      return state;
    },
    set state(s: PbdState & { _images?: Record<string, string> }) {
      if (s._images) {
        adoptImages(s._images);
        delete s._images;
      }
      state = s;
      render();
    },
    reset() {
      state = emptyState();
      history.clear();
      clip = null;
      sysClipSeen = null;
      clearSelection();
      arrowMode = false;
      arrowSource = null;
      arrowSourcePt = null;
      chainArrow = null;
      pickMode = false;
      clearGuides();
      $('msg').textContent = '';
      render();
      markSaved();
    },
    get guides() {
      return { lines: guideLines, spans: guideSpans };
    },
    get smartGuidesOn() {
      return smartGuidesOn;
    },
    set smartGuidesOn(v: boolean) {
      smartGuidesOn = v;
      clearGuides();
      render();
    },
    /** selects elements, e.g. select(['box', 1], ['arrow', 7]) (automation / tests) */
    select(...items: [ElType, number][]) {
      multi = items.map(([type, id]) => ({ type, id }));
      selection = multi[0] ?? null;
      render();
    },
    get selection() {
      return multi.slice();
    },
    runCommand,
    loadText: (text: string) => applyLoaded(text),
    get dirty() {
      return snapshot() !== savedSnapshot;
    },
    render,
    renderPNGDataURL,
    renderSVGString,
    renderJob,
    serialize,
    putImage,
    insertImage,
    makeColorTransparent,
    imageStore,
    undo,
    redo,
    get pickMode() {
      return pickMode;
    },
    set pickMode(v: boolean) {
      pickMode = v;
      render();
    }
  };
}
