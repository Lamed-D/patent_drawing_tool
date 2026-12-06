/**
 * @fileoverview The extended shape library (0.1.2): flowchart and geometric outlines that take a
 * fill and the hard shadow like the basic shapes, electrical symbols drawn as line art, and the
 * pen stroke. Every shape is drawn inside its box frame, so moving, resizing, rotating, arrows
 * and tags work the same as for a rectangle.
 */

import type { Box, Shape } from '../../shared/pbd';

const f = (n: number) => Math.round(n * 100) / 100;
const poly = (pts: [number, number][]) => pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');

/** Closed outlines as polygons or paths for frame (x, y, w, h); null for shapes not drawn here. */
export function outline(
  shape: Shape | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): { d?: string; points?: string } | null {
  switch (shape) {
    case 'parallelogram': {
      const k = Math.min(w * 0.2, h);
      return {
        points: poly([
          [x + k, y],
          [x + w, y],
          [x + w - k, y + h],
          [x, y + h]
        ])
      };
    }
    case 'trapezoid': {
      const k = Math.min(w * 0.18, h);
      return {
        points: poly([
          [x + k, y],
          [x + w - k, y],
          [x + w, y + h],
          [x, y + h]
        ])
      };
    }
    case 'hexagon': {
      const k = Math.min(w * 0.22, h * 0.5);
      return {
        points: poly([
          [x + k, y],
          [x + w - k, y],
          [x + w, y + h / 2],
          [x + w - k, y + h],
          [x + k, y + h],
          [x, y + h / 2]
        ])
      };
    }
    case 'pentagon':
      return {
        points: poly([
          [x + w / 2, y],
          [x + w, y + h * 0.38],
          [x + w * 0.81, y + h],
          [x + w * 0.19, y + h],
          [x, y + h * 0.38]
        ])
      };
    case 'octagon': {
      const k = Math.min(w, h) * 0.29;
      return {
        points: poly([
          [x + k, y],
          [x + w - k, y],
          [x + w, y + k],
          [x + w, y + h - k],
          [x + w - k, y + h],
          [x + k, y + h],
          [x, y + h - k],
          [x, y + k]
        ])
      };
    }
    case 'star': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.4 : 1;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push([x + w / 2 + (w / 2) * r * Math.cos(a), y + h * 0.53 + h * 0.53 * r * Math.sin(a)]);
      }
      return { points: poly(pts) };
    }
    case 'blockarrow': {
      const hx = x + Math.max(w * 0.6, w - h * 0.8);
      return {
        points: poly([
          [x, y + h * 0.28],
          [hx, y + h * 0.28],
          [hx, y],
          [x + w, y + h / 2],
          [hx, y + h],
          [hx, y + h * 0.72],
          [x, y + h * 0.72]
        ])
      };
    }
    case 'document':
      return {
        d: `M ${x} ${y} H ${x + w} V ${f(y + h * 0.86)} Q ${f(x + w * 0.75)} ${f(y + h * 0.68)} ${f(x + w / 2)} ${f(y + h * 0.86)} T ${x} ${f(y + h * 0.86)} Z`
      };
    case 'terminal': {
      const r = Math.min(h / 2, w / 2);
      return {
        d: `M ${f(x + r)} ${y} H ${f(x + w - r)} A ${f(r)} ${f(h / 2)} 0 0 1 ${f(x + w - r)} ${y + h} H ${f(x + r)} A ${f(r)} ${f(h / 2)} 0 0 1 ${f(x + r)} ${y} Z`
      };
    }
    case 'delay': {
      const r = Math.min(h / 2, w);
      return { d: `M ${x} ${y} H ${f(x + w - r)} A ${f(r)} ${f(h / 2)} 0 0 1 ${f(x + w - r)} ${y + h} H ${x} Z` };
    }
    case 'cube': {
      const d = Math.min(w, h) * 0.2;
      return {
        points: poly([
          [x, y + d],
          [x + d, y],
          [x + w, y],
          [x + w, y + h - d],
          [x + w - d, y + h],
          [x, y + h]
        ])
      };
    }
    case 'note': {
      const k = Math.min(w, h) * 0.22;
      return {
        points: poly([
          [x, y],
          [x + w - k, y],
          [x + w, y + k],
          [x + w, y + h],
          [x, y + h]
        ])
      };
    }
    case 'predefined':
      return {
        points: poly([
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h]
        ])
      };
    default:
      return null;
  }
}

