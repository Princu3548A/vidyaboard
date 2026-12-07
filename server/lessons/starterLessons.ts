import type {
  DifficultyLevel,
  LearningMode,
  LessonPlan,
  TeachingStep,
} from '../../shared/types';
import { CBSE_CLASS_10_CURRICULUM } from '../curriculum';
import { buildQuadraticEquationsLesson } from './quadraticEquations';

function trySolveOfflineQuadratic(promptText: string): LessonPlan | null {
  // Match patterns like "2x^2 - 5x + 3 = 0" or "x² + 5x + 6 = 0" or "x^2 - 9 = 0"
  const cleaned = promptText
    .replace(/²/g, '^2')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');
  const m = cleaned.match(
    /([+-]?\d*)x\^2([+-]\d*x)?([+-]\d+)?=0/i,
  );
  if (!m) return null;

  const aStr = m[1];
  const a = aStr === '' || aStr === '+' ? 1 : aStr === '-' ? -1 : parseFloat(aStr);
  if (!Number.isFinite(a) || a === 0) return null;

  let b = 0;
  if (m[2]) {
    const bRaw = m[2].replace(/x/i, '');
    b = bRaw === '+' ? 1 : bRaw === '-' ? -1 : parseFloat(bRaw);
  }
  const c = m[3] ? parseFloat(m[3]) : 0;
  const D = b * b - 4 * a * c;

  let rootLine = '';
  let natureText = '';
  if (D > 0) {
    const r1 = ((-b + Math.sqrt(D)) / (2 * a)).toFixed(3).replace(/\.?0+$/, '');
    const r2 = ((-b - Math.sqrt(D)) / (2 * a)).toFixed(3).replace(/\.?0+$/, '');
    rootLine = `x = ${r1},  x = ${r2}`;
    natureText = 'D > 0 ⇒ Two distinct real roots.';
  } else if (D === 0) {
    const r = (-b / (2 * a)).toFixed(3).replace(/\.?0+$/, '');
    rootLine = `x = ${r} (repeated)`;
    natureText = 'D = 0 ⇒ Two equal real roots.';
  } else {
    rootLine = `No real roots (D = ${D} < 0)`;
    natureText = 'D < 0 ⇒ No real roots exist.';
  }

  const eqLabel = `${a}x² ${b >= 0 ? '+' : '-'} ${Math.abs(b)}x ${c >= 0 ? '+' : '-'} ${Math.abs(c)} = 0`;

  const steps: TeachingStep[] = [
    {
      id: 'hw-solve-1',
      title: 'Identify Coefficients & Discriminant',
      narration: `Let us solve your quadratic equation ${eqLabel}. Comparing with standard form a x squared plus b x plus c equals zero, we have a equals ${a}, b equals ${b}, and c equals ${c}. Computing the discriminant D equals b squared minus 4 a c gives D equals ${D}.`,
      actions: [
        {
          type: 'write_text',
          x: 60,
          y: 50,
          text: 'Homework Solution (Step-by-Step)',
          fontSize: 26,
          style: 'heading',
          color: '#0f172a',
          delayMs: 200,
          durationMs: 700,
        },
        {
          type: 'write_equation',
          x: 70,
          y: 110,
          equation: eqLabel,
          fontSize: 25,
          color: '#0369a1',
          delayMs: 1200,
          durationMs: 900,
        },
        {
          type: 'write_text',
          x: 70,
          y: 165,
          text: `a = ${a},   b = ${b},   c = ${c}`,
          fontSize: 20,
          style: 'handwriting',
          color: '#334155',
          delayMs: 2800,
          durationMs: 700,
        },
        {
          type: 'write_equation',
          x: 70,
          y: 215,
          equation: `D = (${b})² - 4(${a})(${c}) = ${D}`,
          fontSize: 22,
          color: '#be185d',
          delayMs: 4200,
          durationMs: 1000,
        },
        {
          type: 'write_text',
          x: 70,
          y: 265,
          text: natureText,
          fontSize: 19,
          style: 'body',
          color: '#059669',
          delayMs: 5600,
          durationMs: 700,
        },
      ],
    },
    {
      id: 'hw-solve-2',
      title: 'Apply Quadratic Formula & Plot',
      narration: `Substituting into the quadratic formula x equals minus b plus or minus root D over 2 a, we get ${rootLine}. Look at the parabola graph on the right to verify the roots visually.`,
      actions: [
        {
          type: 'write_equation',
          x: 70,
          y: 330,
          equation: `x = (${-b} ± √(${D})) / ${2 * a}`,
          fontSize: 23,
          color: '#0f172a',
          delayMs: 300,
          durationMs: 900,
        },
        {
          type: 'highlight',
          mode: 'marker',
          x: 65,
          y: 382,
          width: 380,
          height: 40,
          color: '#bbf7d0',
          delayMs: 1500,
          durationMs: 600,
        },
        {
          type: 'write_equation',
          x: 75,
          y: 390,
          equation: rootLine,
          fontSize: 24,
          color: '#047857',
          delayMs: 1900,
          durationMs: 900,
        },
        {
          type: 'draw_graph',
          x: 630,
          y: 75,
          width: 490,
          height: 320,
          xMin: -6,
          xMax: 6,
          yMin: -6,
          yMax: 10,
          title: `y = ${a}x² ${b >= 0 ? '+' : ''}${b}x ${c >= 0 ? '+' : ''}${c}`,
          curves: [{ fn: `${a}*x^2 + (${b})*x + (${c})`, color: '#0284c7' }],
          delayMs: 800,
          durationMs: 1800,
        },
      ],
    },
  ];

  return {
    id: `lesson-hw-${Date.now()}`,
    subject: 'Mathematics',
    chapterId: 'math-4',
    chapterTitle: `Homework: ${eqLabel}`,
    mode: 'solve',
    difficulty: 'adaptive',
    steps,
    studyMaterials: {
      summary: `Solved ${eqLabel} using the discriminant D = ${D}. Result: ${rootLine}.`,
      notes: [`Equation: ${eqLabel}`, `Discriminant D = ${D}`, natureText, `Solution: ${rootLine}`],
      keyFormulas: ['D = b² - 4ac', 'x = (-b ± √D) / 2a'],
      flashcards: [
        {
          id: 'hw-fc-1',
          front: `What is the discriminant of ${eqLabel}?`,
          back: `D = ${D}. ${natureText}`,
        },
      ],
    },
    quiz: [
      {
        id: 'hw-q1',
        question: `For ${eqLabel}, what is the value of the discriminant D?`,
        options: [`${D}`, `${D + 4}`, `${-D}`, `${b * b}`],
        correctIndex: 0,
        explanation: `D = b² - 4ac = (${b})² - 4(${a})(${c}) = ${D}.`,
        topicTag: 'Discriminant',
      },
    ],
    createdAt: new Date().toISOString(),
  };
}

