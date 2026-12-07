import { describe, expect, it, vi } from 'vitest';
import { evaluateMathExpression, isValidMathExpression } from '../src/engine/mathEval';
import { formatMathText } from '../src/engine/whiteboardRenderer';
import { layoutWhiteboardActions, SAFE_BOTTOM, SAFE_TOP } from '../src/engine/layoutEngine';
import { mathToSpeech } from '../src/engine/mathSpeech';
import type { WhiteboardAction } from '../shared/types';
import { sanitizeActions } from '../server/validators';
import { buildBuiltInLesson } from '../server/lessons/starterLessons';
import { answerDoubtWithAI } from '../server/aiProvider';

vi.mock('../server/storage', () => ({
  getProviderConfigInternal: () => ({
    provider: 'builtin',
    model: 'offline-starter',
    fallbackModels: [],
    apiKey: '',
  }),
  updateProviderConfig: vi.fn(),
}));

describe('mathEval mathematical accuracy', () => {
  it('evaluates -x^2 with standard precedence as -(x^2)', () => {
    expect(evaluateMathExpression('-x^2', 2)).toBe(-4);
    expect(evaluateMathExpression('-x^2 + 4', 3)).toBe(-5);
    expect(evaluateMathExpression('(-x)^2', 2)).toBe(4);
  });

  it('handles implicit multiplication accurately', () => {
    expect(evaluateMathExpression('2x', 5)).toBe(10);
    expect(evaluateMathExpression('2(x+1)', 3)).toBe(8);
    expect(evaluateMathExpression('(x-2)(x-3)', 5)).toBe(6);
    expect(evaluateMathExpression('x^2 - 5x + 6', 2)).toBe(0);
    expect(evaluateMathExpression('2sin(0)', 0)).toBe(0);
  });

  it('rejects malformed expressions and division by zero safely', () => {
    expect(Number.isNaN(evaluateMathExpression('', 2))).toBe(true);
    expect(Number.isNaN(evaluateMathExpression('2+*x', 2))).toBe(true);
    expect(Number.isNaN(evaluateMathExpression('unknownfn(x)', 2))).toBe(true);
    expect(Number.isNaN(evaluateMathExpression('(x+1', 2))).toBe(true);
    expect(Number.isNaN(evaluateMathExpression('1/0', 2))).toBe(true);
    expect(isValidMathExpression('2+*x')).toBe(false);
    expect(isValidMathExpression('x^2 - 5x + 6')).toBe(true);
  });
});

describe('whiteboard action validator', () => {
  it('keeps valid actions and strips malformed ones', () => {
    const cleaned = sanitizeActions([
      { type: 'write_text', x: 60, y: 60, text: 'Hello' },
      { type: 'write_text', x: -500, y: 60, text: 'Out of bounds' },
      { type: 'unknown_cmd', foo: 'bar' },
      { type: 'write_equation', x: 80, y: 120, equation: 'ax^2 + bx + c = 0' },
    ]);
    expect(cleaned).toHaveLength(2);
    expect(cleaned[0].type).toBe('write_text');
    expect(cleaned[1].type).toBe('write_equation');
  });
});

describe('offline homework solver & honest fallback', () => {
  it('solves quadratic homework equations accurately in offline mode', () => {
    const lesson = buildBuiltInLesson({
      subjectId: 'math',
      chapterId: 'math-4',
      mode: 'solve',
      difficulty: 'adaptive',
      customPrompt: 'Solve 2x^2 - 5x + 2 = 0',
    });
    expect(lesson.chapterTitle).toContain('2x² - 5x + 2 = 0');
    expect(lesson.studyMaterials.summary).toContain('D = 9');
    expect(lesson.studyMaterials.summary).toContain('x = 2');
    expect(lesson.studyMaterials.summary).toContain('x = 0.5');
  });

  it('never pretends offline fallback is AI-generated', async () => {
    const res = await answerDoubtWithAI({
      question: 'Why is D called the discriminant?',
      subject: 'Mathematics',
      chapterTitle: 'Quadratic Equations',
      difficulty: 'standard',
    });
    expect(res.isFallback).toBe(true);
    expect(res.providerUsed).toBe('offline-curriculum-starter');
  });

  it('converts raw LaTeX and caret exponents to clean Unicode math', () => {
    expect(formatMathText('\\text{HCF}(a, b) \\times \\text{LCM}(a, b) = a \\times b')).toBe(
      'HCF(a, b) × LCM(a, b) = a × b',
    );
    expect(formatMathText('a^2 = 2b^2')).toBe('a² = 2b²');
    expect(formatMathText('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}')).toBe(
      'x = (-b ± √(b² - 4ac))/(2a)',
    );
  });
});

