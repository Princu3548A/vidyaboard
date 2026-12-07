import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  Maximize2,
  Minimize2,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Settings,
  Sun,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  formatMathText,
  renderBoardBackground,
  renderWhiteboard,
  type AnimatedAction,
} from '../engine/whiteboardRenderer';
import type { ProviderStatusBanner } from '../hooks/useClassroomEngine';

interface WhiteboardCanvasProps {
  items: AnimatedAction[];
  darkMode: boolean;
  onToggleDark: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onOpenSettings: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  providerBanner: ProviderStatusBanner | null;
  lessonTitle?: string;
  pageIndex?: number;
  totalPages?: number;
  onChangePage?: (idx: number) => void;
}

function normalizeLatexForKatex(raw: string): string {
  let s = raw.trim();
  // Strip outer $...$ if present
  if (s.startsWith('$$') && s.endsWith('$$')) s = s.slice(2, -2).trim();
  else if (s.startsWith('$') && s.endsWith('$')) s = s.slice(1, -1).trim();

  // Convert Unicode symbols to LaTeX so KaTeX renders uniformly
  s = s
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/±/g, '\\pm ')
    .replace(/×/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/≠/g, '\\neq ')
    .replace(/≤/g, '\\leq ')
    .replace(/≥/g, '\\geq ')
    .replace(/⇒/g, '\\Rightarrow ')
    .replace(/→/g, '\\rightarrow ')
    .replace(/√\(([^)]+)\)/g, '\\sqrt{$1}');

  // If equation has plain inline fractions like a/b or (expr)/(expr) without \frac, convert to \frac
  if (!s.includes('\\frac')) {
    s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, '\\frac{$1}{$2}');
    s = s.replace(/\(([^()]+)\)\s*\/\s*([a-zA-Z0-9^]+)/g, '\\frac{$1}{$2}');
    s = s.replace(/([a-zA-Z0-9^]+)\s*\/\s*([a-zA-Z0-9^()]+)/g, '\\frac{$1}{$2}');
  }

  return s;
}

