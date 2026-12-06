import { readFileSync } from 'fs';
import { join } from 'path';
import { emptyState, isEmptyState, parsePbd, PbdError, serializePbd } from '../src/shared/pbd';

const example = (name: string) => readFileSync(join(__dirname, '..', 'examples', name), 'utf8');

describe('parsePbd', () => {
  it('reads the skill examples unchanged', () => {
    for (const name of ['simple_blockdiagram.pbd', 'system_architecture.pbd']) {
      const text = example(name);
      const { state, warnings, images } = parsePbd(text);
      expect(warnings).toEqual([]);
      expect(images).toEqual({});
      expect(state).toEqual(JSON.parse(text));
    }
  });

  it('round-trips through serializePbd', () => {
    const text = example('system_architecture.pbd');
    const { state } = parsePbd(text);
    expect(JSON.parse(serializePbd(state, new Map()))).toEqual(JSON.parse(text));
  });

  it('rejects text that is not a drawing', () => {
    expect(() => parsePbd('not json')).toThrow(PbdError);
    expect(() => parsePbd('{"arrows": []}')).toThrow(/boxes/);
    expect(() => parsePbd('[1,2]')).toThrow(PbdError);
  });

  it('fills defaults and keeps unknown fields', () => {
    const { state, warnings } = parsePbd(
      JSON.stringify({ boxes: [{ id: 1, text: 'A', custom: { a: 1 } }], title: 'keep me' })
    );
    expect(state.boxes[0]).toMatchObject({ x: 0, y: 0, w: 160, h: 60, text: 'A', custom: { a: 1 } });
    expect(state.title).toBe('keep me');
    expect(state.arrows).toEqual([]);
    expect(state.tags).toEqual([]);
    expect(state.nextId).toBe(2);
    expect(warnings).toEqual([]);
  });

  it('repairs duplicate ids and a colliding nextId', () => {
    const { state, warnings } = parsePbd(
      JSON.stringify({
        boxes: [
          { id: 1, x: 0, y: 0, w: 10, h: 10, text: '' },
          { id: 1, x: 0, y: 0, w: 10, h: 10, text: '' }
        ],
        arrows: [{ id: 3, from: 1, to: 1 }],
        tags: [],
        nextId: 2
      })
    );
    const ids = [...state.boxes, ...state.arrows].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(state.nextId).toBeGreaterThan(Math.max(...ids));
    expect(warnings.some((w) => w.includes('중복'))).toBe(true);
  });

  it('keeps nextId clear of image ids and reports bad entries', () => {
    const { state, images, warnings } = parsePbd(
      JSON.stringify({
        boxes: [{ id: 1, x: 'a', y: 0, w: 10, h: 10, text: 3, shape: 'heptagon', imgId: 'i40' }],
        arrows: [
          { id: 2, from: 1 },
          { id: 4, from: 1, to: 99, via: [{ x: 1 }] }
        ],
        tags: [{ id: 5, label: 100, dx: 1, dy: 2 }],
        _images: { i40: 'data:image/png;base64,AAAA', bad: 5 }
      })
    );
    expect(state.boxes[0]).toMatchObject({ x: 0, text: '3', shape: 'rect' });
    expect(state.arrows).toHaveLength(1);
    expect(state.arrows[0].via).toBeUndefined();
    expect(state.tags).toHaveLength(0);
    expect(images).toEqual({ i40: 'data:image/png;base64,AAAA' });
    expect(state.nextId).toBeGreaterThan(40);
    expect(warnings.length).toBeGreaterThanOrEqual(5);
  });
});