describe('mathToSpeech natural pronunciation', () => {
  it('converts powers, roots, fractions, and inequalities cleanly without LaTeX syntax', () => {
    expect(mathToSpeech('x²')).toBe('x squared');
    expect(mathToSpeech('x³')).toBe('x cubed');
    expect(mathToSpeech('x^5')).toBe('x raised to the power of 5');
    expect(mathToSpeech('a = 0')).toBe('a equals 0');
    expect(mathToSpeech('a ≠ 0')).toBe('a is not equal to 0');
    expect(mathToSpeech('\\sqrt{x}')).toBe('square root of x');
    expect(mathToSpeech('x/y')).toBe('x divided by y');
    expect(mathToSpeech('$ax^2 + bx + c = 0$')).toBe('a x squared plus b x plus c equals 0');
    expect(mathToSpeech('D = b² - 4ac')).toBe('D equals b squared minus 4 a c');

    const complex = mathToSpeech('\\text{Time} = \\frac{\\text{Distance}}{\\text{Speed}}');
    expect(complex).toBe('Time equals Distance divided by Speed');
    expect(complex).not.toMatch(/[$\\{}]/);
  });
});

describe('deterministic layout engine (50+ operations regression)', () => {
  it('places 55 consecutive operations across pages with zero bounding-box overlaps', () => {
    const ops: WhiteboardAction[] = [];
    for (let i = 0; i < 55; i++) {
      if (i % 5 === 0) {
        ops.push({ type: 'write_text', x: 10, y: 10, text: `Heading ${i}: Quadratic Step`, style: 'heading' });
      } else if (i % 5 === 1) {
        ops.push({ type: 'write_equation', x: 900, y: 10, equation: `\\frac{24}{18 - x} - \\frac{24}{18 + x} = 1` });
      } else if (i % 5 === 2) {
        ops.push({ type: 'highlight', mode: 'marker', x: 0, y: 0, width: 10, height: 10 });
      } else if (i % 5 === 3) {
        ops.push({ type: 'draw_graph', x: 0, y: 0, width: 460, height: 260, xMin: -2, xMax: 6, yMin: -2, yMax: 8, curves: [{ fn: 'x^2 - 5*x + 6' }] });
      } else {
        ops.push({ type: 'draw_image', x: 0, y: 0, width: 420, height: 220, prompt: 'Circuit diagram' });
      }
    }

    const layout = layoutWhiteboardActions(ops);
    expect(layout.pages.length).toBeGreaterThan(1);

    for (const page of layout.pages) {
      const flowBoxes = page.filter((b) => b.column !== 'overlay');
      for (const box of flowBoxes) {
        expect(box.y).toBeGreaterThanOrEqual(SAFE_TOP);
        expect(box.y + box.height).toBeLessThanOrEqual(SAFE_BOTTOM + 20);
      }
      // Verify zero overlaps between any two flow boxes on the same page
      for (let i = 0; i < flowBoxes.length; i++) {
        for (let j = i + 1; j < flowBoxes.length; j++) {
          const a = flowBoxes[i];
          const b = flowBoxes[j];
          const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
          const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
          expect(overlapX && overlapY).toBe(false);
        }
      }
    }
  });
});