function renderSafeKatex(raw: string): { html?: string; fallbackText?: string } {
  const latex = normalizeLatexForKatex(raw);
  try {
    return {
      html: katex.renderToString(latex, {
        displayMode: false,
        throwOnError: true,
        strict: false,
      }),
    };
  } catch {
    // Attempt brace-balancing repair before falling back to readable Unicode math
    const openCount = (latex.match(/\{/g) || []).length;
    const closeCount = (latex.match(/\}/g) || []).length;
    const repaired =
      openCount > closeCount ? latex + '}'.repeat(openCount - closeCount) : latex;
    try {
      return {
        html: katex.renderToString(repaired, {
          displayMode: false,
          throwOnError: true,
          strict: false,
        }),
      };
    } catch {
      return { fallbackText: formatMathText(raw) };
    }
  }
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  items,
  darkMode,
  onToggleDark,
  onUndo,
  canUndo,
  onOpenSettings,
  sidebarOpen,
  onToggleSidebar,
  providerBanner,
  lessonTitle,
  pageIndex = 0,
  totalPages = 1,
  onChangePage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCacheRef = useRef<HTMLCanvasElement | null>(null);
  const committedCacheRef = useRef<HTMLCanvasElement | null>(null);
  const lastBgKeyRef = useRef<string>('');
  const lastCommittedKeyRef = useRef<string>('');

  const [size, setSize] = useState({ width: 960, height: 640 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const transform = useMemo(() => {
    const baseScale = Math.min(size.width / BOARD_WIDTH, size.height / BOARD_HEIGHT);
    const scale = baseScale * zoom;
    const originX = (size.width - BOARD_WIDTH * scale) / 2 + pan.x;
    const originY = (size.height - BOARD_HEIGHT * scale) / 2 + pan.y;
    return { scale, originX, originY };
  }, [size, zoom, pan]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.floor(size.width * dpr);
    const ph = Math.floor(size.height * dpr);

    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const opts = {
      darkMode,
      zoom,
      panX: pan.x,
      panY: pan.y,
      width: size.width,
      height: size.height,
    };

    const bgKey = `${pw}x${ph}:${darkMode}:${zoom}:${pan.x}:${pan.y}`;
    if (!bgCacheRef.current) bgCacheRef.current = document.createElement('canvas');
    const bgCanvas = bgCacheRef.current;
    if (lastBgKeyRef.current !== bgKey) {
      bgCanvas.width = pw;
      bgCanvas.height = ph;
      const bgCtx = bgCanvas.getContext('2d');
      if (bgCtx) {
        bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderBoardBackground(bgCtx, opts);
      }
      lastBgKeyRef.current = bgKey;
    }

    const canvasItems = items.filter(
      (it) => it.action.type !== 'write_equation' && it.action.type !== 'draw_image',
    );
    const committedItems = canvasItems.filter((it) => it.progress >= 1);
    const animatingItems = canvasItems.filter((it) => it.progress > 0 && it.progress < 1);
    const committedKey = `${bgKey}:c=${committedItems.length}:${committedItems.map((c) => c.action.type).join(',')}`;

    if (!committedCacheRef.current) committedCacheRef.current = document.createElement('canvas');
    const comCanvas = committedCacheRef.current;
    if (lastCommittedKeyRef.current !== committedKey) {
      comCanvas.width = pw;
      comCanvas.height = ph;
      const comCtx = comCanvas.getContext('2d');
      if (comCtx) {
        comCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        comCtx.clearRect(0, 0, size.width, size.height);
        if (committedItems.length > 0) {
          renderWhiteboard(comCtx, committedItems, opts, true);
        }
      }
      lastCommittedKeyRef.current = committedKey;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCanvas, 0, 0);
    ctx.drawImage(comCanvas, 0, 0);

    if (animatingItems.length > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderWhiteboard(ctx, animatingItems, opts, true);
    }
  }, [items, darkMode, zoom, pan, size]);

  const equationItems = useMemo(
    () => items.filter((it) => it.action.type === 'write_equation' && it.progress > 0),
    [items],
  );

  const imageItems = useMemo(
    () => items.filter((it) => it.action.type === 'draw_image' && it.progress > 0),
    [items],
  );

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `vidyaboard-${Date.now()}.png`;
    a.click();
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden rounded-2xl border transition-colors ${
        darkMode
          ? 'bg-slate-900 border-slate-700/80'
          : 'bg-[#fdfbf7] border-slate-200/90 shadow-sm'
      }`}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        setIsDragging(true);
        dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      }}
      onMouseMove={(e) => {
        if (!isDragging || !dragStartRef.current) return;
        setPan({
          x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
          y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
        });
      }}
      onMouseUp={() => {
        setIsDragging(false);
        dragStartRef.current = null;
      }}
      onMouseLeave={() => {
        setIsDragging(false);
        dragStartRef.current = null;
      }}
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        setZoom((z) => Math.max(0.5, Math.min(2.4, Number((z + delta).toFixed(2)))));
      }}
    >
      <canvas
        ref={canvasRef}
        className={`block w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      />

      {/* Synchronized KaTeX & Educational Image Overlay */}
      <div
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{
          width: BOARD_WIDTH,
          height: BOARD_HEIGHT,
          transform: `translate(${transform.originX}px, ${transform.originY}px) scale(${transform.scale})`,
        }}
      >
        {equationItems.map((item, idx) => {
          if (item.action.type !== 'write_equation') return null;
          const a = item.action;
          const rendered = renderSafeKatex(a.equation);
          const color =
            darkMode &&
            (!a.color || a.color === '#0f172a' || a.color === '#1e293b' || a.color === '#334155')
              ? '#f1f5f9'
              : a.color || (darkMode ? '#f1f5f9' : '#0f172a');

          return rendered.html ? (
            <div
              key={`eq-${idx}-${a.x}-${a.y}`}
              className="absolute leading-snug max-w-[530px]"
              style={{
                left: a.x,
                top: a.y,
                fontSize: `${a.fontSize || 22}px`,
                color,
                clipPath: `inset(0 ${Math.max(0, (1 - item.progress) * 100)}% 0 0)`,
              }}
              dangerouslySetInnerHTML={{ __html: rendered.html }}
            />
          ) : (
            <div
              key={`eq-${idx}-${a.x}-${a.y}`}
              className="absolute font-math font-semibold leading-snug max-w-[530px]"
              style={{
                left: a.x,
                top: a.y,
                fontSize: `${a.fontSize || 20}px`,
                color,
                clipPath: `inset(0 ${Math.max(0, (1 - item.progress) * 100)}% 0 0)`,
              }}
            >
              {rendered.fallbackText}
            </div>
          );
        })}

        {imageItems.map((item, idx) => {
          if (item.action.type !== 'draw_image') return null;
          const a = item.action;
          return (
            <div
              key={`img-${idx}-${a.x}-${a.y}`}
              className={`absolute rounded-xl border overflow-hidden shadow-sm flex flex-col ${
                darkMode ? 'bg-slate-800/90 border-slate-700' : 'bg-white/95 border-slate-200'
              }`}
              style={{
                left: a.x,
                top: a.y,
                width: a.width,
                height: a.height,
                opacity: Math.min(1, item.progress * 1.4),
              }}
            >
              {a.imageUrl ? (
                <img
                  src={a.imageUrl}
                  alt={a.label || a.prompt}
                  className="w-full flex-1 object-contain p-1.5"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-4 text-center text-xs gap-1.5 opacity-80">
                  <ImageOff className="w-5 h-5 text-amber-500" />
                  <span className="font-semibold">Educational Illustration Unavailable</span>
                  <span className="text-[11px] opacity-75">{a.error || a.prompt}</span>
                </div>
              )}
              {a.label && (
                <div className="px-2.5 py-1 text-[11px] font-semibold text-center border-t border-slate-200 dark:border-slate-700 truncate">
                  {a.label}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Compact Floating VidyaBoard Logo (Top-Left, outside y >= 65 writing zone) */}
      <div className="absolute top-2.5 left-3 flex items-center gap-2 pointer-events-none select-none">
        <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-cyan-500 to-pink-500 flex items-center justify-center text-white font-bold text-xs shadow-xs">
          V
        </div>
        <span
          className={`font-bold tracking-tight text-sm ${
            darkMode ? 'text-slate-200/85' : 'text-slate-800/85'
          }`}
        >
          VidyaBoard
        </span>
        {lessonTitle && (
          <span className="hidden lg:inline-block text-[11px] px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500 dark:text-slate-400">
            {lessonTitle}
          </span>
        )}
      </div>

      {/* Top-right floating toolbar (Board controls + Provider status + Theme + Settings + Sidebar) */}
      <div
        className={`absolute top-2.5 right-3 flex items-center gap-1 rounded-full px-2 py-1 backdrop-blur-md border shadow-sm ${
          darkMode
            ? 'bg-slate-800/85 border-slate-700 text-slate-200'
            : 'bg-white/90 border-slate-200 text-slate-700'
        }`}
      >
        {providerBanner && (
          <button
            type="button"
            onClick={onOpenSettings}
            title={providerBanner.providerError || providerBanner.providerUsed}
            className={`hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold mr-1 ${
              providerBanner.isFallback
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                providerBanner.isFallback ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span>
              {providerBanner.isFallback
                ? `Offline (${providerBanner.providerError ? 'Fallback' : 'No Key'})`
                : 'Live AI'}
            </span>
          </button>
        )}

        {totalPages > 1 && onChangePage && (
          <div className="flex items-center gap-0.5 mr-1 px-1.5 py-0.5 rounded-full bg-slate-500/10 text-[11px] font-semibold">
            <button
              type="button"
              disabled={pageIndex <= 0}
              onClick={() => onChangePage(pageIndex - 1)}
              title="Previous whiteboard page"
              className="p-0.5 rounded-full disabled:opacity-35 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span>
              P{pageIndex + 1}/{totalPages}
            </span>
            <button
              type="button"
              disabled={pageIndex >= totalPages - 1}
              onClick={() => onChangePage(pageIndex + 1)}
              title="Next whiteboard page"
              className="p-0.5 rounded-full disabled:opacity-35 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo last board action"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-35 transition"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
          title="Zoom out"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] font-medium min-w-[34px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
          title="Zoom in"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          title="Reset view"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleDownload}
          title="Download board as PNG"
          className="p-1.5 rounded-full text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/15 transition"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          title="Toggle fullscreen"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        <div className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-0.5" />
        <button
          type="button"
          onClick={onToggleDark}
          title="Toggle Dark / Light mode"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          title="AI Provider Settings"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Toggle lesson sidebar"
          className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition"
        >
          {sidebarOpen ? (
            <PanelRightClose className="w-3.5 h-3.5" />
          ) : (
            <PanelRightOpen className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  );
};
