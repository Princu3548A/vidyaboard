import type {
  DifficultyLevel,
  DoubtResponse,
  LearningMode,
  LessonGenerationResponse,
  LessonPlan,
  TeachingStep,
  WhiteboardAction,
} from '../shared/types';
import { CBSE_CLASS_10_CURRICULUM } from './curriculum';
import { buildBuiltInLesson } from './lessons/starterLessons';
import { getProviderConfigInternal, updateProviderConfig } from './storage';
import { sanitizeActions } from './validators';

const MODE_INSTRUCTIONS: Record<LearningMode, string> = {
  topic:
    'MODE = Learn a Topic: Teach like an experienced school teacher from fundamentals. Explain WHAT the concept means, WHY it exists, EVERY variable/symbol/condition (e.g., why a ≠ 0), start with a simple example before a harder one, show every calculation step without skipping, point out common mistakes, and transition smoothly without stopping to ask the student questions.',
  chapter:
    'MODE = Complete Chapter: Conduct a thorough, unhurried, continuous chapter-wise classroom lesson. Cover foundational definitions, derivations/methods, graphical meaning, and solved NCERT-level examples seamlessly without pausing for student responses.',
  solve:
    'MODE = Solve a Question: Solve the student’s specific question step-by-step on the board. Define variables first, align each algebraic step on its own line, explain the reasoning behind every step, verify the answer, and highlight common pitfalls.',
  practice:
    'MODE = Practice: Give the student an interactive Class 10 CBSE problem on the board and guide them to attempt it.',
  revise:
    'MODE = Revision: Conduct an efficient, high-yield continuous revision of all key concepts, formulas, conditions, and quick-solve tricks for the topic.',
  exam:
    'MODE = Exam Preparation: Focus on CBSE Board Exam 2/3/5-mark questions, step-wise marking scheme tips, and common errors students lose marks on, with complete worked solutions.',
  doubts:
    'MODE = Doubt Clearing: Focus directly on clearing the student’s confusion with patient, intuitive explanations, visual analogies, and a complete worked verification example.',
};

const WHITEBOARD_SYSTEM_PROMPT = `You are VidyaBoard, an experienced, patient Class 10 CBSE school teacher conducting a live interactive classroom on a 1200x720 whiteboard.

TEACHING STYLE (MANDATORY):
- Never rush or just list formulas. Explain WHAT a concept means, WHY it works, EVERY variable/symbol/condition, simple examples before difficult ones, complete step-by-step calculations without skipping, and common mistakes.
- Teach continuously and naturally: complete the current topic, transition smoothly between explanations and examples, and solve full problems without stopping.
- You may use rhetorical questions for clarity, but immediately explain the answer yourself—NEVER pause the lesson to ask comprehension questions or wait for a student reply (unless MODE = Practice).

WHITEBOARD ACTIONS (use exact JSON schemas):
1. write_text: {"type":"write_text","x":50,"y":60,"text":"...","fontSize":20,"style":"heading|handwriting|body|label","color":"#0f172a","maxWidth":520,"delayMs":200,"durationMs":900}
2. write_equation (RENDERED WITH KATEX — use clean LaTeX! Always use \\frac{num}{den} for stacked fractions, \\sqrt{...} for roots, \\begin{aligned}...\\end{aligned} for aligned steps):
   {"type":"write_equation","x":70,"y":150,"equation":"\\\\text{Time} = \\\\frac{\\\\text{Distance}}{\\\\text{Speed}}","fontSize":24,"color":"#0f172a","delayMs":1000,"durationMs":1000}
3. highlight: {"type":"highlight","mode":"marker|circle|underline|box","x":65,"y":145,"width":320,"height":44,"color":"#fef08a","delayMs":800,"durationMs":500}
4. draw_arrow: {"type":"draw_arrow","fromX":100,"fromY":200,"toX":300,"toY":260,"curved":true,"color":"#e11d48","label":"...","delayMs":1400,"durationMs":700}
5. draw_table: {"type":"draw_table","x":50,"y":280,"headers":["..."],"rows":[["..."]],"colWidths":[180,260],"delayMs":1200,"durationMs":1400}
6. draw_graph (ONLY for exact math functions/curves — NEVER use draw_image for math graphs):
   {"type":"draw_graph","x":630,"y":75,"width":490,"height":310,"xMin":-2,"xMax":6,"yMin":-2,"yMax":8,"title":"...","curves":[{"fn":"x^2 - 5*x + 6","color":"#0284c7"}],"points":[{"x":2,"y":0,"label":"Root (2,0)","color":"#e11d48"}],"delayMs":500,"durationMs":1800}
7. draw_shape: {"type":"draw_shape","shape":"circle|rect|triangle|line","x":100,"y":100,"width":160,"height":100,"radius":50,"color":"#0284c7","label":"...","delayMs":500,"durationMs":800}
8. draw_diagram: {"type":"draw_diagram","x":620,"y":80,"title":"...","nodes":[{"id":"n1","label":"...","x":640,"y":130,"width":160,"height":50,"shape":"pill","color":"#0284c7"}],"edges":[{"from":"n1","to":"n2"}],"delayMs":600,"durationMs":1200}
9. draw_image (ONLY when an educational illustration is genuinely needed for biology, anatomy, history, geography, or scientific apparatus — NEVER for math graphs/geometry):
   {"type":"draw_image","x":640,"y":75,"width":460,"height":320,"prompt":"Clean labeled educational textbook diagram of ... on a white background","label":"...","delayMs":600,"durationMs":1200}
10. clear_board: {"type":"clear_board","delayMs":0,"durationMs":100}

SPATIAL LAYOUT RULES:
- Top-left corner (x < 210, y < 55) is reserved for the floating logo; start all content at y >= 65.
- Left column for explanations/equations: x: 50..580, y: 65..640 (space consecutive lines by at least 48px, or 68px after fractions/KaTeX equations).
- Right column for graphs/diagrams/images/doubt notes: x: 620..1130, y: 70..640.
- Never overlap elements or exceed x: 1140, y: 660.
Respond with valid JSON ONLY (no markdown fences).`;

