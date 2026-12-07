import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Layers,
  ListChecks,
  MessageSquare,
  Sparkles,
  StickyNote,
} from 'lucide-react';
import type {
  ChapterProgress,
  CurriculumSubject,
  LearningMode,
  LessonHistoryItem,
  LessonPlan,
} from '../../shared/types';
import type { ChatMessage } from '../hooks/useClassroomEngine';

interface SavedNote {
  id: string;
  title: string;
  subject: string;
  content: string;
  createdAt: string;
}

interface LessonSidebarProps {
  subjects: CurriculumSubject[];
  selectedSubjectId: string;
  setSelectedSubjectId: (id: string) => void;
  selectedChapterId: string;
  setSelectedChapterId: (id: string) => void;
  mode: LearningMode;
  setMode: (m: LearningMode) => void;
  onStartLesson: (opts?: {
    documentText?: string;
    documentName?: string;
    imageDataUrl?: string;
    customPrompt?: string;
  }) => void;
  loadingLesson: boolean;
  lesson: LessonPlan | null;
  stepIndex: number;
  onGoToStep: (idx: number) => void;
  onGenerateNextStep: () => void;
  messages: ChatMessage[];
  progress: Record<string, ChapterProgress>;
  history: LessonHistoryItem[];
  savedNotes: SavedNote[];
  quizAnswers: Record<string, number>;
  setQuizAnswers: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  onSaveNote: (title: string, subject: string, content: string) => void;
  onRecordQuizResult: (scorePct: number, weakTopics: string[]) => void;
  darkMode: boolean;
}

const MODES: { id: LearningMode; label: string }[] = [
  { id: 'topic', label: 'Learn a Topic' },
  { id: 'chapter', label: 'Complete Chapter' },
  { id: 'solve', label: 'Solve a Question' },
  { id: 'practice', label: 'Practice' },
  { id: 'revise', label: 'Revision' },
  { id: 'exam', label: 'Exam Preparation' },
  { id: 'doubts', label: 'Doubt Clearing' },
];

