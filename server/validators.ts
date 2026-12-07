import { z } from 'zod';
import type { WhiteboardAction } from '../shared/types';

const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const whiteboardActionSchema: z.ZodType<WhiteboardAction> = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('write_text'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    text: z.string().min(1).max(1200),
    fontSize: z.number().min(10).max(72).optional(),
    color: z.string().max(40).optional(),
    style: z.enum(['handwriting', 'heading', 'body', 'label']).optional(),
    maxWidth: z.number().min(40).max(2000).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('write_equation'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    equation: z.string().min(1).max(400),
    fontSize: z.number().min(12).max(72).optional(),
    color: z.string().max(40).optional(),
    label: z.string().max(120).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_shape'),
    id: z.string().optional(),
    shape: z.enum(['circle', 'rect', 'triangle', 'line', 'polygon']),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    width: z.number().min(1).max(2000).optional(),
    height: z.number().min(1).max(2000).optional(),
    radius: z.number().min(1).max(1000).optional(),
    points: z.array(pointSchema).max(30).optional(),
    color: z.string().max(40).optional(),
    fillColor: z.string().max(40).optional(),
    strokeWidth: z.number().min(1).max(16).optional(),
    label: z.string().max(120).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_arrow'),
    id: z.string().optional(),
    fromX: z.number().finite().min(0).max(3000),
    fromY: z.number().finite().min(0).max(3000),
    toX: z.number().finite().min(0).max(3000),
    toY: z.number().finite().min(0).max(3000),
    curved: z.boolean().optional(),
    color: z.string().max(40).optional(),
    label: z.string().max(120).optional(),
    strokeWidth: z.number().min(1).max(16).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('highlight'),
    id: z.string().optional(),
    mode: z.enum(['marker', 'circle', 'underline', 'box']),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    width: z.number().min(4).max(2000),
    height: z.number().min(4).max(2000),
    color: z.string().max(40).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_table'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    headers: z.array(z.string().max(120)).min(1).max(8),
    rows: z.array(z.array(z.string().max(200))).min(1).max(12),
    colWidths: z.array(z.number().min(40).max(600)).optional(),
    highlightRow: z.number().int().min(0).max(12).optional(),
    color: z.string().max(40).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_graph'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    width: z.number().min(120).max(1200),
    height: z.number().min(120).max(1200),
    xMin: z.number().finite(),
    xMax: z.number().finite(),
    yMin: z.number().finite(),
    yMax: z.number().finite(),
    title: z.string().max(120).optional(),
    xLabel: z.string().max(40).optional(),
    yLabel: z.string().max(40).optional(),
    curves: z
      .array(
        z.object({
          fn: z.string().min(1).max(120),
          color: z.string().max(40).optional(),
          label: z.string().max(80).optional(),
        }),
      )
      .min(1)
      .max(4),
    points: z
      .array(
        z.object({
          x: z.number().finite(),
          y: z.number().finite(),
          label: z.string().max(60).optional(),
          color: z.string().max(40).optional(),
        }),
      )
      .max(12)
      .optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_diagram'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    title: z.string().max(120).optional(),
    nodes: z
      .array(
        z.object({
          id: z.string().min(1).max(40),
          label: z.string().min(1).max(120),
          x: z.number().finite().min(0).max(2000),
          y: z.number().finite().min(0).max(2000),
          width: z.number().min(40).max(400).optional(),
          height: z.number().min(28).max(300).optional(),
          shape: z.enum(['rect', 'circle', 'pill']).optional(),
          color: z.string().max(40).optional(),
        }),
      )
      .min(1)
      .max(16),
    edges: z
      .array(
        z.object({
          from: z.string().min(1).max(40),
          to: z.string().min(1).max(40),
          label: z.string().max(60).optional(),
          color: z.string().max(40).optional(),
        }),
      )
      .max(24),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('draw_image'),
    id: z.string().optional(),
    x: z.number().finite().min(0).max(3000),
    y: z.number().finite().min(0).max(3000),
    width: z.number().min(80).max(1200),
    height: z.number().min(80).max(1000),
    prompt: z.string().min(3).max(500),
    label: z.string().max(120).optional(),
    imageUrl: z.string().max(8_000_000).optional(),
    error: z.string().max(300).optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(20000).optional(),
  }),
  z.object({
    type: z.literal('clear_board'),
    id: z.string().optional(),
    delayMs: z.number().min(0).max(30000).optional(),
    durationMs: z.number().min(100).max(5000).optional(),
  }),
]);

export function sanitizeActions(rawActions: unknown): WhiteboardAction[] {
  if (!Array.isArray(rawActions)) return [];
  const valid: WhiteboardAction[] = [];
  for (const item of rawActions) {
    const parsed = whiteboardActionSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

export const generateLessonRequestSchema = z.object({
  subjectId: z.string().min(1).max(60).default('math'),
  chapterId: z.string().min(1).max(80).default('math-4'),
  mode: z.enum(['topic', 'chapter', 'solve', 'practice', 'revise', 'exam', 'doubts']).default('topic'),
  difficulty: z.enum(['adaptive', 'foundation', 'standard', 'mastery']).default('adaptive'),
  customPrompt: z.string().max(4000).optional(),
  documentText: z.string().max(25000).optional(),
  documentName: z.string().max(200).optional(),
  imageDataUrl: z.string().max(6_000_000).optional(),
});

export const askDoubtRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  subject: z.string().max(80),
  chapterTitle: z.string().max(160),
  currentStepTitle: z.string().max(160).optional(),
  currentStepNarration: z.string().max(3000).optional(),
  awaitingQuestion: z.string().max(1000).optional(),
  mode: z.enum(['topic', 'chapter', 'solve', 'practice', 'revise', 'exam', 'doubts']).default('topic'),
  difficulty: z.enum(['adaptive', 'foundation', 'standard', 'mastery']).default('adaptive'),
  boardSummary: z.string().max(2000).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['student', 'teacher']),
        text: z.string().max(1500),
      }),
    )
    .max(12)
    .optional(),
});

export const nextStepRequestSchema = z.object({
  subject: z.string().max(80),
  chapterTitle: z.string().max(160),
  mode: z.enum(['topic', 'chapter', 'solve', 'practice', 'revise', 'exam', 'doubts']).default('topic'),
  completedSteps: z.array(z.string().max(200)).max(20),
  history: z
    .array(
      z.object({
        role: z.enum(['student', 'teacher']),
        text: z.string().max(1500),
      }),
    )
    .max(12)
    .optional(),
});

export const providerConfigSchema = z.object({
  provider: z.enum(['builtin', 'openrouter', 'groq', 'gemini']),
  model: z.string().max(120).optional(),
  fallbackModels: z.array(z.string().max(120)).max(5).optional(),
  apiKey: z.string().max(300).optional(),
});