export interface ChatTurn {
  role: 'student' | 'teacher';
  text: string;
}

interface LLMCallResult {
  raw: string;
  providerUsed: string;
}

interface LLMCallAttempt {
  result: LLMCallResult | null;
  error?: string;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function normalizeStepLayout(actions: WhiteboardAction[]): WhiteboardAction[] {
  // Clamp coordinates into safe drawable zone (y >= 65 to clear floating logo, max x <= 1130)
  return actions.map((act) => {
    const copy = { ...act };
    if ('x' in copy && typeof copy.x === 'number') {
      copy.x = Math.max(45, Math.min(1100, copy.x));
    }
    if ('y' in copy && typeof copy.y === 'number') {
      copy.y = Math.max(65, Math.min(640, copy.y));
    }
    return copy;
  });
}

async function resolveDrawImages(actions: WhiteboardAction[]): Promise<WhiteboardAction[]> {
  const out: WhiteboardAction[] = [];
  for (const act of actions) {
    if (act.type === 'draw_image' && !act.imageUrl) {
      const gen = await generateEducationalImage(act.prompt);
      if (gen.ok && gen.imageUrl) {
        out.push({ ...act, imageUrl: gen.imageUrl });
      } else {
        out.push({ ...act, error: gen.error || 'Image generation unavailable.' });
      }
    } else {
      out.push(act);
    }
  }
  return out;
}

export async function generateEducationalImage(prompt: string): Promise<{
  ok: boolean;
  imageUrl?: string;
  providerUsed?: string;
  error?: string;
}> {
  const cfg = getProviderConfigInternal();
  if (cfg.provider === 'builtin' || !cfg.apiKey) {
    return {
      ok: false,
      error: 'Educational image generation requires an active Gemini or OpenRouter API key.',
    };
  }

  if (cfg.provider === 'gemini') {
    const candidateModels = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation'];
    try {
      const listResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (listResp.ok) {
        const listData = (await listResp.json()) as {
          models?: { name: string; supportedGenerationMethods?: string[] }[];
        };
        const imgModels = (listData.models || [])
          .filter(
            (m) =>
              m.supportedGenerationMethods?.includes('generateContent') &&
              m.name.toLowerCase().includes('image'),
          )
          .map((m) => m.name.replace(/^models\//, ''));
        for (const im of imgModels) {
          if (!candidateModels.includes(im)) candidateModels.unshift(im);
        }
      }
    } catch {
      // use defaults
    }

    const errors: string[] = [];
    for (const model of candidateModels.slice(0, 3)) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `Generate a clean educational diagram: ${prompt}` }] }],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
            }),
            signal: AbortSignal.timeout(18000),
          },
        );
        if (!resp.ok) {
          const txt = await resp.text().catch(() => '');
          errors.push(`${model} HTTP ${resp.status}: ${txt.slice(0, 100)}`);
          continue;
        }
        const data = (await resp.json()) as {
          candidates?: {
            content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
          }[];
        };
        const imgPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          const mime = imgPart.inlineData.mimeType || 'image/png';
          return {
            ok: true,
            imageUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
            providerUsed: `gemini:${model}`,
          };
        }
        errors.push(`${model} returned no image bytes.`);
      } catch (err) {
        errors.push(`${model}: ${err instanceof Error ? err.message : 'Timeout'}`);
      }
    }
    return {
      ok: false,
      error: `Image generation failed (${errors.join(' | ')})`,
    };
  }

  return {
    ok: false,
    error: `Educational image generation is not supported on ${cfg.provider} in this configuration.`,
  };
}

