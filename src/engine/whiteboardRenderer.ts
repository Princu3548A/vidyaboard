import type { WhiteboardAction } from '../../shared/types';
import { evaluateMathExpression } from './mathEval';

export interface AnimatedAction {
  action: WhiteboardAction;
  progress: number; // 0..1
}

export interface RenderOptions {
  darkMode: boolean;
  zoom: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
}

export interface CursorPoint {
  x: number;
  y: number;
  active: boolean;
}

export const BOARD_WIDTH = 1200;
export const BOARD_HEIGHT = 720;

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'i': 'ⁱ',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
};

export function formatMathText(raw: string): string {
  let s = raw
    .replace(/\\(?:text|mathrm|mathbf|textbf)\{([^}]*)\}/g, '$1')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\div\b/g, '÷')
    .replace(/\\pm\b/g, '±')
    .replace(/\\neq\b/g, '≠')
    .replace(/\\leq?\b/g, '≤')
    .replace(/\\geq?\b/g, '≥')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\(?:implies|Rightarrow)\b/g, '⇒')
    .replace(/\\(?:rightarrow|to)\b/g, '→')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\infty\b/g, '∞')
    .replace(/\^\\circ|\\degree\b/g, '°')
    .replace(/\\left|\\right/g, '')
    .replace(/\$/g, '');

  // Convert ^{...} and ^x exponents to Unicode superscripts when possible
  s = s.replace(/\^\{([^}]+)\}/g, (_, inner: string) =>
    inner.split('').every((c) => SUPERSCRIPTS[c])
      ? inner.split('').map((c) => SUPERSCRIPTS[c]).join('')
      : `^(${inner})`,
  );
  s = s.replace(/\^([0-9+\-ni])/g, (_, ch: string) => SUPERSCRIPTS[ch] || `^${ch}`);

  // Convert _{...} and _d subscripts
  s = s.replace(/_\{([0-9]+)\}/g, (_, inner: string) =>
    inner.split('').map((c) => SUBSCRIPTS[c] || c).join(''),
  );
  s = s.replace(/_([0-9])/g, (_, ch: string) => SUBSCRIPTS[ch] || `_${ch}`);

  return s;
}

export type EqPart =
  | { kind: 'text'; value: string }
  | { kind: 'frac'; num: string; den: string };

export function tokenizeEquationParts(rawEq: string): EqPart[] {
  // First normalize LaTeX symbols/exponents EXCEPT \frac so we can stack \frac{a}{b} cleanly
  let s = rawEq
    .replace(/\\(?:text|mathrm|mathbf|textbf)\{([^}]*)\}/g, '$1')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)');

  // Protect \frac{num}{den} with markers
  s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '⟦$1｜$2⟧');
  s = formatMathText(s);

  // Also convert standalone (num)/(den) or simple a/b tokens into stacked fractions
  // Avoid breaking URLs or dates by only matching math tokens
  s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, '⟦$1｜$2⟧');
  s = s.replace(/\(([^()]+)\)\s*\/\s*([a-zA-Z0-9²³√]+)/g, '⟦$1｜$2⟧');
  s = s.replace(/([a-zA-Z0-9²³√]+)\s*\/\s*([a-zA-Z0-9²³√()]+)/g, '⟦$1｜$2⟧');

  const parts: EqPart[] = [];
  const regex = /⟦([^｜]+)｜([^⟧]+)⟧/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(s)) !== null) {
    if (match.index > lastIdx) {
      parts.push({ kind: 'text', value: s.slice(lastIdx, match.index) });
    }
    parts.push({ kind: 'frac', num: match[1].trim(), den: match[2].trim() });
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < s.length) {
    parts.push({ kind: 'text', value: s.slice(lastIdx) });
  }
  return parts;
}

