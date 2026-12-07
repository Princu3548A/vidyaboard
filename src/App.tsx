import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type {
  ChapterProgress,
  CurriculumSubject,
  LearningMode,
  LessonGenerationResponse,
  LessonHistoryItem,
  SavedSessionState,
} from '../shared/types';
import { ClassroomControls } from './components/ClassroomControls';
import { LessonSidebar } from './components/LessonSidebar';
import { SettingsModal } from './components/SettingsModal';
import { WhiteboardCanvas } from './components/WhiteboardCanvas';
import { useClassroomEngine } from './hooks/useClassroomEngine';

interface SavedNote {
  id: string;
  title: string;
  subject: string;
  content: string;
  createdAt: string;
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('vidyaboard_theme') === 'dark';
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [subjects, setSubjects] = useState<CurriculumSubject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('math');
  const [selectedChapterId, setSelectedChapterId] = useState('math-4');
  const [mode, setMode] = useState<LearningMode>('topic');
  const [loadingLesson, setLoadingLesson] = useState(false);

  const [progress, setProgress] = useState<Record<string, ChapterProgress>>({});
  const [history, setHistory] = useState<LessonHistoryItem[]>([]);
  const [savedNotes, setSavedNotes] = useState<SavedNote[]>([]);

  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [inlineChoices, setInlineChoices] = useState<Record<string, number>>({});
  const sessionRestoredRef = React.useRef(false);