async function callLLMJson(
  systemPrompt: string,
  userPrompt: string,
  options?: { history?: ChatTurn[]; imageDataUrl?: string; maxTokens?: number; jsonMode?: boolean },
): Promise<LLMCallAttempt> {
  const cfg = getProviderConfigInternal();
  if (cfg.provider === 'builtin') {
    return {
      result: null,
      error: 'Provider is set to Offline Curriculum Starter (no external AI API configured).',
    };
  }
  if (!cfg.apiKey) {
    return {
      result: null,
      error: `No API key configured for ${cfg.provider}. Add your API key in AI Settings.`,
    };
  }

  const modelsToTry =
    cfg.provider === 'groq'
      ? [
          cfg.model.includes('/') || cfg.model.includes(':free')
            ? 'llama-3.3-70b-versatile'
            : cfg.model,
          'llama-3.1-8b-instant',
        ]
      : cfg.provider === 'gemini'
        ? [
            cfg.model.includes('gemini') ? cfg.model : 'gemini-flash-lite-latest',
            'gemini-flash-lite-latest',
          ]
        : [cfg.model, ...cfg.fallbackModels].filter(Boolean);
  const errors: string[] = [];

  for (const model of modelsToTry) {
    try {
      if (cfg.provider === 'openrouter' || cfg.provider === 'groq') {
        const endpoint =
          cfg.provider === 'openrouter'
            ? 'https://openrouter.ai/api/v1/chat/completions'
            : 'https://api.groq.com/openai/v1/chat/completions';

        const historyMsgs = (options?.history || []).slice(-8).map((h) => ({
          role: h.role === 'student' ? 'user' : 'assistant',
          content: h.text,
        }));

        const userContent = options?.imageDataUrl
          ? [
              { type: 'text', text: userPrompt },
              { type: 'image_url', image_url: { url: options.imageDataUrl } },
            ]
          : userPrompt;

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`,
            ...(cfg.provider === 'openrouter'
              ? { 'HTTP-Referer': 'http://localhost:5173', 'X-Title': 'VidyaBoard' }
              : {}),
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              ...historyMsgs,
              { role: 'user', content: userContent },
            ],
            temperature: 0.35,
            max_tokens: options?.maxTokens || 1800,
          }),
          signal: AbortSignal.timeout(options?.maxTokens && options.maxTokens >= 3000 ? 25000 : 14000),
        });

        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          const msg = `${cfg.provider} (${model}) HTTP ${resp.status}: ${errBody.slice(0, 140)}`;
          errors.push(msg);
          if (resp.status === 401 || resp.status === 403) {
            return { result: null, error: msg };
          }
          continue;
        }
        const data = (await resp.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          return { result: { raw: content, providerUsed: `${cfg.provider}:${model}` } };
        }
        errors.push(`${cfg.provider} (${model}) returned empty content.`);
      } else if (cfg.provider === 'gemini') {
        const geminiModel = model.includes('gemini') ? model : 'gemini-flash-lite-latest';
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

        const historyText = (options?.history || [])
          .slice(-8)
          .map((h) => `${h.role === 'student' ? 'Student' : 'Teacher'}: ${h.text}`)
          .join('\n');

        const parts: Array<Record<string, unknown>> = [
          {
            text: `${systemPrompt}\n\n${historyText ? `Conversation so far:\n${historyText}\n\n` : ''}${userPrompt}`,
          },
        ];

        if (options?.imageDataUrl) {
          const parsedImg = parseDataUrl(options.imageDataUrl);
          if (parsedImg) {
            parts.push({
              inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.base64 },
            });
          }
        }

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: options?.maxTokens || 1800,
              ...(options?.jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
          signal: AbortSignal.timeout(options?.maxTokens && options.maxTokens >= 3000 ? 25000 : 14000),
        });
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          const msg = `gemini (${geminiModel}) HTTP ${resp.status}: ${errBody.slice(0, 140)}`;
          errors.push(msg);
          if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
            return { result: null, error: msg };
          }
          if (resp.status === 404) {
            try {
              const listResp = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`,
                { signal: AbortSignal.timeout(5000) },
              );
              if (listResp.ok) {
                const listData = (await listResp.json()) as {
                  models?: { name: string; supportedGenerationMethods?: string[] }[];
                };
                const candidates = (listData.models || [])
                  .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
                  .map((m) => m.name.replace(/^models\//, ''))
                  .filter(
                    (n) =>
                      n.includes('gemini') &&
                      !n.includes('embedding') &&
                      !n.includes('tts') &&
                      !n.includes('image') &&
                      !modelsToTry.includes(n),
                  )
                  .sort((a, b) => {
                    const aFlash = a.includes('flash') ? 0 : 1;
                    const bFlash = b.includes('flash') ? 0 : 1;
                    if (aFlash !== bFlash) return aFlash - bFlash;
                    return b.localeCompare(a);
                  });
                for (const c of candidates.slice(0, 6)) {
                  if (!modelsToTry.includes(c)) modelsToTry.push(c);
                }
              }
            } catch {
              // ignore
            }
          }
          continue;
        }
        const data = (await resp.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (content) {
          if (geminiModel !== cfg.model) {
            try {
              updateProviderConfig({ provider: 'gemini', model: geminiModel });
            } catch {
              // ignore
            }
          }
          return { result: { raw: content, providerUsed: `gemini:${geminiModel}` } };
        }
        errors.push(`gemini (${geminiModel}) returned empty content.`);
      }
    } catch (err) {
      errors.push(`${model}: ${err instanceof Error ? err.message : 'Network error'}`);
    }
  }

  return { result: null, error: errors.join(' | ') || 'All configured models failed.' };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function testProviderConnection(): Promise<{
  ok: boolean;
  providerUsed: string;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  const attempt = await callLLMJson('Reply with JSON only: {"ok":true}', 'Ping');
  const latencyMs = Date.now() - start;
  if (attempt.result) {
    return { ok: true, providerUsed: attempt.result.providerUsed, latencyMs };
  }
  return {
    ok: false,
    providerUsed: 'none',
    latencyMs,
    error: attempt.error || 'Connection failed',
  };
}