function drawEquationWithFractions(
  ctx: CanvasRenderingContext2D,
  rawEq: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  progress: number,
): { endX: number; midY: number } {
  const parts = tokenizeEquationParts(rawEq);
  const fullLen = parts.reduce(
    (acc, pt) => acc + (pt.kind === 'text' ? pt.value.length : pt.num.length + pt.den.length + 1),
    0,
  );
  let remainingChars = Math.max(1, Math.floor(fullLen * progress));

  const mainFont = `600 ${fontSize}px 'JetBrains Mono', monospace`;
  const fracFontSize = Math.max(12, Math.round(fontSize * 0.76));
  const fracFont = `600 ${fracFontSize}px 'JetBrains Mono', monospace`;
  const midY = y + fontSize * 0.65;

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, fontSize * 0.08);

  let curX = x;

  for (const part of parts) {
    if (remainingChars <= 0) break;

    if (part.kind === 'text') {
      const slice = part.value.slice(0, remainingChars);
      remainingChars -= slice.length;
      ctx.font = mainFont;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(slice, curX, midY);
      curX += ctx.measureText(slice).width;
    } else {
      const tokenLen = part.num.length + part.den.length + 1;
      const fracProg = Math.min(1, remainingChars / tokenLen);
      remainingChars -= tokenLen;

      ctx.font = fracFont;
      const numW = ctx.measureText(part.num).width;
      const denW = ctx.measureText(part.den).width;
      const boxW = Math.max(numW, denW) + 12;
      const centerX = curX + boxW / 2;

      // Numerator
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(part.num, centerX, midY - 4);

      // Fraction bar (vinculum)
      ctx.beginPath();
      ctx.moveTo(curX + 2, midY);
      ctx.lineTo(curX + 2 + (boxW - 4) * fracProg, midY);
      ctx.stroke();

      // Denominator
      if (fracProg > 0.35) {
        ctx.textBaseline = 'top';
        ctx.fillText(part.den, centerX, midY + 4);
      }

      ctx.textAlign = 'left';
      curX += boxW + 4;
    }
  }

  ctx.textBaseline = 'top';
  return { endX: curX, midY };
}

function adaptColor(color: string | undefined, darkMode: boolean, fallbackLight = '#0f172a'): string {
  const c = color || fallbackLight;
  if (!darkMode) return c;
  // Flip very dark ink colors to crisp light ink on dark board
  if (c === '#0f172a' || c === '#1e293b' || c === '#334155' || c === '#000000') {
    return '#f1f5f9';
  }
  if (c === '#0369a1') return '#38bdf8';
  if (c === '#7c3aed' || c === '#6d28d9') return '#a78bfa';
  if (c === '#be185d') return '#f472b6';
  if (c === '#059669' || c === '#047857') return '#34d399';
  return c;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    lines.push(current);
  }
  return lines;
}

export function renderBoardBackground(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions,
): void {
  const { darkMode, zoom, panX, panY, width, height } = opts;
  ctx.save();
  ctx.fillStyle = darkMode ? '#0f172a' : '#fdfbf7';
  ctx.fillRect(0, 0, width, height);

  const dotSpacing = 28 * zoom;
  if (dotSpacing >= 12) {
    ctx.fillStyle = darkMode ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.14)';
    const offsetX = ((panX % dotSpacing) + dotSpacing) % dotSpacing;
    const offsetY = ((panY % dotSpacing) + dotSpacing) % dotSpacing;
    for (let gx = offsetX; gx < width; gx += dotSpacing) {
      for (let gy = offsetY; gy < height; gy += dotSpacing) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }
  }
  ctx.restore();
}

