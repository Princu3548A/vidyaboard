export type LearningMode =
  | 'topic'
  | 'chapter'
  | 'solve'
  | 'practice'
  | 'revise'
  | 'exam'
  | 'doubts';

export type DifficultyLevel = 'adaptive' | 'foundation' | 'standard' | 'mastery';

export type TeacherStatus =
  | 'idle'
  | 'thinking'
  | 'speaking'
  | 'drawing'
  | 'paused'
  | 'listening'
  | 'answering_doubt';

export type WhiteboardAction =
  | {
      type: 'write_text';
      id?: string;
      x: number;
      y: number;
      text: string;
      fontSize?: number;
      color?: string;
      style?: 'handwriting' | 'heading' | 'body' | 'label';
      maxWidth?: number;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'write_equation';
      id?: string;
      x: number;
      y: number;
      equation: string;
      fontSize?: number;
      color?: string;
      label?: string;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_shape';
      id?: string;
      shape: 'circle' | 'rect' | 'triangle' | 'line' | 'polygon';
      x: number;
      y: number;
      width?: number;
      height?: number;
      radius?: number;
      points?: { x: number; y: number }[];
      color?: string;
      fillColor?: string;
      strokeWidth?: number;
      label?: string;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_arrow';
      id?: string;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      curved?: boolean;
      color?: string;
      label?: string;
      strokeWidth?: number;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'highlight';
      id?: string;
      mode: 'marker' | 'circle' | 'underline' | 'box';
      x: number;
      y: number;
      width: number;
      height: number;
      color?: string;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_table';
      id?: string;
      x: number;
      y: number;
      headers: string[];
      rows: string[][];
      colWidths?: number[];
      highlightRow?: number;
      color?: string;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_graph';
      id?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      xMin: number;
      xMax: number;
      yMin: number;
      yMax: number;
      title?: string;
      xLabel?: string;
      yLabel?: string;
      curves: { fn: string; color?: string; label?: string }[];
      points?: { x: number; y: number; label?: string; color?: string }[];
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_diagram';
      id?: string;
      x: number;
      y: number;
      title?: string;
      nodes: {
        id: string;
        label: string;
        x: number;
        y: number;
        width?: number;
        height?: number;
        shape?: 'rect' | 'circle' | 'pill';
        color?: string;
      }[];
      edges: { from: string; to: string; label?: string; color?: string }[];
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'draw_image';
      id?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      prompt: string;
      label?: string;
      imageUrl?: string;
      error?: string;
      delayMs?: number;
      durationMs?: number;
    }
  | {
      type: 'clear_board';
      id?: string;
      delayMs?: number;
      durationMs?: number;
    };

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topicTag?: string;
  boardActions?: WhiteboardAction[];
}

export interface TeachingSegment {
  text: string;
  actions: WhiteboardAction[];
}

export interface TeachingStep {
  id: string;
  title: string;
  narration: string;
  actions: WhiteboardAction[];
  segments?: TeachingSegment[];
  questionPrompt?: string;
  awaitingStudentResponse?: boolean;
  quiz?: QuizQuestion;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
}

export interface StudyMaterials {
  notes: string[];
  summary: string;
  flashcards: Flashcard[];
  keyFormulas: string[];
}

export interface LessonPlan {
  id: string;
  subject: string;
  chapterId: string;
  chapterTitle: string;
  mode: LearningMode;
  difficulty: DifficultyLevel;
  steps: TeachingStep[];
  studyMaterials: StudyMaterials;
  quiz: QuizQuestion[];
  sourceDocumentName?: string;
  createdAt: string;
}

export interface CurriculumChapter {
  id: string;
  number: number;
  title: string;
  topics: string[];
  hasRichBuiltIn?: boolean;
}

export interface CurriculumSubject {
  id: string;
  name: string;
  code: string;
  color: string;
  chapters: CurriculumChapter[];
}

export interface ChapterProgress {
  chapterId: string;
  subjectId: string;
  completedSteps: number;
  totalSteps: number;
  quizAttempts: number;
  bestScore: number;
  weakTopics: string[];
  lastStudiedAt: string;
}

export interface LessonHistoryItem {
  id: string;
  title: string;
  subject: string;
  chapterId: string;
  mode: LearningMode;
  createdAt: string;
  completedSteps: number;
  totalSteps: number;
}

export interface ProviderConfigStatus {
  provider: 'builtin' | 'openrouter' | 'groq' | 'gemini';
  model: string;
  fallbackModels: string[];
  hasApiKey: boolean;
  maskedKey: string;
}

export interface DoubtResponse {
  answerNarration: string;
  actions: WhiteboardAction[];
  followUpQuestion?: string;
  providerUsed: string;
  isFallback: boolean;
  providerError?: string;
}

export interface LessonGenerationResponse {
  lesson: LessonPlan;
  providerUsed: string;
  isFallback: boolean;
  providerError?: string;
}

export interface SavedSessionState {
  lesson: LessonPlan;
  stepIndex: number;
  segmentIndex: number;
  messages: {
    id: string;
    role: 'teacher' | 'student' | 'system';
    text: string;
    timestamp: string;
  }[];
  quizAnswers: Record<string, number>;
  inlineChoices: Record<string, number>;
  updatedAt: string;
}