function buildRichChapterStarter(chapterId: string, mode: LearningMode, difficulty: DifficultyLevel): LessonPlan | null {
  if (chapterId === 'sci-1') {
    return {
      id: `lesson-sci-1-${Date.now()}`,
      subject: 'Science',
      chapterId: 'sci-1',
      chapterTitle: 'Chemical Reactions and Equations',
      mode,
      difficulty,
      steps: [
        {
          id: 'sci1-1',
          title: 'Balancing Chemical Equations (Law of Conservation of Mass)',
          narration:
            'In Class 10 Science Chapter 1, every chemical equation must be balanced so that the number of atoms of each element on the reactant side equals the product side, obeying the Law of Conservation of Mass. Take magnesium burning in oxygen: 2 Mg plus O2 gives 2 MgO.',
          actions: [
            { type: 'write_text', x: 60, y: 48, text: 'Ch 1: Chemical Reactions & Equations', fontSize: 26, style: 'heading', color: '#0f172a', maxWidth: 680, delayMs: 200, durationMs: 800 },
            { type: 'write_equation', x: 70, y: 120, equation: '2Mg(s) + O₂(g)  →  2MgO(s)', fontSize: 26, color: '#7c3aed', delayMs: 1800, durationMs: 1000 },
            {
              type: 'draw_table',
              x: 60,
              y: 190,
              headers: ['Reaction Type', 'General Form', 'CBSE Example'],
              rows: [
                ['Combination', 'A + B → AB', 'CaO + H₂O → Ca(OH)₂'],
                ['Decomposition', 'AB → A + B', '2FeSO₄ → Fe₂O₃ + SO₂ + SO₃'],
                ['Displacement', 'A + BC → AC + B', 'Fe + CuSO₄ → FeSO₄ + Cu'],
                ['Double Displacement', 'AB + CD → AD + CB', 'Na₂SO₄ + BaCl₂ → BaSO₄↓ + 2NaCl'],
              ],
              colWidths: [190, 170, 320],
              color: '#8b5cf6',
              delayMs: 3600,
              durationMs: 2000,
            },
          ],
          quiz: {
            id: 'sci1-q1',
            question: 'Which reaction forms a white precipitate of BaSO₄ when Na₂SO₄ reacts with BaCl₂?',
            options: ['Combination', 'Decomposition', 'Double Displacement', 'Thermal Decomposition'],
            correctIndex: 2,
            explanation: 'Exchange of ions (SO₄²⁻ and Cl⁻) between two aqueous compounds is a double displacement reaction.',
            topicTag: 'Types of Chemical Reactions',
          },
        },
      ],
      studyMaterials: {
        summary: 'Chemical equations are balanced to satisfy conservation of mass. Five major reaction types: Combination, Decomposition, Displacement, Double Displacement, and Redox.',
        notes: [
          'Oxidation = gain of oxygen or loss of hydrogen.',
          'Reduction = loss of oxygen or gain of hydrogen.',
          'Exothermic reactions release heat (e.g., respiration, CaO + H₂O).',
        ],
        keyFormulas: ['2Mg + O₂ → 2MgO', 'CaO + H₂O → Ca(OH)₂ + Heat', 'Fe + CuSO₄ → FeSO₄ + Cu'],
        flashcards: [
          { id: 'sci1-fc1', front: 'What is a Redox reaction?', back: 'A reaction in which one reactant gets oxidized while the other gets reduced simultaneously.' },
        ],
      },
      quiz: [
        {
          id: 'sci1-q1',
          question: 'Which reaction forms a white precipitate of BaSO₄ when Na₂SO₄ reacts with BaCl₂?',
          options: ['Combination', 'Decomposition', 'Double Displacement', 'Thermal Decomposition'],
          correctIndex: 2,
          explanation: 'Exchange of ions between Na₂SO₄ and BaCl₂ forms insoluble BaSO₄.',
          topicTag: 'Types of Chemical Reactions',
        },
      ],
      createdAt: new Date().toISOString(),
    };
  }

  if (chapterId === 'sci-9') {
    return {
      id: `lesson-sci-9-${Date.now()}`,
      subject: 'Science',
      chapterId: 'sci-9',
      chapterTitle: 'Light – Reflection and Refraction',
      mode,
      difficulty,
      steps: [
        {
          id: 'sci9-1',
          title: 'Mirror Formula & Sign Convention',
          narration:
            'In spherical mirrors, the focal length f, object distance u, and image distance v are related by the Mirror Formula: 1 over v plus 1 over u equals 1 over f. Remember the New Cartesian Sign Convention: object distance u is always negative, and focal length f is negative for a concave mirror and positive for a convex mirror.',
          actions: [
            { type: 'write_text', x: 60, y: 48, text: 'Ch 9: Light – Reflection & Refraction', fontSize: 26, style: 'heading', color: '#0f172a', maxWidth: 680, delayMs: 200, durationMs: 800 },
            { type: 'highlight', mode: 'marker', x: 65, y: 108, width: 320, height: 42, color: '#ddd6fe', delayMs: 1200, durationMs: 600 },
            { type: 'write_equation', x: 80, y: 116, equation: '1/v + 1/u = 1/f', fontSize: 26, color: '#0f172a', delayMs: 1600, durationMs: 900 },
            { type: 'write_equation', x: 80, y: 175, equation: 'Magnification  m = h\'/h = -v/u', fontSize: 22, color: '#6d28d9', delayMs: 3200, durationMs: 900 },
            { type: 'write_equation', x: 80, y: 230, equation: 'Lens Formula:  1/v - 1/u = 1/f ,   P = 1/f(m)', fontSize: 21, color: '#0369a1', delayMs: 4600, durationMs: 1000 },
          ],
          quiz: {
            id: 'sci9-q1',
            question: 'What is the power of a convex lens of focal length +50 cm?',
            options: ['+0.5 D', '+2 D', '-2 D', '+5 D'],
            correctIndex: 1,
            explanation: 'f = +50 cm = +0.5 m. Power P = 1 / f(m) = 1 / 0.5 = +2 D.',
            topicTag: 'Power of a Lens',
          },
        },
      ],
      studyMaterials: {
        summary: 'Mirror formula: 1/v + 1/u = 1/f. Lens formula: 1/v - 1/u = 1/f. Power of lens P = 1/f (in metres), SI unit Dioptre (D).',
        notes: ['Concave mirror: f < 0; Convex mirror: f > 0.', 'Snell’s Law: sin(i) / sin(r) = n₂₁.'],
        keyFormulas: ['1/v + 1/u = 1/f', '1/v - 1/u = 1/f', 'P = 1/f (in m)'],
        flashcards: [{ id: 'sci9-fc1', front: 'SI unit of Power of a Lens?', back: 'Dioptre (D), where 1 D = 1 m⁻¹.' }],
      },
      quiz: [
        {
          id: 'sci9-q1',
          question: 'What is the power of a convex lens of focal length +50 cm?',
          options: ['+0.5 D', '+2 D', '-2 D', '+5 D'],
          correctIndex: 1,
          explanation: 'P = 1 / 0.5 m = +2 D.',
          topicTag: 'Power of a Lens',
        },
      ],
      createdAt: new Date().toISOString(),
    };
  }

  return null;
}

