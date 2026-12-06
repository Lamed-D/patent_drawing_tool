/**
 * 0.1.2 drawing freedom in the real editor (jsdom): free line ends, chains through free points,
 * numerals on lines, 90° rotation and the export-only page rotation. Every drawing made here
 * must stay readable by the original app: arrows and tags always point at existing boxes.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { PbdState } from '../src/shared/pbd';

interface AppHook {
  state: PbdState;
  reset(): void;
  select(...items: [string, number][]): void;
  runCommand(cmd: string): Promise<void>;
  serialize(): string;
  undo(): void;
}

let app: AppHook;
const $ = (id: string) => document.getElementById(id) as HTMLButtonElement;
const click = (id: string) => $(id).click();
const svgEl = () => document.getElementById('canvas')!;

/** A mouse press on the canvas at drawing coordinates (jsdom puts the canvas at 0,0, zoom 1). */
function press(x: number, y: number, opts: { shift?: boolean; on?: Element } = {}) {
  (opts.on ?? svgEl()).dispatchEvent(
    new MouseEvent('mousedown', { button: 0, clientX: x, clientY: y, shiftKey: !!opts.shift, bubbles: true })
  );
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
}
const boxEl = (id: number) => svgEl().querySelector(`g[data-type="box"][data-id="${id}"]`)!.firstElementChild!;

/** What the original app needs to open a drawing: every arrow end and tag on an existing box. */
export function originalReadable(s: PbdState): void {
  const ids = new Set(s.boxes.map((b) => b.id));
  expect(s.arrows.every((a) => ids.has(a.from) && ids.has(a.to))).toBe(true);
  expect(s.tags.every((t) => ids.has(t.boxId) && typeof t.dx === 'number' && typeof t.dy === 'number')).toBe(true);
  for (const b of s.boxes.filter((x) => x.shape === 'anchor')) expect(b).toMatchObject({ noFrame: true, text: '' });
}

beforeAll(async () => {
  const html = readFileSync(join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, '');
  const { start } = await import('../src/renderer/editor');
  start();
  app = (window as unknown as { _app: AppHook })._app;
});

beforeEach(() => app.reset());

describe('free line ends', () => {
  it('connects empty canvas to empty canvas with one undo step', () => {
    click('btn-arrow');
    press(100, 100);
    expect(app.state.boxes).toHaveLength(0); // the start point is made with the arrow
    press(300, 100);
    expect(app.state.boxes.map((b) => b.shape)).toEqual(['anchor', 'anchor']);
    expect(app.state.arrows).toHaveLength(1);
    expect(svgEl().innerHTML).toMatch(/M 100 100 L 300 100/);
    originalReadable(app.state);
    app.undo();
    expect(app.state.boxes).toHaveLength(0);
    expect(app.state.arrows).toHaveLength(0);
  });

  it('runs an input line from empty canvas into a box', () => {
    app.state = { boxes: [{ id: 1, x: 300, y: 70, w: 160, h: 60, text: '필터' }], arrows: [], tags: [], nextId: 2 };
    click('btn-arrow');
    press(100, 100);
    press(350, 100, { on: boxEl(1) });
    const a = app.state.arrows[0];
    expect(app.state.boxes.find((b) => b.id === a.from)!.shape).toBe('anchor');
    expect(a.to).toBe(1);
    expect(svgEl().innerHTML).toMatch(/M 100 100 L 300 100/);
  });

  it('chains through free points as one bent line with a single head', () => {
    click('btn-arrow');
    press(100, 100);
    press(200, 100, { shift: true });
    press(200, 200, { shift: true });
    press(300, 200);
    expect(app.state.arrows).toHaveLength(3);
    expect(app.state.arrows.map((a) => a.head ?? 'end')).toEqual(['none', 'none', 'end']);
    expect(app.state.arrows[0].to).toBe(app.state.arrows[1].from);
    expect(app.state.boxes.filter((b) => b.shape === 'anchor')).toHaveLength(4);
    originalReadable(app.state);
  });

  it('starts a branch from an existing free end even though the line lies over it', () => {
    click('btn-arrow');
    press(100, 100);
    press(300, 100);
    const end = app.state.arrows[0].to;
    click('btn-arrow');
    press(301, 99);
    press(300, 250);
    expect(app.state.arrows[1].from).toBe(end);
  });

  it('copies a line with its free ends and drops unused ends after deleting it', async () => {
    click('btn-arrow');
    press(100, 100);
    press(300, 100);
    const id = app.state.arrows[0].id;
    app.select(['arrow', id]);
    await app.runCommand('copy');
    await app.runCommand('paste');
    expect(app.state.arrows).toHaveLength(2);
    expect(app.state.boxes.filter((b) => b.shape === 'anchor')).toHaveLength(4);
    originalReadable(app.state);
    app.select(['arrow', id]);
    click('btn-del');
    expect(app.state.arrows).toHaveLength(1);
    expect(app.state.boxes).toHaveLength(2);
  });

  it('keeps free ends out of styling, tagging and rotating', () => {
    click('btn-arrow');
    press(100, 100);
    press(300, 100);
    app.select(...app.state.boxes.map((b) => ['box', b.id] as [string, number]));
    expect($('btn-frame').disabled).toBe(true);
    expect($('btn-tag').disabled).toBe(true);
    expect($('btn-rotate').disabled).toBe(true);
  });
});

describe('numerals on lines', () => {
  it('tags a selected arrow; the leader ends on the line; deleting the arrow removes the tag', () => {
    app.state = {
      boxes: [
        { id: 1, x: 0, y: 0, w: 100, h: 60, text: 'A' },
        { id: 2, x: 400, y: 0, w: 100, h: 60, text: 'B' }
      ],
      arrows: [{ id: 3, from: 1, to: 2 }],
      tags: [],
      nextId: 4
    };
    app.select(['arrow', 3]);
    expect($('btn-tag').disabled).toBe(false);
    click('btn-tag');
    const t = app.state.tags[0];
    expect(t).toMatchObject({ boxId: 1, arrowId: 3, label: '100' });
    const leader = svgEl().querySelector(`g[data-type="tag"][data-id="${t.id}"] path`)!.getAttribute('d')!;
    expect(leader).toMatch(/^M 290 30 /); // straight down from the label onto the line;
    originalReadable(app.state);
    app.select(['arrow', 3]);
    click('btn-del');
    expect(app.state.tags).toHaveLength(0);
  });
});

describe('rotation', () => {
  it('turns selected shapes 90° at a time and drops the field at 360°', async () => {
    click('btn-triangle');
    const b = () => app.state.boxes[0];
    click('btn-rotate');
    expect(b().rot).toBe(90);
    expect(svgEl().innerHTML).toContain('rotate(90 ');
    click('btn-rotate');
    click('btn-rotate');
    expect(b().rot).toBe(270);
    click('btn-rotate');
    expect('rot' in b()).toBe(false);
    await app.runCommand('rotate');
    expect(b().rot).toBe(90);
  });

  it('cycles the page rotation from the status bar and saves it in the drawing', () => {
    click('btn-box');
    expect($('page-rot').textContent).toBe('용지 그대로');
    click('page-rot');
    expect(app.state.pageRot).toBe(90);
    expect($('page-rot').textContent).toBe('용지 90°');
    expect(JSON.parse(app.serialize()).pageRot).toBe(90);
    click('page-rot');
    expect(app.state.pageRot).toBe(270);
    click('page-rot');
    expect('pageRot' in app.state).toBe(false);
  });
});