describe('new fields (0.1.1)', () => {
  it('keeps the new shapes and arrow fields, drops bad head / offsets', () => {
    const { state, warnings } = parsePbd(
      JSON.stringify({
        boxes: [
          { id: 1, x: 0, y: 0, w: 40, h: 40, text: '', shape: 'sum' },
          { id: 2, x: 0, y: 0, w: 300, h: 100, text: 'sin(t)', shape: 'plot', xLabel: '$t$', origin: 'bottom' }
        ],
        arrows: [
          { id: 3, from: 1, to: 2, head: 'both', label: '$S_{d1}$', ldx: 4, ldy: -2 },
          { id: 4, from: 1, to: 2, head: 'sideways', label: 7, ldx: 'x' }
        ],
        nextId: 5
      })
    );
    expect(state.boxes.map((b) => b.shape)).toEqual(['sum', 'plot']);
    expect(state.boxes[1].origin).toBe('bottom');
    expect(state.arrows[0]).toMatchObject({ head: 'both', label: '$S_{d1}$', ldx: 4, ldy: -2 });
    expect(state.arrows[1].head).toBeUndefined();
    expect(state.arrows[1].label).toBe('7');
    expect(state.arrows[1].ldx).toBeUndefined();
    expect(warnings.some((w) => w.includes('head'))).toBe(true);
  });

  it('reads the signal example', () => {
    const text = readFileSync(join(__dirname, '..', 'examples', 'signal_processing.pbd'), 'utf8');
    const { state, warnings } = parsePbd(text);
    expect(warnings).toEqual([]);
    expect(state.boxes.some((b) => b.shape === 'plot')).toBe(true);
    expect(state.boxes.some((b) => b.shape === 'mul')).toBe(true);
  });
});

describe('serializePbd', () => {
  it('attaches only the images the drawing uses', () => {
    const state = {
      ...emptyState(),
      boxes: [{ id: 1, x: 0, y: 0, w: 10, h: 10, text: '', shape: 'image' as const, imgId: 'i2', origImgId: 'i3' }],
      nextId: 5
    };
    const store = new Map([
      ['i2', 'data:a'],
      ['i3', 'data:b'],
      ['i4', 'data:unused']
    ]);
    const out = JSON.parse(serializePbd(state, store));
    expect(out._images).toEqual({ i2: 'data:a', i3: 'data:b' });
    expect(JSON.parse(serializePbd(emptyState(), store))._images).toBeUndefined();
  });

  it('isEmptyState', () => {
    expect(isEmptyState(emptyState())).toBe(true);
    expect(isEmptyState({ ...emptyState(), boxes: [{ id: 1, x: 0, y: 0, w: 1, h: 1, text: '' }] })).toBe(false);
  });
});

describe('0.1.2 extensions (additive only)', () => {
  it('keeps rot, tag arrowId and pageRot, and drops invalid values with warnings', () => {
    const text = JSON.stringify({
      boxes: [
        { id: 1, x: 0, y: 0, w: 10, h: 10, text: '', shape: 'anchor', noFrame: true },
        { id: 2, x: 0, y: 0, w: 10, h: 10, text: 'T', shape: 'triangle', rot: 90 },
        { id: 3, x: 0, y: 0, w: 10, h: 10, text: 'X', rot: 45 }
      ],
      arrows: [{ id: 4, from: 1, to: 2 }],
      tags: [
        { id: 5, boxId: 1, arrowId: 4, label: '100', dx: 0, dy: 0 },
        { id: 6, boxId: 2, arrowId: 99, label: '110', dx: 0, dy: 0 }
      ],
      nextId: 7,
      pageRot: 90
    });
    const { state, warnings } = parsePbd(text);
    expect(state.boxes[1].rot).toBe(90);
    expect('rot' in state.boxes[2]).toBe(false);
    expect(state.tags[0].arrowId).toBe(4);
    expect('arrowId' in state.tags[1]).toBe(false);
    expect(state.pageRot).toBe(90);
    expect(warnings).toHaveLength(2);
    expect(parsePbd(JSON.stringify({ boxes: [], pageRot: 45 })).state.pageRot).toBeUndefined();
  });

  it('never changes what older files mean (examples round-trip byte for byte)', () => {
    for (const name of [
      'simple_blockdiagram.pbd',
      'system_architecture.pbd',
      'signal_processing.pbd',
      'free_drawing.pbd'
    ]) {
      const text = example(name);
      expect(serializePbd(parsePbd(text).state, new Map())).toBe(JSON.stringify(JSON.parse(text), null, 2));
    }
  });
});