export function renderWhiteboard(
  ctx: CanvasRenderingContext2D,
  items: AnimatedAction[],
  opts: RenderOptions,
  skipBackground = false,
): CursorPoint {
  const { darkMode, zoom, panX, panY, width, height } = opts;

  ctx.save();
  if (!skipBackground) {
    renderBoardBackground(ctx, opts);
  }

  // Fit virtual 1200x720 board + user zoom/pan
  const baseScale = Math.min(width / BOARD_WIDTH, height / BOARD_HEIGHT);
  const scale = baseScale * zoom;
  const originX = (width - BOARD_WIDTH * scale) / 2 + panX;
  const originY = (height - BOARD_HEIGHT * scale) / 2 + panY;

  ctx.translate(originX, originY);
  ctx.scale(scale, scale);

  let cursor: CursorPoint = { x: 0, y: 0, active: false };

  for (const item of items) {
    const p = Math.max(0, Math.min(1, item.progress));
    if (p <= 0) continue;
    const a = item.action;

    switch (a.type) {
      case 'write_text': {
        const fontSize = a.fontSize || 20;
        const fontFamily =
          a.style === 'handwriting'
            ? "'Caveat', cursive"
            : a.style === 'heading'
              ? "'Inter', sans-serif"
              : "'Inter', sans-serif";
        const weight = a.style === 'heading' ? '700' : a.style === 'handwriting' ? '600' : '500';
        ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = adaptColor(a.color, darkMode);
        ctx.textBaseline = 'top';

        const maxW = a.maxWidth || 640;
        const formattedText = formatMathText(a.text);
        const visibleCount = Math.max(1, Math.floor(formattedText.length * p));
        const partialText = formattedText.slice(0, visibleCount);
        const lines = wrapTextLines(ctx, partialText, maxW);
        const lineHeight = fontSize * 1.32;

        lines.forEach((line, idx) => {
          ctx.fillText(line, a.x, a.y + idx * lineHeight);
        });

        if (p < 1) {
          const lastLine = lines[lines.length - 1] || '';
          const w = ctx.measureText(lastLine).width;
          cursor = {
            x: a.x + w,
            y: a.y + (lines.length - 1) * lineHeight + fontSize * 0.5,
            active: true,
          };
        }
        break;
      }

      case 'write_equation':
      case 'draw_image':
      case 'clear_board':
        // write_equation (KaTeX) and draw_image (educational illustrations) are rendered
        // in the synchronized high-DPI KaTeX/Image overlay layer in WhiteboardCanvas.
        break;

      case 'highlight': {
        ctx.save();
        const col = a.color || '#fef08a';
        if (a.mode === 'marker') {
          ctx.globalAlpha = darkMode ? 0.28 : 0.55;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.roundRect(a.x, a.y, a.width * p, a.height, 8);
          ctx.fill();
        } else if (a.mode === 'underline') {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(3, a.height);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + a.width * p, a.y);
          ctx.stroke();
        } else if (a.mode === 'box') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.5;
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = darkMode ? 'rgba(30,41,59,0.45)' : 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.roundRect(a.x, a.y, a.width, a.height, 12);
          ctx.fill();
          ctx.stroke();
        } else if (a.mode === 'circle') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(
            a.x + a.width / 2,
            a.y + a.height / 2,
            a.width / 2,
            a.height / 2,
            0,
            0,
            Math.PI * 2 * p,
          );
          ctx.stroke();
        }
        ctx.restore();
        if (p < 1) {
          cursor = { x: a.x + a.width * p, y: a.y + a.height / 2, active: true };
        }
        break;
      }

      case 'draw_shape': {
        ctx.save();
        ctx.strokeStyle = adaptColor(a.color, darkMode, '#0284c7');
        ctx.lineWidth = a.strokeWidth || 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (a.fillColor) {
          ctx.fillStyle = a.fillColor;
        }
        ctx.beginPath();
        if (a.shape === 'circle') {
          const r = a.radius || 45;
          ctx.arc(a.x, a.y, r, 0, Math.PI * 2 * p);
        } else if (a.shape === 'rect') {
          const w = a.width || 120;
          const h = a.height || 80;
          ctx.rect(a.x, a.y, w * p, h);
        } else if (a.shape === 'triangle') {
          const w = a.width || 120;
          const h = a.height || 100;
          ctx.moveTo(a.x + w / 2, a.y);
          if (p > 0.33) ctx.lineTo(a.x + w, a.y + h);
          if (p > 0.66) ctx.lineTo(a.x, a.y + h);
          if (p > 0.95) ctx.closePath();
        } else if (a.shape === 'line') {
          const w = a.width || 120;
          const h = a.height || 0;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + w * p, a.y + h * p);
        }
        if (a.fillColor && p > 0.9) ctx.fill();
        ctx.stroke();
        if (a.label && p > 0.8) {
          ctx.font = "600 15px 'Inter', sans-serif";
          ctx.fillStyle = adaptColor(a.color, darkMode);
          ctx.fillText(a.label, a.x + 8, a.y - 22);
        }
        ctx.restore();
        break;
      }

      case 'draw_arrow': {
        ctx.save();
        const col = adaptColor(a.color, darkMode, '#e11d48');
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = a.strokeWidth || 2.5;
        ctx.lineCap = 'round';

        const cx = (a.fromX + a.toX) / 2;
        const cy = (a.fromY + a.toY) / 2 - (a.curved ? 55 : 0);

        ctx.beginPath();
        ctx.moveTo(a.fromX, a.fromY);
        const curX =
          (1 - p) * (1 - p) * a.fromX + 2 * (1 - p) * p * cx + p * p * a.toX;
        const curY =
          (1 - p) * (1 - p) * a.fromY + 2 * (1 - p) * p * cy + p * p * a.toY;

        const steps = Math.max(8, Math.floor(30 * p));
        for (let i = 1; i <= steps; i++) {
          const t = (i / steps) * p;
          const px = (1 - t) * (1 - t) * a.fromX + 2 * (1 - t) * t * cx + t * t * a.toX;
          const py = (1 - t) * (1 - t) * a.fromY + 2 * (1 - t) * t * cy + t * t * a.toY;
          ctx.lineTo(px, py);
        }
        ctx.stroke();

        if (p > 0.85) {
          const angle = Math.atan2(a.toY - cy, a.toX - cx);
          const headLen = 11;
          ctx.beginPath();
          ctx.moveTo(a.toX, a.toY);
          ctx.lineTo(
            a.toX - headLen * Math.cos(angle - Math.PI / 6),
            a.toY - headLen * Math.sin(angle - Math.PI / 6),
          );
          ctx.lineTo(
            a.toX - headLen * Math.cos(angle + Math.PI / 6),
            a.toY - headLen * Math.sin(angle + Math.PI / 6),
          );
          ctx.closePath();
          ctx.fill();
        }

        if (a.label && p > 0.6) {
          ctx.font = "600 15px 'Caveat', cursive";
          ctx.fillText(a.label, cx - 35, cy - 12);
        }
        if (p < 1) {
          cursor = { x: curX, y: curY, active: true };
        }
        ctx.restore();
        break;
      }

      case 'draw_table': {
        ctx.save();
        const colWidths =
          a.colWidths && a.colWidths.length === a.headers.length
            ? a.colWidths
            : a.headers.map(() => 180);
        const totalW = colWidths.reduce((acc, w) => acc + w, 0);
        const rowH = 38;
        const totalRows = 1 + a.rows.length;
        const accent = a.color || '#0284c7';

        // Header bg
        ctx.fillStyle = darkMode ? 'rgba(14,165,233,0.22)' : 'rgba(14,165,233,0.12)';
        ctx.fillRect(a.x, a.y, totalW * Math.min(1, p * 2), rowH);

        // Highlight row
        if (typeof a.highlightRow === 'number' && p > 0.4) {
          ctx.fillStyle = darkMode ? 'rgba(250,204,21,0.16)' : 'rgba(254,240,138,0.55)';
          ctx.fillRect(a.x, a.y + (a.highlightRow + 1) * rowH, totalW, rowH);
        }

        // Borders
        ctx.strokeStyle = darkMode ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.35)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(a.x, a.y, totalW, rowH * totalRows);

        let curColX = a.x;
        for (let c = 0; c < colWidths.length - 1; c++) {
          curColX += colWidths[c];
          ctx.beginPath();
          ctx.moveTo(curColX, a.y);
          ctx.lineTo(curColX, a.y + rowH * totalRows);
          ctx.stroke();
        }
        for (let r = 1; r < totalRows; r++) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y + r * rowH);
          ctx.lineTo(a.x + totalW, a.y + r * rowH);
          ctx.stroke();
        }

        // Header text
        ctx.font = "700 14px 'Inter', sans-serif";
        ctx.fillStyle = adaptColor(accent, darkMode);
        ctx.textBaseline = 'middle';
        let hx = a.x;
        a.headers.forEach((h, idx) => {
          ctx.fillText(h, hx + 10, a.y + rowH / 2);
          hx += colWidths[idx];
        });

        // Rows progressive
        const visibleRows = Math.ceil(a.rows.length * p);
        ctx.font = "500 14px 'Inter', sans-serif";
        ctx.fillStyle = darkMode ? '#e2e8f0' : '#1e293b';
        for (let r = 0; r < visibleRows; r++) {
          let rx = a.x;
          a.rows[r].forEach((cell, idx) => {
            ctx.fillText(formatMathText(cell), rx + 10, a.y + (r + 1) * rowH + rowH / 2);
            rx += colWidths[idx] || 180;
          });
        }
        ctx.restore();
        break;
      }

      case 'draw_graph': {
        ctx.save();
        const pad = 42;
        const gx = a.x + pad;
        const gy = a.y + 30;
        const gw = a.width - pad - 18;
        const gh = a.height - 62;

        // Card frame
        ctx.fillStyle = darkMode ? 'rgba(30,41,59,0.65)' : 'rgba(255,255,255,0.88)';
        ctx.strokeStyle = darkMode ? 'rgba(148,163,184,0.25)' : 'rgba(148,163,184,0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(a.x, a.y, a.width, a.height, 14);
        ctx.fill();
        ctx.stroke();

        if (a.title) {
          ctx.font = "700 15px 'Inter', sans-serif";
          ctx.fillStyle = darkMode ? '#f8fafc' : '#0f172a';
          ctx.fillText(a.title, a.x + 16, a.y + 18);
        }

        const toCanvasX = (vx: number) => gx + ((vx - a.xMin) / (a.xMax - a.xMin)) * gw;
        const toCanvasY = (vy: number) => gy + gh - ((vy - a.yMin) / (a.yMax - a.yMin)) * gh;

        // Gridlines
        ctx.strokeStyle = darkMode ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 1;
        for (let xi = Math.ceil(a.xMin); xi <= Math.floor(a.xMax); xi++) {
          const cx = toCanvasX(xi);
          ctx.beginPath();
          ctx.moveTo(cx, gy);
          ctx.lineTo(cx, gy + gh);
          ctx.stroke();
        }
        for (let yi = Math.ceil(a.yMin); yi <= Math.floor(a.yMax); yi += 2) {
          const cy = toCanvasY(yi);
          ctx.beginPath();
          ctx.moveTo(gx, cy);
          ctx.lineTo(gx + gw, cy);
          ctx.stroke();
        }

        // Axes
        ctx.strokeStyle = darkMode ? '#94a3b8' : '#475569';
        ctx.lineWidth = 1.8;
        if (a.yMin <= 0 && a.yMax >= 0) {
          const y0 = toCanvasY(0);
          ctx.beginPath();
          ctx.moveTo(gx, y0);
          ctx.lineTo(gx + gw, y0);
          ctx.stroke();
        }
        if (a.xMin <= 0 && a.xMax >= 0) {
          const x0 = toCanvasX(0);
          ctx.beginPath();
          ctx.moveTo(x0, gy);
          ctx.lineTo(x0, gy + gh);
          ctx.stroke();
        }

        // Tick labels
        ctx.font = "500 11px 'JetBrains Mono', monospace";
        ctx.fillStyle = darkMode ? '#94a3b8' : '#64748b';
        for (let xi = Math.ceil(a.xMin); xi <= Math.floor(a.xMax); xi++) {
          ctx.fillText(String(xi), toCanvasX(xi) - 4, gy + gh + 14);
        }

        // Curves
        const curveProgress = Math.min(1, p * 1.25);
        for (const curve of a.curves) {
          ctx.strokeStyle = curve.color || '#0284c7';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          const samples = 100;
          const maxSample = Math.floor(samples * curveProgress);
          let started = false;
          let lastPx = gx;
          let lastPy = gy + gh / 2;

          for (let i = 0; i <= maxSample; i++) {
            const vx = a.xMin + (i / samples) * (a.xMax - a.xMin);
            const vy = evaluateMathExpression(curve.fn, vx);
            if (!Number.isFinite(vy) || vy < a.yMin - 2 || vy > a.yMax + 2) {
              started = false;
              continue;
            }
            const px = toCanvasX(vx);
            const py = toCanvasY(vy);
            if (!started) {
              ctx.moveTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
            lastPx = px;
            lastPy = py;
          }
          ctx.stroke();
          if (p < 0.85) {
            cursor = { x: lastPx, y: lastPy, active: true };
          }
        }

        // Key points (roots, vertex)
        if (a.points && p > 0.7) {
          for (const pt of a.points) {
            const px = toCanvasX(pt.x);
            const py = toCanvasY(pt.y);
            ctx.fillStyle = pt.color || '#e11d48';
            ctx.beginPath();
            ctx.arc(px, py, 5.5, 0, Math.PI * 2);
            ctx.fill();
            if (pt.label) {
              ctx.font = "600 12px 'Inter', sans-serif";
              ctx.fillText(pt.label, px + 8, py - 8);
            }
          }
        }
        ctx.restore();
        break;
      }

      case 'draw_diagram': {
        ctx.save();
        if (a.title) {
          ctx.font = "700 16px 'Inter', sans-serif";
          ctx.fillStyle = darkMode ? '#e2e8f0' : '#0f172a';
          ctx.fillText(a.title, a.x, a.y);
        }

        const visibleNodes = Math.ceil(a.nodes.length * p);
        const nodeMap = new Map(a.nodes.map((n) => [n.id, n]));

        // Edges first
        if (p > 0.35) {
          ctx.strokeStyle = darkMode ? '#64748b' : '#94a3b8';
          ctx.lineWidth = 2;
          for (const edge of a.edges) {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) continue;
            const fx = from.x + (from.width || 160) / 2;
            const fy = from.y + (from.height || 54) / 2;
            const tx = to.x + (to.width || 160) / 2;
            const ty = to.y + (to.height || 54) / 2;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }

        // Nodes
        for (let i = 0; i < visibleNodes; i++) {
          const n = a.nodes[i];
          const nw = n.width || 180;
          const nh = n.height || 54;
          const col = n.color || '#06b6d4';

          ctx.fillStyle = darkMode ? '#1e293b' : '#ffffff';
          ctx.strokeStyle = col;
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (n.shape === 'circle') {
            ctx.arc(n.x + nw / 2, n.y + nh / 2, Math.min(nw, nh) / 2, 0, Math.PI * 2);
          } else {
            ctx.roundRect(n.x, n.y, nw, nh, n.shape === 'pill' ? nh / 2 : 10);
          }
          ctx.fill();
          ctx.stroke();

          ctx.font = "600 13px 'Inter', sans-serif";
          ctx.fillStyle = darkMode ? '#f1f5f9' : '#0f172a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(n.label, n.x + nw / 2, n.y + nh / 2, nw - 16);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
        }
        ctx.restore();
        break;
      }

      case 'clear_board':
        break;
    }
  }

  // Draw floating pencil cursor if active
  if (cursor.active) {
    ctx.save();
    ctx.translate(cursor.x, cursor.y);
    ctx.fillStyle = '#06b6d4';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  return cursor;
}
