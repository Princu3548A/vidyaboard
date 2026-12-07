import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DoubtResponse,
  LessonPlan,
  SavedSessionState,
  TeacherStatus,
  WhiteboardAction,
} from '../../shared/types';
import {
  createInitialLayoutState,
  layoutWhiteboardActions,
  type LayoutBox,
  type LayoutState,
} from '../engine/layoutEngine';
import { mathToSpeech } from '../engine/mathSpeech';
import type { AnimatedAction } from '../engine/whiteboardRenderer';

export interface ChatMessage {
  id: string;
  role: 'teacher' | 'student' | 'system';
  text: string;
  timestamp: string;
}

export interface ProviderStatusBanner {
  providerUsed: string;
  isFallback: boolean;
  providerError?: string;
}

export function useClassroomEngine(onStepComplete?: (stepIdx: number, total: number) => void) {
  const [lesson, setLesson] = useState<LessonPlan | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<TeacherStatus>('idle');
  const [muted, setMutedState] = useState(false);
  const [speed, setSpeedState] = useState(1);
  const [captionText, setCaptionText] = useState('');
  const [spokenCharIndex, setSpokenCharIndex] = useState(0);
  const [boardItems, setBoardItems] = useState<AnimatedAction[]>([]);
  const [pageIndex, setPageIndexState] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isInterrupted, setIsInterrupted] = useState(false);
  const [providerBanner, setProviderBanner] = useState<ProviderStatusBanner | null>(null);

  const rafRef = useRef<number | null>(null);
  const sessionTokenRef = useRef<number>(0);

  // Deterministic scene-graph layout state
  const layoutStateRef = useRef<LayoutState>(createInitialLayoutState());
  const committedPageBoxesRef = useRef<LayoutBox[]>([]);
  const activeStepBoxesRef = useRef<LayoutBox[]>([]);
  const undoneBoxIdsRef = useRef<Set<string>>(new Set());
  const pageIndexRef = useRef<number>(0);

  const accumulatedMsRef = useRef<number>(0);
  const lastFrameTsRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  const ttsDoneRef = useRef<boolean>(false);
  const animDoneRef = useRef<boolean>(false);

  const speedRef = useRef<number>(1);
  const mutedRef = useRef<boolean>(false);
  const stepIndexRef = useRef<number>(0);
  const lessonRef = useRef<LessonPlan | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const spokenCharRef = useRef<number>(0);
  const activeTextRef = useRef<string>('');
  const onSpeechDoneRef = useRef<(() => void) | null>(null);
  const captionTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const isInterruptedRef = useRef<boolean>(false);

  speedRef.current = speed;
  mutedRef.current = muted;
  stepIndexRef.current = stepIndex;
  lessonRef.current = lesson;
  messagesRef.current = messages;
  isInterruptedRef.current = isInterrupted;
  pageIndexRef.current = pageIndex;

  const stopTimersAndSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (captionTimerRef.current) {
      window.clearInterval(captionTimerRef.current);
      captionTimerRef.current = null;
    }
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const syncVisiblePage = useCallback((targetPageIdx: number, animatedBoxes?: Map<string, number>) => {
    const pages = layoutStateRef.current.pages;
    const clampedPage = Math.max(0, Math.min(pages.length - 1, targetPageIdx));
    const boxes = pages[clampedPage] || [];
    const items: AnimatedAction[] = [];

    for (const box of boxes) {
      if (undoneBoxIdsRef.current.has(box.id)) continue;
      const prog = animatedBoxes ? animatedBoxes.get(box.id) : 1;
      if (prog === undefined || prog <= 0) continue;
      items.push({ action: box.action, progress: prog });
    }
    setBoardItems(items);
    setTotalPages(pages.length);
    setPageIndexState(clampedPage);
  }, []);

  const setPageIndex = useCallback(
    (idx: number) => {
      syncVisiblePage(idx);
    },
    [syncVisiblePage],
  );

  const addMessage = useCallback((role: ChatMessage['role'], text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role,
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, []);

  const speakFromOffset = useCallback(
    (rawText: string, startOffset: number, token: number, onFinished: () => void) => {
      const spokenText = mathToSpeech(rawText);
      activeTextRef.current = spokenText;
      onSpeechDoneRef.current = onFinished;
      setCaptionText(spokenText);

      const safeOffset = Math.max(0, Math.min(spokenText.length, startOffset));
      const remaining = spokenText.slice(safeOffset);
      spokenCharRef.current = safeOffset;
      setSpokenCharIndex(safeOffset);

      if (captionTimerRef.current) {
        window.clearInterval(captionTimerRef.current);
        captionTimerRef.current = null;
      }

      if (remaining.length === 0) {
        onFinished();
        return;
      }

      const msPerChar = 1000 / (15 * speedRef.current);
      let lastTick = performance.now();
      let boundaryActive = false;

      captionTimerRef.current = window.setInterval(() => {
        if (token !== sessionTokenRef.current || isPausedRef.current) {
          lastTick = performance.now();
          return;
        }
        const now = performance.now();
        const dt = now - lastTick;
        lastTick = now;

        if (!boundaryActive) {
          const nextIdx = Math.min(
            spokenText.length,
            spokenCharRef.current + Math.max(1, Math.round(dt / msPerChar)),
          );
          spokenCharRef.current = nextIdx;
          setSpokenCharIndex(nextIdx);
          if (nextIdx >= spokenText.length && mutedRef.current) {
            if (captionTimerRef.current) window.clearInterval(captionTimerRef.current);
            onFinished();
          }
        }
      }, 60);

      if (mutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }

      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(remaining);
      utt.rate = speedRef.current;
      utt.pitch = 1.02;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.startsWith('en-IN')) ||
        voices.find((v) => v.lang.startsWith('en') && v.localService) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferred) utt.voice = preferred;

      utt.onboundary = (ev) => {
        if (token !== sessionTokenRef.current) return;
        boundaryActive = true;
        if (typeof ev.charIndex === 'number') {
          const absIdx = Math.min(spokenText.length, safeOffset + ev.charIndex);
          spokenCharRef.current = absIdx;
          setSpokenCharIndex(absIdx);
        }
      };
      utt.onend = () => {
        if (token !== sessionTokenRef.current || isPausedRef.current) return;
        spokenCharRef.current = spokenText.length;
        setSpokenCharIndex(spokenText.length);
        if (captionTimerRef.current) window.clearInterval(captionTimerRef.current);
        onFinished();
      };
      utt.onerror = () => {
        if (token !== sessionTokenRef.current || isPausedRef.current) return;
        if (captionTimerRef.current) window.clearInterval(captionTimerRef.current);
        onFinished();
      };

      window.speechSynthesis.speak(utt);
    },
    [],
  );

  const startAnimationLoop = useCallback(
    (token: number, onAnimFinished: () => void) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = performance.now();

      const tick = (now: number) => {
        if (token !== sessionTokenRef.current || isPausedRef.current) return;
        const dt = now - lastFrameTsRef.current;
        lastFrameTsRef.current = now;
        accumulatedMsRef.current += dt * speedRef.current;
        const elapsed = accumulatedMsRef.current;

        const progMap = new Map<string, number>();
        for (const box of committedPageBoxesRef.current) {
          progMap.set(box.id, 1);
        }

        let allDone = true;
        let activePage = layoutStateRef.current.pages.length - 1;

        for (const box of activeStepBoxesRef.current) {
          if (undoneBoxIdsRef.current.has(box.id)) continue;
          const delay = box.action.delayMs || 0;
          const dur = box.action.durationMs || 850;
          if (elapsed < delay) {
            allDone = false;
            continue;
          }
          const p = Math.min(1, (elapsed - delay) / dur);
          if (p < 1) allDone = false;
          progMap.set(box.id, p);
          activePage = box.page;
        }

        syncVisiblePage(activePage, progMap);

        if (allDone) {
          animDoneRef.current = true;
          onAnimFinished();
        } else {
          setStatus('drawing');
          rafRef.current = requestAnimationFrame(tick);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [syncVisiblePage],
  );

  const runStep = useCallback(
    (targetLesson: LessonPlan, idx: number, commitPrevious = true, fromOffset = 0, fromElapsedMs = 0) => {
      stopTimersAndSpeech();
      const token = ++sessionTokenRef.current;
      const step = targetLesson.steps[idx];
      if (!step) return;

      if (fromOffset === 0 && fromElapsedMs === 0) {
        if (commitPrevious) {
          committedPageBoxesRef.current = layoutStateRef.current.pages.flat();
        }
        const prevIds = new Set(committedPageBoxesRef.current.map((b) => b.id));
        const nextLayout = layoutWhiteboardActions(
          step.actions,
          commitPrevious ? layoutStateRef.current : createInitialLayoutState(),
        );
        layoutStateRef.current = nextLayout;
        if (!commitPrevious) {
          committedPageBoxesRef.current = [];
        }
        activeStepBoxesRef.current = nextLayout.pages.flat().filter((b) => !prevIds.has(b.id));
        undoneBoxIdsRef.current = new Set();
        accumulatedMsRef.current = 0;
        addMessage('teacher', step.narration);
      } else {
        accumulatedMsRef.current = fromElapsedMs;
      }

      setStepIndex(idx);
      setIsInterrupted(false);
      isPausedRef.current = false;
      ttsDoneRef.current = false;
      animDoneRef.current = false;
      setStatus('speaking');

      const maybeAdvance = () => {
        if (token !== sessionTokenRef.current) return;
        if (!ttsDoneRef.current || !animDoneRef.current || isPausedRef.current) return;
        onStepComplete?.(idx + 1, targetLesson.steps.length);

        if (step.quiz && (targetLesson.mode === 'practice' || targetLesson.mode === 'exam')) {
          setStatus('paused');
          return;
        }
        if (idx + 1 < targetLesson.steps.length) {
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            if (
              token === sessionTokenRef.current &&
              !isPausedRef.current &&
              lessonRef.current?.id === targetLesson.id
            ) {
              runStep(targetLesson, idx + 1, true);
            }
          }, 1000);
        } else {
          setStatus('idle');
        }
      };

      speakFromOffset(step.narration, fromOffset, token, () => {
        ttsDoneRef.current = true;
        maybeAdvance();
      });

      startAnimationLoop(token, () => {
        maybeAdvance();
      });
    },
    [addMessage, onStepComplete, speakFromOffset, startAnimationLoop, stopTimersAndSpeech],
  );

  const startLesson = useCallback(
    (newLesson: LessonPlan, banner?: ProviderStatusBanner) => {
      stopTimersAndSpeech();
      ++sessionTokenRef.current;
      layoutStateRef.current = createInitialLayoutState();
      committedPageBoxesRef.current = [];
      activeStepBoxesRef.current = [];
      undoneBoxIdsRef.current = new Set();
      setBoardItems([]);
      setPageIndexState(0);
      setTotalPages(1);
      setMessages([]);
      if (banner) setProviderBanner(banner);
      setLesson(newLesson);
      addMessage('system', `Started ${newLesson.subject}: ${newLesson.chapterTitle} (${newLesson.mode})`);
      runStep(newLesson, 0, false);
    },
    [addMessage, runStep, stopTimersAndSpeech],
  );

  const resetBoardForNewTopic = useCallback(() => {
    stopTimersAndSpeech();
    ++sessionTokenRef.current;
    layoutStateRef.current = createInitialLayoutState();
    committedPageBoxesRef.current = [];
    activeStepBoxesRef.current = [];
    undoneBoxIdsRef.current = new Set();
    setBoardItems([]);
    setCaptionText('');
    setSpokenCharIndex(0);
    setPageIndexState(0);
    setTotalPages(1);
  }, [stopTimersAndSpeech]);

  const restoreSession = useCallback(
    (saved: SavedSessionState) => {
      stopTimersAndSpeech();
      ++sessionTokenRef.current;
      const clampedIdx = Math.max(0, Math.min(saved.lesson.steps.length - 1, saved.stepIndex));
      let layout = createInitialLayoutState();
      for (let i = 0; i <= clampedIdx; i++) {
        layout = layoutWhiteboardActions(saved.lesson.steps[i].actions, layout);
      }
      layoutStateRef.current = layout;
      committedPageBoxesRef.current = layout.pages.flat();
      activeStepBoxesRef.current = [];
      isPausedRef.current = true;

      setLesson(saved.lesson);
      setStepIndex(clampedIdx);
      setMessages(saved.messages || []);
      const spoken = mathToSpeech(saved.lesson.steps[clampedIdx]?.narration || '');
      setCaptionText(spoken);
      setSpokenCharIndex(spoken.length);
      syncVisiblePage(layout.pages.length - 1);
      setStatus('paused');
    },
    [stopTimersAndSpeech, syncVisiblePage],
  );

  const pause = useCallback(() => {
    if (isPausedRef.current) return;
    isPausedRef.current = true;
    stopTimersAndSpeech();
    setStatus('paused');
  }, [stopTimersAndSpeech]);

  const resume = useCallback(() => {
    const curLesson = lessonRef.current;
    if (!curLesson) return;

    if (isInterruptedRef.current) {
      setIsInterrupted(false);
      runStep(
        curLesson,
        stepIndexRef.current,
        false,
        spokenCharRef.current,
        accumulatedMsRef.current,
      );
      return;
    }

    if (!isPausedRef.current) return;
    runStep(
      curLesson,
      stepIndexRef.current,
      false,
      spokenCharRef.current,
      accumulatedMsRef.current,
    );
  }, [runStep]);

  const replayStep = useCallback(() => {
    if (!lessonRef.current) return;
    runStep(lessonRef.current, stepIndexRef.current, false, 0, 0);
  }, [runStep]);

  const goToStep = useCallback(
    (idx: number) => {
      if (!lessonRef.current) return;
      const clamped = Math.max(0, Math.min(lessonRef.current.steps.length - 1, idx));
      let layout = createInitialLayoutState();
      for (let i = 0; i < clamped; i++) {
        layout = layoutWhiteboardActions(lessonRef.current.steps[i].actions, layout);
      }
      layoutStateRef.current = layout;
      committedPageBoxesRef.current = layout.pages.flat();
      runStep(lessonRef.current, clamped, clamped > 0, 0, 0);
    },
    [runStep],
  );

  const setMuted = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof updater === 'function' ? updater(mutedRef.current) : updater;
      mutedRef.current = next;
      setMutedState(next);
      if (next) {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } else if (!isPausedRef.current && activeTextRef.current && onSpeechDoneRef.current) {
        speakFromOffset(
          activeTextRef.current,
          spokenCharRef.current,
          sessionTokenRef.current,
          onSpeechDoneRef.current,
        );
      }
    },
    [speakFromOffset],
  );

  const setSpeed = useCallback(
    (nextSpeed: number) => {
      speedRef.current = nextSpeed;
      setSpeedState(nextSpeed);
      if (
        !isPausedRef.current &&
        !mutedRef.current &&
        activeTextRef.current &&
        onSpeechDoneRef.current
      ) {
        speakFromOffset(
          activeTextRef.current,
          spokenCharRef.current,
          sessionTokenRef.current,
          onSpeechDoneRef.current,
        );
      }
    },
    [speakFromOffset],
  );

  const undoLastAction = useCallback(() => {
    const boxes = layoutStateRef.current.pages[pageIndexRef.current] || [];
    for (let i = boxes.length - 1; i >= 0; i--) {
      if (!undoneBoxIdsRef.current.has(boxes[i].id)) {
        undoneBoxIdsRef.current.add(boxes[i].id);
        break;
      }
    }
    setBoardItems((prev) => prev.slice(0, -1));
  }, []);

  const clearBoard = useCallback(() => {
    resetBoardForNewTopic();
  }, [resetBoardForNewTopic]);

  const interruptWithDoubt = useCallback(
    async (question: string) => {
      const currentLesson = lessonRef.current;
      const currentStep = currentLesson?.steps[stepIndexRef.current];
      const savedOffset = spokenCharRef.current;
      const savedElapsed = accumulatedMsRef.current;

      isPausedRef.current = true;
      stopTimersAndSpeech();
      const token = ++sessionTokenRef.current;
      setIsInterrupted(true);
      setCaptionText('');
      setStatus('thinking');
      addMessage('student', question);

      // Commit currently laid-out boxes
      committedPageBoxesRef.current = layoutStateRef.current.pages.flat();

      const historyPayload = messagesRef.current
        .filter((m) => m.role === 'student' || m.role === 'teacher')
        .slice(-10)
        .map((m) => ({ role: m.role as 'student' | 'teacher', text: m.text.slice(0, 1400) }));

      try {
        const resp = await fetch('/api/doubts/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            subject: currentLesson?.subject || 'Mathematics',
            chapterTitle: currentLesson?.chapterTitle || 'Quadratic Equations',
            currentStepTitle: currentStep?.title,
            currentStepNarration: currentStep?.narration,
            mode: currentLesson?.mode || 'topic',
            difficulty: currentLesson?.difficulty || 'adaptive',
            history: historyPayload,
          }),
        });
        if (token !== sessionTokenRef.current) return;
        const data = (await resp.json()) as DoubtResponse;
        if (token !== sessionTokenRef.current) return;

        setProviderBanner({
          providerUsed: data.providerUsed,
          isFallback: Boolean(data.isFallback),
          providerError: data.providerError,
        });
        setStatus('answering_doubt');
        addMessage('teacher', data.answerNarration);

        const prevIds = new Set(committedPageBoxesRef.current.map((b) => b.id));
        const nextLayout = layoutWhiteboardActions(
          (data.actions || []).map((a) => ({ ...a, x: Math.max(620, 'x' in a ? Number(a.x) : 620) })) as WhiteboardAction[],
          layoutStateRef.current,
        );
        layoutStateRef.current = nextLayout;
        activeStepBoxesRef.current = nextLayout.pages.flat().filter((b) => !prevIds.has(b.id));
        accumulatedMsRef.current = 0;
        isPausedRef.current = false;

        speakFromOffset(data.answerNarration, 0, token, () => {
          spokenCharRef.current = savedOffset;
          accumulatedMsRef.current = savedElapsed;
          setStatus('paused');
        });

        startAnimationLoop(token, () => {});
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        spokenCharRef.current = savedOffset;
        accumulatedMsRef.current = savedElapsed;
        setStatus('paused');
        setProviderBanner({
          providerUsed: 'network-error',
          isFallback: true,
          providerError: err instanceof Error ? err.message : 'Failed to reach backend.',
        });
        addMessage('system', 'Could not reach the AI teacher right now. Please check connection.');
      }
    },
    [addMessage, speakFromOffset, startAnimationLoop, stopTimersAndSpeech],
  );

  const generateNextDynamicStep = useCallback(async () => {
    const cur = lessonRef.current;
    if (!cur) return;
    const token = ++sessionTokenRef.current;
    setStatus('thinking');
    try {
      const historyPayload = messagesRef.current
        .filter((m) => m.role === 'student' || m.role === 'teacher')
        .slice(-10)
        .map((m) => ({ role: m.role as 'student' | 'teacher', text: m.text.slice(0, 1400) }));
      const resp = await fetch('/api/lessons/next-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: cur.subject,
          chapterTitle: cur.chapterTitle,
          mode: cur.mode,
          completedSteps: cur.steps.map((s) => s.title),
          history: historyPayload,
        }),
      });
      if (token !== sessionTokenRef.current) return;
      const data = await resp.json();
      if (token !== sessionTokenRef.current) return;
      if (data.step) {
        const updated: LessonPlan = {
          ...cur,
          steps: [...cur.steps, data.step],
        };
        setLesson(updated);
        runStep(updated, updated.steps.length - 1, true);
      } else {
        setStatus('paused');
      }
    } catch {
      if (token === sessionTokenRef.current) setStatus('paused');
    }
  }, [runStep]);

  useEffect(() => {
    return () => stopTimersAndSpeech();
  }, [stopTimersAndSpeech]);

  return {
    lesson,
    stepIndex,
    status,
    setStatus,
    muted,
    setMuted,
    speed,
    setSpeed,
    captionText,
    spokenCharIndex,
    boardItems,
    pageIndex,
    totalPages,
    setPageIndex,
    messages,
    isInterrupted,
    providerBanner,
    setProviderBanner,
    startLesson,
    resetBoardForNewTopic,
    restoreSession,
    pause,
    resume,
    replayStep,
    goToStep,
    generateNextDynamicStep,
    undoLastAction,
    clearBoard,
    interruptWithDoubt,
  };
}
