import type { Box } from '../src/shared/pbd';
import { alignBoxes, distributeBoxes } from '../src/renderer/core/arrange';
import { smartAdjust } from '../src/renderer/core/guides';
import { History } from '../src/renderer/core/history';

const box = (id: number, x: number, y: number, w = 100, h = 50): Box => ({ id, x, y, w, h, text: '' });

describe('smartAdjust', () => {
  it('snaps to the grid when guides are off', () => {
    const b = box(1, 0, 0);
    const r = smartAdjust([{ b, ox: 0, oy: 0 }], 12, 13, [box(2, 300, 0)], { enabled: false, tol: 6 });
    expect([r.dx, r.dy]).toEqual([10, 15]);
    expect(r.lines).toEqual([]);
  });

  it('aligns an edge within tolerance and reports a guide line', () => {
    const b = box(1, 0, 200);
    const r = smartAdjust([{ b, ox: 0, oy: 200 }], 297, 0, [box(2, 300, 0)], { enabled: true, tol: 6 });
    expect(r.dx).toBe(300);
    expect(r.lines).toEqual([expect.objectContaining({ type: 'v', at: 300 })]);
  });

  it('centres between two neighbours (equal spacing)', () => {
    const b = box(1, 0, 0);
    // neighbours at 0..100 and 400..500 on the same row: the centre slot is x = 250 (gaps 150/150)
    const statics = [box(2, 0, 300), box(3, -100, 0), box(4, 400, 0)].slice(1);
    const r = smartAdjust([{ b, ox: 0, oy: 0 }], 148, 0, statics, { enabled: true, tol: 6 });
    expect(r.dx).toBe(150);
    expect(r.spans.length).toBeGreaterThanOrEqual(2);
  });
});

describe('alignBoxes / distributeBoxes', () => {
  it('aligns to the selection bounds', () => {
    const bs = [box(1, 10, 0), box(2, 50, 100, 60), box(3, 30, 200, 20)];
    alignBoxes(bs, 'left');
    expect(bs.map((b) => b.x)).toEqual([10, 10, 10]);
    alignBoxes(bs, 'right');
    expect(bs.map((b) => b.x + b.w)).toEqual([110, 110, 110]);
    alignBoxes(bs, 'middle');
    const mids = new Set(bs.map((b) => b.y + b.h / 2));
    expect(mids.size).toBe(1);
    expect(alignBoxes([box(1, 0, 0)], 'left')).toBe(false);
  });

  it('distributes gaps evenly and keeps the outer boxes', () => {
    const bs = [box(1, 0, 0, 100), box(2, 130, 0, 50), box(3, 400, 0, 100)];
    distributeBoxes(bs, 'x');
    expect(bs[0].x).toBe(0);
    expect(bs[2].x).toBe(400);
    // gap = (500 - 250) / 2 = 125
    expect(bs[1].x).toBe(225);
    expect(distributeBoxes(bs.slice(0, 2), 'x')).toBe(false);
  });
});

describe('History', () => {
  it('undoes and redoes, and a new change clears redo', () => {
    const h = new History(3);
    h.push('a');
    h.push('b');
    expect(h.undo('c')).toBe('b');
    expect(h.canRedo).toBe(true);
    expect(h.redo('b')).toBe('c');
    h.push('c');
    expect(h.canRedo).toBe(false);
    expect(h.undo('d')).toBe('c');
    expect(h.undo('c')).toBe('b');
    expect(h.undo('b')).toBe('a');
    expect(h.undo('a')).toBeNull();
  });

  it('drops the oldest snapshot over the limit', () => {
    const h = new History(2);
    h.push('1');
    h.push('2');
    h.push('3');
    expect(h.undo('x')).toBe('3');
    expect(h.undo('3')).toBe('2');
    expect(h.undo('2')).toBeNull();
  });
});