export async function extractImageWithAI(
  imageDataUrl: string,
  fileName: string,
): Promise<{
  extractedText: string;
  ocrStatus: 'ai-vision' | 'unavailable' | 'error';
  providerUsed: string;
  error?: string;
}> {
  const cfg = getProviderConfigInternal();
  if (cfg.provider === 'builtin' || !cfg.apiKey) {
    return {
      extractedText: `[Image attached: ${fileName}]. Automatic visual OCR requires a configured Vision AI provider (Gemini or OpenRouter) in AI Settings. You can type or paste the question below.`,
      ocrStatus: 'unavailable',
      providerUsed: 'offline-starter',
    };
  }

  const attempt = await callLLMJson(
    'You are an accurate academic OCR and visual math/science problem extractor. Return JSON only: {"extractedText":"...","detectedTopic":"..."}',
    `Read all handwritten or printed text, equations, diagrams, and questions in this image (${fileName}). Transcribe math accurately using LaTeX or clear notation.`,
    { imageDataUrl, jsonMode: true },
  );

  if (!attempt.result) {
    return {
      extractedText: `[Image attached: ${fileName}]. Vision OCR failed (${attempt.error}). Please type the question below or check AI Settings.`,
      ocrStatus: 'error',
      providerUsed: cfg.provider,
      error: attempt.error,
    };
  }

  const parsed = extractJsonObject(attempt.result.raw);
  const extracted =
    parsed && typeof parsed.extractedText === 'string'
      ? parsed.extractedText
      : attempt.result.raw;

  return {
    extractedText: extracted.trim(),
    ocrStatus: 'ai-vision',
    providerUsed: attempt.result.providerUsed,
  };
}