export function buildBuiltInLesson(params: {
  subjectId: string;
  chapterId: string;
  mode: LearningMode;
  difficulty: DifficultyLevel;
  customPrompt?: string;
  documentText?: string;
  documentName?: string;
}): LessonPlan {
  if (params.customPrompt) {
    const solved = trySolveOfflineQuadratic(params.customPrompt);
    if (solved) return solved;
  }

  if (params.chapterId === 'math-4' && !params.documentText && !params.customPrompt) {
    return buildQuadraticEquationsLesson(params.mode, params.difficulty);
  }

  if (!params.documentText && !params.customPrompt) {
    const rich = buildRichChapterStarter(params.chapterId, params.mode, params.difficulty);
    if (rich) return rich;
  }

  const subject =
    CBSE_CLASS_10_CURRICULUM.find((s) => s.id === params.subjectId) ||
    CBSE_CLASS_10_CURRICULUM[0];
  const chapter =
    subject.chapters.find((c) => c.id === params.chapterId) || subject.chapters[0];

  const isDocMode = Boolean(params.documentText && params.documentText.trim().length > 0);
  const title = isDocMode
    ? params.documentName || 'Uploaded Study Material'
    : chapter.title;

  const docLines = (params.documentText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 10)
    .slice(0, 6);

  const topics = isDocMode
    ? docLines.length > 0
      ? docLines.map((l) => l.slice(0, 85))
      : ['Uploaded Material Overview']
    : chapter.topics;

  const steps: TeachingStep[] = [
    {
      id: `${chapter.id}-offline-1`,
      title: `${title} — Syllabus Overview`,
      narration: isDocMode
        ? `Offline starter preview for ${title}. Note: Configure an AI API key in Settings for full live AI analysis of your document or custom homework.`
        : `Offline starter overview for Class 10 ${subject.name}, Chapter ${chapter.number}: ${chapter.title}. Key syllabus topics include ${topics.join(', ')}. Configure an AI API key in Settings for full live interactive tutoring on this chapter.`,
      actions: [
        {
          type: 'write_text',
          x: 60,
          y: 70,
          text: `${subject.name} • ${title}`,
          fontSize: 24,
          style: 'heading',
          color: '#0f172a',
          maxWidth: 720,
          delayMs: 200,
          durationMs: 800,
        },
        {
          type: 'highlight',
          mode: 'underline',
          x: 60,
          y: 102,
          width: 480,
          height: 6,
          color: subject.color,
          delayMs: 800,
          durationMs: 400,
        },
        {
          type: 'draw_diagram',
          x: 60,
          y: 120,
          title: 'Chapter Topics',
          nodes: topics.slice(0, 4).map((t, idx) => ({
            id: `n-${idx}`,
            label: t.slice(0, 34),
            x: 80 + idx * 240,
            y: 190,
            width: 210,
            height: 64,
            shape: 'pill' as const,
            color: subject.color,
          })),
          edges: topics
            .slice(0, 3)
            .map((_, idx) => ({ from: `n-${idx}`, to: `n-${idx + 1}`, color: '#64748b' })),
          delayMs: 1400,
          durationMs: 1500,
        },
      ],
    },
  ];

  return {
    id: `lesson-${chapter.id}-${params.mode}-${Date.now()}`,
    subject: subject.name,
    chapterId: chapter.id,
    chapterTitle: title,
    mode: params.mode,
    difficulty: params.difficulty,
    steps,
    studyMaterials: {
      summary: `Offline syllabus overview for ${title} (${subject.name}). Connect an AI provider key in Settings for full AI-generated notes, worked examples, and custom homework solutions.`,
      notes: topics.map((t, i) => `${i + 1}. ${t}`),
      keyFormulas: [`Class 10 ${subject.name} — ${title}`],
      flashcards: topics.slice(0, 3).map((t, i) => ({
        id: `${chapter.id}-fc-${i}`,
        front: `Syllabus Topic #${i + 1} in ${title}`,
        back: t,
      })),
    },
    quiz: [
      {
        id: `${chapter.id}-q1`,
        question: `Which of the following is part of Class 10 ${subject.name}: "${title}"?`,
        options: [
          topics[0] || title,
          'Quantum Chromodynamics',
          'Multivariable Calculus',
          'None of the above',
        ],
        correctIndex: 0,
        explanation: `${topics[0] || title} is included in the official CBSE Class 10 syllabus for ${title}.`,
        topicTag: topics[0] || title,
      },
    ],
    sourceDocumentName: params.documentName,
    createdAt: new Date().toISOString(),
  };
}