/** Inner lines some outlines carry (cube edges, note fold, the predefined-process bars). */
export function outlineDetail(b: Box, st: string): string {
  const { x, y, w, h } = b;
  if (b.shape === 'cube') {
    const d = Math.min(w, h) * 0.2;
    return `<path d="M ${x} ${f(y + d)} H ${f(x + w - d)} L ${x + w} ${y} M ${f(x + w - d)} ${f(y + d)} V ${y + h}" fill="none"${st}/>`;
  }
  if (b.shape === 'note') {
    const k = Math.min(w, h) * 0.22;
    return `<path d="M ${f(x + w - k)} ${y} V ${f(y + k)} H ${x + w}" fill="none"${st}/>`;
  }
  if (b.shape === 'predefined') {
    const k = Math.min(w * 0.1, 16);
    return `<path d="M ${f(x + k)} ${y} V ${y + h} M ${f(x + w - k)} ${y} V ${y + h}" fill="none"${st}/>`;
  }
  return '';
}

/** Electrical symbols, terminals at the middle of the left and right sides (ground / antenna: one). */
export function electricSVG(b: Box, col: string): string {
  const { x, y, w, h } = b;
  const cy = y + h / 2;
  const sw = b.lw || 2;
  const line = (d: string) =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
  switch (b.shape) {
    case 'resistor': {
      const a = x + w * 0.2,
        z = x + w * 0.8,
        n = 6,
        amp = h * 0.35;
      let d = `M ${x} ${cy} H ${f(a)}`;
      for (let i = 0; i < n; i++) d += ` L ${f(a + ((z - a) * (i + 0.5)) / n)} ${f(cy + (i % 2 ? amp : -amp))}`;
      return line(`${d} L ${f(z)} ${cy} H ${x + w}`);
    }
    case 'capacitor': {
      const p = x + w * 0.44,
        q = x + w * 0.56;
      return line(
        `M ${x} ${cy} H ${f(p)} M ${f(q)} ${cy} H ${x + w} M ${f(p)} ${f(y + h * 0.1)} V ${f(y + h * 0.9)} M ${f(q)} ${f(y + h * 0.1)} V ${f(y + h * 0.9)}`
      );
    }
    case 'battery': {
      const p = x + w * 0.44,
        q = x + w * 0.56;
      return line(
        `M ${x} ${cy} H ${f(p)} M ${f(q)} ${cy} H ${x + w} M ${f(p)} ${f(y + h * 0.05)} V ${f(y + h * 0.95)} M ${f(q)} ${f(y + h * 0.3)} V ${f(y + h * 0.7)}`
      );
    }
    case 'inductor': {
      const a = x + w * 0.15,
        z = x + w * 0.85,
        n = 4,
        r = (z - a) / n / 2;
      let d = `M ${x} ${cy} H ${f(a)}`;
      for (let i = 0; i < n; i++)
        d += ` A ${f(r)} ${f(Math.min(r * 1.2, h / 2))} 0 0 1 ${f(a + 2 * r * (i + 1))} ${cy}`;
      return line(`${d} H ${x + w}`);
    }
    case 'diode': {
      const a = x + w * 0.35,
        z = x + w * 0.65,
        t = h * 0.4;
      return (
        line(`M ${x} ${cy} H ${f(a)} M ${f(z)} ${cy} H ${x + w} M ${f(z)} ${f(cy - t)} V ${f(cy + t)}`) +
        `<polygon points="${poly([
          [a, cy - t],
          [z, cy],
          [a, cy + t]
        ])}" fill="${col}" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round"/>`
      );
    }
    case 'ground': {
      const cx = x + w / 2,
        g = y + h * 0.45;
      return line(
        `M ${f(cx)} ${y} V ${f(g)} M ${x} ${f(g)} H ${x + w} M ${f(x + w * 0.2)} ${f(y + h * 0.7)} H ${f(x + w * 0.8)} M ${f(x + w * 0.38)} ${f(y + h * 0.95)} H ${f(x + w * 0.62)}`
      );
    }
    case 'antenna': {
      const cx = x + w / 2;
      return line(`M ${f(cx)} ${y + h} V ${y} M ${x} ${y} L ${f(cx)} ${f(y + h * 0.45)} L ${x + w} ${y}`);
    }
    default:
      return '';
  }
}

/**
 * A pen stroke through the frame-relative points, smoothed with a Catmull-Rom spline so a hand
 * drawn line looks clean in a patent drawing.
 */
export function freePath(b: Box): string {
  const raw = b.pts ?? [];
  if (raw.length < 2) return '';
  const p = raw.map(([u, v]) => ({ x: b.x + u * b.w, y: b.y + v * b.h }));
  if (b.closed) p.push(p[0], p[1] ?? p[0]);
  let d = `M ${f(p[0].x)} ${f(p[0].y)}`;
  const n = b.closed ? p.length - 2 : p.length - 1;
  for (let i = 0; i < n; i++) {
    const p0 = p[i - 1] ?? p[i],
      p1 = p[i],
      p2 = p[i + 1],
      p3 = p[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d + (b.closed ? ' Z' : '');
}