export async function generateLessonWithAI(params: {
  subjectId: string;
  chapterId: string;
  mode: LearningMode;
  difficulty: DifficultyLevel;
  customPrompt?: string;
  documentText?: string;
  documentName?: string;
  imageDataUrl?: string;
}): Promise<LessonGenerationResponse> {
  const builtIn = buildBuiltInLesson(params);
  const subject = CBSE_CLASS_10_CURRICULUM.find((s) => s.id === params.subjectId);
  const chapter = subject?.chapters.find((c) => c.id === params.chapterId);

  const cfg = getProviderConfigInternal();
  if (cfg.provider === 'builtin' || !cfg.apiKey) {
    return {
      lesson: builtIn,
      providerUsed: 'offline-curriculum-starter',
      isFallback: true,
      providerError:
        cfg.provider === 'builtin'
          ? undefined
          : `No API key configured for ${cfg.provider}. Using offline curriculum starter.`,
    };
  }

  const modeGuidance = MODE_INSTRUCTIONS[params.mode] || MODE_INSTRUCTIONS.topic;

  const prompt = `Teach Class 10 CBSE:
Subject: ${subject?.name || params.subjectId}
Chapter: ${chapter?.title || params.documentName || params.chapterId}
Syllabus Topics: ${chapter?.topics.join(', ') || 'General'}
${modeGuidance}
${params.customPrompt ? `Student request / question: ${params.customPrompt}` : ''}
${params.documentText ? `Uploaded material:\n${params.documentText.slice(0, 5000)}` : ''}

Generate a rich, deep classroom lesson as JSON (3-5 thorough steps; additional steps will be generated dynamically as the student interacts):
{
  "steps": [
    {
      "id": "step-1",
      "title": "Clear step title",
      "narration": "Experienced school teacher explanation (4-6 sentences): explain WHAT, WHY, every variable/condition, and walk through the board equations.",
      "actions": [ ...valid whiteboard actions (use LaTeX in write_equation, draw_graph for math curves, draw_image for biology/history/apparatus)... ],
      "questionPrompt": "Optional natural question to ask the student before continuing",
      "awaitingStudentResponse": false
    }
  ],
  "studyMaterials": {
    "summary": "...",
    "notes": ["..."],
    "keyFormulas": ["..."],
    "flashcards": [{"id":"fc-1","front":"...","back":"..."}]
  },
  "quiz": [
    {"id":"q-1","question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","topicTag":"..."}
  ]
}`;

  const attempt = await callLLMJson(WHITEBOARD_SYSTEM_PROMPT, prompt, {
    imageDataUrl: params.imageDataUrl,
    maxTokens: 4096,
    jsonMode: true,
  });

  if (!attempt.result) {
    return {
      lesson: builtIn,
      providerUsed: 'offline-fallback',
      isFallback: true,
      providerError: attempt.error,
    };
  }

  const parsed = extractJsonObject(attempt.result.raw);
  if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    return {
      lesson: builtIn,
      providerUsed: 'offline-fallback',
      isFallback: true,
      providerError: `Model ${attempt.result.providerUsed} returned invalid lesson JSON.`,
    };
  }

  const validatedSteps: TeachingStep[] = [];
  for (let idx = 0; idx < parsed.steps.length; idx++) {
    const s = parsed.steps[idx] as Record<string, unknown>;
    const narration = typeof s.narration === 'string' ? s.narration : '';
    if (!narration) continue;
    const rawActions = normalizeStepLayout(sanitizeActions(s.actions));
    const resolvedActions = await resolveDrawImages(rawActions);
    validatedSteps.push({
      id: typeof s.id === 'string' ? s.id : `ai-step-${idx + 1}`,
      title: typeof s.title === 'string' ? s.title : `Step ${idx + 1}`,
      narration,
      actions: resolvedActions,
      awaitingStudentResponse: false,
    });
  }

  if (validatedSteps.length === 0) {
    return {
      lesson: builtIn,
      providerUsed: 'offline-fallback',
      isFallback: true,
      providerError: `Model ${attempt.result.providerUsed} produced 0 valid steps.`,
    };
  }

  const lesson: LessonPlan = {
    ...builtIn,
    id: `lesson-${params.chapterId}-${Date.now()}`,
    steps: validatedSteps,
    studyMaterials:
      parsed.studyMaterials && typeof parsed.studyMaterials === 'object'
        ? {
            summary: String(
              (parsed.studyMaterials as Record<string, unknown>).summary ||
                builtIn.studyMaterials.summary,
            ),
            notes: Array.isArray((parsed.studyMaterials as Record<string, unknown>).notes)
              ? ((parsed.studyMaterials as Record<string, unknown>).notes as string[])
              : builtIn.studyMaterials.notes,
            keyFormulas: Array.isArray(
              (parsed.studyMaterials as Record<string, unknown>).keyFormulas,
            )
              ? ((parsed.studyMaterials as Record<string, unknown>).keyFormulas as string[])
              : builtIn.studyMaterials.keyFormulas,
            flashcards: Array.isArray(
              (parsed.studyMaterials as Record<string, unknown>).flashcards,
            )
              ? ((parsed.studyMaterials as Record<string, unknown>)
                  .flashcards as LessonPlan['studyMaterials']['flashcards'])
              : builtIn.studyMaterials.flashcards,
          }
        : builtIn.studyMaterials,
    quiz:
      Array.isArray(parsed.quiz) && parsed.quiz.length > 0
        ? (parsed.quiz as LessonPlan['quiz'])
        : builtIn.quiz,
  };

  return {
    lesson,
    providerUsed: attempt.result.providerUsed,
    isFallback: false,
  };
}