export const LessonSidebar: React.FC<LessonSidebarProps> = ({
  subjects,
  selectedSubjectId,
  setSelectedSubjectId,
  selectedChapterId,
  setSelectedChapterId,
  mode,
  setMode,
  onStartLesson,
  loadingLesson,
  lesson,
  stepIndex,
  onGoToStep,
  onGenerateNextStep,
  messages,
  progress,
  history,
  savedNotes,
  quizAnswers,
  setQuizAnswers,
  onSaveNote,
  onRecordQuizResult,
  darkMode,
}) => {
  const [tab, setTab] = useState<'learn' | 'steps' | 'tools' | 'progress'>('learn');
  const [customPrompt, setCustomPrompt] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState<{
    name: string;
    text: string;
    imageDataUrl?: string;
    ocrStatus?: string;
  } | null>(null);
  const [uploadErr, setUploadErr] = useState('');
  const [flippedCard, setFlippedCard] = useState<Record<string, boolean>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadErr('');
    const form = new FormData();
    form.append('file', file);
    try {
      const resp = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await resp.json();
      if (!resp.ok) {
        setUploadErr(data.error || 'Upload failed');
        return;
      }
      setUploadedDoc({
        name: data.fileName,
        text: data.extractedText,
        imageDataUrl: data.imageDataUrl,
        ocrStatus: data.ocrStatus,
      });
    } catch {
      setUploadErr('Upload failed. Check server connection.');
    }
  };

  const handleQuizSubmit = () => {
    if (!lesson || lesson.quiz.length === 0) return;
    let correct = 0;
    const weak: string[] = [];
    for (const q of lesson.quiz) {
      if (quizAnswers[q.id] === q.correctIndex) {
        correct++;
      } else if (q.topicTag) {
        weak.push(q.topicTag);
      }
    }
    const pct = Math.round((correct / lesson.quiz.length) * 100);
    setQuizSubmitted(true);
    onRecordQuizResult(pct, weak);
  };

  return (
    <aside
      className={`flex flex-col h-full rounded-2xl border overflow-hidden ${
        darkMode
          ? 'bg-slate-900/95 border-slate-800 text-slate-100'
          : 'bg-white border-slate-200 text-slate-900 shadow-sm'
      }`}
    >
      {/* Tabs */}
      <div
        className={`grid grid-cols-4 border-b text-xs font-semibold ${
          darkMode ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        {[
          { id: 'learn', label: 'Curriculum', icon: BookOpen },
          { id: 'steps', label: 'Steps', icon: ListChecks },
          { id: 'tools', label: 'Study Tools', icon: Layers },
          { id: 'progress', label: 'Doubts & Log', icon: MessageSquare },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`flex flex-col items-center gap-1 py-2.5 border-b-2 transition ${
                active
                  ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-sm">
        {tab === 'learn' && (
          <>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Class 10 CBSE Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setSelectedSubjectId(sid);
                  const subj = subjects.find((s) => s.id === sid);
                  if (subj?.chapters[0]) setSelectedChapterId(subj.chapters[0].id);
                }}
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                  darkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Chapter
              </label>
              <select
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                  darkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {activeSubject?.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Ch {c.number}: {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Learning Mode
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition text-left ${
                      mode === m.id
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : darkMode
                          ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Document Upload */}
            <div
              className={`rounded-xl border border-dashed p-3 ${
                darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-300 bg-slate-50/70'
              }`}
            >
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <FileUp className="w-4 h-4 text-cyan-500" />
                <span>Upload PDF, Notes, or Homework Photo</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {uploadedDoc && (
                <div className="mt-2 space-y-1.5 text-xs">
                  <div className="text-emerald-600 dark:text-emerald-400">
                    Attached: <strong>{uploadedDoc.name}</strong> ({uploadedDoc.ocrStatus || 'text'})
                  </div>
                  {uploadedDoc.imageDataUrl && (
                    <img
                      src={uploadedDoc.imageDataUrl}
                      alt={uploadedDoc.name}
                      className="max-h-24 rounded-lg border border-slate-300 dark:border-slate-700 object-contain"
                    />
                  )}
                  <p className="text-[11px] opacity-80 line-clamp-2">{uploadedDoc.text}</p>
                </div>
              )}
              {uploadErr && <div className="mt-1 text-xs text-rose-500">{uploadErr}</div>}
            </div>

            <div>
              <textarea
                rows={2}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Optional: paste a homework question or specific doubt..."
                className={`w-full rounded-xl border px-3 py-2 text-xs ${
                  darkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              />
            </div>

            <button
              type="button"
              disabled={loadingLesson}
              onClick={() => {
                setQuizAnswers({});
                setQuizSubmitted(false);
                onStartLesson({
                  documentText: uploadedDoc?.text,
                  documentName: uploadedDoc?.name,
                  imageDataUrl: uploadedDoc?.imageDataUrl,
                  customPrompt: customPrompt.trim() || undefined,
                });
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm bg-gradient-to-r from-cyan-600 to-blue-600 text-white hover:opacity-95 disabled:opacity-50 transition shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>{loadingLesson ? 'Preparing Board...' : 'Start Interactive Lesson'}</span>
            </button>
          </>
        )}

        {tab === 'steps' && (
          <div className="space-y-3">
            {!lesson ? (
              <p className="text-xs text-slate-500">Start a lesson to see its step-by-step roadmap.</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={stepIndex <= 0}
                    onClick={() => onGoToStep(stepIndex - 1)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <span className="text-xs font-semibold">
                    Step {stepIndex + 1} / {lesson.steps.length}
                  </span>
                  <button
                    type="button"
                    disabled={stepIndex >= lesson.steps.length - 1}
                    onClick={() => onGoToStep(stepIndex + 1)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-40"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {lesson.steps.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onGoToStep(idx)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition ${
                        idx === stepIndex
                          ? 'border-cyan-500 bg-cyan-500/10 font-semibold'
                          : darkMode
                            ? 'border-slate-800 hover:bg-slate-800/70'
                            : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>
                          {idx + 1}. {s.title}
                        </span>
                        {idx < stepIndex && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                      </div>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onGenerateNextStep}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 text-xs font-semibold hover:bg-cyan-500/20 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Continue / Teach Next Concept</span>
                </button>
              </>
            )}
          </div>
        )}

        {tab === 'tools' && (
          <div className="space-y-4">
            {!lesson ? (
              <p className="text-xs text-slate-500">
                Start a lesson to generate flashcards, notes, formulas, and a chapter quiz.
              </p>
            ) : (
              <>
                {/* Summary & Save Note */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Summary & Notes
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveNote(
                          `${lesson.chapterTitle} Notes`,
                          lesson.subject,
                          `${lesson.studyMaterials.summary}\n\n${lesson.studyMaterials.notes.join('\n')}`,
                        )
                      }
                      className="flex items-center gap-1 text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      <StickyNote className="w-3.5 h-3.5" /> Save Note
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed opacity-90">{lesson.studyMaterials.summary}</p>
                  <ul className="list-disc pl-4 space-y-1 text-xs opacity-85">
                    {lesson.studyMaterials.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>

                {/* Flashcards */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Flashcards (Click to Flip)
                  </h3>
                  <div className="space-y-2">
                    {lesson.studyMaterials.flashcards.map((fc) => {
                      const flipped = !!flippedCard[fc.id];
                      return (
                        <button
                          key={fc.id}
                          type="button"
                          onClick={() =>
                            setFlippedCard((prev) => ({ ...prev, [fc.id]: !prev[fc.id] }))
                          }
                          className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                            flipped
                              ? 'border-cyan-500 bg-cyan-500/10'
                              : darkMode
                                ? 'border-slate-800 bg-slate-800/50'
                                : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <div className="text-[10px] uppercase font-bold text-cyan-600 dark:text-cyan-400 mb-1">
                            {flipped ? 'Answer' : 'Question'}
                          </div>
                          <div>{flipped ? fc.back : fc.front}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Practice Quiz */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-amber-500" />
                    Chapter Practice Quiz
                  </h3>
                  {lesson.quiz.map((q, qi) => (
                    <div
                      key={q.id}
                      className={`p-3 rounded-xl border space-y-2 text-xs ${
                        darkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <p className="font-semibold">
                        {qi + 1}. {q.question}
                      </p>
                      <div className="space-y-1">
                        {q.options.map((opt, oi) => {
                          const chosen = quizAnswers[q.id] === oi;
                          const isCorrect = q.correctIndex === oi;
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() =>
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: oi }))
                              }
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition ${
                                quizSubmitted
                                  ? isCorrect
                                    ? 'border-emerald-500 bg-emerald-500/15 font-semibold'
                                    : chosen
                                      ? 'border-rose-500 bg-rose-500/15'
                                      : 'border-transparent opacity-65'
                                  : chosen
                                    ? 'border-cyan-500 bg-cyan-500/15 font-semibold'
                                    : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {quizSubmitted && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                  {!quizSubmitted ? (
                    <button
                      type="button"
                      onClick={handleQuizSubmit}
                      className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                    >
                      Submit Quiz & Check Score
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setQuizAnswers({});
                        setQuizSubmitted(false);
                      }}
                      className="w-full py-2 rounded-xl border text-xs font-semibold"
                    >
                      Retake Quiz
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'progress' && (
          <div className="space-y-4">
            {/* Doubt & Lesson Transcript */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Classroom Conversation
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500">No messages yet.</p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-xl text-xs ${
                        m.role === 'student'
                          ? 'bg-cyan-500/15 border border-cyan-500/30 ml-4'
                          : m.role === 'teacher'
                            ? darkMode
                              ? 'bg-slate-800 mr-4'
                              : 'bg-slate-100 mr-4'
                            : 'text-center text-[11px] text-slate-500'
                      }`}
                    >
                      {m.role !== 'system' && (
                        <div className="font-bold text-[10px] uppercase opacity-70 mb-0.5">
                          {m.role} • {m.timestamp}
                        </div>
                      )}
                      <div>{m.text}</div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Chapter Progress */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Personalized Progress
              </h3>
              {Object.values(progress).length === 0 ? (
                <p className="text-xs text-slate-500">Complete steps or quizzes to track mastery.</p>
              ) : (
                <div className="space-y-2">
                  {Object.values(progress).map((p) => (
                    <div
                      key={p.chapterId}
                      className={`p-2.5 rounded-xl border text-xs ${
                        darkMode ? 'border-slate-800' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between font-semibold">
                        <span>{p.chapterId}</span>
                        <span>Best Quiz: {p.bestScore}%</span>
                      </div>
                      {p.weakTopics.length > 0 && (
                        <div className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                          Weak topics: {p.weakTopics.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Saved Notes & History */}
            {savedNotes.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Saved Notes ({savedNotes.length})
                </h3>
                <div className="space-y-1.5">
                  {savedNotes.slice(0, 5).map((n) => (
                    <div
                      key={n.id}
                      className={`p-2 rounded-lg border text-xs ${
                        darkMode ? 'border-slate-800' : 'border-slate-200'
                      }`}
                    >
                      <div className="font-semibold">{n.title}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2">{n.content}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {history.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Recent Lessons
                </h3>
                <div className="space-y-1 text-xs">
                  {history.slice(0, 5).map((h) => (
                    <div key={h.id} className="flex justify-between opacity-85">
                      <span className="truncate">{h.title}</span>
                      <span className="text-[11px] text-slate-500 uppercase">{h.mode}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
