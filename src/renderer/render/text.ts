/**
 * @fileoverview Font constants and text width measurement (canvas when available, otherwise an
 * estimate: Hangul / CJK ≈ 1 em, other characters ≈ 0.6 em in bold).
 */

export const FONT = "'Apple SD Gothic Neo','Malgun Gothic','맑은 고딕','Noto Sans KR',sans-serif";
export const FS = 15;
export const LH = 20;

export function fsOf(el: { fs?: unknown } | null | undefined): number {
  return el && typeof el.fs === 'number' ? el.fs : FS;
}

export function lhOf(el: { fs?: unknown } | null | undefined): number {
  return Math.round((fsOf(el) * LH) / FS);
}

let ctx: CanvasRenderingContext2D | null | undefined;

function measureCtx(): CanvasRenderingContext2D | null {
  if (ctx === undefined) {
    try {
      // jsdom has no canvas: getContext is "not implemented" and returns null
      ctx =
        typeof document !== 'undefined' && !/jsdom/i.test(navigator.userAgent)
          ? document.createElement('canvas').getContext('2d')
          : null;
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

/** Hangul Jamo, CJK, Hangul syllables and full-width forms: about 1 em wide. */
const WIDE = new RegExp('[\\u1100-\\u11ff\\u3000-\\u9fff\\uac00-\\ud7af\\uff00-\\uffef]');

export function estimateWidth(s: string, fs: number): number {
  let w = 0;
  for (const ch of String(s)) w += WIDE.test(ch) ? fs : fs * 0.6;
  return w;
}

export function textWidth(s: string, fs: number): number {
  const c = measureCtx();
  if (!c) return estimateWidth(s, fs);
  c.font = `bold ${fs}px ${FONT}`;
  return c.measureText(String(s)).width;
}

export const esc = (s: unknown): string =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
