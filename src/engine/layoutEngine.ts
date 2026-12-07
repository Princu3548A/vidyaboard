import type { WhiteboardAction } from '../../shared/types';

export const BOARD_WIDTH = 1200;
export const BOARD_HEIGHT = 720;

export const SAFE_TOP = 68;
export const SAFE_BOTTOM = 648;
export const LEFT_COL_X = 48;
export const LEFT_COL_WIDTH = 540;
export const RIGHT_COL_X = 620;
export const RIGHT_COL_WIDTH = 530;
export const GAP_Y = 16;

export interface LayoutBox {
  id: string;
  page: number;
  column: 'left' | 'right' | 'overlay';
  x: number;
  y: number;
  width: number;
  height: number;
  targetId?: string;
  action: WhiteboardAction;
}

export interface LayoutState {
  pages: LayoutBox[][];
  leftCursorY: number;
  rightCursorY: number;
  lastLeftId?: string;
  lastRightId?: string;
  lastPlacedId?: string;
}

export function createInitialLayoutState(): LayoutState {
  return {
    pages: [[]],
    leftCursorY: SAFE_TOP,
    rightCursorY: SAFE_TOP,
  };
}

function estimateTextDimensions(
  text: string,
  fontSize: number,
  maxWidth: number,
): { width: number; height: number } {
  const avgCharW = fontSize * 0.54;
  const paragraphs = text.split('\n');
  let totalLines = 0;
  let widest = 0;

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
      continue;
    }
    let lineW = 0;
    let linesInPara = 1;
    for (const w of words) {
      const wordW = (w.length + 1) * avgCharW;
      if (lineW + wordW > maxWidth && lineW > 0) {
        widest = Math.max(widest, lineW);
        linesInPara += 1;
        lineW = wordW;
      } else {
        lineW += wordW;
      }
    }
    widest = Math.max(widest, lineW);
    totalLines += linesInPara;
  }

  const lineHeight = fontSize * 1.38;
  return {
    width: Math.min(maxWidth, Math.max(80, Math.ceil(widest))),
    height: Math.max(lineHeight, Math.ceil(totalLines * lineHeight) + 6),
  };
}

function estimateEquationDimensions(
  equation: string,
  fontSize: number,
  maxWidth: number,
): { width: number; height: number } {
  const hasFrac = equation.includes('\\frac') || /\S+\/\S+/.test(equation);
  const alignedLines = (equation.match(/\\\\/g) || []).length + 1;
  const plainLen = equation
    .replace(/\\(?:text|mathrm|mathbf|frac|sqrt|begin|end)\b/g, '')
    .replace(/[{}]/g, '').length;
  const estW = Math.min(maxWidth, Math.max(120, plainLen * fontSize * 0.56 + 24));
  const singleLineH = hasFrac ? fontSize * 2.35 : fontSize * 1.55;
  const wrappedLines = plainLen * fontSize * 0.56 > maxWidth ? 2 : 1;
  const totalLines = Math.max(alignedLines, wrappedLines);
  return {
    width: estW,
    height: Math.ceil(totalLines * singleLineH) + 8,
  };
}

function chooseColumn(action: WhiteboardAction): 'left' | 'right' | 'overlay' {
  if (action.type === 'highlight' || action.type === 'draw_arrow') {
    return 'overlay';
  }
  if (
    action.type === 'draw_graph' ||
    action.type === 'draw_image' ||
    action.type === 'draw_diagram' ||
    action.type === 'draw_shape'
  ) {
    return 'right';
  }
  // If explicitly placed in right column (e.g. doubt callout at x >= 600), respect right column
  if ('x' in action && typeof action.x === 'number' && action.x >= 600) {
    return 'right';
  }
  return 'left';
}

