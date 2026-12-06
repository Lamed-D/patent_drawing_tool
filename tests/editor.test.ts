/**
 * Editor integration tests in jsdom: the real index.html markup, the real editor module, driven
 * through toolbar buttons and the `window._app` automation hook. Includes the original app's CDP
 * tests (arrow-size, hatch-fill) rewritten to run without Electron.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { PbdState } from '../src/shared/pbd';

interface AppHook {
  state: PbdState;
  reset(): void;
  select(...items: [string, number][]): void;
  selection: { type: string; id: number }[];
  runCommand(cmd: string): Promise<void>;
  loadText(text: string): boolean;
  serialize(): string;
  undo(): void;
  redo(): void;
  dirty: boolean;
}

let app: AppHook;
const $ = (id: string) => document.getElementById(id) as HTMLButtonElement;
const click = (id: string) => $(id).click();
const svgEl = () => document.getElementById('canvas')!;
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const example = (name: string) => readFileSync(join(__dirname, '..', 'examples', name), 'utf8');

beforeAll(async () => {
  const html = readFileSync(join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, '');
  const { start } = await import('../src/renderer/editor');
  start();
  app = (window as unknown as { _app: AppHook })._app;
});

beforeEach(() => app.reset());

describe('loading', () => {
  it('loads a drawing and renders it', () => {
    expect(app.loadText(example('system_architecture.pbd'))).toBe(true);
    expect(svgEl().querySelectorAll('g[data-type="box"]').length).toBe(app.state.boxes.length);
    expect(app.dirty).toBe(false);
  });

  it('rejects a non-drawing without touching the current one', () => {
    app.loadText(example('simple_blockdiagram.pbd'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    expect(app.loadText('{"nope": 1}')).toBe(false);
    expect(alert).toHaveBeenCalled();
    expect(app.state.boxes).toHaveLength(7);
    alert.mockRestore();
  });
});

describe('shapes and history', () => {
  it('adds shapes from the toolbar, undo / redo, and tracks unsaved changes', () => {
    click('btn-box');
    click('btn-diamond');
    click('btn-text');
    expect(app.state.boxes.map((b) => b.shape)).toEqual(['rect', 'diamond', 'rect']);
    expect(app.state.boxes[2].noFrame).toBe(true);
    expect(app.dirty).toBe(true);
    app.undo();
    expect(app.state.boxes).toHaveLength(2);
    app.redo();
    expect(app.state.boxes).toHaveLength(3);
    expect($('btn-undo').disabled).toBe(false);
  });

  it('adds a reference tag with the next free numeral', () => {
    click('btn-box');
    click('btn-tag');
    app.select(['box', app.state.boxes[0].id]);
    click('btn-tag');
    expect(app.state.tags.map((t) => t.label)).toEqual(['100', '110']);
  });

  it('deleting a box removes its arrows and tags', () => {
    app.loadText(example('simple_blockdiagram.pbd'));
    app.select(['box', 4]);
    click('btn-del');
    expect(app.state.boxes.find((b) => b.id === 4)).toBeUndefined();
    expect(app.state.arrows.some((a) => a.from === 4 || a.to === 4)).toBe(false);
  });
});

describe('ported: arrow-size', () => {
  it('grows / shrinks line and head together and resets to 4', () => {
    app.loadText(fixture('arrow-sizes.pbd'));
    app.select(['arrow', 8]);
    expect($('as-label').textContent).toBe('4');
    expect($('btn-as-up').disabled).toBe(false);
    click('btn-as-up');
    expect(app.state.arrows.find((a) => a.id === 8)!.lw).toBe(5);
    expect($('as-label').textContent).toBe('5');
    expect(svgEl().querySelector('g[data-id="8"] path[marker-end]')!.getAttribute('stroke-width')).toBe('5');
    click('btn-as-reset');
    expect('lw' in app.state.arrows.find((a) => a.id === 8)!).toBe(false);
    expect($('as-label').textContent).toBe('4');
  });

  it('shows 혼합 for mixed sizes and is disabled without arrows', () => {
    app.loadText(fixture('arrow-sizes.pbd'));
    app.select(['arrow', 7], ['arrow', 9]);
    expect($('as-label').textContent).toBe('혼합');
    app.select(['box', 1]);
    expect($('btn-as-up').disabled).toBe(true);
  });
});

describe('ported: hatch-fill', () => {
  it('cycles white → hatch → dots → white, exclusive with dash / noFrame, undoable', () => {
    click('btn-box');
    const b = () => app.state.boxes[0];
    b().dash = true;
    expect($('btn-hatch').disabled).toBe(false);
    click('btn-hatch');
    expect(b().hatch).toBe(true);
    expect(b().dash).toBeUndefined();
    expect($('btn-hatch').classList.contains('active')).toBe(true);
    expect(svgEl().innerHTML).toContain('url(#hatch)');
    click('btn-hatch');
    expect(b().hatch).toBe('dot');
    expect(svgEl().innerHTML).toContain('url(#dots)');
    click('btn-hatch');
    expect('hatch' in b()).toBe(false);
    app.undo();
    expect(b().hatch).toBe('dot');
  });
});

describe('arrange, nudge and clipboard', () => {
  it('aligns selected boxes from the align menu', async () => {
    app.loadText(example('simple_blockdiagram.pbd'));
    app.select(['box', 2], ['box', 4], ['box', 6]);
    await app.runCommand('align-top');
    expect(new Set([2, 4, 6].map((id) => app.state.boxes.find((b) => b.id === id)!.y)).size).toBe(1);
  });

  it('nudges with the arrow keys (one undo step per burst)', () => {
    click('btn-box');
    const x0 = app.state.boxes[0].x;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true }));
    expect(app.state.boxes[0].x).toBe(x0 + 11);
    app.undo();
    expect(app.state.boxes[0].x).toBe(x0);
  });

  it('copies a group with its inner arrows and tags', async () => {
    app.loadText(example('simple_blockdiagram.pbd'));
    app.select(['box', 4], ['box', 5]);
    await app.runCommand('copy');
    await app.runCommand('paste');
    expect(app.state.boxes).toHaveLength(9);
    const newIds = app.selection.filter((s) => s.type === 'box').map((s) => s.id);
    expect(newIds).toHaveLength(2);
    expect(app.state.arrows.some((a) => newIds.includes(a.from) && newIds.includes(a.to))).toBe(true);
    const ids = [...app.state.boxes, ...app.state.arrows, ...app.state.tags].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('cut removes the selection', async () => {
    click('btn-box');
    await app.runCommand('cut');
    expect(app.state.boxes).toHaveLength(0);
    await app.runCommand('paste');
    expect(app.state.boxes).toHaveLength(1);
  });

  it('toggles dashed arrows and orthogonal style', () => {
    app.loadText(fixture('arrow-sizes.pbd'));
    app.select(['arrow', 7]);
    click('btn-dash');
    click('btn-style');
    const a = app.state.arrows.find((x) => x.id === 7)!;
    expect(a.dash).toBe(true);
    expect(a.style).toBe('ortho');
  });
});

describe('signal drawing tools (0.1.1)', () => {
  it('adds the new shapes from the toolbar', () => {
    for (const id of ['btn-circle', 'btn-sum', 'btn-mul', 'btn-triangle', 'btn-dot', 'btn-plot']) click(id);
    expect(app.state.boxes.map((b) => b.shape)).toEqual(['circle', 'sum', 'mul', 'triangle', 'dot', 'plot']);
    const plot = app.state.boxes[5];
    expect(plot.text).toContain('sin(t)');
    expect(plot.xLabel).toBe('$t$');
    expect(svgEl().querySelectorAll('ellipse').length).toBeGreaterThanOrEqual(4);
  });

  it('edits a graph formula from the toolbar field and toggles the axis position', () => {
    click('btn-plot');
    const et = document.getElementById('edit-text') as HTMLTextAreaElement;
    expect(et.disabled).toBe(false);
    expect(et.placeholder).toContain('그래프 식');
    et.value = 'cos(t)';
    et.dispatchEvent(new Event('input'));
    expect(app.state.boxes[0].text).toBe('cos(t)');
    expect($('btn-origin').disabled).toBe(false);
    click('btn-origin');
    expect(app.state.boxes[0].origin).toBe('bottom');
    click('btn-origin');
    expect(app.state.boxes[0].origin).toBeUndefined();
  });

  it('sets axis names through the prompt', async () => {
    click('btn-plot');
    const dlg = document.getElementById('prompt-dialog') as HTMLDialogElement;
    dlg.showModal = function () {
      (document.getElementById('prompt-input') as HTMLInputElement).value = '$x$ | $y$ | O';
      this.returnValue = 'ok';
      this.dispatchEvent(new Event('close'));
    };
    click('btn-axes');
    await new Promise((r) => setTimeout(r, 0));
    delete (dlg as { showModal?: unknown }).showModal;
    expect(app.state.boxes[0]).toMatchObject({ xLabel: '$x$', yLabel: '$y$', oLabel: 'O' });
  });

  it('has no text editing for junctions and points', () => {
    click('btn-sum');
    expect((document.getElementById('edit-text') as HTMLTextAreaElement).disabled).toBe(true);
    expect($('btn-fs-up').disabled).toBe(true);
  });

  it('cycles arrow heads and edits arrow labels', () => {
    app.loadText(fixture('arrow-sizes.pbd'));
    app.select(['arrow', 7]);
    const a = () => app.state.arrows.find((x) => x.id === 7)!;
    click('btn-head');
    expect(a().head).toBe('both');
    click('btn-head');
    expect(a().head).toBe('none');
    click('btn-head');
    expect(a().head).toBe('start');
    click('btn-head');
    expect(a().head).toBeUndefined();
    const et = document.getElementById('edit-text') as HTMLTextAreaElement;
    expect(et.disabled).toBe(false);
    et.value = '$S_{d1}$';
    et.dispatchEvent(new Event('input'));
    expect(a().label).toBe('$S_{d1}$');
    expect(svgEl().querySelector('g[data-type="alabel"]')).not.toBeNull();
    // labelled arrows take the font size buttons
    expect($('btn-fs-up').disabled).toBe(false);
    click('btn-fs-up');
    expect(a().fs).toBe(16);
    et.value = '';
    et.dispatchEvent(new Event('input'));
    expect(a().label).toBeUndefined();
  });

  it('loads and round-trips the signal example', () => {
    const text = example('signal_processing.pbd');
    expect(app.loadText(text)).toBe(true);
    expect(JSON.parse(app.serialize())).toEqual(JSON.parse(text));
    expect(svgEl().querySelectorAll('g[data-type="alabel"]').length).toBeGreaterThan(0);
  });
});

describe('saving format', () => {
  it('serializes back to the same drawing', () => {
    const text = example('system_architecture.pbd');
    app.loadText(text);
    expect(JSON.parse(app.serialize())).toEqual(JSON.parse(text));
  });
});
