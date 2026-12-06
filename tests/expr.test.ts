import { compile, compileCached, ExprError, noise } from '../src/renderer/core/expr';

const at = (src: string, t: number) => compile(src)(t);

describe('compile', () => {
  it('evaluates arithmetic with precedence and right-associative powers', () => {
    expect(at('1 + 2 * 3', 0)).toBe(7);
    expect(at('(1 + 2) * 3', 0)).toBe(9);
    expect(at('2 ^ 3 ^ 2', 0)).toBe(512);
    expect(at('-2 ^ 2', 0)).toBe(-4);
    expect(at('8 / 4 / 2', 0)).toBe(1);
    expect(at('1e2 + .5', 0)).toBe(100.5);
  });

  it('uses t (alias x) and constants', () => {
    expect(at('t * 2', 3)).toBe(6);
    expect(at('x + 1', 3)).toBe(4);
    expect(at('pi', 0)).toBeCloseTo(Math.PI);
    expect(at('π', 0)).toBeCloseTo(Math.PI);
    expect(at('e', 0)).toBeCloseTo(Math.E);
  });

  it('supports implicit multiplication', () => {
    expect(at('2t', 3)).toBe(6);
    expect(at('3sin(t)', Math.PI / 2)).toBeCloseTo(3);
    expect(at('(t+1)(t-1)', 3)).toBe(8);
    expect(at('2pi', 0)).toBeCloseTo(2 * Math.PI);
  });

  it('calls functions, including multi-argument and signal helpers', () => {
    expect(at('sin(t)', Math.PI / 2)).toBeCloseTo(1);
    expect(at('max(1, t, 3)', 5)).toBe(5);
    expect(at('pow(2, 10)', 0)).toBe(1024);
    expect(at('square(t)', 1)).toBe(1);
    expect(at('square(t)', 4)).toBe(-1);
    expect(at('step(t - 2)', 1)).toBe(0);
    expect(at('step(t - 2)', 3)).toBe(1);
    expect(at('gauss(0)', 0)).toBe(1);
    expect(at('saw(0)', 0)).toBe(0);
    expect(at('SIN(T)', 0)).toBe(0);
  });

  it('reports errors in Korean', () => {
    for (const bad of ['', '1 +', 'foo(t)', 'sin t)', '(1', '1 # 2', 'y']) {
      expect(() => compile(bad)).toThrow(ExprError);
    }
  });

  it('cannot reach globals', () => {
    expect(() => compile('constructor')).toThrow(ExprError);
    expect(() => compile('window')).toThrow(ExprError);
  });
});

describe('noise', () => {
  it('is deterministic, bounded and continuous', () => {
    expect(noise(3.3)).toBe(noise(3.3));
    for (let t = 0; t < 50; t += 0.37) {
      expect(Math.abs(noise(t))).toBeLessThanOrEqual(1);
      expect(Math.abs(noise(t + 0.001) - noise(t))).toBeLessThan(0.05);
    }
  });
});

describe('compileCached', () => {
  it('returns the same function and keeps errors', () => {
    expect(compileCached('t+1')).toBe(compileCached('t+1'));
    expect(compileCached('1 +')).toBeInstanceOf(ExprError);
  });
});
