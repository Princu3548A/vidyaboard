import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TeacherStatus } from '../../shared/types';

interface ClassroomControlsProps {
  status: TeacherStatus;
  muted: boolean;
  onToggleMute: () => void;
  speed: number;
  onChangeSpeed: (s: number) => void;
  onPause: () => void;
  onResume: () => void;
  onReplay: () => void;
  captionText: string;
  spokenCharIndex: number;
  isInterrupted: boolean;
  onAskDoubt: (q: string) => void;
  darkMode: boolean;
  hasLesson: boolean;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ClassroomControls: React.FC<ClassroomControlsProps> = ({
  status,
  muted,
  onToggleMute,
  speed,
  onChangeSpeed,
  onPause,
  onResume,
  onReplay,
  captionText,
  spokenCharIndex,
  isInterrupted,
  onAskDoubt,
  darkMode,
  hasLesson,
}) => {
  const [question, setQuestion] = useState('');
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  const isPlaying = status === 'speaking' || status === 'drawing' || status === 'answering_doubt';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    onAskDoubt(trimmed);
    setQuestion('');
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicNote('Voice input is not supported in this browser. Type your question instead.');
      setTimeout(() => setMicNote(''), 4000);
      return;
    }

    onPause();
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      setListening(false);
      if (transcript) {
        onAskDoubt(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setMicNote('Could not hear clearly. Try typing or speaking again.');
      setTimeout(() => setMicNote(''), 3500);
    };
    rec.onend = () => {
      setListening(false);
    };

    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const statusLabel: Record<TeacherStatus, string> = {
    idle: 'Ready',
    thinking: 'Thinking...',
    speaking: 'Teaching',
    drawing: 'Writing on board',
    paused: 'Paused',
    listening: 'Listening...',
    answering_doubt: 'Answering Doubt',
  };

  // Cinematic 2-4 word synchronized caption window
  const captionWords = React.useMemo(() => {
    if (!captionText) return { windowWords: [] as { word: string; active: boolean }[] };
    const words = captionText.split(/\s+/).filter(Boolean);
    let charPos = 0;
    let activeIdx = 0;
    for (let i = 0; i < words.length; i++) {
      const end = charPos + words[i].length;
      if (spokenCharIndex <= end) {
        activeIdx = i;
        break;
      }
      activeIdx = i;
      charPos = end + 1;
    }
    const WINDOW_SIZE = 3;
    const chunkStart = Math.floor(activeIdx / WINDOW_SIZE) * WINDOW_SIZE;
    const slice = words.slice(chunkStart, chunkStart + WINDOW_SIZE).map((w, idx) => ({
      word: w,
      active: chunkStart + idx === activeIdx,
    }));
    return { windowWords: slice };
  }, [captionText, spokenCharIndex]);

  return (
    <div className="flex flex-col gap-2 pt-1.5">
      {/* Cinematic Real-Time Captions (2-4 words at a time, centered) */}
      {captionWords.windowWords.length > 0 && status !== 'thinking' && (
        <div className="flex justify-center pointer-events-none">
          <div
            data-testid="cinematic-caption"
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 backdrop-blur-md border transition-all duration-150 ${
              darkMode
                ? 'bg-slate-900/85 border-slate-700/80 text-slate-200 shadow-lg'
                : 'bg-slate-900/85 border-slate-800 text-white shadow-md'
            }`}
          >
            {captionWords.windowWords.map((item, idx) => (
              <span
                key={`${idx}-${item.word}`}
                className={`text-sm tracking-tight transition-colors duration-100 ${
                  item.active ? 'text-cyan-400 font-bold' : 'text-slate-200/85 font-medium'
                }`}
              >
                {item.word}
              </span>
            ))}
          </div>
        </div>
      )}

      {micNote && (
        <div className="mx-auto text-xs px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
          {micNote}
        </div>
      )}

      {/* Main Bottom Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Teacher Avatar + Playback Controls */}
        <div className="flex items-center gap-2.5">
          <div
            className={`relative flex items-center justify-center w-11 h-11 rounded-full border-2 font-bold text-sm transition-all ${
              isPlaying
                ? 'ambient-halo border-cyan-400 bg-gradient-to-br from-cyan-500 to-pink-500 text-white'
                : darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200'
                  : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            AI
            {isPlaying && (
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white dark:border-slate-900 animate-pulse" />
            )}
          </div>

          <div className="hidden sm:flex flex-col mr-1">
            <span className="text-xs font-semibold">Vidya Teacher</span>
            <span className="text-[11px] text-cyan-600 dark:text-cyan-400 font-medium">
              {listening ? 'Listening...' : statusLabel[status]}
            </span>
          </div>

          {hasLesson && (
            <div
              className={`flex items-center gap-1 rounded-full border p-1 ${
                darkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              {isPlaying ? (
                <button
                  type="button"
                  onClick={onPause}
                  title="Pause lesson"
                  className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
                >
                  <Pause className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResume}
                  title={isInterrupted ? 'Resume original lesson' : 'Resume lesson'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isInterrupted ? 'Resume Lesson' : 'Play'}</span>
                </button>
              )}

              {isPlaying && isInterrupted && (
                <button
                  type="button"
                  onClick={onResume}
                  title="Resume original lesson"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-500 transition"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume Lesson</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Unmute voice' : 'Mute voice'}
                className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={onReplay}
                title="Replay current step"
                className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <select
                aria-label="Speaking speed"
                value={speed}
                onChange={(e) => onChangeSpeed(Number(e.target.value))}
                className={`text-xs font-semibold rounded-full px-2 py-1 bg-transparent cursor-pointer focus:outline-none ${
                  darkMode ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                <option value={0.75} className="text-slate-900">0.75x</option>
                <option value={1} className="text-slate-900">1x</option>
                <option value={1.25} className="text-slate-900">1.25x</option>
                <option value={1.5} className="text-slate-900">1.5x</option>
                <option value={2} className="text-slate-900">2x</option>
              </select>
            </div>
          )}
        </div>

        {/* Right: Student Interruption (Text + Mic) */}
        <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
          <form
            onSubmit={handleSubmit}
            className={`flex items-center flex-1 rounded-full border pl-4 pr-1.5 py-1 transition ${
              darkMode
                ? 'bg-slate-900 border-slate-700 focus-within:border-cyan-500'
                : 'bg-white border-slate-200 shadow-xs focus-within:border-cyan-500'
            }`}
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="I have a question... (interrupt anytime)"
              className="flex-1 bg-transparent text-sm focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={!question.trim()}
              title="Ask AI Teacher"
              className="p-1.5 rounded-full bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-35 transition"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={toggleMic}
            title={listening ? 'Stop listening' : 'Interrupt with microphone'}
            className={`p-3 rounded-full border transition ${
              listening
                ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                : 'ambient-halo bg-gradient-to-tr from-cyan-500 to-pink-500 text-white border-transparent hover:opacity-90'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