export async function generateNextStepWithAI(params: {
  subject: string;
  chapterTitle: string;
  mode: LearningMode;
  completedSteps: string[];
  history?: ChatTurn[];
}): Promise<{ step: TeachingStep | null; providerUsed: string; isFallback: boolean; error?: string }> {
  const prompt = `Continue teaching Class 10 CBSE ${params.subject} — ${params.chapterTitle}.
${MODE_INSTRUCTIONS[params.mode]}
Steps already covered: ${params.completedSteps.join(' -> ')}
Adapt to the student's conversation history and generate the NEXT logical teaching step (e.g., deeper worked example, common mistakes, word problem, or interactive practice question).
Return JSON for ONE step:
{
  "id": "dyn-step-${params.completedSteps.length + 1}",
  "title": "...",
  "narration": "...",
  "actions": [ ... ],
  "questionPrompt": "Optional question to ask student",
  "awaitingStudentResponse": false
}`;

  const attempt = await callLLMJson(WHITEBOARD_SYSTEM_PROMPT, prompt, {
    history: params.history,
    maxTokens: 2000,
    jsonMode: true,
  });

  if (!attempt.result) {
    return { step: null, providerUsed: 'none', isFallback: true, error: attempt.error };
  }

  const parsed = extractJsonObject(attempt.result.raw);
  if (!parsed || typeof parsed.narration !== 'string') {
    return {
      step: null,
      providerUsed: attempt.result.providerUsed,
      isFallback: true,
      error: 'Model returned invalid next-step JSON.',
    };
  }

  const actions = await resolveDrawImages(normalizeStepLayout(sanitizeActions(parsed.actions)));
  return {
    step: {
      id: typeof parsed.id === 'string' ? parsed.id : `dyn-step-${Date.now()}`,
      title: typeof parsed.title === 'string' ? parsed.title : 'Next Concept',
      narration: parsed.narration,
      actions,
      awaitingStudentResponse: false,
    },
    providerUsed: attempt.result.providerUsed,
    isFallback: false,
  };
}

