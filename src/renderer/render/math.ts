/**
 * @fileoverview LaTeX typesetting with the bundled MathJax 3 (`tex-svg.js`, SVG output only:
 * PNG export draws the SVG through an <img>, where HTML / CHTML output would not render).
 * Fragments are cached by TeX source; size is applied at draw time with a scale.
 */

import type { MathFragment } from './scene';

interface MathJaxGlobal {
  tex2svg?: (tex: string, opts: { display: boolean }) => HTMLElement;
  startup?: { defaultReady(): void };
}

declare global {
  interface Window {
    MathJax?: MathJaxGlobal | Record<string, unknown>;
  }
}

const cache = new Map<string, MathFragment | null>();
const listeners: (() => void)[] = [];
let ready = false;

function mj(): MathJaxGlobal | undefined {
  return window.MathJax as MathJaxGlobal | undefined;
}

/** Configures MathJax and loads the vendored script (no inline script, so the CSP stays strict). */
export function loadMathJax(src = './vendor/mathjax/tex-svg.js'): void {
  window.MathJax = {
    loader: { load: ['input/tex', 'output/svg'] },
    tex: { packages: { '[+]': ['ams'] } },
    // fontCache 'none' writes glyphs as <path> instead of <use> references: no id clashes when
    // several fragments end up in one exported SVG
    svg: { fontCache: 'none' },
    startup: {
      typeset: false,
      ready() {
        (window.MathJax as MathJaxGlobal).startup!.defaultReady();
        ready = true;
        cache.clear();
        for (const l of listeners) l();
      }
    }
  };
  const s = document.createElement('script');
  s.src = src;
  s.async = true;
  document.head.appendChild(s);
}

export function onMathReady(cb: () => void): void {
  listeners.push(cb);
}

/** Resolves when MathJax is ready, or after `timeoutMs` (then math falls back to plain text). */
export function whenMathReady(timeoutMs: number): Promise<void> {
  if (ready) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, timeoutMs);
    onMathReady(() => {
      clearTimeout(t);
      resolve();
    });
  });
}

/** TeX → { inner, vb } (vb = [minX, minY, w, h] with 1 em = 1000), or null to draw plain text. */
export function mathFragment(tex: string): MathFragment | null {
  const key = String(tex);
  if (cache.has(key)) return cache.get(key)!;
  let out: MathFragment | null = null;
  const m = mj();
  if (ready && m?.tex2svg) {
    try {
      const el = m.tex2svg(key, { display: true }).querySelector('svg');
      const vb = (el?.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      if (el && vb.length === 4 && vb.every((n) => Number.isFinite(n))) out = { inner: el.innerHTML, vb };
    } catch {
      out = null; // TeX errors fall back to plain text
    }
    cache.set(key, out);
  }
  return out;
}