  useEffect(() => {
    localStorage.setItem('vidyaboard_theme', darkMode ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    fetch('/api/curriculum')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.subjects)) setSubjects(d.subjects);
      })
      .catch(() => {});

    fetch('/api/state')
      .then((r) => r.json())
      .then((s) => {
        if (s.progress) setProgress(s.progress);
        if (s.history) setHistory(s.history);
        if (s.notes) setSavedNotes(s.notes);
      })
      .catch(() => {});
  }, []);

  const handleStepComplete = useCallback(
    (completedSteps: number, totalSteps: number) => {
      fetch('/api/state/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterId: selectedChapterId,
          subjectId: selectedSubjectId,
          completedSteps,
          totalSteps,
          quizAttempts: 0,
          bestScore: 0,
          weakTopics: [],
        }),
      })
        .then((r) => r.json())
        .then((s) => {
          if (s.progress) setProgress(s.progress);
        })
        .catch(() => {});
    },
    [selectedChapterId, selectedSubjectId],
  );

  const engine = useClassroomEngine(handleStepComplete);

  useEffect(() => {
    if (sessionRestoredRef.current) return;
    sessionRestoredRef.current = true;

    const tryRestore = (raw: SavedSessionState | null | undefined) => {
      if (!raw || !raw.lesson || !Array.isArray(raw.lesson.steps) || raw.lesson.steps.length === 0) {
        return false;
      }
      setSelectedChapterId(raw.lesson.chapterId || 'math-4');
      setQuizAnswers(raw.quizAnswers || {});
      setInlineChoices(raw.inlineChoices || {});
      engine.restoreSession(raw);
      return true;
    };

    try {
      const localRaw = localStorage.getItem('vidyaboard_active_session');
      if (localRaw && tryRestore(JSON.parse(localRaw) as SavedSessionState)) {
        return;
      }
    } catch {
      // ignore corrupted local storage
    }

    fetch('/api/state')
      .then((r) => r.json())
      .then((s) => {
        if (s.activeSession) tryRestore(s.activeSession as SavedSessionState);
      })
      .catch(() => {});
  }, [engine]);

  useEffect(() => {
    if (!engine.lesson) return;
    const session: SavedSessionState = {
      lesson: engine.lesson,
      stepIndex: engine.stepIndex,
      segmentIndex: 0,
      messages: engine.messages,
      quizAnswers,
      inlineChoices,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem('vidyaboard_active_session', JSON.stringify(session));
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => {
      fetch('/api/state/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(session),
      }).catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [engine.lesson, engine.stepIndex, engine.messages, quizAnswers, inlineChoices]);

  const handleStartLesson = async (opts?: {
    documentText?: string;
    documentName?: string;
    imageDataUrl?: string;
    customPrompt?: string;
  }) => {
    setLoadingLesson(true);
    engine.resetBoardForNewTopic();
    setQuizAnswers({});
    setInlineChoices({});
    try {
      const resp = await fetch('/api/lessons/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          chapterId: selectedChapterId,
          mode,
          difficulty: 'adaptive',
          documentText: opts?.documentText,
          documentName: opts?.documentName,
          imageDataUrl: opts?.imageDataUrl,
          customPrompt: opts?.customPrompt,
        }),
      });
      const data = (await resp.json()) as LessonGenerationResponse;
      if (data.lesson) {
        engine.startLesson(data.lesson, {
          providerUsed: data.providerUsed,
          isFallback: Boolean(data.isFallback),
          providerError: data.providerError,
        });
        fetch('/api/state/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: data.lesson.id,
            title: data.lesson.chapterTitle,
            subject: data.lesson.subject,
            chapterId: data.lesson.chapterId,
            mode: data.lesson.mode,
            createdAt: data.lesson.createdAt,
            completedSteps: 0,
            totalSteps: data.lesson.steps.length,
          }),
        })
          .then((r) => r.json())
          .then((s) => {
            if (s.history) setHistory(s.history);
          })
          .catch(() => {});
      }
    } finally {
      setLoadingLesson(false);
    }
  };

  const handleSaveNote = (title: string, subject: string, content: string) => {
    fetch('/api/state/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, subject, content }),
    })
      .then((r) => r.json())
      .then((s) => {
        if (s.notes) setSavedNotes(s.notes);
      })
      .catch(() => {});
  };

  const handleRecordQuizResult = (scorePct: number, weakTopics: string[]) => {
    fetch('/api/state/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chapterId: engine.lesson?.chapterId || selectedChapterId,
        subjectId: selectedSubjectId,
        completedSteps: engine.stepIndex + 1,
        totalSteps: engine.lesson?.steps.length || 1,
        quizAttempts: 1,
        bestScore: scorePct,
        weakTopics,
      }),
    })
      .then((r) => r.json())
      .then((s) => {
        if (s.progress) setProgress(s.progress);
      })
      .catch(() => {});
  };

  const currentStep = engine.lesson?.steps[engine.stepIndex];
  const inlineChoice = currentStep ? (inlineChoices[currentStep.id] ?? null) : null;
  const lessonTitle = engine.lesson
    ? `${engine.lesson.subject} • ${engine.lesson.chapterTitle} (${engine.stepIndex + 1}/${engine.lesson.steps.length})`
    : undefined;

  return (
    <div
      className={`h-screen w-screen flex flex-col overflow-hidden transition-colors ${
        darkMode
          ? 'bg-slate-950 text-slate-100'
          : 'bg-slate-50 text-slate-900 ambient-gradient-bg'
      }`}
    >
      {/* Full-height Workspace (No top header bar — maximized whiteboard space) */}
      <div className="flex-1 min-h-0 flex gap-2.5 p-2.5">
        <main className="flex-1 min-w-0 flex flex-col">
          <div className="relative flex-1 min-h-0">
            <WhiteboardCanvas
              items={engine.boardItems}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onUndo={engine.undoLastAction}
              canUndo={engine.boardItems.length > 0}
              onOpenSettings={() => setSettingsOpen(true)}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((o) => !o)}
              providerBanner={engine.providerBanner}
              lessonTitle={lessonTitle}
              pageIndex={engine.pageIndex}
              totalPages={engine.totalPages}
              onChangePage={engine.setPageIndex}
            />

            {/* Welcome Launcher Overlay */}
            {!engine.lesson && (
              <div className="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
                <div
                  className={`pointer-events-auto max-w-lg w-full rounded-3xl border p-6 text-center shadow-xl backdrop-blur-md ${
                    darkMode
                      ? 'bg-slate-900/90 border-slate-700'
                      : 'bg-white/92 border-slate-200'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 mb-3">
                    <Sparkles className="w-3.5 h-3.5" />
                    Live Interactive AI Classroom
                  </div>
                  <h1 className="text-2xl font-bold tracking-tight mb-2">
                    What do you want to learn today?
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                    Pick any Class 10 CBSE chapter or upload your PDF/notes. Your AI teacher will
                    explain concepts deeply, write KaTeX equations, draw graphs, and discuss doubts live.
                  </p>
                  <button
                    type="button"
                    disabled={loadingLesson}
                    onClick={() => {
                      setSelectedSubjectId('math');
                      setSelectedChapterId('math-4');
                      setMode('topic');
                      handleStartLesson();
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full font-semibold text-sm bg-gradient-to-r from-cyan-500 to-blue-600 text-white hover:opacity-95 shadow-md transition"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {loadingLesson
                        ? 'Preparing Classroom...'
                        : 'Start Demo: Class 10 Math — Quadratic Equations'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Inline Step Quiz Overlay (only in Practice or Exam Preparation modes) */}
            {currentStep?.quiz &&
              (engine.lesson?.mode === 'practice' || engine.lesson?.mode === 'exam') && (
              <div
                className={`absolute bottom-3 right-3 max-w-sm w-full rounded-2xl border p-4 shadow-xl backdrop-blur-md ${
                  darkMode
                    ? 'bg-slate-900/95 border-slate-700 text-slate-100'
                    : 'bg-white/95 border-slate-200 text-slate-900'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mb-1">
                  Quick Check Quiz
                </div>
                <p className="text-sm font-semibold mb-2.5">{currentStep.quiz.question}</p>
                <div className="space-y-1.5">
                  {currentStep.quiz.options.map((opt, idx) => {
                    const picked = inlineChoice === idx;
                    const isRight = currentStep.quiz?.correctIndex === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={inlineChoice !== null}
                        onClick={() => {
                          if (!currentStep) return;
                          setInlineChoices((prev) => ({ ...prev, [currentStep.id]: idx }));
                          const correct = idx === currentStep.quiz?.correctIndex;
                          handleRecordQuizResult(
                            correct ? 100 : 0,
                            correct || !currentStep.quiz?.topicTag
                              ? []
                              : [currentStep.quiz.topicTag],
                          );
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-medium transition ${
                          inlineChoice !== null
                            ? isRight
                              ? 'border-emerald-500 bg-emerald-500/15 font-semibold'
                              : picked
                                ? 'border-rose-500 bg-rose-500/15'
                                : 'opacity-60 border-transparent'
                            : 'border-slate-200 dark:border-slate-700 hover:border-cyan-500'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {inlineChoice !== null && (
                  <div className="mt-2.5 text-xs">
                    <div
                      className={`flex items-center gap-1 font-semibold mb-1 ${
                        inlineChoice === currentStep.quiz.correctIndex
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {inlineChoice === currentStep.quiz.correctIndex
                        ? 'Correct!'
                        : 'Not quite — check the explanation:'}
                    </div>
                    <p className="text-slate-500 dark:text-slate-400">
                      {currentStep.quiz.explanation}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <ClassroomControls
            status={engine.status}
            muted={engine.muted}
            onToggleMute={() => engine.setMuted((m) => !m)}
            speed={engine.speed}
            onChangeSpeed={engine.setSpeed}
            onPause={engine.pause}
            onResume={engine.resume}
            onReplay={engine.replayStep}
            captionText={engine.captionText}
            spokenCharIndex={engine.spokenCharIndex}
            isInterrupted={engine.isInterrupted}
            onAskDoubt={engine.interruptWithDoubt}
            darkMode={darkMode}
            hasLesson={Boolean(engine.lesson)}
          />
        </main>

        {sidebarOpen && (
          <div className="w-80 lg:w-96 shrink-0 h-full">
            <LessonSidebar
              subjects={subjects}
              selectedSubjectId={selectedSubjectId}
              setSelectedSubjectId={setSelectedSubjectId}
              selectedChapterId={selectedChapterId}
              setSelectedChapterId={setSelectedChapterId}
              mode={mode}
              setMode={setMode}
              onStartLesson={handleStartLesson}
              loadingLesson={loadingLesson}
              lesson={engine.lesson}
              stepIndex={engine.stepIndex}
              onGoToStep={engine.goToStep}
              onGenerateNextStep={engine.generateNextDynamicStep}
              messages={engine.messages}
              progress={progress}
              history={history}
              savedNotes={savedNotes}
              quizAnswers={quizAnswers}
              setQuizAnswers={setQuizAnswers}
              onSaveNote={handleSaveNote}
              onRecordQuizResult={handleRecordQuizResult}
              darkMode={darkMode}
            />
          </div>
        )}
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        darkMode={darkMode}
      />
    </div>
  );
}