export async function answerDoubtWithAI(params: {
  question: string;
  subject: string;
  chapterTitle: string;
  currentStepTitle?: string;
  currentStepNarration?: string;
  awaitingQuestion?: string;
  mode?: LearningMode;
  difficulty: DifficultyLevel;
  boardSummary?: string;
  history?: ChatTurn[];
}): Promise<DoubtResponse> {
  const isAnsweringTeacherQ = Boolean(params.awaitingQuestion);
  const prompt = `${
    isAnsweringTeacherQ
      ? `You previously asked the student: "${params.awaitingQuestion}". The student replied: "${params.question}". Evaluate their understanding: praise if correct, gently correct any misconception with a clear calculation/explanation on the board, and guide them forward.`
      : `A Class 10 student interrupted the lesson to ask a doubt: "${params.question}".`
  }
Subject: ${params.subject}
Chapter: ${params.chapterTitle}
Current Step: ${params.currentStepTitle || 'Introduction'}
Current Narration: ${params.currentStepNarration || ''}

Answer warmly and thoroughly like an experienced school teacher (3-5 spoken sentences, referencing prior conversation if relevant), and provide 2-4 validated whiteboard actions placed in the right-hand area (x: 620..1120, y: 390..650) using LaTeX in write_equation.
Return JSON:
{
  "answerNarration": "...",
  "actions": [ ... ],
  "followUpQuestion": "Optional follow-up question"
}`;

  const attempt = await callLLMJson(WHITEBOARD_SYSTEM_PROMPT, prompt, {
    history: params.history,
    maxTokens: 1800,
    jsonMode: true,
  });

  if (attempt.result) {
    const parsed = extractJsonObject(attempt.result.raw);
    if (parsed && typeof parsed.answerNarration === 'string') {
      const actions = await resolveDrawImages(normalizeStepLayout(sanitizeActions(parsed.actions)));
      return {
        answerNarration: parsed.answerNarration,
        actions,
        followUpQuestion:
          typeof parsed.followUpQuestion === 'string' ? parsed.followUpQuestion : undefined,
        providerUsed: attempt.result.providerUsed,
        isFallback: false,
      };
    }
    return buildOfflineDoubtResponse(
      params,
      `Model ${attempt.result.providerUsed} returned malformed JSON.`,
    );
  }

  return buildOfflineDoubtResponse(params, attempt.error);
}

function buildOfflineDoubtResponse(
  params: {
    question: string;
    subject: string;
    chapterTitle: string;
    currentStepTitle?: string;
  },
  providerError?: string,
): DoubtResponse {
  const q = params.question.toLowerCase();

  if (q.includes('discriminant') || q.includes('b^2') || q.includes('b²') || q.includes('nature')) {
    return {
      answerNarration:
        'The discriminant D equals b squared minus 4 a c is called that because it discriminates between the three types of roots: D greater than 0 gives two distinct real roots, D equals 0 gives two equal real roots, and D less than 0 gives no real roots.',
      actions: [
        { type: 'highlight', mode: 'box', x: 675, y: 410, width: 450, height: 165, color: '#ec4899', delayMs: 200, durationMs: 600 },
        { type: 'write_text', x: 690, y: 422, text: 'Offline Note: Why Discriminant D?', fontSize: 18, style: 'heading', color: '#be185d', delayMs: 400, durationMs: 600 },
        { type: 'write_equation', x: 690, y: 460, equation: 'D = b^2 - 4ac', fontSize: 22, color: '#0f172a', delayMs: 900, durationMs: 800 },
        { type: 'write_text', x: 690, y: 505, text: 'D > 0 → 2 distinct roots\nD = 0 → 1 repeated root (-b/2a)\nD < 0 → √(negative) = not real', fontSize: 16, style: 'handwriting', color: '#334155', delayMs: 1600, durationMs: 1000 },
      ],
      followUpQuestion: 'Does that clarify why D < 0 has no real roots?',
      providerUsed: 'offline-curriculum-starter',
      isFallback: true,
      providerError,
    };
  }

  return {
    answerNarration: `Offline Mode: I cannot generate a custom AI answer for "${params.question.slice(0, 80)}" without an active AI API key. Configure OpenRouter, Groq, or Gemini in AI Settings for full live AI tutoring.`,
    actions: [
      { type: 'highlight', mode: 'box', x: 675, y: 410, width: 450, height: 145, color: '#f59e0b', delayMs: 200, durationMs: 500 },
      { type: 'write_text', x: 690, y: 424, text: 'Offline Mode (No AI Key)', fontSize: 17, style: 'heading', color: '#b45309', delayMs: 400, durationMs: 600 },
      { type: 'write_text', x: 690, y: 458, text: `Question: ${params.question.slice(0, 80)}\nOpen AI Settings to connect OpenRouter/Groq/Gemini.`, fontSize: 15, style: 'body', color: '#334155', maxWidth: 420, delayMs: 900, durationMs: 800 },
    ],
    providerUsed: 'offline-curriculum-starter',
    isFallback: true,
    providerError,
  };
}
