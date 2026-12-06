/**
 * @fileoverview A small, safe math expression compiler for graph (`plot`) boxes: `sin(t) + 0.3*noise(8t)`.
 * No `eval` (the CSP forbids it and drawings are untrusted data): a tokenizer and a recursive
 * descent parser build closures. Variable `t` (alias `x`), constants `pi`, `e`, operators
 * `+ - * / ^`, implicit multiplication (`2t`, `3sin(t)`, `(t+1)(t-1)`) and a fixed set of functions.
 */

export type Fn1 = (t: number) => number;

/** Smooth deterministic value noise in about [-1, 1] (same drawing → same curve). */
export function noise(t: number): number {
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  sqrt: Math.sqrt,
  abs: Math.abs,
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  noise,
  /** square wave: +1 / -1 with period 2π, like sin */
  square: (t) => (Math.sin(t) >= 0 ? 1 : -1),
  /** sawtooth in [-1, 1) with period 2π */
  saw: (t) => {
    const p = t / (2 * Math.PI);
    return 2 * (p - Math.floor(p + 0.5));
  },
  /** unit step: 0 before 0, 1 from 0 */
  step: (t) => (t >= 0 ? 1 : 0),
  /** Gaussian bump exp(-t²/2) */
  gauss: (t) => Math.exp((-t * t) / 2)
};

const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export class ExprError extends Error {}

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new ExprError(`숫자를 읽을 수 없습니다: ${src.slice(i, i + 6)}`);
      out.push({ k: 'num', v: parseFloat(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z_π]/.test(c)) {
      const m = /^([A-Za-z_][A-Za-z_0-9]*|π)/.exec(src.slice(i))!;
      out.push({ k: 'id', v: m[0] === 'π' ? 'pi' : m[0].toLowerCase() });
      i += m[0].length;
    } else if ('+-*/^(),'.includes(c)) {
      out.push({ k: 'op', v: c });
      i++;
    } else if (c === '×' || c === '·') {
      out.push({ k: 'op', v: '*' });
      i++;
    } else throw new ExprError(`알 수 없는 문자: ${c}`);
  }
  return out;
}

/** Compiles an expression of `t` (or `x`). Throws {@link ExprError} with a Korean message. */
export function compile(src: string): Fn1 {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.k === 'op' && peek().v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`'${v}'이(가) 필요합니다.`);
    p++;
  };

  // expr := term (('+'|'-') term)*
  function expr(): Fn1 {
    let l = term();
    while (isOp('+') || isOp('-')) {
      const op = toks[p++].v;
      const a = l,
        b = term();
      l = op === '+' ? (t) => a(t) + b(t) : (t) => a(t) - b(t);
    }
    return l;
  }
  // term := unary (('*'|'/') unary | implicit unary)*
  function term(): Fn1 {
    let l = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = toks[p++].v;
        const a = l,
          b = unary();
        l = op === '*' ? (t) => a(t) * b(t) : (t) => a(t) / b(t);
      } else if (peek() && (peek().k === 'id' || peek().k === 'num' || isOp('('))) {
        const a = l,
          b = power(); // implicit multiplication binds like '*'
        l = (t) => a(t) * b(t);
      } else return l;
    }
  }
  function unary(): Fn1 {
    if (isOp('-')) {
      p++;
      const a = unary();
      return (t) => -a(t);
    }
    if (isOp('+')) {
      p++;
      return unary();
    }
    return power();
  }
  // power := atom ('^' unary)?   (right associative, -2^2 = -4)
  function power(): Fn1 {
    const base = atom();
    if (isOp('^')) {
      p++;
      const ex = unary();
      return (t) => Math.pow(base(t), ex(t));
    }
    return base;
  }
  function atom(): Fn1 {
    const tk = peek();
    if (!tk) throw new ExprError('식이 끝나지 않았습니다.');
    p++;
    if (tk.k === 'num') {
      const v = tk.v;
      return () => v;
    }
    if (tk.k === 'op') {
      if (tk.v === '(') {
        const e = expr();
        expect(')');
        return e;
      }
      throw new ExprError(`'${tk.v}' 위치가 올바르지 않습니다.`);
    }
    const name = tk.v;
    if (name === 't' || name === 'x') return (t) => t;
    // own properties only: 'constructor', '__proto__' … must not reach Object.prototype
    if (Object.hasOwn(CONSTS, name)) {
      const v = CONSTS[name];
      return () => v;
    }
    const f = Object.hasOwn(FUNCS, name) ? FUNCS[name] : undefined;
    if (!f) throw new ExprError(`알 수 없는 이름: ${name}`);
    expect('(');
    const args: Fn1[] = [];
    if (!isOp(')')) {
      args.push(expr());
      while (isOp(',')) {
        p++;
        args.push(expr());
      }
    }
    expect(')');
    if (args.length === 1) {
      const a = args[0];
      return (t) => f(a(t));
    }
    return (t) => f(...args.map((a) => a(t)));
  }

  if (!toks.length) throw new ExprError('식이 비어 있습니다.');
  const fn = expr();
  if (p < toks.length) throw new ExprError(`'${String(toks[p].v)}' 앞에서 식이 끝나야 합니다.`);
  return fn;
}

const compiled = new Map<string, Fn1 | ExprError>();

/** Cached {@link compile}; returns the error instead of throwing. */
export function compileCached(src: string): Fn1 | ExprError {
  let r = compiled.get(src);
  if (!r) {
    try {
      r = compile(src);
    } catch (e) {
      r = e instanceof ExprError ? e : new ExprError(String(e));
    }
    if (compiled.size > 500) compiled.clear();
    compiled.set(src, r);
  }
  return r;
}