function measureAction(action: WhiteboardAction, colWidth: number): { width: number; height: number } {
  switch (action.type) {
    case 'write_text':
      return estimateTextDimensions(
        action.text,
        action.fontSize || 19,
        Math.min(colWidth, action.maxWidth || colWidth),
      );
    case 'write_equation':
      return estimateEquationDimensions(action.equation, action.fontSize || 23, colWidth);
    case 'draw_table':
      return {
        width: Math.min(
          colWidth,
          (action.colWidths || action.headers.map(() => 160)).reduce((a, b) => a + b, 0),
        ),
        height: (action.rows.length + 1) * 38 + 12,
      };
    case 'draw_graph':
      return {
        width: Math.min(colWidth, action.width || 480),
        height: Math.min(360, action.height || 300),
      };
    case 'draw_image':
      return {
        width: Math.min(colWidth, action.width || 440),
        height: Math.min(340, action.height || 280),
      };
    case 'draw_diagram':
      return {
        width: colWidth,
        height: 240,
      };
    case 'draw_shape':
      return {
        width: Math.min(colWidth, action.width || (action.radius ? action.radius * 2 : 140)),
        height: Math.min(260, action.height || (action.radius ? action.radius * 2 : 110)),
      };
    default:
      return { width: 200, height: 40 };
  }
}

export function layoutWhiteboardActions(
  actions: WhiteboardAction[],
  initialState?: LayoutState,
): LayoutState {
  const state: LayoutState = initialState
    ? {
        pages: initialState.pages.map((p) => [...p]),
        leftCursorY: initialState.leftCursorY,
        rightCursorY: initialState.rightCursorY,
        lastLeftId: initialState.lastLeftId,
        lastRightId: initialState.lastRightId,
        lastPlacedId: initialState.lastPlacedId,
      }
    : createInitialLayoutState();

  let seq = state.pages.reduce((acc, p) => acc + p.length, 0);

  for (const rawAct of actions) {
    if (rawAct.type === 'clear_board') {
      state.pages = [[]];
      state.leftCursorY = SAFE_TOP;
      state.rightCursorY = SAFE_TOP;
      state.lastLeftId = undefined;
      state.lastRightId = undefined;
      state.lastPlacedId = undefined;
      continue;
    }

    const id = rawAct.id || `wb-${++seq}`;
    const col = chooseColumn(rawAct);
    const currentPageIdx = state.pages.length - 1;
    const currentPage = state.pages[currentPageIdx];

    if (col === 'overlay') {
      const target =
        (rawAct.type === 'highlight' &&
          currentPage.find((b) => b.id === (rawAct as { targetId?: string }).targetId)) ||
        currentPage.find((b) => b.id === state.lastPlacedId) ||
        currentPage[currentPage.length - 1];

      if (rawAct.type === 'highlight') {
        const anchored = target
          ? {
              ...rawAct,
              id,
              x: Math.max(40, target.x - 6),
              y: Math.max(SAFE_TOP - 4, target.y - 4),
              width: Math.min(LEFT_COL_WIDTH + 12, target.width + 12),
              height:
                rawAct.mode === 'underline'
                  ? Math.max(4, rawAct.height || 5)
                  : target.height + 8,
            }
          : { ...rawAct, id };

        currentPage.push({
          id,
          page: currentPageIdx,
          column: 'overlay',
          x: anchored.x,
          y: anchored.y,
          width: anchored.width,
          height: anchored.height,
          targetId: target?.id,
          action: anchored,
        });
      } else if (rawAct.type === 'draw_arrow') {
        const fromBox =
          currentPage.find((b) => b.id === state.lastLeftId) || currentPage[currentPage.length - 2];
        const toBox =
          currentPage.find((b) => b.id === state.lastRightId) || currentPage[currentPage.length - 1];

        const anchored =
          fromBox && toBox && fromBox.id !== toBox.id
            ? {
                ...rawAct,
                id,
                fromX: fromBox.x + fromBox.width,
                fromY: fromBox.y + fromBox.height / 2,
                toX: toBox.x,
                toY: toBox.y + toBox.height / 2,
              }
            : { ...rawAct, id };

        currentPage.push({
          id,
          page: currentPageIdx,
          column: 'overlay',
          x: Math.min(anchored.fromX, anchored.toX),
          y: Math.min(anchored.fromY, anchored.toY),
          width: Math.abs(anchored.toX - anchored.fromX),
          height: Math.abs(anchored.toY - anchored.fromY),
          action: anchored,
        });
      }
      continue;
    }

    const colX = col === 'left' ? LEFT_COL_X : RIGHT_COL_X;
    const colW = col === 'left' ? LEFT_COL_WIDTH : RIGHT_COL_WIDTH;
    const dims = measureAction(rawAct, colW);

    let cursorY = col === 'left' ? state.leftCursorY : state.rightCursorY;

    // Automatic pagination when current column overflows SAFE_BOTTOM
    if (cursorY + dims.height > SAFE_BOTTOM && currentPage.length > 0) {
      state.pages.push([]);
      state.leftCursorY = SAFE_TOP;
      state.rightCursorY = SAFE_TOP;
      cursorY = SAFE_TOP;
    }

    const pageIdx = state.pages.length - 1;
    const targetPage = state.pages[pageIdx];

    // Enforce non-overlapping placement inside column
    for (const existing of targetPage) {
      if (existing.column === col) {
        const overlapX = colX < existing.x + existing.width && colX + dims.width > existing.x;
        const overlapY = cursorY < existing.y + existing.height && cursorY + dims.height > existing.y;
        if (overlapX && overlapY) {
          cursorY = existing.y + existing.height + GAP_Y;
        }
      }
    }

    // Re-check page overflow after collision push
    if (cursorY + dims.height > SAFE_BOTTOM && targetPage.length > 0) {
      state.pages.push([]);
      state.leftCursorY = SAFE_TOP;
      state.rightCursorY = SAFE_TOP;
      cursorY = SAFE_TOP;
    }

    const finalPageIdx = state.pages.length - 1;
    let positionedAction: WhiteboardAction = { ...rawAct, id } as WhiteboardAction;

    if (positionedAction.type === 'write_text') {
      positionedAction = { ...positionedAction, x: colX, y: cursorY, maxWidth: colW };
    } else if (positionedAction.type === 'write_equation') {
      positionedAction = { ...positionedAction, x: colX + 8, y: cursorY };
    } else if (positionedAction.type === 'draw_table') {
      positionedAction = { ...positionedAction, x: colX, y: cursorY };
    } else if (positionedAction.type === 'draw_graph') {
      positionedAction = {
        ...positionedAction,
        x: colX,
        y: cursorY,
        width: dims.width,
        height: dims.height,
      };
    } else if (positionedAction.type === 'draw_image') {
      positionedAction = {
        ...positionedAction,
        x: colX,
        y: cursorY,
        width: dims.width,
        height: dims.height,
      };
    } else if (positionedAction.type === 'draw_shape') {
      positionedAction = {
        ...positionedAction,
        x: colX + 16,
        y: cursorY + 12,
        width: dims.width,
        height: dims.height,
      };
    } else if (positionedAction.type === 'draw_diagram') {
      // Shift diagram nodes relative to allocated (colX, cursorY)
      const minNodeX = Math.min(...positionedAction.nodes.map((n) => n.x));
      const minNodeY = Math.min(...positionedAction.nodes.map((n) => n.y));
      const dx = colX - minNodeX;
      const dy = cursorY + 34 - minNodeY;
      positionedAction = {
        ...positionedAction,
        x: colX,
        y: cursorY,
        nodes: positionedAction.nodes.map((n) => ({
          ...n,
          x: Math.max(colX, Math.min(colX + colW - 140, n.x + dx)),
          y: Math.max(cursorY + 30, Math.min(SAFE_BOTTOM - 60, n.y + dy)),
        })),
      };
    }

    state.pages[finalPageIdx].push({
      id,
      page: finalPageIdx,
      column: col,
      x: colX,
      y: cursorY,
      width: dims.width,
      height: dims.height,
      action: positionedAction,
    });

    if (col === 'left') {
      state.leftCursorY = cursorY + dims.height + GAP_Y;
      state.lastLeftId = id;
    } else {
      state.rightCursorY = cursorY + dims.height + GAP_Y;
      state.lastRightId = id;
    }
    state.lastPlacedId = id;
  }

  return state;
}
